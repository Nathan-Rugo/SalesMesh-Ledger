import type { GatewayEscrowStatus } from '@/shared/domain/escrow-status';

/** Trust rating at or above this reads "Trusted"; below it the agent is still "Building" trust. */
export const TRUSTED_AT = 0.7;

export interface AgentProfile {
  readonly agentCode: string | null;
  readonly fullName: string;
  readonly outletCode: string;
  readonly region: string;
  /** Epoch ms. */
  readonly memberSince: number;
}

/** One change of the rating, plain cause and signed delta. The gateway never sends operator notes. */
export interface TrustEvent {
  readonly at: number;
  readonly cause: string;
  readonly delta: number;
  readonly newRating: number;
}

export interface AgentTrust {
  /** 0..1. */
  readonly rating: number;
  readonly scoredTxnCount: number;
  /** Newest first. */
  readonly history: readonly TrustEvent[];
}

/** Money as integer cents, like the rest of the app. */
export interface AgentSummary {
  readonly earnedTotalCents: number;
  readonly heldCents: number;
  readonly quarantinedCents: number;
  readonly releasedCents: number;
  readonly paidTotalCents: number;
}

export interface StatementLine {
  readonly at: number;
  readonly receipt: string;
  readonly amountCents: number;
  readonly status: GatewayEscrowStatus;
  /** Epoch ms the hold is ready to claim. */
  readonly releaseDueAt: number;
  readonly quarantineReason: string | null;
  readonly decision: string | null;
}

export interface AgentSelf {
  readonly profile: AgentProfile;
  readonly trust: AgentTrust;
  readonly summary: AgentSummary;
  /** Newest first. */
  readonly statement: readonly StatementLine[];
}

export const trustLabel = (rating: number): 'Trusted' | 'Building' => (rating >= TRUSTED_AT ? 'Trusted' : 'Building');

const CAUSES: Record<string, string> = {
  HOLD_MATURED_CLEAN: 'A held payment cleared with no problem',
  STATEMENT_CONFIRMED: 'A payment was confirmed on the M-Pesa statement',
  SECURITY_PENALTY: 'A payment failed a security check',
  OPERATOR_ADJUST: 'Your administrator adjusted the rating',
};
export const causeText = (cause: string): string => CAUSES[cause] ?? 'Your trust rating changed';

/** "+0.03" / "−0.40": signed, two decimals, a real minus sign. */
export const signedDelta = (n: number): string => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}`;

/**
 * Why a quarantined payment is held, addressed to the agent (the admin wording lives in
 * admin-oversight's shap-waterfall-card). Never blames the agent.
 */
const AGENT_REASONS: Record<string, string> = {
  security_hold: 'A security check is open on this payment (it changed, was reversed or is not on the M-Pesa statement). Your merchant is looking into it.',
  auditor_hold: 'An auditor is holding this payment on the ledger while it is reviewed.',
  fail_safe: 'The risk check was unavailable, so this payment was held to be safe. It is checked again automatically.',
  model_decision: 'The risk check flagged this payment for review. Your merchant decides whether to release it.',
  trust_below_threshold: 'Your trust rating is below the line for instant release, so this payment is held for review.',
  trust_input_invalid: 'The payment details were incomplete for the trust check, so it is held for review.',
};
export const agentReasonText = (reason: string | null): string => (reason && AGENT_REASONS[reason]) || 'Held for review.';
