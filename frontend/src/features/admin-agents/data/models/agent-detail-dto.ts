import {
  ESCROW_BUCKETS,
  type AgentDecisionRow,
  type AgentDetail,
  type AgentOutlet,
  type DecisionOutcome,
  type EscrowBucket,
  type TrustEvent,
} from '../../domain/entities/agent-detail';

// Validator for GET /api/v1/admin/agents/:code (admin_agents.controller.ts): null on any malformed field, never a crash.
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const strOrNull = (v: unknown): string | null | undefined => (v === null || v === undefined ? null : isStr(v) ? v : undefined);
const numOrNull = (v: unknown): number | null | undefined => (v === null || v === undefined ? null : isNum(v) ? v : undefined);
/** KES as a decimal number to integer cents; null when negative or not a number. */
const cents = (v: unknown): number | null => (isNum(v) && v >= 0 && Number.isSafeInteger(Math.round(v * 100)) ? Math.round(v * 100) : null);
const DECISIONS: readonly string[] = ['CLEAR', 'QUARANTINE', 'REVIEW'];

function toOutlet(v: unknown): AgentOutlet | null | undefined {
  if (v === null || v === undefined) return null;
  if (!isObj(v) || !isStr(v.code) || !isStr(v.region)) return undefined;
  const baseline = cents(v.monthly_baseline);
  return baseline === null ? undefined : { code: v.code, region: v.region, monthlyBaselineCents: baseline };
}

function toEvent(v: unknown): TrustEvent | null {
  if (!isObj(v) || !isStr(v.at) || !isStr(v.cause) || !isNum(v.old) || !isNum(v.new) || !isNum(v.delta)) return null;
  const detail = strOrNull(v.detail);
  return detail === undefined ? null : { at: v.at, cause: v.cause, old: v.old, new: v.new, delta: v.delta, detail };
}

function toBucket(v: unknown): EscrowBucket | null {
  if (!isObj(v) || !isNum(v.count) || !Number.isInteger(v.count) || v.count < 0) return null;
  const c = cents(v.amount);
  return c === null ? null : { count: v.count, cents: c };
}

export function toDecisionRow(v: unknown): AgentDecisionRow | null {
  if (!isObj(v) || !isStr(v.verification_id) || !isStr(v.evaluated_at) || !isStr(v.receipt) || !isStr(v.decision) || !DECISIONS.includes(v.decision)) return null;
  const amount = cents(v.amount);
  const iso = numOrNull(v.iso_score);
  const xgb = numOrNull(v.xgb_prob);
  const reason = strOrNull(v.reason);
  const escrow = strOrNull(v.escrow_status);
  if (amount === null || iso === undefined || xgb === undefined || reason === undefined || escrow === undefined || typeof v.is_fail_safe !== 'boolean') return null;
  if (v.triggered_layer !== null && v.triggered_layer !== undefined && !isNum(v.triggered_layer)) return null;
  return {
    verificationId: v.verification_id,
    evaluatedAt: v.evaluated_at,
    receipt: v.receipt,
    amountCents: amount,
    decision: v.decision as DecisionOutcome,
    triggeredLayer: v.triggered_layer ?? null,
    isoScore: iso,
    xgbProb: xgb,
    isFailSafe: v.is_fail_safe,
    reason,
    escrowStatus: escrow,
    rescore: v.kind === 'RESCORE', // kind is optional: a body without it is an initial decision
  };
}

function list<T>(v: unknown, map: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const x of v) {
    const m = map(x);
    if (!m) return null;
    out.push(m);
  }
  return out;
}

export function toAgentDetail(body: unknown): AgentDetail | null {
  if (!isObj(body) || !isObj(body.agent) || !isObj(body.trust) || !isObj(body.escrow) || !isObj(body.payouts)) return null;
  const a = body.agent;
  if (!isStr(a.agent_code) || !isStr(a.full_name) || !isStr(a.msisdn) || typeof a.activated !== 'boolean' || typeof a.disabled !== 'boolean') return null;
  const memberSince = strOrNull(a.member_since);
  const outlet = toOutlet(a.outlet);
  if (memberSince === undefined || outlet === undefined) return null;

  const t = body.trust;
  const history = list(t.history, toEvent);
  if (!isNum(t.rating) || !isNum(t.scored_txn_count) || !history) return null;

  const escrow = {} as Record<(typeof ESCROW_BUCKETS)[number], EscrowBucket>;
  for (const k of ESCROW_BUCKETS) {
    const b = toBucket(body.escrow[k]);
    if (!b) return null;
    escrow[k] = b;
  }

  const p = body.payouts;
  const paid = cents(p.paid_total);
  const lastPaid = strOrNull(p.last_paid_at);
  if (paid === null || lastPaid === undefined || !isNum(p.unresolved)) return null;

  const decisions = list(body.recent_decisions, toDecisionRow);
  if (!decisions) return null;

  return {
    agentCode: a.agent_code,
    name: a.full_name,
    msisdn: a.msisdn,
    activated: a.activated,
    disabled: a.disabled,
    memberSince,
    outlet,
    trust: { rating: t.rating, scoredTxnCount: t.scored_txn_count, history },
    escrow,
    payouts: { paidCents: paid, lastPaidAt: lastPaid, unresolved: p.unresolved },
    decisions,
  };
}
