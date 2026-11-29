import { cn } from '@/shared/presentation/ui/cn';
import { Money } from '@/shared/presentation/ui/money';
import { reasonLabel, type QueueStats } from '../../domain/entities/oversight';

/** One figure with its label: the same tile on the summary and above the queue. */
function Tile({ label, children, note }: { label: string; children: React.ReactNode; note?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
      <dt className="text-[13px] font-medium text-ink-muted">{label}</dt>
      <dd className="text-[1.6rem] leading-tight font-bold tracking-tight text-ink tabular-nums">{children}</dd>
      {note ? <p className="text-[13px] text-ink-muted">{note}</p> : null}
    </div>
  );
}

const score = (p: number | null) => (p === null ? 'n/a' : `${Math.round(p * 100)}%`);

/**
 * The totals of the commission waiting for a decision. `total` is the uncapped count from the gateway;
 * when the list was capped, the value and the average describe the items shown, and the note says so.
 */
export function QueueKpis({ stats, total, className }: { stats: QueueStats; total: number; className?: string }) {
  const capped = stats.count < total;
  return (
    <dl aria-label="Frozen commission at a glance" className={cn('grid grid-cols-2 gap-3 lg:grid-cols-4', className)}>
      <Tile label="Value frozen" note={capped ? `the ${stats.count} most urgent of ${total}` : undefined}>
        <Money cents={stats.valueCents} className="text-[1.6rem]" />
      </Tile>
      <Tile label="Awaiting a decision" note={stats.securityHolds ? `${stats.securityHolds} more under security hold` : undefined}>
        {stats.awaitingDecision}
      </Tile>
      <Tile label="Overdue">
        <span className={stats.overdue ? 'text-danger' : undefined}>{stats.overdue}</span>
      </Tile>
      <Tile label="Average risk score" note="Higher means riskier">
        {score(stats.avgRisk)}
      </Tile>
    </dl>
  );
}

/** Why commission was frozen, and which agents hold the most frozen value. */
export function QueueBreakdown({ stats }: { stats: QueueStats }) {
  const top = stats.byAgent.slice(0, 5);
  const most = Math.max(1, ...stats.byReason.map((r) => r.count));
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section aria-labelledby="by-reason" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
        <h3 id="by-reason" className="text-[15px] font-bold text-ink">
          Why commission was frozen
        </h3>
        <ul className="flex flex-col gap-2.5">
          {stats.byReason.map((r) => (
            <li key={r.reason} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-[15px]">
                <span className="text-ink">{reasonLabel(r.reason)}</span>
                <span className="font-mono font-semibold text-ink tabular-nums">{r.count}</span>
              </div>
              <div aria-hidden className="h-1.5 rounded-full bg-inset">
                <div className="h-full rounded-full bg-ink-muted" style={{ width: `${(r.count / most) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="by-agent" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
        <h3 id="by-agent" className="text-[15px] font-bold text-ink">
          Agents with the most frozen value
        </h3>
        <ol className="divide-y divide-line">
          {top.map((a) => (
            <li key={a.key} className="flex items-center justify-between gap-3 py-2 text-[15px]">
              <span className="min-w-0">
                <span className="font-mono font-semibold text-ink">{a.code ?? a.name}</span>
                {a.code ? <span className="ml-2 text-ink-muted">{a.name}</span> : null}
              </span>
              <span className="flex shrink-0 items-baseline gap-3">
                <span className="text-[13px] text-ink-muted">
                  {a.count} {a.count === 1 ? 'payment' : 'payments'}
                </span>
                <Money cents={a.cents} className="text-[15px]" />
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
