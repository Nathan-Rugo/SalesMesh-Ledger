// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// render-app first: its next/navigation mock must be registered before the pages load.
import { nav, renderApp } from '@/test/render-app';
import { fakeFetch, json, sessionBody } from '@/test/fake-gateway';
import { ledgerView, modelView, systemBody } from '@/test/fixtures/system';
import { EnvironmentBanner } from './environment-banner';
import { SystemView } from './system-view';

const REFRESH = '/api/v1/auth/refresh';
const GET = '/api/v1/system/info';
const gateway = (reply: () => Response, role = 'MERCHANT_ADMIN') => fakeFetch({ [REFRESH]: () => json(200, sessionBody({ role })), [GET]: reply });

beforeEach(() => {
  window.localStorage.clear();
  nav.replace.mockReset();
});

describe('system view', () => {
  it('shows a loading status first', async () => {
    renderApp(<SystemView />, gateway(() => json(200, systemBody())).fetch);
    expect(screen.getByRole('status', { name: 'Loading system information' })).toBeInTheDocument();
    await screen.findByText('Environment');
  });

  it('environment: Daraja, switches, region and the reading time in Nairobi time', async () => {
    renderApp(<SystemView />, gateway(() => json(200, systemBody())).fetch);
    const env = within(await screen.findByRole('region', { name: 'Environment' }));
    expect(env.getByText('Sandbox')).toBeInTheDocument();
    expect(env.getAllByText('On')).toHaveLength(3);
    expect(env.getByText('eu-north-1')).toBeInTheDocument();
    expect(env.getByText('1.0.0')).toBeInTheDocument();
    expect(env.getByText('30 Nov 2026, 06:00')).toBeInTheDocument(); // 03:00 UTC
  });

  it('model card: version, short and full SHA-256, thresholds in words, the six features in plain language, libraries, trained time, rows', async () => {
    renderApp(<SystemView />, gateway(() => json(200, systemBody())).fetch);
    expect(await screen.findByText('v1.1.0')).toBeInTheDocument();
    expect(screen.getByText('a845cccccccc…')).toBeInTheDocument();
    expect(screen.getByLabelText('Full SHA-256')).toHaveTextContent('a845' + 'c'.repeat(60));
    const th = within(screen.getByLabelText('Decision thresholds'));
    expect(th.getByText('Fast pass (layer 1)')).toBeInTheDocument();
    expect(th.getByText('0.45')).toBeInTheDocument();
    expect(th.getByText('0.72')).toBeInTheDocument();
    expect(th.getByText('0.85')).toBeInTheDocument();
    expect(th.getByText('0.50')).toBeInTheDocument();
    const feats = within(screen.getByLabelText('Model features'));
    expect(feats.getAllByRole('listitem')).toHaveLength(6);
    expect(feats.getByText('Sales pace (payments per hour)')).toBeInTheDocument();
    expect(feats.getByText('velocity_v_i')).toBeInTheDocument();
    const libs = within(screen.getByLabelText('Library versions'));
    expect(libs.getByText('1.6.1')).toBeInTheDocument();
    expect(libs.getByText('2.1.3')).toBeInTheDocument();
    expect(screen.getByText('11 Nov 2026, 15:15')).toBeInTheDocument(); // 12:15 UTC
    expect(screen.getByText('86,528')).toBeInTheDocument();
  });

  it('a model without trained_at or rows says "Not recorded" / n/a, never crashes', async () => {
    renderApp(<SystemView />, gateway(() => json(200, systemBody({ model: modelView({ trained_at: null, dataset_rows: null, library_versions: {} }) }))).fetch);
    expect(await screen.findByText('Not recorded', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('n/a')).toBeInTheDocument();
  });

  it('model null: "Model service not reachable", the rest still shown', async () => {
    renderApp(<SystemView />, gateway(() => json(200, systemBody({ model: null }))).fetch);
    expect(await screen.findByText('Model service not reachable')).toBeInTheDocument();
    expect(screen.getByText('Healthy')).toBeInTheDocument();
  });

  it('ledger: status pill, channel, outbox, last block and time, committed escrows', async () => {
    renderApp(
      <SystemView />,
      gateway(() => json(200, systemBody({ ledger: ledgerView({ status: 'degraded', outbox: { pending: 3, failed: 1, oldest_pending_at: '2026-11-30T02:00:00.000Z' } }) }))).fetch
    );
    expect(await screen.findByText('Degraded')).toBeInTheDocument();
    expect(screen.getByText('commissionchannel')).toBeInTheDocument();
    expect(screen.getByText('Waiting to be written (outbox)').nextSibling).toHaveTextContent('3');
    expect(screen.getByText('Failed, needs attention').nextSibling).toHaveTextContent('1');
    expect(screen.getByText('30 Nov 2026, 05:00')).toBeInTheDocument(); // oldest pending 02:00 UTC
    expect(screen.getByText('#42')).toBeInTheDocument();
    expect(screen.getByText('29 Nov 2026, 23:00')).toBeInTheDocument(); // 20:00 UTC
    expect(screen.getByText('Escrows committed').nextSibling).toHaveTextContent('9');
  });

  it('ledger off and no block yet', async () => {
    renderApp(
      <SystemView />,
      gateway(() => json(200, systemBody({ ledger: ledgerView({ enabled: false, status: 'disabled', last_committed: null, committed_escrows: 0 }) }))).fetch
    );
    expect(await screen.findByText('Ledger off')).toBeInTheDocument();
    expect(screen.getAllByText('None yet')).toHaveLength(2);
  });

  it('error: message, and Try again re-fetches', async () => {
    let fail = true;
    const gw = gateway(() => (fail ? json(503, { error: 'temporarily_unavailable' }) : json(200, systemBody())));
    renderApp(<SystemView />, gw.fetch);
    expect(await screen.findByText("The system information didn't load")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Environment')).toBeInTheDocument();
  });

  it('a malformed body is an error state, not a crash', async () => {
    renderApp(<SystemView />, gateway(() => json(200, { environment: 'nope' })).fetch);
    expect(await screen.findByText("The system information didn't load")).toBeInTheDocument();
  });
});

describe('environment banner', () => {
  it('renders nothing while loading, then one slim line', async () => {
    renderApp(<EnvironmentBanner />, gateway(() => json(200, systemBody()), 'SALES_AGENT').fetch);
    expect(screen.queryByLabelText('Environment')).toBeNull();
    expect(await screen.findByLabelText('Environment')).toHaveTextContent('Daraja sandbox | Fabric testnet | Model v1.1.0');
  });

  it.each([
    ['an error', () => json(503, { error: 'temporarily_unavailable' })],
    ['a malformed body', () => json(200, { nope: true })],
  ])('renders nothing on %s, so it can never break the page', async (_n, reply) => {
    const gw = gateway(reply, 'SALES_AGENT');
    renderApp(<EnvironmentBanner />, gw.fetch);
    await waitFor(() => expect(gw.count(GET)).toBeGreaterThan(0));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByLabelText('Environment')).toBeNull();
  });
});

describe('polling', () => {
  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });

  it('re-reads every 60 s while visible, and not while the tab is hidden', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const gw = gateway(() => json(200, systemBody()));
    renderApp(<SystemView />, gw.fetch);
    await screen.findByText('Environment');
    expect(gw.count(GET)).toBe(1);
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await waitFor(() => expect(gw.count(GET)).toBe(2));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    expect(gw.count(GET)).toBe(2);
  });

  it('a failed refresh keeps the last reading on screen, marked stale', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let fail = false;
    const gw = gateway(() => (fail ? json(503, { error: 'temporarily_unavailable' }) : json(200, systemBody())));
    renderApp(<SystemView />, gw.fetch);
    await screen.findByText('v1.1.0');
    fail = true;
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(await screen.findByText(/Can.t reach the gateway/)).toHaveTextContent('Showing the reading from 30 Nov 2026, 06:00');
    expect(screen.getByText('v1.1.0')).toBeInTheDocument();
  });
});
