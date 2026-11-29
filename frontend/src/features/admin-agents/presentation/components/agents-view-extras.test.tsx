// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
// render-app first: its next/navigation mock must be registered before the components load.
import { nav, renderApp } from '@/test/render-app';
import { agentView, fakeFetch, json, sessionBody } from '@/test/fake-gateway';
import { agentExtras } from '@/test/fixtures/admin-agents';
import { formatNairobi } from '@/shared/domain/format-time';
import { AgentsView } from './agents-view';

const gateway = (agents: unknown[]) =>
  fakeFetch({ '/api/v1/auth/refresh': () => json(200, sessionBody({ role: 'MERCHANT_ADMIN' })), '/api/v1/admin/agents': () => json(200, { agents }) });

beforeEach(() => {
  window.localStorage.clear();
  nav.replace.mockReset();
});

describe('agents directory: trust, outlet, last activity and the link to the detail', () => {
  it('each row shows the rating (bar and word), the outlet and the last activity in Nairobi time', async () => {
    renderApp(<AgentsView />, gateway([agentView(agentExtras()), agentView(agentExtras({ agent_code: 'AG043', full_name: 'Otieno Odhiambo', trust_rating: 0.1 }))]).fetch);
    const rows = await screen.findAllByRole('listitem');
    const rowOf = (code: string) => within(rows.find((r) => r.textContent?.includes(code))!);
    const a = rowOf('AG042');
    expect(a.getByRole('meter', { name: 'Trust rating' })).toHaveAttribute('aria-valuetext', '0.50, building');
    expect(a.getByText('Building')).toBeInTheDocument();
    expect(a.getByText('OUT-NBI-01 (Nairobi)')).toBeInTheDocument();
    expect(a.getByText(`Last activity ${formatNairobi('2026-11-29T20:00:00.000Z')}`)).toBeInTheDocument();
    expect(a.getByText(/Last activity 29 Nov 2026, 23:00/)).toBeInTheDocument();
    expect(rowOf('AG043').getByText('Low')).toBeInTheDocument();
  });

  it('each row links to the agent page; an agent without a code has no link', async () => {
    renderApp(<AgentsView />, gateway([agentView(agentExtras()), agentView({ agent_code: null, full_name: 'No Code Person' })]).fetch);
    const rows = await screen.findAllByRole('listitem');
    const rowOf = (text: string) => within(rows.find((r) => r.textContent?.includes(text))!);
    expect(rowOf('AG042').getByRole('link')).toHaveAttribute('href', '/admin/agents/AG042');
    expect(rowOf('No Code Person').queryByRole('link')).toBeNull();
  });

  it('rows from a gateway without the new fields still render, with plain placeholders', async () => {
    renderApp(<AgentsView />, gateway([agentView()]).fetch);
    const row = within(await screen.findByRole('listitem'));
    expect(row.getByText('AG042')).toBeInTheDocument();
    expect(row.getByText('No rating yet')).toBeInTheDocument();
    expect(row.getByText('No outlet')).toBeInTheDocument();
    expect(row.getByText('No activity yet')).toBeInTheDocument();
  });

  it('null fields (a new agent with no outlet or transactions) read the same', async () => {
    renderApp(<AgentsView />, gateway([agentView(agentExtras({ trust_rating: null, outlet: null, last_activity_at: null }))]).fetch);
    const row = within(await screen.findByRole('listitem'));
    expect(row.getByText('No rating yet')).toBeInTheDocument();
    expect(row.getByText('No outlet')).toBeInTheDocument();
    expect(row.getByText('No activity yet')).toBeInTheDocument();
  });
});
