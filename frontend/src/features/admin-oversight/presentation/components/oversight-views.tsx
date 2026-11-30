'use client';

import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { errorMessage } from '@/core/domain/app-error';
import { OverviewPanel } from '@/features/admin-console/presentation/components/overview-panel';
import { useNow } from '@/features/agent-ledger/presentation/state/use-ledger';
import { buttonClasses, Button } from '@/shared/presentation/ui/button';
import { Icon } from '@/shared/presentation/ui/icon';
import { Receipt, ReceiptEmpty, ReceiptEyebrow, ReceiptRow, ReceiptRule } from '@/shared/presentation/ui/receipt';
import { filterFrozen, NO_FILTER, queueStats, sortFrozen, type OversightQueue, type QueueFilter, type QueueSort } from '../../domain/entities/oversight';
import { AdminEmptyState } from '../admin-empty-state';
import { RiskQueueEmptyState } from '../risk-queue-empty-state';
import { useQueue, type QueueState } from '../state/use-queue';
import { QueueControls } from './queue-controls';
import { QueueBreakdown, QueueKpis } from './queue-stats';
import { RiskQueueTable, UnresolvedPayouts } from './risk-queue-table';

function Skeleton() {
  return (
    <div role="status" aria-label="Loading the risk queue" className="flex flex-col gap-6">
      <div className="h-44 animate-pulse rounded-2xl bg-inset" />
      <div className="h-28 animate-pulse rounded-2xl bg-inset" />
    </div>
  );
}

/** Loading, error-with-retry and the stale banner around a queue snapshot (same states as the agent ledger). */
function QueueFrame({ queue, children }: { queue: QueueState; children: (q: OversightQueue, offline: boolean) => ReactNode }) {
  const { data, error, loaded, stale, refresh } = queue;
  if (!loaded) return <Skeleton />;
  if (!data) {
    if (error?.kind === 'unauthenticated') return <Skeleton />; // the role guard is already redirecting to sign-in
    return (
      <ReceiptEmpty eyebrow="Risk queue" icon="alert" title="The queue didn't load">
        <p>{error ? errorMessage(error) : 'Something went wrong. Try again.'}</p>
        <div>
          <Button variant="secondary" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      </ReceiptEmpty>
    );
  }
  return (
    <div className="sm-enter flex flex-col gap-6">
      {stale ? (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-escrow-hold-border bg-escrow-hold-bg p-3 text-sm font-medium text-escrow-hold-ink">
          <Icon name="offline" className="size-4 shrink-0" />
          Can&rsquo;t reach SalesMesh. Showing the last update; decisions wait until you&rsquo;re back online.
        </p>
      ) : null}
      {children(data, stale)}
    </div>
  );
}

const isEmpty = (q: OversightQueue) => q.totals.escrows === 0 && q.totals.payouts === 0;

/** /admin/queue: frozen commission with the model's reasons and the override actions, then unconfirmed payouts. */
export function RiskQueueView() {
  const queue = useQueue();
  const now = useNow(true, 60_000);
  const [sort, setSort] = useState<QueueSort>('urgency');
  const [filter, setFilter] = useState<QueueFilter>(NO_FILTER);
  return (
    <QueueFrame queue={queue}>
      {(q, offline) =>
        isEmpty(q) ? (
          <RiskQueueEmptyState />
        ) : (
          <>
            {q.totals.escrows > 0 ? (
              <FrozenList queue={q} sort={sort} onSort={setSort} filter={filter} onFilter={setFilter} now={now} offline={offline} onChanged={queue.refresh} />
            ) : null}
            {q.totals.payouts > 0 ? (
              <UnresolvedPayouts payouts={q.payouts} now={now} slaHours={q.slaHours.payout} total={q.totals.payouts} offline={offline} onChanged={queue.refresh} />
            ) : null}
          </>
        )
      }
    </QueueFrame>
  );
}

interface FrozenListProps {
  queue: OversightQueue;
  sort: QueueSort;
  onSort: (s: QueueSort) => void;
  filter: QueueFilter;
  onFilter: (f: QueueFilter) => void;
  now: number;
  offline: boolean;
  onChanged: () => Promise<void>;
}

/** The totals, the sort and filter controls, and the frozen cards in the chosen order. */
function FrozenList({ queue: q, sort, onSort, filter, onFilter, now, offline, onChanged }: FrozenListProps) {
  const stats = useMemo(() => queueStats(q.escrows), [q.escrows]);
  // A filter whose reason or agent has since been decided falls back to "all" instead of an empty list.
  const effective: QueueFilter = {
    reason: stats.byReason.some((r) => r.reason === filter.reason) ? filter.reason : 'all',
    agent: stats.byAgent.some((a) => a.key === filter.agent) ? filter.agent : 'all',
  };
  const items = useMemo(() => sortFrozen(filterFrozen(q.escrows, effective), sort), [q.escrows, effective.reason, effective.agent, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <QueueKpis stats={stats} total={q.totals.escrows} />
      <QueueControls sort={sort} onSort={onSort} filter={effective} onFilter={onFilter} stats={stats} shown={items.length} total={q.escrows.length} />
      <RiskQueueTable items={items} now={now} slaHours={q.slaHours.escrow} total={q.totals.escrows} offline={offline} onChanged={onChanged} />
    </>
  );
}

/** Value, average score and where the frozen commission comes from; the receipt above holds the counts. */
function Glance({ queue: q }: { queue: OversightQueue }) {
  const stats = useMemo(() => queueStats(q.escrows), [q.escrows]);
  if (stats.count === 0) return null;
  return (
    <section aria-labelledby="glance" className="flex min-w-0 flex-col gap-4">
      <h2 id="glance" className="sm-h2">
        At a glance
      </h2>
      <QueueKpis stats={stats} total={q.totals.escrows} className="lg:grid-cols-4 xl:grid-cols-2" />
      <QueueBreakdown stats={stats} />
    </section>
  );
}

/** /admin: what waits for a decision and what is overdue, linking to the queue. */
export function OversightSummary() {
  const queue = useQueue();
  return (
    <div className="sm-enter flex flex-col gap-8">
      <OverviewPanel />
      <QueueFrame queue={queue}>
        {(q) =>
          isEmpty(q) ? (
            <AdminEmptyState />
          ) : (
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
              <div className="sm-stage p-4 sm:p-8">
                <Receipt className="flex flex-col gap-4">
                  <ReceiptEyebrow>Waiting for a decision</ReceiptEyebrow>
                  <p className="sm-figure text-[3rem] leading-none font-semibold text-ink">{q.totals.escrows + q.totals.payouts}</p>
                  <ReceiptRule className="my-0" />
                  <dl>
                    <ReceiptRow label="Frozen commission">{q.totals.escrows}</ReceiptRow>
                    <ReceiptRow label={`Overdue (over ${q.slaHours.escrow} h)`}>
                      <span className={q.overdue.escrows ? 'font-semibold text-danger' : undefined}>{q.overdue.escrows}</span>
                    </ReceiptRow>
                    <ReceiptRow label="Unconfirmed payouts">{q.totals.payouts}</ReceiptRow>
                    <ReceiptRow label={`Overdue (over ${q.slaHours.payout} h)`}>
                      <span className={q.overdue.payouts ? 'font-semibold text-danger' : undefined}>{q.overdue.payouts}</span>
                    </ReceiptRow>
                  </dl>
                  <Link href="/admin/queue" className={buttonClasses('primary', true)}>
                    Open the risk queue
                  </Link>
                </Receipt>
              </div>
              <Glance queue={q} />
            </div>
          )
        }
      </QueueFrame>
      <nav aria-label="More on this system" className="flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-5 text-[15px] font-semibold">
        <Link href="/admin/decisions" className="text-link underline-offset-4 hover:underline">
          Decision log
        </Link>
        <Link href="/admin/system" className="text-link underline-offset-4 hover:underline">
          System and model
        </Link>
      </nav>
    </div>
  );
}
