'use client';

import { useState } from 'react';
import { errorMessage } from '@/core/domain/app-error';
import { formatNairobi, nairobiDay } from '@/shared/domain/format-time';
import { fromGatewayEscrow } from '@/shared/domain/escrow-status';
import { Button } from '@/shared/presentation/ui/button';
import { Card } from '@/shared/presentation/ui/card';
import { Icon } from '@/shared/presentation/ui/icon';
import { Money } from '@/shared/presentation/ui/money';
import { Receipt, ReceiptEmpty } from '@/shared/presentation/ui/receipt';
import { StatusPill } from '@/shared/presentation/ui/status-pill';
import { useSession } from '@/features/auth/presentation/state/session-provider';
import { agentReasonText, type AgentSummary, type StatementLine } from '../../domain/entities/agent-profile';
import { useAgentProfile } from '../state/use-agent-profile';
import { ProfileCard } from './profile-card';

const TILES: ReadonlyArray<{ key: keyof AgentSummary; label: string }> = [
  { key: 'earnedTotalCents', label: 'Earned in total' },
  { key: 'heldCents', label: 'In escrow' },
  { key: 'quarantinedCents', label: 'Quarantined' },
  { key: 'releasedCents', label: 'Released' },
  { key: 'paidTotalCents', label: 'Paid to M-Pesa' },
];

function SummaryTiles({ summary }: { summary: AgentSummary }) {
  return (
    <dl aria-label="Commission summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {/* The lifetime total leads as one wide tile; the four parts sit 2 x 2 on a phone and in one row from sm. */}
      {TILES.map((t, i) => (
        <Card key={t.key} className={i === 0 ? 'col-span-2 flex flex-col gap-2 p-5 sm:col-span-4 sm:p-6' : 'flex flex-col gap-2 p-4 sm:p-5'}>
          <dt className="sm-label">{t.label}</dt>
          <dd>
            <Money cents={summary[t.key]} className={i === 0 ? 'text-3xl leading-none tracking-tight sm:text-[2.5rem]' : 'text-lg'} />
          </dd>
        </Card>
      ))}
    </dl>
  );
}

function Line({ line, now }: { line: StatementLine; now: number }) {
  const status = fromGatewayEscrow(line.status, { matured: line.status === 'HELD' && line.releaseDueAt <= now, securityHold: line.quarantineReason === 'security_hold' });
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-col items-start gap-1">
        <Money cents={line.amountCents} className="text-lg" />
        <p className="sm-figure text-[13px] text-ink-muted">{line.receipt}</p>
        <time dateTime={new Date(line.at).toISOString()} className="text-sm text-ink-muted">
          {formatNairobi(line.at)}
        </time>
      </div>
      <div className="flex max-w-xs flex-col items-end gap-1.5 text-right">
        <StatusPill status={status} />
        {line.status === 'HELD' ? (
          <p className="text-sm text-ink-muted">
            Ready to claim from <time dateTime={new Date(line.releaseDueAt).toISOString()}>{formatNairobi(line.releaseDueAt)}</time>
          </p>
        ) : null}
        {line.status === 'QUARANTINED' ? <p className="text-sm text-ink-muted">{agentReasonText(line.quarantineReason)}</p> : null}
        {line.status === 'CLAIMED' ? <p className="text-sm text-ink-muted">In your payout</p> : null}
      </div>
    </li>
  );
}

/** Saves CSV text as a file through a temporary link (no navigation, so the Bearer token never leaves the HttpClient). */
function saveCsv(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `statement-${nairobiDay(Date.now())}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** /agent/statement: profile, the five totals, the latest payments with their status, and a CSV export. */
export function StatementView() {
  const { container } = useSession();
  const { data, error, loaded, stale, refresh } = useAgentProfile();
  const [now] = useState(() => Date.now());
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  if (!loaded || (!data && error?.kind === 'unauthenticated')) {
    return (
      <div role="status" aria-label="Loading your statement" className="flex flex-col gap-6">
        <div className="h-44 animate-pulse rounded-2xl bg-inset" />
        <div className="h-28 animate-pulse rounded-2xl bg-inset" />
      </div>
    );
  }
  if (!data) {
    return (
      <ReceiptEmpty eyebrow="Statement" icon="alert" title="Your statement didn't load">
        <p>{error ? errorMessage(error) : 'Something went wrong. Try again.'}</p>
        <div>
          <Button variant="secondary" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      </ReceiptEmpty>
    );
  }

  const exportCsv = async () => {
    setExporting(true);
    setExportError(null);
    const r = await container.exportStatement.execute();
    setExporting(false);
    if (r.ok) saveCsv(r.value);
    else setExportError(errorMessage(r.error));
  };

  return (
    // sm-enter: mounts once with the first data; refreshes re-render in place, so nothing replays.
    <div className="sm-enter flex flex-col gap-6">
      {stale ? (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-escrow-hold-border bg-escrow-hold-bg p-3 text-sm font-medium text-escrow-hold-ink">
          <Icon name="offline" className="size-4 shrink-0" />
          Can&rsquo;t reach SalesMesh. Showing your last update; it refreshes when you&rsquo;re back online.
        </p>
      ) : null}
      <ProfileCard profile={data.profile} trust={data.trust} />
      <SummaryTiles summary={data.summary} />
      <section aria-labelledby="statement-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="statement-heading" className="sm-h2">
            Latest payments
          </h2>
          <Button variant="secondary" loading={exporting} disabled={stale} onClick={() => void exportCsv()}>
            <Icon name="download" className="size-4" />
            Export CSV
          </Button>
        </div>
        {exportError ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {exportError}
          </p>
        ) : null}
        {data.statement.length === 0 ? (
          <ReceiptEmpty eyebrow="Statement" icon="ledger" title="No commission yet">
            <p>Each payment to your agent code shows up here with its status, from the moment it arrives until it is paid out.</p>
          </ReceiptEmpty>
        ) : (
          <Receipt torn="none" className="rounded-2xl">
            <ol aria-label="Statement" className="flex flex-col divide-y divide-dashed divide-line-strong">
              {data.statement.map((l) => (
                <Line key={l.receipt} line={l} now={now} />
              ))}
            </ol>
          </Receipt>
        )}
      </section>
    </div>
  );
}
