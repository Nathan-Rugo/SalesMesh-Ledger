'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { errorMessage } from '@/core/domain/app-error';
import { queueStats } from '@/features/admin-oversight/domain/entities/oversight';
import { AgentsEmptyState } from '@/features/admin-oversight/presentation/agents-empty-state';
import { Tile, TILE_MONEY } from '@/features/admin-oversight/presentation/components/queue-stats';
import { useQueue } from '@/features/admin-oversight/presentation/state/use-queue';
import { formatNairobi } from '@/shared/domain/format-time';
import { Button } from '@/shared/presentation/ui/button';
import { Card } from '@/shared/presentation/ui/card';
import { Money } from '@/shared/presentation/ui/money';
import { ReceiptEmpty } from '@/shared/presentation/ui/receipt';
import {
  AGENT_SORTS,
  directorySummary,
  filterAgents,
  sortAgents,
  type AgentSort,
  type AgentStatusFilter,
  type DirectoryAgent,
  type FrozenTotals,
} from '../../domain/entities/agent';
import { useAgents } from '../state/use-agents';
import { Badge } from './tone-badge';
import { TrustMeter } from './trust-meter';

const PAYOUT_LABEL: Record<string, string> = { ACTIVE: 'Active', PENDING_VERIFICATION: 'Verifying', COOLING_OFF: 'Cooling off' };

const FIELD = 'min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-[15px] font-normal text-ink';
const STATUS_FILTERS: readonly { key: AgentStatusFilter; label: string }[] = [
  { key: 'all', label: 'All agents' },
  { key: 'active', label: 'Active' },
  { key: 'pending', label: 'Not activated' },
  { key: 'disabled', label: 'Disabled' },
  { key: 'no-payout', label: 'No payout line yet' },
];

function AgentRow({ a, frozen }: { a: DirectoryAgent; frozen: FrozenTotals | undefined }) {
  return (
    <li className="flex flex-col gap-2 px-4 py-4 transition-colors hover:bg-inset/60 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-[15px] font-semibold text-ink">
          {a.agentCode ? (
            <Link href={`/admin/agents/${encodeURIComponent(a.agentCode)}`} className="rounded-sm hover:underline focus-visible:underline">
              <span className="font-mono">{a.agentCode}</span> <span className="font-normal text-ink-muted">{a.name}</span>
            </Link>
          ) : (
            <>
              <span className="font-mono">No code</span> <span className="font-normal text-ink-muted">{a.name}</span>
            </>
          )}
        </p>
        <p className="text-[14px] text-ink-muted">
          <span className="sm-figure">{a.msisdn}</span>
          {a.payout ? ` · Payout ${a.payout.msisdn} (${PAYOUT_LABEL[a.payout.status] ?? a.payout.status})` : ' · No payout number yet'}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-muted">
          {a.trustRating != null ? <TrustMeter rating={a.trustRating} /> : <span>No rating yet</span>}
          <span>{a.outlet ? `${a.outlet.code} (${a.outlet.region})` : 'No outlet'}</span>
          <span>{a.lastActivityAt ? `Last activity ${formatNairobi(a.lastActivityAt)}` : 'No activity yet'}</span>
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
        {frozen ? (
          <span className="mr-1 text-[13px] text-ink-muted">
            Frozen now <Money cents={frozen.cents} className="text-[15px]" /> ({frozen.count})
          </span>
        ) : null}
        {a.disabled ? <Badge tone="off">Disabled</Badge> : null}
        <Badge tone={a.activated ? 'ok' : 'wait'}>{a.activated ? 'Activated' : 'Not activated'}</Badge>
      </div>
    </li>
  );
}

const Loading = () => <div role="status" aria-label="Loading agents" className="h-44 animate-pulse rounded-2xl bg-inset" />;

function Summary({ agents, frozenCents }: { agents: readonly DirectoryAgent[]; frozenCents: number }) {
  const s = directorySummary(agents);
  const tiles: [string, number][] = [
    ['Agents', s.total],
    ['Active', s.active],
    ['Not activated', s.pending],
    ['No payout line yet', s.noPayoutLine],
  ];
  return (
    <dl aria-label="Agents at a glance" className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.4fr)]">
      {tiles.map(([label, value]) => (
        <Tile key={label} label={label}>
          {value}
        </Tile>
      ))}
      <Tile label="Commission frozen" className="col-span-2 md:col-span-4 lg:col-span-1">
        <Money cents={frozenCents} className={TILE_MONEY} />
      </Tile>
    </dl>
  );
}

/** /admin/agents: the merchant's sales agents (read-only), searchable and sortable, with each agent's frozen commission. */
export function AgentsView() {
  const { agents, error, loaded, refresh } = useAgents();
  const queue = useQueue();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<AgentStatusFilter>('all');
  const [sort, setSort] = useState<AgentSort>('status');
  // Frozen commission per agent code, from the queue the gateway already sends (that list is capped, so this is the most urgent 200).
  const frozen = useMemo(() => {
    const stats = queueStats(queue.data?.escrows ?? []);
    const byCode = new Map<string, FrozenTotals>();
    for (const a of stats.byAgent) if (a.code) byCode.set(a.code, { count: a.count, cents: a.cents });
    return { valueCents: stats.valueCents, byCode };
  }, [queue.data]);
  const frozenOf = (a: DirectoryAgent): FrozenTotals | undefined => (a.agentCode ? frozen.byCode.get(a.agentCode) : undefined);
  const shown = useMemo(() => (agents ? sortAgents(filterAgents(agents, { search, status }), sort, frozenOf) : []), [agents, search, status, sort, frozen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!loaded || error?.kind === 'unauthenticated') return <Loading />; // unauthenticated: the role guard is redirecting to sign-in
  if (!agents) {
    return (
      <ReceiptEmpty eyebrow="Agents" icon="alert" title="The agents didn't load">
        <p>{error ? errorMessage(error) : 'Something went wrong. Try again.'}</p>
        <div>
          <Button variant="secondary" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      </ReceiptEmpty>
    );
  }
  if (agents.length === 0) return <AgentsEmptyState />;
  return (
    <div className="sm-enter flex flex-col gap-6">
      <Summary agents={agents} frozenCents={frozen.valueCents} />
      <Card className="flex flex-col gap-4 p-4 sm:p-5">
        <div role="group" aria-label="Search and sort agents" className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-muted">
            Search
            <input type="search" className={FIELD} value={search} placeholder="Name, agent code or number" onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-muted">
            Show
            <select className={FIELD} value={status} onChange={(e) => setStatus(e.target.value as AgentStatusFilter)}>
              {STATUS_FILTERS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-muted">
            Sort by
            <select className={FIELD} value={sort} onChange={(e) => setSort(e.target.value as AgentSort)}>
              {AGENT_SORTS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p role="status" className="border-t border-line pt-3 text-sm text-ink-muted">
          Showing {shown.length} of {agents.length} {agents.length === 1 ? 'agent' : 'agents'}
        </p>
      </Card>
      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-[15px] text-ink-muted">
          No agent matches. Clear the search or choose another filter.
        </p>
      ) : (
        <Card className="overflow-hidden p-0">
          <ul aria-label="Sales agents" className="divide-y divide-line">
            {shown.map((a, i) => (
              <AgentRow key={a.agentCode ?? `n${i}`} a={a} frozen={frozenOf(a)} />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
