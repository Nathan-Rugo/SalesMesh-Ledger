import type { GatewayEscrowStatus } from '@/shared/domain/escrow-status';
import type { AgentProfile, AgentSelf, AgentSummary, AgentTrust, StatementLine, TrustEvent } from '../../domain/entities/agent-profile';

// Validator for GET /api/v1/agents/me (agent_self.controller.ts): null on any malformed field, never a crash.
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** A KES decimal as integer cents (the gateway sends 12.5, never cents). */
const cents = (v: unknown): number | null => (isNum(v) && v >= 0 && v < 1e9 ? Math.round(v * 100) : null);
const isRating = (v: unknown): v is number => isNum(v) && v >= 0 && v <= 1;
const time = (v: unknown): number => (isStr(v) ? Date.parse(v) : NaN);
const strOrNull = (v: unknown): v is string | null => v === null || isStr(v);

const STATUSES: readonly GatewayEscrowStatus[] = ['HELD', 'CLAIMED', 'QUARANTINED', 'RELEASED', 'REMITTED'];

function all<T>(v: unknown, f: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const x of v) {
    const m = f(x);
    if (m === null) return null;
    out.push(m);
  }
  return out;
}

function toProfile(v: unknown): AgentProfile | null {
  if (!isObj(v) || !isObj(v.outlet)) return null;
  const memberSince = time(v.member_since);
  if (!strOrNull(v.agent_code) || !isStr(v.full_name) || !isStr(v.outlet.code) || !isStr(v.outlet.region) || !Number.isFinite(memberSince)) return null;
  return { agentCode: v.agent_code, fullName: v.full_name, outletCode: v.outlet.code, region: v.outlet.region, memberSince };
}

function toEvent(v: unknown): TrustEvent | null {
  if (!isObj(v)) return null;
  const at = time(v.at);
  if (!Number.isFinite(at) || !isStr(v.cause) || !isNum(v.delta) || !isRating(v.new)) return null;
  return { at, cause: v.cause, delta: v.delta, newRating: v.new };
}

function toTrust(v: unknown): AgentTrust | null {
  if (!isObj(v) || !isRating(v.rating) || !Number.isSafeInteger(v.scored_txn_count) || (v.scored_txn_count as number) < 0) return null;
  const history = all(v.history, toEvent);
  return history ? { rating: v.rating, scoredTxnCount: v.scored_txn_count as number, history } : null;
}

function toSummary(v: unknown): AgentSummary | null {
  if (!isObj(v)) return null;
  const [earned, held, quarantined, released, paid] = [cents(v.earned_total), cents(v.held), cents(v.quarantined), cents(v.released), cents(v.paid_total)] as const;
  if (earned === null || held === null || quarantined === null || released === null || paid === null) return null;
  return { earnedTotalCents: earned, heldCents: held, quarantinedCents: quarantined, releasedCents: released, paidTotalCents: paid };
}

function toLine(v: unknown): StatementLine | null {
  if (!isObj(v)) return null;
  const at = time(v.at);
  const releaseDueAt = time(v.release_due_at);
  const status = STATUSES.find((s) => s === v.status);
  const amountCents = cents(v.amount);
  if (!Number.isFinite(at) || !Number.isFinite(releaseDueAt) || !isStr(v.receipt) || !status || amountCents === null) return null;
  if (!strOrNull(v.quarantine_reason) || !strOrNull(v.decision)) return null;
  return { at, receipt: v.receipt, amountCents, status, releaseDueAt, quarantineReason: v.quarantine_reason, decision: v.decision };
}

/** GET /api/v1/agents/me. */
export function toAgentSelf(body: unknown): AgentSelf | null {
  if (!isObj(body)) return null;
  const profile = toProfile(body.profile);
  const trust = toTrust(body.trust);
  const summary = toSummary(body.summary);
  const statement = all(body.statement, toLine);
  return profile && trust && summary && statement ? { profile, trust, summary, statement } : null;
}
