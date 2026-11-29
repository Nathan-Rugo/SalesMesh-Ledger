/** One rating change, newest first (GET /api/v1/admin/agents/:code). The internal ref is never sent. */
export interface TrustEvent {
  readonly at: string;
  readonly cause: string;
  readonly old: number;
  readonly new: number;
  readonly delta: number;
  readonly detail: string | null;
}

/** Escrows in one status: how many and their gross commission in integer cents. */
export interface EscrowBucket {
  readonly count: number;
  readonly cents: number;
}

export const ESCROW_BUCKETS = ['held', 'quarantined', 'claimed', 'released', 'remitted'] as const;
export type EscrowBucketKey = (typeof ESCROW_BUCKETS)[number];

export const ESCROW_BUCKET_LABEL: Record<EscrowBucketKey, string> = {
  held: 'Held',
  quarantined: 'Quarantined',
  claimed: 'Claimed (payout in flight)',
  released: 'Released (paid)',
  remitted: 'Remitted to UFAA',
};

export type DecisionOutcome = 'CLEAR' | 'QUARANTINE' | 'REVIEW';

/** One verification event, the same row as GET /api/v1/admin/decisions. */
export interface AgentDecisionRow {
  readonly verificationId: string;
  readonly evaluatedAt: string;
  readonly receipt: string;
  readonly amountCents: number;
  readonly decision: DecisionOutcome;
  readonly triggeredLayer: number | null;
  readonly isoScore: number | null;
  readonly xgbProb: number | null;
  readonly isFailSafe: boolean;
  readonly reason: string | null;
  /** escrow_accounts.escrow_status (HELD, CLAIMED, QUARANTINED, RELEASED, REMITTED), null when the payment has no escrow. */
  readonly escrowStatus: string | null;
  /** A re-check of an earlier decision (kind RESCORE). */
  readonly rescore: boolean;
}

export interface AgentOutlet {
  readonly code: string;
  readonly region: string;
  readonly monthlyBaselineCents: number;
}

/** One agent for the admin: profile, trust, commission, payouts and recent decisions (read-only). */
export interface AgentDetail {
  readonly agentCode: string;
  readonly name: string;
  /** Masked by the gateway. */
  readonly msisdn: string;
  readonly activated: boolean;
  readonly disabled: boolean;
  readonly memberSince: string | null;
  readonly outlet: AgentOutlet | null;
  readonly trust: { readonly rating: number; readonly scoredTxnCount: number; readonly history: readonly TrustEvent[] };
  readonly escrow: Readonly<Record<EscrowBucketKey, EscrowBucket>>;
  readonly payouts: { readonly paidCents: number; readonly lastPaidAt: string | null; readonly unresolved: number };
  readonly decisions: readonly AgentDecisionRow[];
}

export const escrowTotals = (d: AgentDetail): EscrowBucket => ({
  count: ESCROW_BUCKETS.reduce((n, k) => n + d.escrow[k].count, 0),
  cents: ESCROW_BUCKETS.reduce((n, k) => n + d.escrow[k].cents, 0),
});
