import type { DirectoryAgent } from '../../domain/entities/agent';

// Validator for GET /api/v1/admin/agents (admin.controller.ts): null on any malformed field, never a crash.
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The additive 4a fields: absent stays undefined, null stays null, present-but-malformed is rejected (null). */
function toExtras(v: Obj): Partial<Mutable<DirectoryAgent>> | null {
  const out: Partial<Mutable<DirectoryAgent>> = {};
  if (v.trust_rating !== undefined) {
    if (v.trust_rating !== null && !isNum(v.trust_rating)) return null;
    out.trustRating = v.trust_rating;
  }
  if (v.scored_txn_count !== undefined) {
    if (!isNum(v.scored_txn_count)) return null;
    out.scoredTxnCount = v.scored_txn_count;
  }
  if (v.outlet !== undefined) {
    if (v.outlet !== null && (!isObj(v.outlet) || !isStr(v.outlet.code) || !isStr(v.outlet.region))) return null;
    out.outlet = v.outlet === null ? null : { code: (v.outlet as Obj).code as string, region: (v.outlet as Obj).region as string };
  }
  if (v.last_activity_at !== undefined) {
    if (v.last_activity_at !== null && !isStr(v.last_activity_at)) return null;
    out.lastActivityAt = v.last_activity_at;
  }
  if (v.escrow !== undefined) {
    if (!isObj(v.escrow) || !isNum(v.escrow.held) || !isNum(v.escrow.quarantined)) return null;
    out.escrow = { held: v.escrow.held, quarantined: v.escrow.quarantined };
  }
  if (v.lifetime_commission !== undefined) {
    if (!isNum(v.lifetime_commission) || v.lifetime_commission < 0 || !Number.isSafeInteger(Math.round(v.lifetime_commission * 100))) return null;
    out.lifetimeCommissionCents = Math.round(v.lifetime_commission * 100);
  }
  return out;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function toAgent(v: unknown): DirectoryAgent | null {
  if (!isObj(v) || !(v.agent_code === null || isStr(v.agent_code)) || !isStr(v.full_name) || !isStr(v.msisdn)) return null;
  if (typeof v.activated !== 'boolean' || typeof v.disabled !== 'boolean') return null;
  let payout: DirectoryAgent['payout'] = null;
  if (v.payout !== null) {
    if (!isObj(v.payout) || !isStr(v.payout.status) || !isStr(v.payout.msisdn)) return null;
    payout = { status: v.payout.status, msisdn: v.payout.msisdn };
  }
  const extras = toExtras(v);
  if (!extras) return null;
  return { agentCode: v.agent_code, name: v.full_name, msisdn: v.msisdn, activated: v.activated, disabled: v.disabled, payout, ...extras };
}

export function toAgents(body: unknown): DirectoryAgent[] | null {
  if (!isObj(body) || !Array.isArray(body.agents)) return null;
  const out: DirectoryAgent[] = [];
  for (const a of body.agents) {
    const m = toAgent(a);
    if (!m) return null;
    out.push(m);
  }
  return out;
}
