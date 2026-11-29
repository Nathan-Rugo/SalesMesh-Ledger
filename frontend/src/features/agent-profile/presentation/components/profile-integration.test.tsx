// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
// render-app first: its next/navigation mock must be registered before the pages load.
import { nav, renderApp } from '@/test/render-app';
import { fakeFetch, json, ledgerBody, sessionBody } from '@/test/fake-gateway';
import { ME, meBody, trustEventView } from '@/test/fixtures/agent-profile';
import { AgentDashboard } from '@/features/agent-ledger/presentation/components/ledger-views';
import { AccountPanel } from '@/features/auth/presentation/components/account-panel';
import { RoleGuard } from '@/features/auth/presentation/components/role-guard';

const REFRESH = '/api/v1/auth/refresh';
const LEDGER = '/api/v1/payouts';

beforeEach(() => {
  window.localStorage.clear();
  nav.replace.mockReset();
});

describe('agent dashboard profile card', () => {
  it('shows who the agent is above the ledger, with a link to the full statement', async () => {
    const gw = fakeFetch({ [REFRESH]: () => json(200, sessionBody()), [LEDGER]: () => json(200, ledgerBody()), [ME]: () => json(200, meBody()) });
    renderApp(<AgentDashboard />, gw.fetch);
    const card = within(await screen.findByLabelText('Your profile'));
    expect(card.getByText('Wanjiku Mwangi')).toBeInTheDocument();
    expect(card.getByText('AG101')).toBeInTheDocument();
    expect(card.getByText('OUT-NBI-01 · Nairobi')).toBeInTheDocument();
    expect(card.getByText('1 Oct 2026')).toBeInTheDocument();
    expect(card.getByText('Building')).toBeInTheDocument();
    expect(card.getByRole('meter', { name: 'Trust rating' })).toHaveAttribute('aria-valuenow', '0.525');
    expect(card.getByRole('link', { name: 'Full statement' })).toHaveAttribute('href', '/agent/statement');
    expect(await screen.findByRole('button', { name: /^Claim KES/ })).toBeInTheDocument(); // the ledger is intact
  });

  it.each([
    ['the profile request fails', () => json(503, { error: 'temporarily_unavailable' })],
    ['the profile body is malformed', () => json(200, { profile: 1 })],
    ['the profile never answers', () => new Promise<Response>(() => undefined)],
  ])('%s: the dashboard renders exactly as before, with no card and no error', async (_name, me) => {
    const gw = fakeFetch({ [REFRESH]: () => json(200, sessionBody()), [LEDGER]: () => json(200, ledgerBody()), [ME]: me });
    renderApp(<AgentDashboard />, gw.fetch);
    expect(await screen.findByRole('button', { name: /^Claim KES/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Your profile')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('account panel trust history', () => {
  const account = (role: 'SALES_AGENT' | 'MERCHANT_ADMIN', routes: Record<string, () => Response>) => {
    nav.pathname = role === 'SALES_AGENT' ? '/agent/account' : '/admin/account';
    const gw = fakeFetch({ [REFRESH]: () => json(200, sessionBody({ role })), ...routes });
    renderApp(
      <RoleGuard role={role} fallback={null}>
        <AccountPanel />
      </RoleGuard>,
      gw.fetch
    );
    return gw;
  };

  it('agent: plain causes, signed deltas and Nairobi time, newest first', async () => {
    const history = [
      trustEventView({ at: '2026-11-28T09:00:00.000Z', cause: 'HOLD_MATURED_CLEAN', delta: 0.025, new: 0.525 }),
      trustEventView({ at: '2026-11-27T05:30:00.000Z', cause: 'SECURITY_PENALTY', delta: -0.15, new: 0.5 }),
      trustEventView({ at: '2026-11-26T05:30:00.000Z', cause: 'OPERATOR_ADJUST', delta: -0.4, new: 0.1 }),
      trustEventView({ at: '2026-11-25T05:30:00.000Z', cause: 'STATEMENT_CONFIRMED', delta: 0.1, new: 0.6 }),
      trustEventView({ at: '2026-11-24T05:30:00.000Z', cause: 'SOMETHING_NEW', delta: 0, new: 0.6 }),
    ];
    account('SALES_AGENT', { [ME]: () => json(200, meBody({ trust: { history } })) });
    const list = within(await screen.findByRole('list', { name: 'Trust history' }));
    const rows = list.getAllByRole('listitem').map((li) => li.textContent);
    expect(rows[0]).toContain('A held payment cleared with no problem');
    expect(rows[0]).toContain('28 Nov 2026, 12:00'); // 09:00 UTC
    expect(rows[0]).toContain('+2.5 pts');
    expect(rows[1]).toContain('A payment failed a security check');
    expect(rows[1]).toContain('−15 pts');
    expect(rows[2]).toContain('Your administrator adjusted the rating');
    expect(rows[2]).toContain('−40 pts');
    expect(rows[3]).toContain('A payment was confirmed on the M-Pesa statement');
    expect(rows[4]).toContain('Your trust rating changed');
    expect(document.body.textContent).not.toContain('demo: low-trust scenario'); // operator notes never reach the agent
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Change', 'Sign out']);
  });

  it('agent with no history yet: says so', async () => {
    account('SALES_AGENT', { [ME]: () => json(200, meBody({ trust: { history: [] } })) });
    expect(await screen.findByText('Nothing yet. Your rating moves as your held payments clear.')).toBeInTheDocument();
  });

  it('agent when /agents/me fails: the account slip works as before, no trust section', async () => {
    account('SALES_AGENT', { [ME]: () => json(503, { error: 'temporarily_unavailable' }) });
    expect(await screen.findByText('Sales agent')).toBeInTheDocument();
    expect(screen.queryByText('Your trust rating')).not.toBeInTheDocument();
  });

  it('merchant admin: unchanged, and /agents/me is never called', async () => {
    const gw = account('MERCHANT_ADMIN', { [ME]: () => json(403, { error: 'forbidden' }) });
    expect(await screen.findByText('Merchant admin')).toBeInTheDocument();
    expect(screen.queryByText('Your trust rating')).not.toBeInTheDocument();
    expect(gw.count(ME)).toBe(0);
  });
});
