'use client';

import { formatNairobi } from '@/shared/domain/format-time';
import { Receipt, ReceiptEyebrow } from '@/shared/presentation/ui/receipt';
import { causeText, signedDelta, type AgentTrust } from '../../domain/entities/agent-profile';
import { useAgentProfile } from '../state/use-agent-profile';
import { TrustMeter } from './profile-card';

/** The rating and why it moved, newest first: plain causes, signed deltas, Nairobi time. */
export function TrustHistory({ trust }: { trust: AgentTrust }) {
  return (
    <Receipt className="mt-6 max-w-xl" aria-label="Your trust rating">
      <ReceiptEyebrow>Your trust rating</ReceiptEyebrow>
      <TrustMeter rating={trust.rating} className="mt-3" />
      <h2 className="mt-5 text-[15px] font-semibold text-ink">What changed it</h2>
      {trust.history.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">Nothing yet. Your rating moves as your held payments clear.</p>
      ) : (
        <ol aria-label="Trust history" className="mt-2 flex flex-col divide-y divide-dashed divide-line-strong">
          {trust.history.map((e) => (
            <li key={`${e.at}-${e.cause}-${e.newRating}`} className="flex items-start justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
              <div className="flex flex-col gap-0.5">
                <p className="text-[15px] text-ink">{causeText(e.cause)}</p>
                <time dateTime={new Date(e.at).toISOString()} className="text-sm text-ink-muted">
                  {formatNairobi(e.at)}
                </time>
              </div>
              <p className="shrink-0 text-right font-mono text-[15px] text-ink tabular-nums">
                {signedDelta(e.delta)}
                <span className="block text-sm text-ink-muted">now {Math.round(e.newRating * 100)}%</span>
              </p>
            </li>
          ))}
        </ol>
      )}
    </Receipt>
  );
}

/** For the agent's account page. Silent when the profile can't be fetched: the account slip works without it. */
export function AccountTrustHistory() {
  const { data } = useAgentProfile();
  return data ? <TrustHistory trust={data.trust} /> : null;
}
