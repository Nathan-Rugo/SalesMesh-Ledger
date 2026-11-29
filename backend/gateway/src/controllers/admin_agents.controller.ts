/**
 * @file admin_agents.controller.ts
 * @description GET /api/v1/admin/agents/:code (demo console, endpoint 4b) — HTTP mapping only, read-only.
 * One agent's profile, trust history, escrow and payout totals and recent decisions. The phone is masked,
 * and no trust-event ref, phone hash, PIN or token is ever returned. 404 {error:'not_found'} for an unknown
 * or malformed code. Contract: docs/api/demo-console-contracts.md.
 */

import type { Request, Response } from 'express';
import pool from '../config/db';
import { normaliseAgentCode } from '../domain/callback';
import { maskMsisdn } from '../domain/payout_destination';
import {
  escrowTotals,
  findAgentProfile,
  listTrustEvents,
  payoutSummary,
  recentDecisions,
  type AgentDecision,
  type EscrowTotal,
} from '../repositories/admin_agents.repository';
import type { Db } from '../repositories/db.types';

/** The five escrow statuses, as the contract's lower-case keys. Each is always present, zero-filled. */
const ESCROW_KEYS = ['HELD', 'QUARANTINED', 'RELEASED', 'CLAIMED', 'REMITTED'] as const;

/** user:create issues A-Z, 0-9 and '-'; anything else (a NUL byte would be a database error) is a plain 404. */
const CODE_RE = /^[A-Z0-9_-]{1,32}$/;

const escrowJson = (totals: EscrowTotal[]) =>
  Object.fromEntries(
    ESCROW_KEYS.map((s) => {
      const t = totals.find((x) => x.status === s);
      return [s.toLowerCase(), { count: t?.count ?? 0, amount: t?.amount ?? 0 }];
    })
  );

const decisionJson = (d: AgentDecision, agentCode: string, agentName: string) => ({
  verification_id: d.verificationId,
  evaluated_at: d.evaluatedAt.toISOString(),
  receipt: d.receipt,
  agent_code: agentCode,
  agent_name: agentName,
  amount: d.amount,
  decision: d.decision,
  triggered_layer: d.triggeredLayer,
  layer2_adjudicated: d.layer2Adjudicated,
  iso_score: d.isoScore,
  xgb_prob: d.xgbProb,
  model_version: d.modelVersion,
  is_fail_safe: d.isFailSafe,
  fail_safe_cause: d.failSafeCause,
  reason: d.reason,
  escrow_status: d.escrowStatus,
  quarantine_reason: d.quarantineReason,
  hold_hours: d.holdHours,
  kind: d.kind,
});

export class AdminAgentsController {
  constructor(private readonly db: Db = pool) {}

  async detail(req: Request, res: Response): Promise<void> {
    const code = normaliseAgentCode(req.params.code);
    const agent = code && CODE_RE.test(code) ? await findAgentProfile(this.db, code) : null;
    if (!agent) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const [history, escrow, payouts, decisions] = await Promise.all([
      listTrustEvents(this.db, agent.agentId),
      escrowTotals(this.db, agent.agentId),
      payoutSummary(this.db, agent.agentId),
      recentDecisions(this.db, agent.agentId),
    ]);
    res.status(200).json({
      agent: {
        agent_code: agent.agentCode,
        full_name: agent.fullName,
        msisdn: maskMsisdn(agent.msisdn),
        activated: agent.activated,
        disabled: agent.disabled,
        member_since: agent.memberSince?.toISOString() ?? null,
        outlet: agent.outlet && { code: agent.outlet.code, region: agent.outlet.region, monthly_baseline: agent.outlet.monthlyBaseline },
      },
      trust: {
        rating: agent.trustRating,
        scored_txn_count: agent.scoredTxnCount,
        history: history.map((h) => ({ at: h.at.toISOString(), cause: h.cause, old: h.old, new: h.new, delta: h.delta, detail: h.detail })),
      },
      escrow: escrowJson(escrow),
      payouts: { paid_total: payouts.paidTotal, last_paid_at: payouts.lastPaidAt?.toISOString() ?? null, unresolved: payouts.unresolved },
      recent_decisions: decisions.map((d) => decisionJson(d, agent.agentCode, agent.fullName)),
    });
  }
}
