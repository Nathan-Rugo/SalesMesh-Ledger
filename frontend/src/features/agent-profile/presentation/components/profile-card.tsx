'use client';

import Link from 'next/link';
import { formatNairobi } from '@/shared/domain/format-time';
import { cn } from '@/shared/presentation/ui/cn';
import { Receipt, ReceiptEyebrow, ReceiptRow, ReceiptRule } from '@/shared/presentation/ui/receipt';
import { trustLabel, type AgentProfile, type AgentTrust } from '../../domain/entities/agent-profile';
import { useAgentProfile } from '../state/use-agent-profile';

/** A plain bar plus the words: Building or Trusted. Never colour alone, and no gamified chrome. */
export function TrustMeter({ rating, className }: { rating: number; className?: string }) {
  const pct = Math.round(rating * 100);
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold text-ink">{trustLabel(rating)}</span>
        <span className="sm-figure text-[15px] text-ink">{pct}%</span>
      </div>
      <div
        role="meter"
        aria-label="Trust rating"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={rating}
        aria-valuetext={`${trustLabel(rating)}, ${pct} percent`}
        className="h-2 overflow-hidden rounded-full bg-inset"
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Who the agent is: name, code, outlet and region, member since, trust. `statementLink` adds the way to the full statement. */
export function ProfileCard({ profile, trust, statementLink = false }: { profile: AgentProfile; trust: AgentTrust; statementLink?: boolean }) {
  return (
    <Receipt torn="none" className="rounded-2xl" aria-label="Your profile">
      <ReceiptEyebrow>Your profile</ReceiptEyebrow>
      <h2 className="mt-1 text-xl font-bold tracking-[-0.01em] text-ink">{profile.fullName}</h2>
      <dl className="mt-2">
        <ReceiptRow label="Agent code">{profile.agentCode ?? 'Not assigned yet'}</ReceiptRow>
        <ReceiptRow label="Outlet">
          {profile.outletCode} · {profile.region}
        </ReceiptRow>
        <ReceiptRow label="Member since">
          <time dateTime={new Date(profile.memberSince).toISOString()}>{formatNairobi(profile.memberSince, 'date')}</time>
        </ReceiptRow>
      </dl>
      <ReceiptRule />
      <TrustMeter rating={trust.rating} />
      <p className="mt-2 text-sm text-ink-muted">Your rating grows each time a held payment clears, and sets how long new payments are held.</p>
      {statementLink ? (
        <>
          <ReceiptRule />
          <Link href="/agent/statement" className="text-[15px] font-semibold text-link underline-offset-4 hover:underline">
            Full statement
          </Link>
        </>
      ) : null}
    </Receipt>
  );
}

/**
 * The card for the agent dashboard. It never blocks or breaks the ledger: nothing renders while it
 * loads, and nothing if the profile can't be fetched (the ledger below it works without it).
 */
export function DashboardProfileCard() {
  const { data } = useAgentProfile();
  // Rises in once when the profile first arrives; later refreshes keep this node mounted.
  return data ? (
    <div className="sm-enter-self">
      <ProfileCard profile={data.profile} trust={data.trust} statementLink />
    </div>
  ) : null;
}
