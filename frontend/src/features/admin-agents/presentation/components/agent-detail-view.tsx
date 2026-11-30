'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { errorMessage } from '@/core/domain/app-error';
import { formatNairobi } from '@/shared/domain/format-time';
import { fromGatewayEscrow, type GatewayEscrowStatus } from '@/shared/domain/escrow-status';
import { buttonClasses, Button } from '@/shared/presentation/ui/button';
import { Icon } from '@/shared/presentation/ui/icon';
import { Money } from '@/shared/presentation/ui/money';
import { Receipt, ReceiptEmpty, ReceiptEyebrow, ReceiptRow, ReceiptRule } from '@/shared/presentation/ui/receipt';
import { StatusPill } from '@/shared/presentation/ui/status-pill';
import { ESCROW_BUCKET_LABEL, ESCROW_BUCKETS, escrowTotals, type AgentDecisionRow, type AgentDetail, type DecisionOutcome } from '../../domain/entities/agent-detail';
import { signedDelta, trustCauseLabel, formatRating } from '../../domain/entities/trust';
import { useAgentDetail } from '../state/use-agent-detail';
import { Badge } from './tone-badge';
import { TrustMeter } from './trust-meter';

const BACK = '/admin/agents';

function BackLink() {
  return (
    <Link href={BACK} className="inline-flex min-h-11 items-center gap-1.5 self-start text-[15px] font-semibold text-link hover:underline">
      <span aria-hidden>&larr;</span> Back to agents
    </Link>
  );
}

const Loading = () => <div role="status" aria-label="Loading the agent" className="h-64 animate-pulse rounded-2xl bg-inset" />;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0">
      <Receipt className="sm:px-7 sm:py-6">
        <ReceiptEyebrow className="sm-label">{title}</ReceiptEyebrow>
        <ReceiptRule className="mt-3" />
        {children}
      </Receipt>
    </section>
  );
}

function Profile({ d }: { d: AgentDetail }) {
  return (
    <Section title="Profile">
      <h2 className="mb-2 text-[1.5rem] leading-tight font-semibold tracking-[-0.02em] text-ink">{d.name}</h2>
      <div className="mb-3 flex flex-wrap gap-2">
        {d.disabled ? <Badge tone="off">Disabled</Badge> : null}
        <Badge tone={d.activated ? 'ok' : 'wait'}>{d.activated ? 'Activated' : 'Not activated'}</Badge>
      </div>
      <dl>
        <ReceiptRow label="Agent code">{d.agentCode}</ReceiptRow>
        <ReceiptRow label="Phone">{d.msisdn}</ReceiptRow>
        <ReceiptRow label="Member since">{d.memberSince ? formatNairobi(d.memberSince, 'date') : 'n/a'}</ReceiptRow>
        <ReceiptRow label="Outlet">{d.outlet ? `${d.outlet.code} (${d.outlet.region})` : 'No outlet'}</ReceiptRow>
        {d.outlet ? (
          <ReceiptRow label="Outlet monthly baseline">
            <Money cents={d.outlet.monthlyBaselineCents} className="text-[15px]" />
          </ReceiptRow>
        ) : null}
      </dl>
    </Section>
  );
}

function Trust({ d }: { d: AgentDetail }) {
  const { rating, scoredTxnCount, history } = d.trust;
  return (
    <Section title="Trust">
      <dl>
        <ReceiptRow label="Rating">
          <TrustMeter rating={rating} />
        </ReceiptRow>
        <ReceiptRow label="Payments scored">{scoredTxnCount}</ReceiptRow>
      </dl>
      <h3 className="mt-4 mb-1 text-[13px] font-semibold text-ink-muted">Rating history, newest first</h3>
      {history.length === 0 ? (
        <p className="text-[15px] text-ink-muted">No rating changes yet. A new agent starts at 50% and earns trust as held payments mature with no problems.</p>
      ) : (
        <ul aria-label="Trust history" className="divide-y divide-line">
          {history.map((e, i) => (
            <li key={`${e.at}-${i}`} className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-ink">{trustCauseLabel(e.cause)}</p>
                {e.detail ? <p className="text-[13px] break-words text-ink-muted">{e.detail}</p> : null}
                <p className="text-[13px] text-ink-muted">{formatNairobi(e.at)}</p>
              </div>
              <p className="font-mono text-[15px] whitespace-nowrap text-ink tabular-nums">
                <span aria-label={`Change ${signedDelta(e.delta)}`} className="font-bold">
                  {signedDelta(e.delta)}
                </span>{' '}
                <span className="text-ink-muted">
                  ({formatRating(e.old)} to {formatRating(e.new)})
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Commission({ d }: { d: AgentDetail }) {
  const total = escrowTotals(d);
  return (
    <Section title="Commission">
      <dl>
        {ESCROW_BUCKETS.map((k) => (
          <ReceiptRow key={k} label={`${ESCROW_BUCKET_LABEL[k]} (${d.escrow[k].count})`}>
            <Money cents={d.escrow[k].cents} className="text-[15px]" />
          </ReceiptRow>
        ))}
      </dl>
      <ReceiptRule />
      <dl>
        <ReceiptRow label={`All commission (${total.count})`}>
          <Money cents={total.cents} className="text-[15px]" />
        </ReceiptRow>
      </dl>
    </Section>
  );
}

function Payouts({ d }: { d: AgentDetail }) {
  const p = d.payouts;
  return (
    <Section title="Payouts">
      <dl>
        <ReceiptRow label="Paid out in total">
          <Money cents={p.paidCents} className="text-[15px]" />
        </ReceiptRow>
        <ReceiptRow label="Last paid">{p.lastPaidAt ? formatNairobi(p.lastPaidAt) : 'Never'}</ReceiptRow>
        <ReceiptRow label="Waiting for an admin to resolve">{p.unresolved}</ReceiptRow>
      </dl>
    </Section>
  );
}

const DECISION_TONE: Record<DecisionOutcome, 'ok' | 'off' | 'wait'> = { CLEAR: 'ok', QUARANTINE: 'off', REVIEW: 'wait' };
const DECISION_LABEL: Record<DecisionOutcome, string> = { CLEAR: 'Cleared', QUARANTINE: 'Quarantined', REVIEW: 'Review' };
const ESCROW_STATUSES: readonly string[] = ['HELD', 'CLAIMED', 'QUARANTINED', 'RELEASED', 'REMITTED'];

function Scores({ r }: { r: AgentDecisionRow }) {
  if (r.isFailSafe) return <>The risk model was unavailable, so the payment was held as a precaution.</>;
  const parts = [r.isoScore === null ? null : `Anomaly ${r.isoScore.toFixed(2)}`, r.xgbProb === null ? null : `Fraud probability ${Math.round(r.xgbProb * 100)}%`].filter(Boolean);
  return <>{parts.length ? parts.join(' · ') : 'No score'}</>;
}

function DecisionItem({ r }: { r: AgentDecisionRow }) {
  return (
    <li className="flex flex-col gap-1.5 py-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Badge tone={DECISION_TONE[r.decision]}>{DECISION_LABEL[r.decision]}</Badge>
        {r.rescore ? <span className="text-[13px] font-semibold text-ink-muted">Re-check</span> : null}
        <span className="font-mono text-[15px] text-ink">{r.receipt}</span>
        <Money cents={r.amountCents} className="text-[15px]" />
        <span className="text-[13px] text-ink-muted">{formatNairobi(r.evaluatedAt)}</span>
        <span className="sm:ml-auto">
          {r.escrowStatus && ESCROW_STATUSES.includes(r.escrowStatus) ? (
            <StatusPill status={fromGatewayEscrow(r.escrowStatus as GatewayEscrowStatus, { matured: false, securityHold: false })} />
          ) : (
            <span className="text-[13px] text-ink-muted">No escrow</span>
          )}
        </span>
      </div>
      <p className="text-[13px] text-ink-muted">
        <Scores r={r} />
        {r.triggeredLayer !== null ? ` · Layer ${r.triggeredLayer}` : ''}
      </p>
      {r.reason ? <p className="text-[13px] break-words text-ink-muted">{r.reason}</p> : null}
    </li>
  );
}

function Decisions({ d }: { d: AgentDetail }) {
  return (
    <Section title="Recent decisions">
      {d.decisions.length === 0 ? (
        <p className="text-[15px] text-ink-muted">No payments have been checked for this agent yet.</p>
      ) : (
        <ul aria-label="Recent decisions" className="divide-y divide-line">
          {d.decisions.map((r) => (
            <DecisionItem key={r.verificationId} r={r} />
          ))}
        </ul>
      )}
    </Section>
  );
}

/** /admin/agents/[code]: one agent for the merchant admin (read-only): profile, trust, commission, payouts, recent decisions. */
export function AgentDetailView({ code }: { code: string }) {
  const { data, error, loaded, notFound, stale, refresh } = useAgentDetail(code);

  if (!loaded || error?.kind === 'unauthenticated') return <Loading />; // unauthenticated: the role guard is redirecting to sign-in
  if (notFound) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <ReceiptEmpty eyebrow="Agent" icon="users" title="No agent with this code">
          <p>Check the code and try again, or pick an agent from the directory.</p>
        </ReceiptEmpty>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <ReceiptEmpty eyebrow="Agent" icon="alert" title="The agent didn't load">
          <p>{error ? errorMessage(error) : 'Something went wrong. Try again.'}</p>
          <div>
            <Button variant="secondary" onClick={() => void refresh()}>
              Try again
            </Button>
          </div>
        </ReceiptEmpty>
      </div>
    );
  }
  return (
    <div className="sm-enter flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink />
        <button type="button" onClick={() => void refresh()} className={buttonClasses('secondary')}>
          <Icon name="refresh" /> Refresh
        </button>
      </div>
      {stale ? (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-escrow-hold-border bg-escrow-hold-bg p-3 text-sm font-medium text-escrow-hold-ink">
          <Icon name="offline" className="size-4 shrink-0" />
          Can&rsquo;t reach SalesMesh. Showing the last update.
        </p>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Profile d={data} />
        <Trust d={data} />
        <Commission d={data} />
        <Payouts d={data} />
      </div>
      <Decisions d={data} />
    </div>
  );
}
