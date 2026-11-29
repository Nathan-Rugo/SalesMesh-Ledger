import { formatRating, TRUST_BAND_LABEL, trustBand, trustPercent } from '../../domain/entities/trust';

// Literal class strings so Tailwind's scanner emits them.
const FILL = { low: 'bg-escrow-quarantined', building: 'bg-escrow-hold', trusted: 'bg-escrow-clear' } as const;

/** Rating 0 to 1 as a number, a small plain bar and one word (Low, Building, Trusted): never colour alone. */
export function TrustMeter({ rating, className = '' }: { rating: number; className?: string }) {
  const band = trustBand(rating);
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span
        role="meter"
        aria-label="Trust rating"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={rating}
        aria-valuetext={`${formatRating(rating)}, ${TRUST_BAND_LABEL[band].toLowerCase()}`}
        className="relative h-2 w-20 overflow-hidden rounded-full bg-inset"
      >
        <span className={`absolute inset-y-0 left-0 rounded-full ${FILL[band]}`} style={{ width: `${trustPercent(rating)}%` }} />
      </span>
      <span className="font-mono text-[15px] text-ink tabular-nums">{formatRating(rating)}</span>
      <span className="text-[13px] font-semibold text-ink-muted">{TRUST_BAND_LABEL[band]}</span>
    </span>
  );
}
