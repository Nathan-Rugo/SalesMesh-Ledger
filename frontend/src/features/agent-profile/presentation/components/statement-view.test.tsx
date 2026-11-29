// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// render-app first: its next/navigation mock must be registered before the pages load.
import { nav, renderApp } from '@/test/render-app';
import { authHeader, fakeFetch, json, sessionBody } from '@/test/fake-gateway';
import { ME, ME_CSV, meBody, statementLineView } from '@/test/fixtures/agent-profile';
import AgentStatementPage from '@/app/(dashboard)/agent/statement/page';
import { StatementView } from './statement-view';

const REFRESH = '/api/v1/auth/refresh';
const CSV = 'at,receipt,amount,status,release_due_at,quarantine_reason,decision\r\n2026-11-29T10:00:00.000Z,SGH12ABC34,1,HELD,2099-11-30T06:45:00.000Z,,CLEAR\r\n';
/** Like the gateway: a request without the Bearer token is a 401 (the client then refreshes and retries). */
const csvResponse = (init: RequestInit) =>
  authHeader(init) ? new Response(CSV, { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8' } }) : json(401, { error: 'unauthorized' });

function gateway(me: () => Response | Promise<Response>, extra: Record<string, (init: RequestInit) => Response> = {}) {
  return fakeFetch({ [REFRESH]: () => json(200, sessionBody()), [ME]: me, ...extra });
}

beforeEach(() => {
  window.localStorage.clear();
  nav.replace.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe('StatementView', () => {
  it('the page: header, profile, five totals and the payments with Nairobi times', async () => {
    renderApp(<AgentStatementPage />, gateway(() => json(200, meBody())).fetch);
    expect(screen.getByRole('heading', { level: 1, name: 'Statement' })).toBeInTheDocument();
    expect(await screen.findByText('Wanjiku Mwangi')).toBeInTheDocument();
    expect(screen.getByText('OUT-NBI-01 · Nairobi')).toBeInTheDocument();
    expect(screen.getByText('1 Oct 2026')).toBeInTheDocument(); // member since, 08:00 Nairobi
    expect(screen.getByRole('meter', { name: 'Trust rating' })).toHaveAttribute('aria-valuenow', '0.525');
    expect(screen.getByText('Building')).toBeInTheDocument();

    const tiles = within(screen.getByLabelText('Commission summary'));
    for (const [label, money] of [
      ['Earned in total', 'KES 12.50'],
      ['In escrow', 'KES 3.00'],
      ['Quarantined', 'KES 2.00'],
      ['Released', 'KES 5.00'],
      ['Paid to M-Pesa', 'KES 0.00'],
    ] as const) {
      expect(within(tiles.getByText(label).closest('div')!).getByText(money)).toBeInTheDocument();
    }

    const rows = within(screen.getByRole('list', { name: 'Statement' })).getAllByRole('listitem');
    expect(rows).toHaveLength(1);
    const row = within(rows[0]!);
    expect(row.getByText('SGH12ABC34')).toBeInTheDocument();
    expect(row.getByText('29 Nov 2026, 13:00')).toBeInTheDocument(); // 10:00 UTC
    expect(row.getByText('KES 1.00')).toBeInTheDocument();
    expect(row.getByText('In escrow')).toBeInTheDocument();
    expect(row.getByText('30 Nov 2099, 09:45')).toBeInTheDocument(); // hold-ready time, 06:45 UTC
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
  });

  it('a trusted agent reads "Trusted"', async () => {
    renderApp(<StatementView />, gateway(() => json(200, meBody({ trust: { rating: 0.82 } }))).fetch);
    expect(await screen.findByText('Trusted')).toBeInTheDocument();
  });

  it('quarantined rows say why, in words for the agent; matured and claimed rows say where they are', async () => {
    const statement = [
      statementLineView({ receipt: 'Q1', status: 'QUARANTINED', quarantine_reason: 'model_decision', decision: 'QUARANTINE' }),
      statementLineView({ receipt: 'Q2', status: 'QUARANTINED', quarantine_reason: 'security_hold' }),
      statementLineView({ receipt: 'Q3', status: 'QUARANTINED', quarantine_reason: 'something_new' }),
      statementLineView({ receipt: 'H1', status: 'HELD', release_due_at: '2020-01-01T00:00:00.000Z' }),
      statementLineView({ receipt: 'C1', status: 'CLAIMED' }),
      statementLineView({ receipt: 'R1', status: 'RELEASED' }),
    ];
    renderApp(<StatementView />, gateway(() => json(200, meBody({ statement }))).fetch);
    const list = within(await screen.findByRole('list', { name: 'Statement' }));
    const item = (receipt: string) => within(list.getByText(receipt).closest('li')!);
    expect(item('Q1').getByText('Quarantined')).toBeInTheDocument();
    expect(item('Q1').getByText('The risk check flagged this payment for review. Your merchant decides whether to release it.')).toBeInTheDocument();
    expect(item('Q2').getByText(/A security check is open on this payment/)).toBeInTheDocument();
    expect(item('Q3').getByText('Held for review.')).toBeInTheDocument();
    expect(item('H1').getByText('Clear')).toBeInTheDocument(); // matured: claimable now
    expect(item('H1').getByText('1 Jan 2020, 03:00')).toBeInTheDocument();
    expect(item('C1').getByText('In your payout')).toBeInTheDocument();
    expect(item('R1').getByText('Released')).toBeInTheDocument();
  });

  it('empty statement: an honest empty state, totals still shown', async () => {
    renderApp(<StatementView />, gateway(() => json(200, meBody({ statement: [], summary: { earned_total: 0, held: 0, quarantined: 0, released: 0 } }))).fetch);
    expect(await screen.findByText('No commission yet')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Statement' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Commission summary')).toBeInTheDocument();
  });

  it('loading shows a skeleton, not an empty statement', async () => {
    renderApp(<StatementView />, gateway(() => new Promise<Response>(() => undefined)).fetch);
    expect(screen.getByRole('status', { name: 'Loading your statement' })).toBeInTheDocument();
    expect(screen.queryByText('No commission yet')).not.toBeInTheDocument();
  });

  it('error with retry: the gateway down, then back', async () => {
    let up = false;
    const gw = gateway(() => (up ? json(200, meBody()) : json(503, { error: 'temporarily_unavailable' })));
    renderApp(<StatementView />, gw.fetch);
    expect(await screen.findByText("Your statement didn't load")).toBeInTheDocument();
    expect(screen.getByText("Can't reach SalesMesh. Check your connection and try again.")).toBeInTheDocument();
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Wanjiku Mwangi')).toBeInTheDocument();
  });

  it('a malformed body is an error with retry, never a crash', async () => {
    renderApp(<StatementView />, gateway(() => json(200, { profile: {} })).fetch);
    expect(await screen.findByText("Your statement didn't load")).toBeInTheDocument();
  });

  it('stale: a failed refresh keeps the last statement, says so, and pauses the export', async () => {
    let down = false;
    renderApp(<StatementView />, gateway(() => (down ? json(503, { error: 'temporarily_unavailable' }) : json(200, meBody()))).fetch);
    expect(await screen.findByText('Wanjiku Mwangi')).toBeInTheDocument();
    down = true;
    fireEvent(window, new Event('online'));
    expect(await screen.findByText(/Showing your last update/)).toBeInTheDocument();
    expect(screen.getByText('SGH12ABC34')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  });

  describe('Export CSV', () => {
    function stubSave() {
      const blobs: Blob[] = [];
      const names: string[] = [];
      Object.assign(URL, {
        createObjectURL: vi.fn((b: Blob) => {
          blobs.push(b);
          return 'blob:statement';
        }),
        revokeObjectURL: vi.fn(),
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
      return { blobs, names };
    }

    it('downloads through the authenticated client: Bearer token, text/csv, file named by Nairobi day', async () => {
      const saved = stubSave();
      const gw = gateway(() => json(200, meBody()), { [ME_CSV]: csvResponse });
      renderApp(<StatementView />, gw.fetch);
      fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
      await waitFor(() => expect(saved.blobs).toHaveLength(1));
      const call = gw.calls.filter((c) => c.url === ME_CSV).at(-1)!; // the first, token-less try is a 401 that triggers the refresh
      expect(authHeader(call.init)).toMatch(/^Bearer /);
      expect((call.init.headers as Record<string, string>).Accept).toBe('text/csv');
      expect(await saved.blobs[0]!.text()).toBe(CSV);
      expect(saved.names[0]).toMatch(/^statement-\d{4}-\d{2}-\d{2}\.csv$/);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:statement');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('a failed export says so and saves nothing', async () => {
      const saved = stubSave();
      const gw = gateway(() => json(200, meBody()), { [ME_CSV]: () => json(503, { error: 'temporarily_unavailable' }) });
      renderApp(<StatementView />, gw.fetch);
      fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
      expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach SalesMesh");
      expect(saved.blobs).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
    });

    it('a body that is not text is an error, not an empty file', async () => {
      const saved = stubSave();
      const gw = gateway(() => json(200, meBody()), { [ME_CSV]: () => json(200, { oops: true }) });
      renderApp(<StatementView />, gw.fetch);
      fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(saved.blobs).toHaveLength(0);
    });
  });
});
