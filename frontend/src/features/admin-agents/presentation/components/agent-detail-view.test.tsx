// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
// render-app first: its next/navigation mock must be registered before the components load.
import { nav, renderApp } from '@/test/render-app';
import { fakeFetch, json, sessionBody } from '@/test/fake-gateway';
import { agentDetailBody, decisionView, trustEventView } from '@/test/fixtures/admin-agents';
import { formatNairobi } from '@/shared/domain/format-time';
import { AgentDetailView } from './agent-detail-view';

const REFRESH = '/api/v1/auth/refresh';
const GET = '/api/v1/admin/agents/AG101';
const gateway = (reply: () => Response, path = GET) => fakeFetch({ [REFRESH]: () => json(200, sessionBody({ role: 'MERCHANT_ADMIN' })), [path]: reply });

beforeEach(() => {
  window.localStorage.clear();
  nav.replace.mockReset();
});

describe('agent detail', () => {
  it('shows the profile: name, code, masked phone, member since, outlet with region and baseline', async () => {
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, agentDetailBody())).fetch);
    const profile = within(await screen.findByRole('region', { name: 'Profile' }));
    expect(profile.getByText('Wanjiku Mwangi')).toBeInTheDocument();
    expect(profile.getByText('AG101')).toBeInTheDocument();
    expect(profile.getByText('2547******78')).toBeInTheDocument();
    expect(profile.getByText('1 Oct 2026')).toBeInTheDocument();
    expect(profile.getByText('OUT-NBI-01 (Nairobi)')).toBeInTheDocument();
    expect(profile.getByText('KES 150,000.00')).toBeInTheDocument();
    expect(profile.getByText('Activated')).toBeInTheDocument();
  });

  it('trust: rating with a bar and a word, and a history with plain causes and signed deltas in Nairobi time', async () => {
    const body = agentDetailBody({
      trust: {
        rating: 0.1,
        scored_txn_count: 3,
        history: [trustEventView(), trustEventView({ at: '2026-11-29T20:00:00.000Z', cause: 'HOLD_MATURED_CLEAN', old: 0.5, new: 0.525, delta: 0.025, detail: null })],
      },
    });
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, body)).fetch);
    const trust = within(await screen.findByRole('region', { name: 'Trust' }));
    const meter = trust.getByRole('meter', { name: 'Trust rating' });
    expect(meter).toHaveAttribute('aria-valuenow', '0.1');
    expect(meter).toHaveAttribute('aria-valuetext', '10%, low');
    expect(trust.getByText('Low')).toBeInTheDocument();
    const rows = within(trust.getByRole('list', { name: 'Trust history' })).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Adjusted by an operator')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('-40 pts')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('demo: low-trust scenario')).toBeInTheDocument();
    expect(within(rows[0]!).getByText(formatNairobi('2026-11-29T21:00:00.000Z'))).toBeInTheDocument();
    expect(within(rows[1]!).getByText('A held payment matured with no problems')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('+2.5 pts')).toBeInTheDocument();
    // 20:00 UTC on 29 Nov is 23:00 on 29 Nov in Nairobi; the earlier event 21:00 UTC is already 30 Nov there.
    expect(within(rows[1]!).getByText('29 Nov 2026, 23:00')).toBeInTheDocument();
  });

  it('a new agent at 0.50 reads Building; no history says so', async () => {
    const body = agentDetailBody({ trust: { rating: 0.5, scored_txn_count: 0, history: [] } });
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, body)).fetch);
    const trust = within(await screen.findByRole('region', { name: 'Trust' }));
    expect(trust.getByText('Building')).toBeInTheDocument();
    expect(trust.getByText(/No rating changes yet/)).toBeInTheDocument();
    expect(trust.queryByRole('list', { name: 'Trust history' })).toBeNull();
  });

  it('commission counts and amounts by status, and the total', async () => {
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, agentDetailBody())).fetch);
    const c = within(await screen.findByRole('region', { name: 'Commission' }));
    expect(c.getByText('Held (1)').nextSibling).toHaveTextContent('KES 1.00');
    expect(c.getByText('Quarantined (1)').nextSibling).toHaveTextContent('KES 2.00');
    expect(c.getByText('Released (paid) (0)').nextSibling).toHaveTextContent('KES 0.00');
    expect(c.getByText('All commission (2)').nextSibling).toHaveTextContent('KES 3.00');
  });

  it('payouts: total paid, last paid time, unresolved', async () => {
    const body = agentDetailBody({ payouts: { paid_total: 1500, last_paid_at: '2026-11-28T10:00:00.000Z', unresolved: 2 } });
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, body)).fetch);
    const p = within(await screen.findByRole('region', { name: 'Payouts' }));
    expect(p.getByText('Paid out in total').nextSibling).toHaveTextContent('KES 1,500.00');
    expect(p.getByText('Last paid').nextSibling).toHaveTextContent('28 Nov 2026, 13:00');
    expect(p.getByText('Waiting for an admin to resolve').nextSibling).toHaveTextContent('2');
  });

  it('payouts: never paid', async () => {
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, agentDetailBody())).fetch);
    const p = within(await screen.findByRole('region', { name: 'Payouts' }));
    expect(p.getByText('Last paid').nextSibling).toHaveTextContent('Never');
  });

  it('recent decisions: pill, score, reason, escrow status, Nairobi time', async () => {
    const body = agentDetailBody({
      recent_decisions: [
        decisionView(),
        decisionView({
          verification_id: 'v-2',
          receipt: 'SGH99ZZ99',
          decision: 'CLEAR',
          iso_score: 0.1,
          xgb_prob: 0.02,
          reason: 'Clear.',
          escrow_status: 'HELD',
          evaluated_at: '2026-11-29T10:00:00.000Z',
        }),
        decisionView({
          verification_id: 'v-3',
          receipt: 'SGH77YY77',
          decision: 'REVIEW',
          is_fail_safe: true,
          iso_score: null,
          xgb_prob: null,
          escrow_status: null,
          kind: 'RESCORE',
        }),
      ],
    });
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, body)).fetch);
    const rows = within(await screen.findByRole('list', { name: 'Recent decisions' })).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    const a = within(rows[0]!);
    expect(a.getAllByText('Quarantined')).toHaveLength(2); // the decision pill and the escrow status pill
    expect(a.getByText('SGH12ABC34')).toBeInTheDocument();
    expect(a.getByText(/Anomaly 0\.62 · Fraud probability 100% · Layer 2/)).toBeInTheDocument();
    expect(a.getByText(/Layer 2 calibrated/)).toBeInTheDocument();
    expect(a.getByText('29 Nov 2026, 23:00')).toBeInTheDocument(); // 20:00 UTC is 23:00 in Nairobi
    const b = within(rows[1]!);
    expect(b.getByText('Cleared')).toBeInTheDocument();
    expect(b.getByText('In escrow')).toBeInTheDocument();
    const c = within(rows[2]!);
    expect(c.getByText('Review')).toBeInTheDocument();
    expect(c.getByText('Re-check')).toBeInTheDocument();
    expect(c.getByText('No escrow')).toBeInTheDocument();
    expect(c.getByText(/risk model was unavailable/)).toBeInTheDocument();
  });

  it('no decisions yet: an honest sentence', async () => {
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, agentDetailBody({ recent_decisions: [] }))).fetch);
    expect(await screen.findByText(/No payments have been checked/)).toBeInTheDocument();
  });

  it('has a Back to agents link', async () => {
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, agentDetailBody())).fetch);
    const back = await screen.findByRole('link', { name: /Back to agents/ });
    expect(back).toHaveAttribute('href', '/admin/agents');
  });

  it('shows a loading status first', async () => {
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, agentDetailBody())).fetch);
    expect(screen.getByRole('status', { name: 'Loading the agent' })).toBeInTheDocument();
    await screen.findByRole('region', { name: 'Profile' });
  });

  it('encodes the code in the request path', async () => {
    const gw = gateway(() => json(200, agentDetailBody()), '/api/v1/admin/agents/AG%201');
    renderApp(<AgentDetailView code="AG 1" />, gw.fetch);
    await screen.findByRole('region', { name: 'Profile' });
    expect(gw.count('/api/v1/admin/agents/AG%201')).toBe(1);
  });
});

describe('agent detail states', () => {
  it('unknown code (404): says so, and links back', async () => {
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(404, { error: 'not_found' })).fetch);
    expect(await screen.findByText('No agent with this code')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to agents/ })).toHaveAttribute('href', '/admin/agents');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('error: message, Back link, and Try again re-fetches', async () => {
    let fail = true;
    const gw = gateway(() => (fail ? json(503, { error: 'temporarily_unavailable' }) : json(200, agentDetailBody())));
    renderApp(<AgentDetailView code="AG101" />, gw.fetch);
    expect(await screen.findByText("The agent didn't load")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to agents/ })).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Profile' })).toBeInTheDocument();
  });

  it('a body the screen cannot read is an error, not a crash', async () => {
    renderApp(<AgentDetailView code="AG101" />, gateway(() => json(200, { agent: {} })).fetch);
    expect(await screen.findByText("The agent didn't load")).toBeInTheDocument();
  });

  it('stale: a failed refresh keeps the last data under a banner; the next one clears it', async () => {
    let fail = false;
    const gw = gateway(() => (fail ? json(503, { error: 'temporarily_unavailable' }) : json(200, agentDetailBody())));
    renderApp(<AgentDetailView code="AG101" />, gw.fetch);
    await screen.findByRole('region', { name: 'Profile' });
    expect(screen.queryByText(/Showing the last update/)).toBeNull();
    fail = true;
    fireEvent.click(screen.getByRole('button', { name: /Refresh/ }));
    expect(await screen.findByText(/Showing the last update/)).toBeInTheDocument();
    expect(screen.getByText('Wanjiku Mwangi')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: /Refresh/ }));
    await screen.findByRole('region', { name: 'Profile' });
    expect(screen.queryByText(/Showing the last update/)).toBeNull();
  });
});
