'use client';

import { errorMessage } from '@/core/domain/app-error';
import { Tile, TILE_MONEY } from '@/features/admin-oversight/presentation/components/queue-stats';
import { formatNairobi } from '@/shared/domain/format-time';
import { Button } from '@/shared/presentation/ui/button';
import { Card } from '@/shared/presentation/ui/card';
import { Icon } from '@/shared/presentation/ui/icon';
import { Money } from '@/shared/presentation/ui/money';
import { busiestDay, percent, type DayDecisions, type Overview } from '../../domain/entities/admin-console';
import { useOverview } from '../state/use-overview';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Literal class strings so Tailwind's scanner emits them.
const SEGMENTS = [
  { key: 'clear', label: 'Clear', bar: 'bg-escrow-clear' },
  { key: 'quarantine', label: 'Quarantine', bar: 'bg-escrow-quarantined' },
  { key: 'review', label: 'Review', bar: 'bg-escrow-hold' },
] as const;

/** Seven plain-div columns, oldest first: each is that day's decisions stacked clear / quarantine / review. */
function DayBars({ byDay }: { byDay: readonly DayDecisions[] }) {
  const tallest = busiestDay(byDay);
  return (
    <div>
      <div className="relative">
        {/* Quarter gridlines behind the bars; decorative, kept outside the list. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={i === 4 ? 'border-t border-line-strong' : 'border-t border-dashed border-line'} />
          ))}
        </div>
        <ul aria-label="Decisions per day" className="relative flex h-48 items-end gap-2 sm:gap-4">
          {byDay.map((d) => {
            const total = d.clear + d.quarantine + d.review;
            const day = formatNairobi(`${d.date}T12:00:00+03:00`, 'date');
            return (
              <li
                key={d.date}
                className="flex h-full flex-1 flex-col justify-end"
                aria-label={`${day}: ${d.clear} clear, ${d.quarantine} quarantine, ${d.review} review`}
                title={`${day}: ${total} decisions`}
              >
                <div className="mx-auto flex w-full max-w-14 flex-col-reverse gap-px overflow-hidden rounded-t-lg" style={{ height: `${(total / tallest) * 100}%` }}>
                  {SEGMENTS.map((s) => (d[s.key] > 0 ? <div key={s.key} className={s.bar} style={{ flexGrow: d[s.key], flexBasis: 0 }} /> : null))}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <ol aria-hidden className="mt-2 flex gap-2 sm:gap-4">
        {byDay.map((d) => (
          <li key={d.date} className="sm-figure flex-1 text-center text-[13px] text-ink-muted">
            {Number(d.date.slice(8))}
          </li>
        ))}
      </ol>
      <ul aria-label="Colour key" className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-muted">
        {SEGMENTS.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span aria-hidden className={`size-2.5 rounded-sm ${s.bar}`} />
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Figures({ o }: { o: Overview }) {
  const w = o.decisions.window;
  return (
    <div className="flex flex-col gap-3">
      <dl aria-label="Last 7 days at a glance" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Tile label="Agents" note={`${o.agents.activated} activated, ${o.agents.disabled} disabled`}>
          {o.agents.total}
        </Tile>
        <Tile label="Transactions today">
          {o.transactions.today.count}
          <span className="mt-2 block text-[14px] font-normal text-ink-muted">
            <Money cents={o.transactions.today.cents} className="text-[14px]" />
          </span>
        </Tile>
        <Tile label="Transactions, 7 days">
          {o.transactions.window.count}
          <span className="mt-2 block text-[14px] font-normal text-ink-muted">
            <Money cents={o.transactions.window.cents} className="text-[14px]" />
          </span>
        </Tile>
        <Tile label="Average risk (7 days)" note="Higher means riskier">
          {percent(o.avgRisk)}
        </Tile>
        <Tile label="Held in escrow" note={plural(o.escrow.held.count, 'commission', 'commissions')}>
          <Money cents={o.escrow.held.cents} className={TILE_MONEY} />
        </Tile>
        <Tile label="Quarantined value" note={plural(o.escrow.quarantined.count, 'commission', 'commissions')}>
          <Money cents={o.escrow.quarantined.cents} className={TILE_MONEY} />
        </Tile>
      </dl>
      <Card className="p-5 sm:p-6">
        <section aria-labelledby="decisions-7d" className="flex flex-col gap-4">
          <h3 id="decisions-7d" className="text-[15px] font-semibold text-ink">
            Decisions by outcome, last {o.windowDays} days
          </h3>
          <p className="text-[15px] text-ink-muted">
            <span className="font-semibold">{w.clear}</span> clear · <span className="font-semibold">{w.quarantine}</span> quarantined ·{' '}
            <span className="font-semibold">{w.review}</span> for review
            {w.failSafe > 0 ? <span className="text-ink-muted"> ({w.failSafe} by fail-safe, counted above)</span> : null}
          </p>
          <DayBars byDay={o.decisions.byDay} />
        </section>
      </Card>
    </div>
  );
}

/** The 7-day figures above the oversight receipt: loading, error with retry, and the last figures marked stale. */
export function OverviewPanel() {
  const { data, error, loaded, stale, refresh } = useOverview();
  return (
    <section aria-labelledby="overview-h" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="overview-h" className="sm-h2">
          Last 7 days
        </h2>
        {data ? <span className="sm-figure text-[13px] text-ink-muted">Updated {formatNairobi(data.generatedAt, 'time')}</span> : null}
      </div>
      {!loaded || (!data && error?.kind === 'unauthenticated') ? (
        <div role="status" aria-label="Loading the overview" className="h-40 animate-pulse rounded-2xl bg-inset" />
      ) : !data ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-line-strong p-4 text-[15px] text-ink-muted">
          <span>The 7-day overview didn&rsquo;t load. {error ? errorMessage(error) : ''}</span>
          <Button variant="secondary" onClick={() => void refresh()}>
            Reload overview
          </Button>
        </div>
      ) : (
        <>
          {stale ? (
            <p role="status" className="flex items-center gap-2 rounded-xl border border-escrow-hold-border bg-escrow-hold-bg p-3 text-sm font-medium text-escrow-hold-ink">
              <Icon name="offline" className="size-4 shrink-0" />
              Can&rsquo;t reach SalesMesh. Showing the last overview.
            </p>
          ) : null}
          <Figures o={data} />
        </>
      )}
    </section>
  );
}
