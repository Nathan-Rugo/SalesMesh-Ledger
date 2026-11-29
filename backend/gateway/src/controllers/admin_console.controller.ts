/**
 * @file admin_console.controller.ts
 * @description Demo console, read-only (docs/api/demo-console-contracts.md endpoints 2 and 3) — HTTP mapping only.
 *
 *   GET /overview                                       -> 200 {generated_at, window_days, agents, transactions, decisions, escrow, risk, payouts}
 *   GET /decisions?limit&before&decision&agent&format   -> 200 {decisions[], next_before} | text/csv
 * Every query parameter is validated; anything else is 400 {"error":"invalid_request"}. No phone is returned.
 */

import type { Request, Response } from 'express';
import pool from '../config/db';
import type { Db } from '../repositories/db.types';
import { listDecisions, loadOverview, WINDOW_DAYS, type DecisionOutcome, type DecisionRow } from '../repositories/admin_console.repository';
import { toCsv } from '../utils/csv';

const DECISIONS: readonly string[] = ['CLEAR', 'QUARANTINE', 'REVIEW'];
const AGENT_CODE_RE = /^[A-Za-z0-9-]{1,12}$/;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/;
const JSON_MAX = 200;
const CSV_MAX = 1000;
const JSON_DEFAULT = 50;

/** A real calendar instant in ISO-8601 with a zone (rejects 2026-02-30 and 25:00). */
export function isIsoTimestamp(s: string): boolean {
  const m = ISO_RE.exec(s);
  if (!m) return false;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d, h, mi, se));
  return y >= 2000 && y <= 2100 && h < 24 && mi < 60 && se < 60 && dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export interface DecisionQuery {
  limit: number;
  before: string | null;
  decision: DecisionOutcome | null;
  agentCode: string | null;
  csv: boolean;
}

/** The validated query, or null when any parameter is malformed (repeated, empty, out of range, wrong format). */
export function parseDecisionQuery(query: Request['query']): DecisionQuery | null {
  const one = (k: string): string | undefined | null => {
    const v = query[k];
    return v === undefined ? undefined : typeof v === 'string' && v !== '' ? v : null;
  };
  const [limit, before, decision, agent, format] = [one('limit'), one('before'), one('decision'), one('agent'), one('format')];
  if ([limit, before, decision, agent, format].includes(null as never)) return null;
  if (format !== undefined && format !== 'json' && format !== 'csv') return null;
  const csv = format === 'csv';
  const max = csv ? CSV_MAX : JSON_MAX;
  // A CSV export is a download, not a page: it defaults to the largest allowed export.
  const n = limit === undefined ? (csv ? CSV_MAX : JSON_DEFAULT) : /^\d{1,4}$/.test(limit as string) ? Number(limit) : NaN;
  if (!(n >= 1 && n <= max)) return null;
  if (before !== undefined && !isIsoTimestamp(before as string)) return null;
  if (decision !== undefined && !DECISIONS.includes(decision as string)) return null;
  if (agent !== undefined && !AGENT_CODE_RE.test(agent as string)) return null;
  return {
    limit: n,
    before: (before as string | undefined) ?? null,
    decision: (decision as DecisionOutcome | undefined) ?? null,
    agentCode: agent === undefined ? null : (agent as string).toUpperCase(),
    csv,
  };
}

const iso = (d: Date) => d.toISOString();

export function decisionJson(r: DecisionRow) {
  return {
    verification_id: r.verificationId,
    evaluated_at: iso(r.evaluatedAt),
    receipt: r.receipt,
    agent_code: r.agentCode,
    agent_name: r.agentName,
    amount: r.amount,
    decision: r.decision,
    triggered_layer: r.triggeredLayer,
    layer2_adjudicated: r.layer2Adjudicated,
    iso_score: r.isoScore,
    xgb_prob: r.xgbProb,
    model_version: r.modelVersion,
    is_fail_safe: r.isFailSafe,
    fail_safe_cause: r.failSafeCause,
    reason: r.reason,
    escrow_status: r.escrowStatus,
    quarantine_reason: r.quarantineReason,
    hold_hours: r.holdHours,
    kind: r.kind,
  };
}

/** The CSV columns: the JSON keys of one decision, in the same order. */
export const CSV_COLUMNS = [
  'verification_id', 'evaluated_at', 'receipt', 'agent_code', 'agent_name', 'amount', 'decision', 'triggered_layer', 'layer2_adjudicated',
  'iso_score', 'xgb_prob', 'model_version', 'is_fail_safe', 'fail_safe_cause', 'reason', 'escrow_status', 'quarantine_reason', 'hold_hours', 'kind',
] as const satisfies readonly (keyof ReturnType<typeof decisionJson>)[];

export class AdminConsoleController {
  constructor(private readonly db: Db = pool) {}

  async overview(_req: Request, res: Response): Promise<void> {
    const o = await loadOverview(this.db);
    res.status(200).json({
      generated_at: new Date().toISOString(),
      window_days: WINDOW_DAYS,
      agents: o.agents,
      transactions: o.transactions,
      decisions: {
        window: { clear: o.decisions.window.clear, quarantine: o.decisions.window.quarantine, review: o.decisions.window.review, fail_safe: o.decisions.window.failSafe },
        by_day: o.decisions.byDay,
      },
      escrow: { held: o.escrow.held, quarantined: o.escrow.quarantined, released_window: o.escrow.releasedWindow, claimed_window: o.escrow.claimedWindow },
      risk: { avg_xgb_prob_window: o.avgXgbProbWindow },
      payouts: { paid_window: o.payouts.paidWindow, unresolved: o.payouts.unresolved },
    });
  }

  async decisions(req: Request, res: Response): Promise<void> {
    const q = parseDecisionQuery(req.query);
    if (!q) {
      res.status(400).json({ error: 'invalid_request' });
      return;
    }
    const { rows, nextBefore } = await listDecisions(this.db, { before: q.before, decision: q.decision, agentCode: q.agentCode, limit: q.limit });
    const body = rows.map(decisionJson);
    if (!q.csv) {
      res.status(200).json({ decisions: body, next_before: nextBefore });
      return;
    }
    // Nairobi calendar date for the file name (UTC+3, no DST).
    const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="decisions-${day}.csv"`);
    res.status(200).send(toCsv(CSV_COLUMNS, body.map((r) => CSV_COLUMNS.map((c) => r[c]))));
  }
}
