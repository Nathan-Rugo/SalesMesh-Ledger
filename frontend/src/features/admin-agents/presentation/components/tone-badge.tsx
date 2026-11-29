// Literal class strings so Tailwind's scanner emits them.
export const TONES = {
  ok: 'border-escrow-clear-border bg-escrow-clear-bg text-escrow-clear-ink',
  wait: 'border-escrow-hold-border bg-escrow-hold-bg text-escrow-hold-ink',
  off: 'border-escrow-quarantined-border bg-escrow-quarantined-bg text-escrow-quarantined-ink',
};

export function Badge({ tone, children }: { tone: keyof typeof TONES; children: string }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}
