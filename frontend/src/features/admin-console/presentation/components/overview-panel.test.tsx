// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
// render-app first: its next/navigation mock must be registered before the pages load.
import { nav, renderApp } from '@/test/render-app';
import { fakeFetch, frozenEscrowView, json, queueBody, sessionBody } from '@/test/fake-gateway';
import { overviewBody } from '@/test/fixtures/admin-console';
import { OversightSummary } from '@/features/admin-oversight/presentation/components/oversight-views';

const REFRESH = '/api/v1/auth/refresh';
const QUEUE = '/api/v1/admin/frozen-payouts';
const OVERVIEW = '/api/v1/admin/overview';

function gateway(overview: () => Response, queue: unknown = queueBody({ escrows: [frozenEscrowView()] })) {
  return fakeFetch({ [REFRESH]: () => json(200, sessionBody({ role: 'MERCHANT_ADMIN' })), [QUEUE]: () => json(200, queue), [OVERVIEW]: overview });
}

beforeEach(() => {
  window.localStorage.clear();
  nav.replace.mockReset();
});

describe('/admin overview', () => {
  it('shows the KPIs above the waiting-for-a-decision receipt', async () => {
    renderApp(<OversightSummary />, gateway(() => json(200, overviewBody())).fetch);
    await screen.findByRole('list', { name: 'Decisions per day' });
    const tile = (label: string) => screen.getByText(label).nextSibling as HTMLElement;
    expect(tile('Agents')).toHaveTextContent('4');
    expect(screen.getByText('3 activated, 1 disabled')).toBeInTheDocument();
    expect(tile('Transactions today')).toHaveTextContent('3');
    expect(tile('Transactions today')).toHaveTextContent('KES 12.00');
    expect(tile('Transactions, 7 days')).toHaveTextContent('20');
    expect(tile('Transactions, 7 days')).toHaveTextContent('KES 200.50');
    expect(tile('Average risk (7 days)')).toHaveTextContent('0.41');
    expect(tile('Held in escrow')).toHaveTextContent('KES 3.00');
    expect(tile('Quarantined value')).toHaveTextContent('KES 6.50');
    expect(screen.getByText('3 commissions')).toBeInTheDocument();
    expect(screen.getByText(/Decisions by outcome, last 7 days/)).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument(); // clear decisions in the window
    // above the existing receipt
    const heading = screen.getByRole('heading', { name: 'Last 7 days' });
    const receipt = await screen.findByText('Waiting for a decision');
    expect(heading.compareDocumentPosition(receipt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the 7-day bar has one column per day, each described in words', async () => {
    renderApp(<OversightSummary />, gateway(() => json(200, overviewBody())).fetch);
    const days = within(await screen.findByRole('list', { name: 'Decisions per day' })).getAllByRole('listitem');
    expect(days).toHaveLength(7);
    expect(days[0]).toHaveAccessibleName('24 Nov 2026: 2 clear, 1 quarantine, 0 review');
    expect(days[6]).toHaveAccessibleName('30 Nov 2026: 2 clear, 1 quarantine, 0 review');
  });

  it('a quiet window: no scored events shows "n/a" and an empty bar, not NaN', async () => {
    const quiet = overviewBody({
      decisions: { window: { clear: 0, quarantine: 0, review: 0, fail_safe: 0 }, by_day: [{ date: '2026-11-30', clear: 0, quarantine: 0, review: 0 }] },
      risk: { avg_xgb_prob_window: null },
    });
    renderApp(<OversightSummary />, gateway(() => json(200, quiet)).fetch);
    await screen.findByRole('list', { name: 'Decisions per day' });
    expect(screen.getByText('Average risk (7 days)').nextSibling).toHaveTextContent('n/a');
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('links to the decision log and to the system page', async () => {
    renderApp(<OversightSummary />, gateway(() => json(200, overviewBody())).fetch);
    expect(await screen.findByRole('link', { name: 'Decision log' })).toHaveAttribute('href', '/admin/decisions');
    expect(screen.getByRole('link', { name: 'System and model' })).toHaveAttribute('href', '/admin/system');
    expect(screen.getByRole('link', { name: 'Open the risk queue' })).toHaveAttribute('href', '/admin/queue');
  });

  it('an overview that fails does not hide the receipt; retry loads it', async () => {
    let fail = true;
    renderApp(<OversightSummary />, gateway(() => (fail ? json(503, { error: 'temporarily_unavailable' }) : json(200, overviewBody()))).fetch);
    expect(await screen.findByText(/The 7-day overview didn.t load/)).toBeInTheDocument();
    expect(await screen.findByText('Waiting for a decision')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Reload overview' }));
    expect(await screen.findByRole('list', { name: 'Decisions per day' })).toBeInTheDocument();
  });

  it('a malformed overview is the same error, never a crash', async () => {
    renderApp(<OversightSummary />, gateway(() => json(200, { nope: true })).fetch);
    expect(await screen.findByText(/The 7-day overview didn.t load/)).toBeInTheDocument();
  });

  it('also shows above the empty state when nothing waits for a decision', async () => {
    renderApp(<OversightSummary />, gateway(() => json(200, overviewBody()), queueBody()).fetch);
    expect(await screen.findByText('No payouts need review')).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: 'Decisions per day' })).toBeInTheDocument();
  });
});
