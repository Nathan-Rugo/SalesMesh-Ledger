/** The agent rating R is 0 to 1. A new agent starts at 0.5 and earns trust; the words below are what an admin reads. */
export type TrustBand = 'low' | 'building' | 'trusted';

export const TRUST_BAND_LABEL: Record<TrustBand, string> = { low: 'Low', building: 'Building', trusted: 'Trusted' };

/** Below 0.4 is low, below 0.7 is building (a new agent at 0.5 reads "Building"), from 0.7 up is trusted. */
export const trustBand = (rating: number): TrustBand => (rating < 0.4 ? 'low' : rating < 0.7 ? 'building' : 'trusted');

/** 0 to 100, for a bar width; out-of-range input is clamped. */
export const trustPercent = (rating: number): number => Math.round(Math.min(1, Math.max(0, rating)) * 100);

/** A rating as a percentage: 0.613 reads "61%". */
export const formatRating = (rating: number): string => `${trustPercent(rating)}%`;

const CAUSE_LABEL: Record<string, string> = {
  HOLD_MATURED_CLEAN: 'A held payment matured with no problems',
  STATEMENT_CONFIRMED: 'Confirmed by the M-Pesa statement',
  SECURITY_PENALTY: 'Penalty for a security event',
  OPERATOR_ADJUST: 'Adjusted by an operator',
};

/** Plain-language cause of a rating change; an unknown cause is still shown, never hidden. */
export const trustCauseLabel = (cause: string): string => CAUSE_LABEL[cause] ?? 'Other change';

/** A rating change in percentage points, always signed so a rise and a fall cannot be confused: "+2.5 pts", "-40 pts", "0 pts". */
export function signedDelta(delta: number): string {
  const points = Math.round(Math.abs(delta) * 1000) / 10;
  const text = Number.isInteger(points) ? String(points) : points.toFixed(1);
  return delta > 0 ? `+${text} pts` : delta < 0 ? `-${text} pts` : '0 pts';
}
