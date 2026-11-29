/**
 * @file agent_self.repository.ts
 * @description Read-only queries behind GET /api/v1/agents/me (demo console contract 5). Every query is
 * keyed by the agent_id the caller resolved from the token, so an agent only ever reads their own rows.
 * Money is KES as a decimal number; the free-text `detail` of a trust event is never selected.
 */

import type { Db } from './db.types';

export interface AgentSelfProfile {
  agentCode: string | null;
  fullName: string;
  outlet: { code: string; region: string };
  memberSince: Date;
  trust: { rating: number; scoredTxnCount: number };
  summary: { earnedTotal: number; held: number; quarantined: number; released: number; paidTotal: number };
}

export interface TrustEventRow {
  at: Date;
  cause: string;
  delta: number;
  newRating: number;
}

export interface StatementRow {
  at: Date;
  receipt: string;
  amount: number;
  status: string;
  releaseDueAt: Date;
  quarantineReason: string | null;
  decision: string | null;
}

/** Profile, outlet, trust and the money summary in one round trip; null when the agent row is gone. */
export async function agentProfile(db: Db, agentId: string): Promise<AgentSelfProfile | null> {
  const { rows } = await db.query(
    `SELECT a.agent_code, u.full_name, o.outlet_code, o.region, u.created_at AT TIME ZONE 'UTC' AS member_since,
            a.agent_trust_rating::float8 AS rating, a.scored_txn_count,
            s.earned_total::float8 AS earned_total, s.held::float8 AS held, s.quarantined::float8 AS quarantined, s.released::float8 AS released,
            (SELECT COALESCE(sum(p.amount), 0) FROM payouts p WHERE p.agent_id = a.agent_id AND p.status = 'PAID')::float8 AS paid_total
       FROM sales_agents a
       JOIN users u ON u.user_id = a.user_id
       JOIN retail_outlets o ON o.outlet_id = a.outlet_id
       CROSS JOIN LATERAL (
         SELECT COALESCE(sum(e.gross_commission), 0) AS earned_total,
                COALESCE(sum(e.gross_commission) FILTER (WHERE e.escrow_status = 'HELD'), 0) AS held,
                COALESCE(sum(e.gross_commission) FILTER (WHERE e.escrow_status = 'QUARANTINED'), 0) AS quarantined,
                COALESCE(sum(e.gross_commission) FILTER (WHERE e.escrow_status = 'RELEASED'), 0) AS released
           FROM escrow_accounts e JOIN transactions t ON t.transaction_id = e.transaction_id
          WHERE t.agent_id = a.agent_id) s
      WHERE a.agent_id = $1`,
    [agentId]
  );
  const r = rows[0];
  if (!r) return null;
  return {
    agentCode: r.agent_code,
    fullName: r.full_name,
    outlet: { code: r.outlet_code, region: r.region },
    memberSince: r.member_since,
    trust: { rating: r.rating, scoredTxnCount: r.scored_txn_count },
    summary: { earnedTotal: r.earned_total, held: r.held, quarantined: r.quarantined, released: r.released, paidTotal: r.paid_total },
  };
}

/** The agent's `limit` most recent rating changes, newest first (no free-text detail). */
export async function agentTrustHistory(db: Db, agentId: string, limit = 10): Promise<TrustEventRow[]> {
  const { rows } = await db.query(
    `SELECT created_at, cause, delta::float8 AS delta, new_rating::float8 AS new_rating
       FROM agent_trust_events WHERE agent_id = $1
      ORDER BY created_at DESC, trust_event_id DESC LIMIT $2`,
    [agentId, limit]
  );
  return rows.map((r) => ({ at: r.created_at, cause: r.cause, delta: r.delta, newRating: r.new_rating }));
}

/** The agent's `limit` most recent transactions that have an escrow, newest first, with the latest model decision. */
export async function agentStatement(db: Db, agentId: string, limit = 50): Promise<StatementRow[]> {
  const { rows } = await db.query(
    `SELECT t.timestamp AS at, t.mpesa_receipt_id, e.gross_commission::float8 AS amount, e.escrow_status, e.release_due_at,
            e.quarantine_reason, v.decision
       FROM transactions t
       JOIN escrow_accounts e ON e.transaction_id = t.transaction_id
       LEFT JOIN LATERAL (
         SELECT v.decision FROM verification_events v WHERE v.transaction_id = t.transaction_id
          ORDER BY v.evaluated_at DESC, (v.kind = 'RESCORE') DESC, v.verification_id DESC LIMIT 1) v ON TRUE
      WHERE t.agent_id = $1
      ORDER BY t.timestamp DESC, t.transaction_id DESC LIMIT $2`,
    [agentId, limit]
  );
  return rows.map((r) => ({
    at: r.at,
    receipt: r.mpesa_receipt_id,
    amount: r.amount,
    status: r.escrow_status,
    releaseDueAt: r.release_due_at,
    quarantineReason: r.quarantine_reason,
    decision: r.decision,
  }));
}
