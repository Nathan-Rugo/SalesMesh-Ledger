'use client';

import type { ReactNode } from 'react';
import { errorMessage } from '@/core/domain/app-error';
import { featureCopy } from '@/features/admin-oversight/domain/entities/oversight';
import { formatNairobi } from '@/shared/domain/format-time';
import { Button } from '@/shared/presentation/ui/button';
import { Receipt, ReceiptEmpty, ReceiptEyebrow, ReceiptRow, ReceiptRule } from '@/shared/presentation/ui/receipt';
import { THRESHOLD_COPY, shortSha, type LedgerHealth, type LedgerStatus, type ModelCard, type SystemInfo } from '../../domain/entities/system-info';
import { useSystemInfo } from '../state/use-system-info';

// Literal class strings so Tailwind's scanner emits them.
const TONES = {
  ok: 'border-escrow-clear-border bg-escrow-clear-bg text-escrow-clear-ink',
  warn: 'border-escrow-quarantined-border bg-escrow-quarantined-bg text-escrow-quarantined-ink',
  off: 'border-line-strong bg-inset text-ink-muted',
};
const HEALTH: Record<LedgerHealth, { tone: keyof typeof TONES; label: string }> = {
  ok: { tone: 'ok', label: 'Healthy' },
  degraded: { tone: 'warn', label: 'Degraded' },
  disabled: { tone: 'off', label: 'Ledger off' },
};

function Pill({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}

const onOff = (v: boolean) => <Pill tone={v ? 'ok' : 'off'}>{v ? 'On' : 'Off'}</Pill>;
const num = (n: number) => n.toLocaleString('en-KE');

function Section({ id, title, children, className }: { id: string; title: string; children: ReactNode; className?: string }) {
  return (
    <Receipt role="region" aria-labelledby={id} className={`min-w-0 sm:px-7 sm:py-6 ${className ?? ''}`}>
      <ReceiptEyebrow>
        <span id={id} className="sm-h2">
          {title}
        </span>
      </ReceiptEyebrow>
      <ReceiptRule className="mt-3" />
      {children}
    </Receipt>
  );
}

function Environment({ s }: { s: SystemInfo }) {
  const e = s.environment;
  return (
    <Section id="sys-env" title="Environment">
      <dl>
        <ReceiptRow label="Daraja (M-Pesa)">
          <Pill tone={e.daraja === 'production' ? 'warn' : 'ok'}>{e.daraja === 'production' ? 'Production' : 'Sandbox'}</Pill>
        </ReceiptRow>
        <ReceiptRow label="Collect payments (STK push)">{onOff(e.stkEnabled)}</ReceiptRow>
        <ReceiptRow label="Agent payouts">{onOff(e.payoutsEnabled)}</ReceiptRow>
        <ReceiptRow label="Ledger (Hyperledger Fabric testnet)">{onOff(e.fabricEnabled)}</ReceiptRow>
        <ReceiptRow label="Cloud region">{e.region ?? 'Not set'}</ReceiptRow>
        <ReceiptRow label="Gateway version">{s.build.gatewayVersion}</ReceiptRow>
        <ReceiptRow label="Node.js">{s.build.node}</ReceiptRow>
        <ReceiptRow label="Reading taken">{formatNairobi(s.generatedAt)}</ReceiptRow>
      </dl>
    </Section>
  );
}

function ModelSection({ m }: { m: ModelCard | null }) {
  if (!m) {
    return (
      <Section id="sys-model" title="Model card" className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <p role="status" className="text-[15px] font-semibold text-ink">
          Model service not reachable
        </p>
        <p className="mt-1 text-[15px] text-ink-muted">A payment is never cleared without the model: while it is away, new payments are held for review (fail-safe).</p>
      </Section>
    );
  }
  return (
    <Section id="sys-model" title="Model card" className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
      <dl>
        <ReceiptRow label="Version">{m.version}</ReceiptRow>
        <ReceiptRow label="Status">
          <Pill tone={m.loaded ? 'ok' : 'warn'}>{m.loaded ? 'Loaded' : 'Not loaded'}</Pill>
        </ReceiptRow>
        <ReceiptRow label="SHA-256 (short)">
          <span title={m.sha256}>{shortSha(m.sha256)}</span>
        </ReceiptRow>
        <ReceiptRow label="Trained">{formatNairobi(m.trainedAt)}</ReceiptRow>
        <ReceiptRow label="Training rows">{m.datasetRows === null ? 'Not recorded' : num(m.datasetRows)}</ReceiptRow>
      </dl>
      <p className="mt-2 text-[13px] text-ink-muted">
        Full SHA-256 (select to copy; this digest is recorded on the ledger with each committed escrow):
        <code aria-label="Full SHA-256" className="mt-1 block rounded-lg bg-inset px-2 py-1.5 font-mono text-[13px] break-all text-ink select-all">
          {m.sha256}
        </code>
      </p>

      <h3 className="mt-5 text-[15px] font-semibold text-ink">How a payment is judged</h3>
      <dl aria-label="Decision thresholds" className="mt-1 divide-y divide-line">
        {THRESHOLD_COPY.map((t) => (
          <div key={t.key} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <dt className="text-[15px] font-medium text-ink">{t.label}</dt>
              <dd className="text-[14px] text-ink-muted">{t.meaning}</dd>
            </div>
            <dd className="font-mono text-[15px] text-ink tabular-nums">{m.thresholds[t.key].toFixed(2)}</dd>
          </div>
        ))}
      </dl>

      <h3 className="mt-5 text-[15px] font-semibold text-ink">What the model looks at</h3>
      <ul aria-label="Model features" className="mt-1 divide-y divide-line">
        {m.featureColumns.map((f) => (
          <li key={f} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
            <span className="text-[15px] text-ink">{featureCopy(f).label}</span>
            <span className="font-mono text-[13px] text-ink-muted">{f}</span>
          </li>
        ))}
      </ul>

      <h3 className="mt-5 text-[15px] font-semibold text-ink">Libraries</h3>
      <dl aria-label="Library versions" className="mt-1">
        {Object.entries(m.libraryVersions).map(([name, v]) => (
          <ReceiptRow key={name} label={name}>
            {v}
          </ReceiptRow>
        ))}
        {Object.keys(m.libraryVersions).length === 0 ? <p className="text-[14px] text-ink-muted">Not recorded.</p> : null}
      </dl>
    </Section>
  );
}

function LedgerSection({ l }: { l: LedgerStatus }) {
  const h = HEALTH[l.status];
  return (
    <Section id="sys-ledger" title="Ledger">
      <dl>
        <ReceiptRow label="Status">
          <Pill tone={h.tone}>{h.label}</Pill>
        </ReceiptRow>
        <ReceiptRow label="Channel">{l.channel}</ReceiptRow>
        <ReceiptRow label="Waiting to be written (outbox)">{num(l.outbox.pending)}</ReceiptRow>
        <ReceiptRow label="Failed, needs attention">{num(l.outbox.failed)}</ReceiptRow>
        {l.outbox.oldestPendingAt !== null ? <ReceiptRow label="Oldest waiting since">{formatNairobi(l.outbox.oldestPendingAt)}</ReceiptRow> : null}
        <ReceiptRow label="Last block">{l.lastCommitted ? `#${num(l.lastCommitted.blockNumber)}` : 'None yet'}</ReceiptRow>
        <ReceiptRow label="Last block written">{l.lastCommitted ? formatNairobi(l.lastCommitted.at) : 'None yet'}</ReceiptRow>
        <ReceiptRow label="Escrows committed">{num(l.committedEscrows)}</ReceiptRow>
      </dl>
      {l.lastCommitted ? (
        <p className="mt-2 text-[13px] text-ink-muted">
          Last transaction id:
          <code className="mt-1 block rounded-lg bg-inset px-2 py-1.5 font-mono text-[13px] break-all text-ink select-all">{l.lastCommitted.txId}</code>
        </p>
      ) : null}
    </Section>
  );
}

const Loading = () => <div role="status" aria-label="Loading system information" className="h-44 animate-pulse rounded-2xl bg-inset" />;

/** /admin/system: environment, model card and ledger health (read-only; refreshes every minute). */
export function SystemView() {
  const { data, error, loaded, stale, refresh } = useSystemInfo();
  if (!loaded || error?.kind === 'unauthenticated') return <Loading />; // unauthenticated: the role guard is redirecting to sign-in
  if (!data) {
    return (
      <ReceiptEmpty eyebrow="System" icon="alert" title="The system information didn't load">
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
    <div className="flex flex-col gap-6">
      {stale ? (
        <p role="status" className="rounded-xl border border-escrow-hold-border bg-escrow-hold-bg px-4 py-2 text-[14px] text-escrow-hold-ink">
          Can&apos;t reach the gateway. Showing the reading from {formatNairobi(data.generatedAt)}.
        </p>
      ) : null}
      {/* Desktop: environment and ledger stacked left, the model card spanning both on the right; DOM order unchanged. */}
      <div className="sm-enter grid items-start gap-6 lg:grid-cols-2">
        <Environment s={data} />
        <ModelSection m={data.model} />
        <LedgerSection l={data.ledger} />
      </div>
    </div>
  );
}
