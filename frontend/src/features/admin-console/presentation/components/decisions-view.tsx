'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { errorMessage } from '@/core/domain/app-error';
import { useSession } from '@/features/auth/presentation/state/session-provider';
import { reasonLabel } from '@/features/admin-oversight/domain/entities/oversight';
import { fromGatewayEscrow, isEscrowStatus, type GatewayEscrowStatus } from '@/shared/domain/escrow-status';
import { formatNairobi, nairobiDay } from '@/shared/domain/format-time';
import { Button } from '@/shared/presentation/ui/button';
import { Icon } from '@/shared/presentation/ui/icon';
import { Money } from '@/shared/presentation/ui/money';
import { Card } from '@/shared/presentation/ui/card';
import { ReceiptEmpty } from '@/shared/presentation/ui/receipt';
import { StatusPill } from '@/shared/presentation/ui/status-pill';
import {
  DECISION_LABEL,
  DECISION_OUTCOMES,
  NO_DECISION_FILTER,
  hasFilter,
  isAgentCode,
  layerLabel,
  parseAgentCode,
  percent,
  score,
  type DecisionEntry,
  type DecisionFilter,
  type DecisionOutcome,
} from '../../domain/entities/admin-console';
import { downloadText } from '../download';
import { useDecisions, type DecisionsState } from '../state/use-decisions';

const FIELD = 'min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-[15px] font-normal text-ink';

// Literal class strings so Tailwind's scanner emits them.
const DECISION_TONE: Record<DecisionOutcome, string> = {
  CLEAR: 'border-escrow-clear-border bg-escrow-clear-bg text-escrow-clear-ink',
  QUARANTINE: 'border-escrow-quarantined-border bg-escrow-quarantined-bg text-escrow-quarantined-ink',
  REVIEW: 'border-escrow-hold-border bg-escrow-hold-bg text-escrow-hold-ink',
};
const NEUTRAL = 'border-line bg-inset text-ink-muted';

function Pill({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap ${tone}`}>{children}</span>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[13px] text-ink-muted">{label}</dt>
      <dd className="sm-figure truncate text-[14px] text-ink">{children}</dd>
    </div>
  );
}

/** The escrow today as the app's usual pill; an unknown status from a newer gateway is shown as text. */
function EscrowPill({ status }: { status: string }) {
  const known = ['HELD', 'CLAIMED', 'QUARANTINED', 'RELEASED', 'REMITTED'].includes(status);
  const lifecycle = known ? fromGatewayEscrow(status as GatewayEscrowStatus, { matured: false, securityHold: false }) : null;
  return lifecycle && isEscrowStatus(lifecycle) ? <StatusPill status={lifecycle} /> : <Pill tone={NEUTRAL}>{status}</Pill>;
}

function DecisionRow({ e }: { e: DecisionEntry }) {
  return (
    <li className="flex flex-col gap-2.5 px-4 py-4 transition-colors hover:bg-inset/60 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={DECISION_TONE[e.decision]}>{DECISION_LABEL[e.decision]}</Pill>
          {e.failSafe ? <Pill tone={NEUTRAL}>Fail-safe</Pill> : null}
          {e.rescore ? <Pill tone={NEUTRAL}>Re-score</Pill> : null}
          <span className="sm-figure text-[13px] text-ink-muted">{formatNairobi(e.evaluatedAt)}</span>
        </div>
        <Money cents={e.amountCents} className="text-[16px] font-semibold" />
      </div>
      <p className="text-[15px] text-ink">
        <span className="font-mono font-semibold">{e.agentCode ?? 'No code'}</span> <span className="text-ink-muted">{e.agentName}</span>
        <span className="text-ink-muted"> · </span>
        <span className="font-mono">{e.receipt}</span>
      </p>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl bg-inset px-4 py-3 sm:grid-cols-4">
        <Fact label="Decided by">{layerLabel(e)}</Fact>
        <Fact label="Isolation score">{score(e.isoScore)}</Fact>
        <Fact label="Fraud probability">{percent(e.xgbProb)}</Fact>
        <Fact label="Model">{e.modelVersion}</Fact>
      </dl>
      {e.reason ? <p className="text-[14px] break-words text-ink-muted">{e.reason}</p> : null}
      {e.failSafe && e.failSafeCause ? <p className="text-[13px] text-ink-muted">Fail-safe cause: {e.failSafeCause}</p> : null}
      {e.escrowStatus ? (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-muted">
          <span>Escrow now</span>
          <EscrowPill status={e.escrowStatus} />
          {e.quarantineReason ? <span>{reasonLabel(e.quarantineReason)}</span> : null}
          {e.holdHours !== null ? <span>Hold {Number(e.holdHours.toFixed(1))} h</span> : null}
        </div>
      ) : null}
    </li>
  );
}

const Loading = () => <div role="status" aria-label="Loading the decision log" className="h-44 animate-pulse rounded-2xl bg-inset" />;

/** One filter's log: loading, error with retry, empty, stale and "Load more". Mounted afresh for every filter. */
function DecisionList({ filter, log }: { filter: DecisionFilter; log: DecisionsState }) {
  const { rows, nextBefore, loaded, error, stale, loadingMore, moreError, loadMore, refresh } = log;
  if (!loaded || (error?.kind === 'unauthenticated' && rows.length === 0)) return <Loading />; // unauthenticated: the role guard is redirecting to sign-in
  if (rows.length === 0 && error) {
    return (
      <ReceiptEmpty eyebrow="Decision log" icon="alert" title="The decision log didn't load">
        <p>{errorMessage(error)}</p>
        <div>
          <Button variant="secondary" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      </ReceiptEmpty>
    );
  }
  if (rows.length === 0) {
    return hasFilter(filter) ? (
      <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-[15px] text-ink-muted">
        No decision matches these filters. Clear them or choose another.
      </p>
    ) : (
      <ReceiptEmpty eyebrow="Decision log" icon="radar" title="No decisions yet">
        <p>Every payment the risk model scores is logged here with its scores, the layer that decided and the reason.</p>
      </ReceiptEmpty>
    );
  }
  return (
    <div className="sm-enter flex flex-col gap-4">
      {stale ? (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-escrow-hold-border bg-escrow-hold-bg p-3 text-sm font-medium text-escrow-hold-ink">
          <Icon name="offline" className="size-4 shrink-0" />
          Can&rsquo;t reach SalesMesh. Showing the last update.
          <button type="button" className="ml-auto font-semibold underline" onClick={() => void refresh()}>
            Try again
          </button>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">
          Showing {rows.length} {rows.length === 1 ? 'decision' : 'decisions'}, newest first{nextBefore === null ? ': that is all of them.' : '.'}
        </p>
        <Button variant="ghost" onClick={() => void refresh()}>
          <Icon name="refresh" className="size-4" />
          Refresh
        </Button>
      </div>
      <Card className="overflow-hidden p-0">
        <ul aria-label="Decisions" className="divide-y divide-line">
          {rows.map((e) => (
            <DecisionRow key={e.id} e={e} />
          ))}
        </ul>
      </Card>
      {moreError ? (
        <p role="alert" className="text-sm text-danger">
          {errorMessage(moreError)}
        </p>
      ) : null}
      {nextBefore !== null ? (
        <div>
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
            Load more
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function KeyedList({ filter }: { filter: DecisionFilter }) {
  const log = useDecisions(filter);
  return <DecisionList filter={filter} log={log} />;
}

/** /admin/decisions: every model decision, newest first, filterable by outcome and agent, exportable as CSV. */
export function DecisionsView() {
  const { container } = useSession();
  const [filter, setFilter] = useState<DecisionFilter>(NO_DECISION_FILTER);
  const [agentText, setAgentText] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const agentInvalid = agentText.trim() !== '' && !isAgentCode(agentText);

  const applyAgent = (e: FormEvent) => {
    e.preventDefault();
    if (!agentInvalid) setFilter((f) => ({ ...f, agent: parseAgentCode(agentText) }));
  };
  const clear = () => {
    setFilter(NO_DECISION_FILTER);
    setAgentText('');
  };
  const exportCsv = async () => {
    setExporting(true);
    setExportError(null);
    const r = await container.exportDecisions.execute(filter);
    setExporting(false);
    if (!r.ok) return setExportError(errorMessage(r.error));
    downloadText(`decisions-${nairobiDay(new Date())}.csv`, r.value);
  };

  return (
    <div className="sm-enter flex flex-col gap-6">
      <Card className="p-4 sm:p-5">
        <div role="group" aria-label="Filter decisions" className="grid items-start gap-3 sm:grid-cols-[1fr_1fr] lg:grid-cols-[1fr_1.4fr_auto]">
          <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-muted">
            Decision
            <select className={FIELD} value={filter.decision} onChange={(e) => setFilter((f) => ({ ...f, decision: e.target.value as DecisionOutcome | 'all' }))}>
              <option value="all">All decisions</option>
              {DECISION_OUTCOMES.map((d) => (
                <option key={d} value={d}>
                  {DECISION_LABEL[d]}
                </option>
              ))}
            </select>
          </label>
          <form onSubmit={applyAgent} className="flex flex-col gap-1 text-[13px] font-semibold text-ink-muted">
            <label htmlFor="decision-agent">Agent code</label>
            <div className="flex gap-2">
              <input
                id="decision-agent"
                type="search"
                className={FIELD}
                value={agentText}
                placeholder="For example AG101"
                maxLength={12}
                aria-invalid={agentInvalid || undefined}
                onChange={(e) => setAgentText(e.target.value)}
              />
              <Button type="submit" variant="secondary" disabled={agentInvalid}>
                Filter
              </Button>
            </div>
            {agentInvalid ? <span className="font-normal text-danger">Use letters, digits and hyphens, up to 12 characters.</span> : null}
          </form>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-1 lg:self-end">
            {hasFilter(filter) ? (
              <Button variant="ghost" onClick={clear}>
                Clear filters
              </Button>
            ) : null}
            <Button variant="secondary" loading={exporting} onClick={() => void exportCsv()}>
              <Icon name="download" className="size-4" />
              Export CSV
            </Button>
          </div>
        </div>
      </Card>
      {exportError ? (
        <p role="alert" className="text-sm text-danger">
          {exportError}
        </p>
      ) : null}
      <KeyedList key={`${filter.decision}|${filter.agent ?? ''}`} filter={filter} />
    </div>
  );
}
