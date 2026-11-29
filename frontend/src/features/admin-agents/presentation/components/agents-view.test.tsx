// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
// render-app first: its next/navigation mock must be registered before the pages load.
import { nav, renderApp } from '@/test/render-app';
import { agentView, fakeFetch, json, sessionBody } from '@/test/fake-gateway';
import { AgentsView } from './agents-view';

const REFRESH = '/api/v1/auth/refresh';
const GET = '/api/v1/admin/agents';
const gateway = (reply: () => Response) => fakeFetch({ [REFRESH]: () => json(200, sessionBody({ role: 'MERCHANT_ADMIN' })), [GET]: reply });

beforeEach(() => {
  window.localStorage.clear();
  nav.replace.mockReset();
});

describe('agents directory', () => {
  it('lists agents: code, masked numbers, activation, disabled, payout summary', async () => {
    const gw = gateway(() =>
      json(200, {
        agents: [
          agentView(),
          agentView({ agent_code: 'AG043', full_name: 'Otieno Odhiambo', msisdn: '2547******11', activated: false, disabled: true, payout: null }),
        ],
      })
    );
    renderApp(<AgentsView />, gw.fetch);
    const rows = await screen.findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    const a = within(rows[0]!);
    expect(a.getByText('AG042')).toBeInTheDocument();
    expect(a.getByText('Activated')).toBeInTheDocument();
    expect(a.getByText(/Payout 2547\*{6}78 \(Active\)/)).toBeInTheDocument();
    const b = within(rows[1]!);
    expect(b.getByText('Not activated')).toBeInTheDocument();
    expect(b.getByText('Disabled')).toBeInTheDocument();
    expect(b.getByText(/No payout number yet/)).toBeInTheDocument();
  });

  it('no agents: the empty state', async () => {
    renderApp(<AgentsView />, gateway(() => json(200, { agents: [] })).fetch);
    expect(await screen.findByText('Your agents will be listed here')).toBeInTheDocument();
  });

  it('error: message, and Try again re-fetches', async () => {
    let fail = true;
    const gw = gateway(() => (fail ? json(503, { error: 'temporarily_unavailable' }) : json(200, { agents: [agentView()] })));
    renderApp(<AgentsView />, gw.fetch);
    expect(await screen.findByText("The agents didn't load")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('AG042')).toBeInTheDocument();
  });

  it('shows a loading status first', async () => {
    renderApp(<AgentsView />, gateway(() => json(200, { agents: [] })).fetch);
    expect(screen.getByRole('status', { name: 'Loading agents' })).toBeInTheDocument();
    await screen.findByText('Your agents will be listed here');
  });
});

describe('agents directory search, sort and totals', () => {
  const three = () =>
    gateway(() =>
      json(200, {
        agents: [
          agentView({ agent_code: 'AG300', full_name: 'Zawadi Njeri', activated: false, payout: null }),
          agentView({ agent_code: 'AG100', full_name: 'Wanjiku Mwangi' }),
          agentView({ agent_code: 'AG200', full_name: 'Otieno Odhiambo', disabled: true }),
        ],
      })
    );
  const names = () => screen.getAllByRole('listitem').map((li) => li.textContent ?? '');

  it('totals at the top, and active agents first by default', async () => {
    renderApp(<AgentsView />, three().fetch);
    expect(await screen.findByText('Agents')).toBeInTheDocument();
    expect(screen.getByText('Active', { selector: 'dt' }).nextSibling).toHaveTextContent('1');
    expect(screen.getByText('Not activated', { selector: 'dt' }).nextSibling).toHaveTextContent('1');
    expect(screen.getByText('No payout line yet', { selector: 'dt' }).nextSibling).toHaveTextContent('1');
    expect(names()[0]).toContain('Wanjiku Mwangi');
    expect(names()[2]).toContain('Otieno Odhiambo');
  });

  it('searches by name or code and says when nothing matches', async () => {
    renderApp(<AgentsView />, three().fetch);
    await screen.findByText('Agents');
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'ag200' } });
    expect(names()).toHaveLength(1);
    expect(names()[0]).toContain('Otieno Odhiambo');
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'nobody' } });
    expect(screen.getByText(/No agent matches/)).toBeInTheDocument();
  });

  it('filters by status and sorts by agent code', async () => {
    renderApp(<AgentsView />, three().fetch);
    await screen.findByText('Agents');
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'pending' } });
    expect(names()).toHaveLength(1);
    expect(names()[0]).toContain('Zawadi Njeri');
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'code' } });
    expect(names().map((n) => n.slice(0, 5))).toEqual(['AG100', 'AG200', 'AG300']);
  });
});
