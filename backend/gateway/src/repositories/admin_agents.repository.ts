/**
 * @file admin_agents.repository.ts
 * @description Read-only SQL behind GET /api/v1/admin/agents/:code (demo console, endpoint 4b). One agent's
 * profile, trust history, escrow and payout totals and recent verification decisions. Parameterised, no
 * writes. Trust events are selected WITHOUT their `ref` (a receipt or "operator:<agent id>:<ref>").
 */

import type { Db } from './db.types';

export interface AgentProfile {
  agentId: string;
  agentCode: string;
  fullName: string;
  msisdn: string;
  activated: boolean;
  disabled: boolean;
  memberSince: Date | null;
  trustRating: number;
  scoredTxnCount: number;
  outlet: { code: string; region: string; monthlyBaseline: number } | null;
}

export interface TrustEvent {
  at: Date;
  cause: string;
  old: number;
  new: number;
  delta: number;
  detail: string | null;
}

export interface EscrowTotal {
  status: string;
  count: number;
  amount: number;
}

export interface PayoutSummary {
  paidTotal: number;
  lastPaidAt: Date | null;
  unresolved: number;
}

/** One verification event, the same columns as GET /admin/decisions. */
export interface AgentDecision {
  verificationId: string;
  evaluatedAt: Date;
  receipt: string;
  amount: number;
  decision: string;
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
  kind: string;
}

export const TRUST_HISTORY_LIMIT = 25;
export const RECENT_DECISIONS_LIMIT = 15;

/** The agent behind an upper-cased code, or null. `created_at` is a zone-less TIMESTAMP (UTC), hence AT TIME ZONE. */
export async function findAgentProfile(db: Db, code: string): Promise<AgentProfile | null> {
  const { rows } = await db.query(
    `SELECT a.agent_id, a.agent_code, u.full_name, u.phone_number, u.disabled_at IS NOT NULL AS disabled,
            COALESCE(NOT c.must_change, FALSE) AS activated, u.created_at AT TIME ZONE 'UTC' AS member_since,
            a.agent_trust_rating::float8 AS trust_rating, a.scored_txn_count,
            o.outlet_code, o.region, o.monthly_baseline::float8 AS monthly_baseline
       FROM sales_agents a
       JOIN users u ON u.user_id = a.user_id AND u.role = 'SALES_AGENT'
       LEFT JOIN user_credentials c ON c.user_id = u.user_id
       LEFT JOIN retail_outlets o ON o.outlet_id = a.outlet_id
      WHERE a.agent_code = $1`,
    [code]
  );
  const r = rows[0];
  if (!r) return null;
  return {
    agentId: r.agent_id,
    agentCode: r.agent_code,
    fullName: r.full_name,
    msisdn: r.phone_number,
    activated: r.activated === true,
    disabled: r.disabled === true,
    memberSince: r.member_since ? new Date(r.member_since) : null,
    trustRating: Number(r.trust_rating),
    scoredTxnCount: Number(r.scored_txn_count ?? 0),
    outlet: r.outlet_code ? { code: r.outlet_code, region: r.region, monthlyBaseline: Number(r.monthly_baseline) } : null,
  };
}

/** The most recent rating changes, newest first. */
export async function listTrustEvents(db: Db, agentId: string): Promise<TrustEvent[]> {
  const { rows } = await db.query(
    `SELECT created_at, cause, old_rating::float8 AS old_rating, new_rating::float8 AS new_rating, delta::float8 AS delta, detail
       FROM agent_trust_events
      WHERE agent_id = $1
      ORDER BY created_at DESC, trust_event_id DESC
      LIMIT $2::int`,
    [agentId, TRUST_HISTORY_LIMIT]
  );
  return rows.map((r) => ({ at: new Date(r.created_at), cause: r.cause, old: Number(r.old_rating), new: Number(r.new_rating), delta: Number(r.delta), detail: r.detail ?? null }));
}

/** Escrow count and gross commission per status, over every escrow of the agent. */
export async function escrowTotals(db: Db, agentId: string): Promise<EscrowTotal[]> {
  const { rows } = await db.query(
    `SELECT e.escrow_status AS status, count(*)::int AS n, COALESCE(sum(e.gross_commission), 0)::float8 AS amount
       FROM escrow_accounts e JOIN transactions t ON t.transaction_id = e.transaction_id
      WHERE t.agent_id = $1
      GROUP BY e.escrow_status`,
    [agentId]
  );
  return rows.map((r) => ({ status: r.status, count: Number(r.n), amount: Number(r.amount) }));
}

/** PAID total in whole shillings, when the last one was paid, and the payouts still UNRESOLVED. */
export async function payoutSummary(db: Db, agentId: string): Promise<PayoutSummary> {
  const { rows } = await db.query(
    `SELECT COALESCE(sum(amount) FILTER (WHERE status = 'PAID'), 0)::float8 AS paid_total,
            max(COALESCE(resolved_at, updated_at)) FILTER (WHERE status = 'PAID') AS last_paid_at,
            (count(*) FILTER (WHERE status = 'UNRESOLVED'))::int AS unresolved
       FROM payouts
      WHERE agent_id = $1`,
    [agentId]
  );
  const r = rows[0];
  return { paidTotal: Number(r?.paid_total ?? 0), lastPaidAt: r?.last_paid_at ? new Date(r.last_paid_at) : null, unresolved: Number(r?.unresolved ?? 0) };
}

/** The agent's latest verification events (INITIAL and RESCORE), newest first. */
export async function recentDecisions(db: Db, agentId: string): Promise<AgentDecision[]> {
  const { rows } = await db.query(
    `SELECT v.verification_id, v.evaluated_at, t.mpesa_receipt_id, t.amount::float8 AS amount,
            v.decision, v.triggered_layer, v.layer2_adjudicated, v.isolation_forest_score, v.xgboost_fraud_prob, v.model_version,
            v.is_fail_safe, v.fail_safe_cause, v.reason, v.kind,
            e.escrow_status, e.quarantine_reason, (e.hold_seconds / 3600.0)::float8 AS hold_hours
       FROM verification_events v
       JOIN transactions t ON t.transaction_id = v.transaction_id
       LEFT JOIN escrow_accounts e ON e.transaction_id = v.transaction_id
      WHERE t.agent_id = $1
      ORDER BY v.evaluated_at DESC, v.verification_id DESC
      LIMIT $2::int`,
    [agentId, RECENT_DECISIONS_LIMIT]
  );
  return rows.map((r) => ({
    verificationId: r.verification_id,
    evaluatedAt: new Date(r.evaluated_at),
    receipt: r.mpesa_receipt_id,
    amount: Number(r.amount),
    decision: r.decision,
    triggeredLayer: r.triggered_layer ?? null,
    layer2Adjudicated: r.layer2_adjudicated ?? null,
    isoScore: r.isolation_forest_score ?? null,
    xgbProb: r.xgboost_fraud_prob ?? null,
    modelVersion: r.model_version,
    isFailSafe: r.is_fail_safe === true,
    failSafeCause: r.fail_safe_cause ?? null,
    reason: r.reason ?? null,
    escrowStatus: r.escrow_status ?? null,
    quarantineReason: r.quarantine_reason ?? null,
    holdHours: r.hold_hours ?? null,
    kind: r.kind,
  }));
}
