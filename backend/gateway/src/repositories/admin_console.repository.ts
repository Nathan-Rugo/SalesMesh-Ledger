/**
 * @file admin_console.repository.ts
 * @description Read-only queries behind GET /admin/overview and GET /admin/decisions (demo console).
 * Plain parameterised SQL, no writes. A "day" is a calendar day in Africa/Nairobi; the window is the last
 * 7 of them, today included. Money is summed in cents (bigint) and returned as KES.
 */

import type { Db } from './db.types';

export const WINDOW_DAYS = 7;

/** Start of today and of the window, as UTC instants (Nairobi has no DST, so "- 6 days" is exact). */
const NBI = `WITH nbi AS (
       SELECT date_trunc('day', NOW() AT TIME ZONE 'Africa/Nairobi') AS today_local)`;
const TODAY_START = `((SELECT today_local FROM nbi) AT TIME ZONE 'Africa/Nairobi')`;
const WINDOW_START = `((SELECT today_local FROM nbi) - interval '6 days') AT TIME ZONE 'Africa/Nairobi'`;

export interface Money {
  count: number;
  amount: number;
}

export interface DayDecisions {
  date: string;
  clear: number;
  quarantine: number;
  review: number;
}

export interface Overview {
  agents: { total: number; activated: number; disabled: number };
  transactions: { today: Money; window: Money };
  decisions: { window: { clear: number; quarantine: number; review: number; failSafe: number }; byDay: DayDecisions[] };
  escrow: { held: Money; quarantined: Money; releasedWindow: Money; claimedWindow: Money };
  avgXgbProbWindow: number | null;
  payouts: { paidWindow: Money; unresolved: number };
}

const kes = (cents: unknown): number => Number(cents) / 100;
const money = (count: unknown, cents: unknown): Money => ({ count: Number(count), amount: kes(cents) });

export async function loadOverview(db: Db): Promise<Overview> {
  const [agents, txns, days, escrow, payouts] = await Promise.all([
    // Same definitions as the agent directory: activated = PIN changed past the one-time PIN.
    db.query(
      `SELECT count(*)::int AS total,
              (count(*) FILTER (WHERE COALESCE(NOT c.must_change, FALSE)))::int AS activated,
              (count(*) FILTER (WHERE u.disabled_at IS NOT NULL))::int AS disabled
         FROM sales_agents a
         JOIN users u ON u.user_id = a.user_id AND u.role = 'SALES_AGENT'
         LEFT JOIN user_credentials c ON c.user_id = u.user_id`
    ),
    db.query(
      `${NBI}
       SELECT (count(*) FILTER (WHERE t.timestamp >= ${TODAY_START}))::int AS today_count,
              COALESCE(sum((t.amount * 100)::bigint) FILTER (WHERE t.timestamp >= ${TODAY_START}), 0)::bigint AS today_cents,
              count(*)::int AS window_count,
              COALESCE(sum((t.amount * 100)::bigint), 0)::bigint AS window_cents
         FROM transactions t
        WHERE t.timestamp >= ${WINDOW_START}`
    ),
    // The INITIAL decision of each transaction (one per transaction: verification_events_initial_uq), by the
    // Nairobi day it was made; generate_series zero-fills the days with none.
    db.query(
      `${NBI},
       days AS (SELECT gs::date AS day FROM nbi, generate_series(nbi.today_local - interval '6 days', nbi.today_local, interval '1 day') gs),
       ev AS (
         SELECT (v.evaluated_at AT TIME ZONE 'Africa/Nairobi')::date AS day, v.decision, v.is_fail_safe, v.xgboost_fraud_prob
           FROM verification_events v
          WHERE v.kind = 'INITIAL' AND v.evaluated_at >= ${WINDOW_START})
       SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
              (count(ev.day) FILTER (WHERE ev.decision = 'CLEAR'))::int AS clear,
              (count(ev.day) FILTER (WHERE ev.decision = 'QUARANTINE'))::int AS quarantine,
              (count(ev.day) FILTER (WHERE ev.decision = 'REVIEW'))::int AS review,
              (count(ev.day) FILTER (WHERE ev.is_fail_safe))::int AS fail_safe,
              COALESCE(sum(ev.xgboost_fraud_prob), 0)::float8 AS xgb_sum,
              count(ev.xgboost_fraud_prob)::int AS xgb_n
         FROM days d LEFT JOIN ev ON ev.day = d.day
        GROUP BY d.day
        ORDER BY d.day`
    ),
    // HELD / QUARANTINED are the standing balances; RELEASED / CLAIMED count when they happened (payout paid or
    // started; there is no release timestamp on the escrow, so release_due_at stands in when it has no payout).
    db.query(
      `${NBI}
       SELECT e.escrow_status AS status, count(*)::int AS n, COALESCE(sum((e.gross_commission * 100)::bigint), 0)::bigint AS cents
         FROM escrow_accounts e
         LEFT JOIN payouts p ON p.payout_id = e.payout_id
        WHERE e.escrow_status IN ('HELD', 'QUARANTINED')
           OR (e.escrow_status IN ('RELEASED', 'CLAIMED') AND COALESCE(p.resolved_at, p.created_at, e.release_due_at) >= ${WINDOW_START})
        GROUP BY e.escrow_status`
    ),
    db.query(
      `${NBI}
       SELECT (count(*) FILTER (WHERE p.status = 'PAID' AND p.resolved_at >= ${WINDOW_START}))::int AS paid_count,
              COALESCE(sum(p.amount::bigint * 100) FILTER (WHERE p.status = 'PAID' AND p.resolved_at >= ${WINDOW_START}), 0)::bigint AS paid_cents,
              (count(*) FILTER (WHERE p.status = 'UNRESOLVED'))::int AS unresolved
         FROM payouts p`
    ),
  ]);

  const a = agents.rows[0];
  const t = txns.rows[0];
  const p = payouts.rows[0];
  const byDay: DayDecisions[] = days.rows.map((r) => ({ date: r.date, clear: r.clear, quarantine: r.quarantine, review: r.review }));
  const sum = (k: 'clear' | 'quarantine' | 'review' | 'fail_safe') => days.rows.reduce((s, r) => s + Number(r[k]), 0);
  const xgbN = days.rows.reduce((s, r) => s + Number(r.xgb_n), 0);
  const xgbSum = days.rows.reduce((s, r) => s + Number(r.xgb_sum), 0);
  const esc = (status: string): Money => {
    const r = escrow.rows.find((x) => x.status === status);
    return money(r?.n ?? 0, r?.cents ?? 0);
  };
  return {
    agents: { total: a.total, activated: a.activated, disabled: a.disabled },
    transactions: { today: money(t.today_count, t.today_cents), window: money(t.window_count, t.window_cents) },
    decisions: { window: { clear: sum('clear'), quarantine: sum('quarantine'), review: sum('review'), failSafe: sum('fail_safe') }, byDay },
    // Released and claimed come back from the same query under their own status.
    escrow: { held: esc('HELD'), quarantined: esc('QUARANTINED'), releasedWindow: esc('RELEASED'), claimedWindow: esc('CLAIMED') },
    avgXgbProbWindow: xgbN > 0 ? Math.round((xgbSum / xgbN) * 10000) / 10000 : null,
    payouts: { paidWindow: money(p.paid_count, p.paid_cents), unresolved: p.unresolved },
  };
}

export type DecisionOutcome = 'CLEAR' | 'QUARANTINE' | 'REVIEW';

export interface DecisionFilter {
  /** ISO timestamp: only events evaluated strictly before it. */
  before: string | null;
  decision: DecisionOutcome | null;
  agentCode: string | null;
  limit: number;
}

export interface DecisionRow {
  verificationId: string;
  evaluatedAt: Date;
  receipt: string;
  agentCode: string | null;
  agentName: string;
  amount: number;
  decision: DecisionOutcome;
  triggeredLayer: number | null;
  layer2Adjudicated: boolean | null;
  isoScore: number | null;
  xgbProb: number | null;
  modelVersion: string;
  isFailSafe: boolean;
  failSafeCause: string | null;
  reason: string | null;
  escrowStatus: string | null;
  quarantineReason: string | null;
  holdHours: number | null;
  kind: 'INITIAL' | 'RESCORE';
}

/**
 * Verification events, newest first (keyset on evaluated_at, then verification_id). `nextBefore` is the last
 * row's evaluated_at at microsecond precision (a JS Date would cut it to milliseconds and skip rows), or null on
 * the last page. No phone, hash or payload column is selected.
 */
export async function listDecisions(db: Db, q: DecisionFilter): Promise<{ rows: DecisionRow[]; nextBefore: string | null }> {
  const { rows } = await db.query(
    `SELECT v.verification_id, v.evaluated_at,
            to_char(v.evaluated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor,
            t.mpesa_receipt_id, a.agent_code, u.full_name, (t.amount * 100)::bigint AS cents,
            v.decision, v.triggered_layer, v.layer2_adjudicated, v.isolation_forest_score, v.xgboost_fraud_prob, v.model_version,
            v.is_fail_safe, v.fail_safe_cause, v.reason, v.kind,
            e.escrow_status, e.quarantine_reason, (e.hold_seconds / 3600.0)::float8 AS hold_hours
       FROM verification_events v
       JOIN transactions t ON t.transaction_id = v.transaction_id
       JOIN sales_agents a ON a.agent_id = t.agent_id
       JOIN users u ON u.user_id = a.user_id
       LEFT JOIN escrow_accounts e ON e.transaction_id = v.transaction_id
      WHERE ($1::timestamptz IS NULL OR v.evaluated_at < $1::timestamptz)
        AND ($2::text IS NULL OR v.decision = $2::text)
        AND ($3::text IS NULL OR a.agent_code = $3::text)
      ORDER BY v.evaluated_at DESC, v.verification_id DESC
      LIMIT $4::int`,
    [q.before, q.decision, q.agentCode, q.limit + 1]
  );
  const page = rows.slice(0, q.limit);
  return {
    rows: page.map((r) => ({
      verificationId: r.verification_id,
      evaluatedAt: r.evaluated_at,
      receipt: r.mpesa_receipt_id,
      agentCode: r.agent_code,
      agentName: r.full_name,
      amount: kes(r.cents),
      decision: r.decision,
      triggeredLayer: r.triggered_layer,
      layer2Adjudicated: r.layer2_adjudicated,
      isoScore: r.isolation_forest_score,
      xgbProb: r.xgboost_fraud_prob,
      modelVersion: r.model_version,
      isFailSafe: r.is_fail_safe,
      failSafeCause: r.fail_safe_cause,
      reason: r.reason,
      escrowStatus: r.escrow_status,
      quarantineReason: r.quarantine_reason,
      holdHours: r.hold_hours,
      kind: r.kind,
    })),
    nextBefore: rows.length > q.limit ? page[page.length - 1].cursor : null,
  };
}
