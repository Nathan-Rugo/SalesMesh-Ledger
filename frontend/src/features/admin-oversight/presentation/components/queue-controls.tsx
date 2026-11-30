'use client';

import { Button } from '@/shared/presentation/ui/button';
import { Card } from '@/shared/presentation/ui/card';
import { NO_FILTER, QUEUE_SORTS, reasonLabel, type QueueFilter, type QueueSort, type QueueStats } from '../../domain/entities/oversight';

const SELECT = 'min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-[15px] font-normal text-ink';

export interface QueueControlsProps {
  sort: QueueSort;
  onSort: (s: QueueSort) => void;
  filter: QueueFilter;
  onFilter: (f: QueueFilter) => void;
  /** Totals of the whole (unfiltered) list: they decide which options exist. */
  stats: QueueStats;
  shown: number;
  total: number;
}

/** Sort and filter for the frozen-commission list: a native select each, so every phone and keyboard works. */
export function QueueControls({ sort, onSort, filter, onFilter, stats, shown, total }: QueueControlsProps) {
  const filtered = filter.reason !== 'all' || filter.agent !== 'all';
  return (
    <Card className="flex flex-col gap-4 p-4 sm:p-5">
      <div role="group" aria-label="Sort and filter frozen commission" className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-muted">
          Sort by
          <select className={SELECT} value={sort} onChange={(e) => onSort(e.target.value as QueueSort)}>
            {QUEUE_SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-muted">
          Why frozen
          <select className={SELECT} value={filter.reason} onChange={(e) => onFilter({ ...filter, reason: e.target.value })}>
            <option value="all">All reasons ({stats.count})</option>
            {stats.byReason.map((r) => (
              <option key={r.reason} value={r.reason}>
                {reasonLabel(r.reason)} ({r.count})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-muted">
          Agent
          <select className={SELECT} value={filter.agent} onChange={(e) => onFilter({ ...filter, agent: e.target.value })}>
            <option value="all">All agents ({stats.byAgent.length})</option>
            {[...stats.byAgent]
              .sort((a, b) => a.key.localeCompare(b.key))
              .map((a) => (
                <option key={a.key} value={a.key}>
                  {a.key} ({a.count})
                </option>
              ))}
          </select>
        </label>
      </div>
      <p role="status" className="flex min-h-11 flex-wrap items-center gap-x-3 border-t border-line pt-3 text-sm text-ink-muted">
        <span>
          Showing {shown} of {total} frozen {total === 1 ? 'commission' : 'commissions'}
        </span>
        {filtered ? (
          <Button variant="secondary" className="px-3" onClick={() => onFilter(NO_FILTER)}>
            Clear filters
          </Button>
        ) : null}
      </p>
    </Card>
  );
}
