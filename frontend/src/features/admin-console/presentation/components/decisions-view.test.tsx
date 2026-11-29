// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// render-app first: its next/navigation mock must be registered before the pages load.
import { nav, renderApp } from '@/test/render-app';
import { authHeader, fakeFetch, json, sessionBody } from '@/test/fake-gateway';
import { decisionView, decisionsBody } from '@/test/fixtures/admin-console';
import { formatNairobi } from '@/shared/domain/format-time';
import { DecisionsView } from './decisions-view';

const REFRESH = '/api/v1/auth/refresh';

type Handler = (url: string, init: RequestInit) => Response;
/** A fake gateway: the session route plus one handler for every /api/v1/admin/* call, recorded in `urls`. */
function gateway(handler: Handler) {
  const base = fakeFetch({ [REFRESH]: () => json(200, sessionBody({ role: 'MERCHANT_ADMIN' })) });
  const urls: string[] = [];
  const inits: RequestInit[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    if (!url.startsWith('/api/v1/admin/')) return base.fetch(input, init);
    // Like the gateway: no Bearer token is a 401, and the client refreshes once and retries (only the retry is recorded).
    if (!authHeader(init)) return json(401, { error: 'unauthorized' });
    urls.push(url);
    inits.push(init);
    return handler(url, init);
  });
  return { fetch: fetchImpl as unknown as typeof fetch, urls, inits };
}

const csv = (text: string, status = 200) => new Response(text, { status, headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
const rows = () => within(screen.getByRole('list', { name: 'Decisions' })).getAllByRole('listitem');

beforeEach(() => {
  window.localStorage.clear();
  nav.replace.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('decision log', () => {
  it('shows the decision, layer, scores to 2 decimals, model, reason, escrow and Nairobi time', async () => {
    const gw = gateway(() => json(200, decisionsBody([decisionView()])));
    renderApp(<DecisionsView />, gw.fetch);
    const row = within((await screen.findAllByRole('listitem'))[0]!);
    expect(row.getByText('Quarantine')).toBeInTheDocument();
    expect(row.getByText('Layer 2 (XGBoost)')).toBeInTheDocument();
    expect(row.getByText('0.62')).toBeInTheDocument();
    expect(row.getByText('1.00')).toBeInTheDocument();
    expect(row.getByText('v1.1.0')).toBeInTheDocument();
    expect(row.getByText(/Layer 2 calibrated probability/)).toBeInTheDocument();
    expect(row.getByText('Quarantined')).toBeInTheDocument();
    expect(row.getByText('Flagged by the risk model')).toBeInTheDocument();
    expect(row.getByText('AG101')).toBeInTheDocument();
    expect(row.getByText('SGH12ABC34')).toBeInTheDocument();
    expect(row.getByText('KES 1.00')).toBeInTheDocument();
    expect(row.getByText(formatNairobi('2026-11-29T20:00:00.123Z'))).toBeInTheDocument();
    expect(formatNairobi('2026-11-29T20:00:00.123Z')).toContain('23:00'); // UTC+3
    expect(screen.getByText(/that is all of them/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(gw.urls[0]).toBe('/api/v1/admin/decisions?limit=50');
  });

  it('fail-safe and re-score rows say so, and show "n/a" where there is no score', async () => {
    const gw = gateway(() =>
      json(
        200,
        decisionsBody([decisionView({ is_fail_safe: true, fail_safe_cause: 'ml_timeout', triggered_layer: null, iso_score: null, xgb_prob: null, reason: null, kind: 'RESCORE' })])
      )
    );
    renderApp(<DecisionsView />, gw.fetch);
    const row = within((await screen.findAllByRole('listitem'))[0]!);
    expect(row.getAllByText('Fail-safe').length).toBeGreaterThan(0);
    expect(row.getByText('Re-score')).toBeInTheDocument();
    expect(row.getAllByText('n/a')).toHaveLength(2);
    expect(row.getByText(/Fail-safe cause: ml_timeout/)).toBeInTheDocument();
  });

  it('empty log: an honest empty state', async () => {
    renderApp(<DecisionsView />, gateway(() => json(200, decisionsBody([]))).fetch);
    expect(await screen.findByText('No decisions yet')).toBeInTheDocument();
  });

  it('error: message and retry; retry loads the log', async () => {
    let fail = true;
    const gw = gateway(() => (fail ? json(503, { error: 'temporarily_unavailable' }) : json(200, decisionsBody([decisionView()]))));
    renderApp(<DecisionsView />, gw.fetch);
    expect(await screen.findByText("The decision log didn't load")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Quarantine')).toBeInTheDocument();
  });

  it('a malformed body is an error with retry, never a crash', async () => {
    renderApp(<DecisionsView />, gateway(() => json(200, { decisions: [{ nope: true }], next_before: null })).fetch);
    expect(await screen.findByText("The decision log didn't load")).toBeInTheDocument();
  });

  it('Load more asks for the rows before next_before and appends them; the button goes at the last page', async () => {
    const cursor = '2026-11-29T20:00:00.123456Z';
    const gw = gateway((url) =>
      url.includes('before=') ? json(200, decisionsBody([decisionView({ verification_id: 'v-2', receipt: 'SGH99ZZ99' })])) : json(200, decisionsBody([decisionView()], cursor))
    );
    renderApp(<DecisionsView />, gw.fetch);
    await screen.findByText('SGH12ABC34');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('SGH99ZZ99')).toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    expect(gw.urls[1]).toBe(`/api/v1/admin/decisions?limit=50&before=${encodeURIComponent(cursor)}`);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('a failed Load more keeps the rows, says why, and retries the same page', async () => {
    let fail = true;
    const gw = gateway((url) =>
      url.includes('before=')
        ? fail
          ? json(503, { error: 'temporarily_unavailable' })
          : json(200, decisionsBody([decisionView({ verification_id: 'v-2', receipt: 'SGH99ZZ99' })]))
        : json(200, decisionsBody([decisionView()], '2026-11-29T20:00:00.123456Z'))
    );
    renderApp(<DecisionsView />, gw.fetch);
    await screen.findByText('SGH12ABC34');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach SalesMesh");
    expect(rows()).toHaveLength(1);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('SGH99ZZ99')).toBeInTheDocument();
  });

  it('filters by decision and by agent (upper-cased), and clears them', async () => {
    const gw = gateway(() => json(200, decisionsBody([decisionView()])));
    renderApp(<DecisionsView />, gw.fetch);
    await screen.findByText('SGH12ABC34');
    fireEvent.change(screen.getByLabelText('Decision'), { target: { value: 'CLEAR' } });
    await waitFor(() => expect(gw.urls.at(-1)).toBe('/api/v1/admin/decisions?limit=50&decision=CLEAR'));
    fireEvent.change(screen.getByLabelText('Agent code'), { target: { value: 'ag101' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    await waitFor(() => expect(gw.urls.at(-1)).toBe('/api/v1/admin/decisions?limit=50&decision=CLEAR&agent=AG101'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(gw.urls.at(-1)).toBe('/api/v1/admin/decisions?limit=50'));
    expect(screen.getByLabelText('Agent code')).toHaveValue('');
    expect(screen.getByLabelText('Decision')).toHaveValue('all');
  });

  it('a filter with no match says so; a malformed agent code is refused before any request', async () => {
    const gw = gateway(() => json(200, decisionsBody([])));
    renderApp(<DecisionsView />, gw.fetch);
    await screen.findByText('No decisions yet');
    const before = gw.urls.length;
    fireEvent.change(screen.getByLabelText('Agent code'), { target: { value: "AG1'; --" } });
    expect(screen.getByText(/Use letters, digits and hyphens/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filter' })).toBeDisabled();
    expect(gw.urls).toHaveLength(before);
    fireEvent.change(screen.getByLabelText('Decision'), { target: { value: 'REVIEW' } });
    expect(await screen.findByText(/No decision matches these filters/)).toBeInTheDocument();
  });

  it('a failed refresh keeps the last rows and marks them stale', async () => {
    let fail = false;
    const gw = gateway(() => (fail ? json(503, { error: 'temporarily_unavailable' }) : json(200, decisionsBody([decisionView()]))));
    renderApp(<DecisionsView />, gw.fetch);
    await screen.findByText('SGH12ABC34');
    fail = true;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText(/Showing the last update/)).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
  });

  describe('Export CSV', () => {
    it('fetches the filtered CSV with the signed-in client and downloads it as a Blob', async () => {
      const text = 'verification_id,evaluated_at\r\nv-1,2026-11-29T20:00:00.123Z\r\n';
      const gw = gateway((url) => (url.includes('format=csv') ? csv(text) : json(200, decisionsBody([decisionView()]))));
      const blobs: Blob[] = [];
      const create = vi.fn((b: Blob) => (blobs.push(b), 'blob:console'));
      const revoke = vi.fn();
      vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      renderApp(<DecisionsView />, gw.fetch);
      await screen.findByText('SGH12ABC34');
      fireEvent.change(screen.getByLabelText('Decision'), { target: { value: 'QUARANTINE' } });
      await waitFor(() => expect(gw.urls.at(-1)).toContain('decision=QUARANTINE'));
      fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
      await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
      const csvUrl = gw.urls.find((u) => u.includes('format=csv'))!;
      expect(csvUrl).toBe('/api/v1/admin/decisions?format=csv&decision=QUARANTINE');
      const init = gw.inits[gw.urls.indexOf(csvUrl)]!;
      expect((init.headers as Record<string, string>).Accept).toBe('text/csv');
      expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer /);
      expect(blobs).toHaveLength(1);
      expect(await blobs[0]!.text()).toBe(text);
      click.mockRestore();
    });

    it('a failed export shows why and downloads nothing', async () => {
      const gw = gateway((url) => (url.includes('format=csv') ? json(503, { error: 'temporarily_unavailable' }) : json(200, decisionsBody([decisionView()]))));
      const create = vi.fn(() => 'blob:console');
      vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
      renderApp(<DecisionsView />, gw.fetch);
      await screen.findByText('SGH12ABC34');
      fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
      expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach SalesMesh");
      expect(create).not.toHaveBeenCalled();
    });

    it('a JSON body where CSV was expected is refused, not downloaded', async () => {
      const gw = gateway((url) => json(200, url.includes('format=csv') ? { not: 'csv' } : decisionsBody([decisionView()])));
      const create = vi.fn(() => 'blob:console');
      vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
      renderApp(<DecisionsView />, gw.fetch);
      await screen.findByText('SGH12ABC34');
      fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
      expect(create).not.toHaveBeenCalled();
    });
  });
});
