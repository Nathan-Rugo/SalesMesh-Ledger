import {
  DECISION_OUTCOMES,
  type DayDecisions,
  type DecisionEntry,
  type DecisionOutcome,
  type DecisionPage,
  type MoneyTotal,
  type Overview,
} from '../../domain/entities/admin-console';

// Validators for GET /api/v1/admin/overview and /decisions (admin_console.controller.ts). Each returns null on
// any malformed field: the caller reports `unexpected`, never crashes.

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const strOrNull = (v: unknown): v is string | null => v === null || isStr(v);
const numOrNull = (v: unknown): v is number | null => v === null || isNum(v);
const boolOrNull = (v: unknown): v is boolean | null => v === null || typeof v === 'boolean';
const time = (v: unknown): number => (isStr(v) ? Date.parse(v) : NaN);
/** KES as the gateway sends it (2 decimals at most) -> integer cents, or null. */
const cents = (v: unknown): number | null => (isNum(v) && v >= 0 && Number.isSafeInteger(Math.round(v * 100)) ? Math.round(v * 100) : null);
const isOutcome = (v: unknown): v is DecisionOutcome => (DECISION_OUTCOMES as readonly unknown[]).includes(v);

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

const money = (v: unknown): MoneyTotal | null => {
  if (!isObj(v)) return null;
  const c = cents(v.amount);
  return isCount(v.count) && c !== null ? { count: v.count, cents: c } : null;
};

const day = (v: unknown): DayDecisions | null =>
  isObj(v) && isStr(v.date) && /^\d{4}-\d{2}-\d{2}$/.test(v.date) && isCount(v.clear) && isCount(v.quarantine) && isCount(v.review)
    ? { date: v.date, clear: v.clear, quarantine: v.quarantine, review: v.review }
    : null;

/** GET /api/v1/admin/overview. */
export function toOverview(body: unknown): Overview | null {
  if (!isObj(body) || !isObj(body.agents) || !isObj(body.transactions) || !isObj(body.decisions) || !isObj(body.escrow) || !isObj(body.risk) || !isObj(body.payouts)) return null;
  const { agents: a, transactions: t, decisions: d, escrow: e, risk, payouts: p } = body;
  const w = isObj(d.window) ? d.window : null;
  const today = money(t.today);
  const window = money(t.window);
  const byDay = all(d.by_day, day);
  const held = money(e.held);
  const quarantined = money(e.quarantined);
  const released = money(e.released_window);
  const claimed = money(e.claimed_window);
  const paid = money(p.paid_window);
  if (!isCount(a.total) || !isCount(a.activated) || !isCount(a.disabled)) return null;
  if (!w || !isCount(w.clear) || !isCount(w.quarantine) || !isCount(w.review) || !isCount(w.fail_safe) || !byDay) return null;
  if (!today || !window || !held || !quarantined || !released || !claimed || !paid) return null;
  if (!isCount(p.unresolved) || !numOrNull(risk.avg_xgb_prob_window) || !isCount(body.window_days) || !Number.isFinite(time(body.generated_at))) return null;
  return {
    generatedAt: time(body.generated_at),
    windowDays: body.window_days,
    agents: { total: a.total, activated: a.activated, disabled: a.disabled },
    transactions: { today, window },
    decisions: { window: { clear: w.clear, quarantine: w.quarantine, review: w.review, failSafe: w.fail_safe }, byDay },
    escrow: { held, quarantined, releasedWindow: released, claimedWindow: claimed },
    avgRisk: risk.avg_xgb_prob_window,
    payouts: { paidWindow: paid, unresolved: p.unresolved },
  };
}

export function toDecision(v: unknown): DecisionEntry | null {
  if (!isObj(v)) return null;
  const amountCents = cents(v.amount);
  const at = time(v.evaluated_at);
  if (!isStr(v.verification_id) || !Number.isFinite(at) || !isStr(v.receipt) || !strOrNull(v.agent_code) || !isStr(v.agent_name) || amountCents === null) return null;
  if (!isOutcome(v.decision) || !(v.triggered_layer === null || isCount(v.triggered_layer)) || !boolOrNull(v.layer2_adjudicated)) return null;
  if (!numOrNull(v.iso_score) || !numOrNull(v.xgb_prob) || !isStr(v.model_version) || typeof v.is_fail_safe !== 'boolean' || !strOrNull(v.fail_safe_cause)) return null;
  if (!strOrNull(v.reason) || !strOrNull(v.escrow_status) || !strOrNull(v.quarantine_reason) || !numOrNull(v.hold_hours)) return null;
  // `kind` is an additive field: a body without it is an initial decision.
  if (v.kind !== undefined && v.kind !== 'INITIAL' && v.kind !== 'RESCORE') return null;
  return {
    id: v.verification_id,
    evaluatedAt: at,
    receipt: v.receipt,
    agentCode: v.agent_code,
    agentName: v.agent_name,
    amountCents,
    decision: v.decision,
    layer: v.triggered_layer,
    layer2Adjudicated: v.layer2_adjudicated,
    isoScore: v.iso_score,
    xgbProb: v.xgb_prob,
    modelVersion: v.model_version,
    failSafe: v.is_fail_safe,
    failSafeCause: v.fail_safe_cause,
    reason: v.reason,
    escrowStatus: v.escrow_status,
    quarantineReason: v.quarantine_reason,
    holdHours: v.hold_hours,
    rescore: v.kind === 'RESCORE',
  };
}

/** GET /api/v1/admin/decisions (JSON). */
export function toDecisionPage(body: unknown): DecisionPage | null {
  if (!isObj(body)) return null;
  const decisions = all(body.decisions, toDecision);
  const next = body.next_before;
  if (!decisions || !(next === null || (isStr(next) && next !== '' && Number.isFinite(Date.parse(next))))) return null;
  return { decisions, nextBefore: next };
}
