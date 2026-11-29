// Read-only demo console (GET /api/v1/admin/overview and /decisions). Money is integer cents; times are epoch ms.

export interface MoneyTotal {
  readonly count: number;
  readonly cents: number;
}

export interface DayDecisions {
  /** YYYY-MM-DD, a calendar day in Nairobi. */
  readonly date: string;
  readonly clear: number;
  readonly quarantine: number;
  readonly review: number;
}

export interface Overview {
  readonly generatedAt: number;
  readonly windowDays: number;
  readonly agents: { readonly total: number; readonly activated: number; readonly disabled: number };
  readonly transactions: { readonly today: MoneyTotal; readonly window: MoneyTotal };
  readonly decisions: {
    readonly window: { readonly clear: number; readonly quarantine: number; readonly review: number; readonly failSafe: number };
    /** Oldest first, one entry per day of the window. */
    readonly byDay: readonly DayDecisions[];
  };
  readonly escrow: { readonly held: MoneyTotal; readonly quarantined: MoneyTotal; readonly releasedWindow: MoneyTotal; readonly claimedWindow: MoneyTotal };
  /** Mean XGBoost fraud probability over the window's scored decisions; null when none was scored. */
  readonly avgRisk: number | null;
  readonly payouts: { readonly paidWindow: MoneyTotal; readonly unresolved: number };
}

export const DECISION_OUTCOMES = ['CLEAR', 'QUARANTINE', 'REVIEW'] as const;
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number];

export const DECISION_LABEL: Readonly<Record<DecisionOutcome, string>> = { CLEAR: 'Clear', QUARANTINE: 'Quarantine', REVIEW: 'Review' };

export interface DecisionEntry {
  readonly id: string;
  readonly evaluatedAt: number;
  readonly receipt: string;
  readonly agentCode: string | null;
  readonly agentName: string;
  readonly amountCents: number;
  readonly decision: DecisionOutcome;
  /** 1 Isolation Forest, 2 XGBoost; null when no layer decided (fail-safe). */
  readonly layer: number | null;
  readonly layer2Adjudicated: boolean | null;
  readonly isoScore: number | null;
  readonly xgbProb: number | null;
  readonly modelVersion: string;
  readonly failSafe: boolean;
  readonly failSafeCause: string | null;
  readonly reason: string | null;
  /** The transaction's escrow today (HELD, CLAIMED, QUARANTINED, RELEASED, REMITTED), null when it has none. */
  readonly escrowStatus: string | null;
  readonly quarantineReason: string | null;
  readonly holdHours: number | null;
  /** A re-score of an earlier decision (the quarantine self-heal), not the first one. */
  readonly rescore: boolean;
}

export interface DecisionPage {
  readonly decisions: readonly DecisionEntry[];
  /** Pass it as `before` for the next page; null on the last page. */
  readonly nextBefore: string | null;
}

export interface DecisionFilter {
  readonly decision: DecisionOutcome | 'all';
  /** Normalised (upper-case) agent code, or null for every agent. */
  readonly agent: string | null;
}

export const NO_DECISION_FILTER: DecisionFilter = { decision: 'all', agent: null };

export interface DecisionQuery extends DecisionFilter {
  readonly before: string | null;
}

/** The same rule as the gateway: letters, digits and hyphens, at most 12 characters. */
const AGENT_CODE_RE = /^[A-Za-z0-9-]{1,12}$/;

export const isAgentCode = (raw: string): boolean => AGENT_CODE_RE.test(raw.trim());

/** The agent code the gateway expects, or null when empty or malformed. */
export const parseAgentCode = (raw: string): string | null => (isAgentCode(raw) ? raw.trim().toUpperCase() : null);

export const hasFilter = (f: DecisionFilter): boolean => f.decision !== 'all' || f.agent !== null;

export const score = (v: number | null): string => (v === null ? 'n/a' : v.toFixed(2));

/** A probability as a percentage: 0.956 reads "96%". */
export const percent = (v: number | null): string => (v === null ? 'n/a' : `${Math.round(v * 100)}%`);

export function layerLabel(e: Pick<DecisionEntry, 'layer' | 'failSafe'>): string {
  if (e.layer === 1) return 'Layer 1 (Isolation Forest)';
  if (e.layer === 2) return 'Layer 2 (XGBoost)';
  return e.failSafe ? 'Fail-safe' : 'n/a';
}

/** Tallest day of the window, for scaling the bars (at least 1). */
export const busiestDay = (byDay: readonly DayDecisions[]): number => Math.max(1, ...byDay.map((d) => d.clear + d.quarantine + d.review));
