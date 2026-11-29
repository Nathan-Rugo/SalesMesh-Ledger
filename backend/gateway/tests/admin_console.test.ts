/** GET /api/v1/admin/overview and /decisions without a database: RBAC on the route, validation, shape and CSV in the controller. */

import crypto from 'crypto';
import express from 'express';
import { signAccessToken } from '../src/auth/tokens';
import { AdminConsoleController, CSV_COLUMNS, decisionJson, isIsoTimestamp } from '../src/controllers/admin_console.controller';
import { createAdminConsoleRouter } from '../src/routes/admin_console.routes';
import { listen } from './support/http';

type Rows = Record<string, unknown>[];

const day = (date: string, o: Record<string, unknown> = {}) => ({ date, clear: 0, quarantine: 0, review: 0, fail_safe: 0, xgb_sum: 0, xgb_n: 0, ...o });
const event = (o: Record<string, unknown> = {}) => ({
  verification_id: '11111111-1111-4111-8111-111111111111',
  evaluated_at: new Date('2026-11-29T20:00:00.123Z'),
  cursor: '2026-11-29T20:00:00.123456Z',
  mpesa_receipt_id: 'SGH12ABC34',
  agent_code: 'AG101',
  full_name: 'Wanjiku Mwangi',
  cents: '100',
  decision: 'QUARANTINE',
  triggered_layer: 2,
  layer2_adjudicated: true,
  isolation_forest_score: 0.62,
  xgboost_fraud_prob: 1,
  model_version: 'v1.1.0',
  is_fail_safe: false,
  fail_safe_cause: null,
  reason: 'Layer 2 calibrated',
  kind: 'INITIAL',
  escrow_status: 'QUARANTINED',
  quarantine_reason: 'model_decision',
  hold_hours: null,
  ...o,
});

/** A database that answers each query by the table it reads. */
function fakeDb(answers: { decisions?: Rows; days?: Rows; escrow?: Rows } = {}) {
  const query = jest.fn(async (sql: string, _values?: unknown[]) => {
    if (sql.includes('FROM sales_agents a') && sql.includes('activated')) return { rows: [{ total: 4, activated: 3, disabled: 1 }] };
    if (sql.includes('FROM transactions t') && sql.includes('today_count'))
      return { rows: [{ today_count: 3, today_cents: '1200', window_count: 20, window_cents: '20050' }] };
    if (sql.includes('generate_series')) return { rows: answers.days ?? [] };
    if (sql.includes('FROM escrow_accounts e') && sql.includes('GROUP BY')) return { rows: answers.escrow ?? [] };
    if (sql.includes('FROM payouts p')) return { rows: [{ paid_count: 1, paid_cents: '15000', unresolved: 2 }] };
    if (sql.includes('FROM verification_events v')) return { rows: answers.decisions ?? [] };
    throw new Error(`unexpected sql: ${sql.slice(0, 60)}`);
  });
  return { query };
}

async function server(db = fakeDb()) {
  const app = express();
  app.use('/api/v1/admin', createAdminConsoleRouter(new AdminConsoleController(db as never)));
  return { srv: await listen(app), db };
}
const bearer = async (role: 'MERCHANT_ADMIN' | 'SALES_AGENT') => ({
  Authorization: `Bearer ${(await signAccessToken({ userId: crypto.randomUUID(), role, pinChangeRequired: false })).token}`,
});
const get = async (path: string, db = fakeDb(), role: 'MERCHANT_ADMIN' | 'SALES_AGENT' = 'MERCHANT_ADMIN') => {
  const { srv } = await server(db);
  try {
    return await srv.request('GET', path, { headers: await bearer(role) });
  } finally {
    await srv.close();
  }
};

describe('RBAC', () => {
  it.each(['/api/v1/admin/overview', '/api/v1/admin/decisions'])('%s: agent 403, no token 401, database untouched', async (path) => {
    const { srv, db } = await server();
    const a = await srv.request('GET', path, { headers: await bearer('SALES_AGENT') });
    const b = await srv.request('GET', path);
    await srv.close();
    expect([a.status, b.status]).toEqual([403, 401]);
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('GET /admin/overview', () => {
  it('maps the counts, sums the window, averages only scored events, and sets no-store', async () => {
    const days = [
      day('2026-11-24', { clear: 2, quarantine: 1, xgb_sum: 1.2, xgb_n: 3 }),
      day('2026-11-25'),
      day('2026-11-26', { clear: 1, review: 1, fail_safe: 1, xgb_sum: 0.4, xgb_n: 1 }),
    ];
    const escrow = [
      { status: 'HELD', n: 3, cents: '300' },
      { status: 'QUARANTINED', n: 6, cents: '600' },
      { status: 'RELEASED', n: 2, cents: '250' },
    ];
    const r = await get('/api/v1/admin/overview', fakeDb({ days, escrow }));
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    const { generated_at, ...rest } = r.body;
    expect(Number.isNaN(Date.parse(generated_at))).toBe(false);
    expect(rest).toEqual({
      window_days: 7,
      agents: { total: 4, activated: 3, disabled: 1 },
      transactions: { today: { count: 3, amount: 12 }, window: { count: 20, amount: 200.5 } },
      decisions: {
        window: { clear: 3, quarantine: 1, review: 1, fail_safe: 1 },
        by_day: [
          { date: '2026-11-24', clear: 2, quarantine: 1, review: 0 },
          { date: '2026-11-25', clear: 0, quarantine: 0, review: 0 },
          { date: '2026-11-26', clear: 1, quarantine: 0, review: 1 },
        ],
      },
      escrow: {
        held: { count: 3, amount: 3 },
        quarantined: { count: 6, amount: 6 },
        released_window: { count: 2, amount: 2.5 },
        claimed_window: { count: 0, amount: 0 },
      },
      risk: { avg_xgb_prob_window: 0.4 },
      payouts: { paid_window: { count: 1, amount: 150 }, unresolved: 2 },
    });
  });

  it('avg_xgb_prob_window is null when nothing was scored', async () => {
    const r = await get('/api/v1/admin/overview', fakeDb({ days: [day('2026-11-30', { clear: 1 })] }));
    expect(r.body.risk).toEqual({ avg_xgb_prob_window: null });
  });

  it('database failure: 503 temporarily_unavailable, nothing but the message logged', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const db = { query: jest.fn(async () => Promise.reject(new Error('connection refused'))) };
    const r = await get('/api/v1/admin/overview', db as never);
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ error: 'temporarily_unavailable' });
    expect(spy).toHaveBeenCalledWith('[AdminConsole] request failed:', 'connection refused');
    spy.mockRestore();
  });
});

describe('GET /admin/decisions', () => {
  it('shape: snake_case, no phone, ISO timestamps, no next_before on the last page', async () => {
    const db = fakeDb({ decisions: [event(), event({ verification_id: '22222222-2222-4222-8222-222222222222', decision: 'CLEAR', escrow_status: null })] });
    const r = await get('/api/v1/admin/decisions', db);
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body.next_before).toBeNull();
    expect(r.body.decisions[0]).toEqual({
      verification_id: '11111111-1111-4111-8111-111111111111',
      evaluated_at: '2026-11-29T20:00:00.123Z',
      receipt: 'SGH12ABC34',
      agent_code: 'AG101',
      agent_name: 'Wanjiku Mwangi',
      amount: 1,
      decision: 'QUARANTINE',
      triggered_layer: 2,
      layer2_adjudicated: true,
      iso_score: 0.62,
      xgb_prob: 1,
      model_version: 'v1.1.0',
      is_fail_safe: false,
      fail_safe_cause: null,
      reason: 'Layer 2 calibrated',
      escrow_status: 'QUARANTINED',
      quarantine_reason: 'model_decision',
      hold_hours: null,
      kind: 'INITIAL',
    });
    expect(JSON.stringify(r.body)).not.toMatch(/msisdn|phone/i);
  });

  it('defaults: limit 50 (+1 probe row), no filters; the filters are passed as parameters, agent upper-cased', async () => {
    const db = fakeDb();
    await get('/api/v1/admin/decisions', db);
    await get('/api/v1/admin/decisions?limit=10&before=2026-11-29T20:00:00.123456Z&decision=REVIEW&agent=ag101', db);
    expect(db.query.mock.calls[0][1]).toEqual([null, null, null, 51]);
    expect(db.query.mock.calls[1][1]).toEqual(['2026-11-29T20:00:00.123456Z', 'REVIEW', 'AG101', 11]);
    // user input is never in the SQL text
    expect(db.query.mock.calls[1][0]).not.toMatch(/REVIEW|AG101|2026/);
  });

  it('keyset pagination: a full page returns next_before from the last returned row, not the probe row', async () => {
    const rows = [
      event({ verification_id: 'a', cursor: '2026-11-29T20:00:03.000001Z' }),
      event({ verification_id: 'b', cursor: '2026-11-29T20:00:02.000002Z' }),
      event({ verification_id: 'c', cursor: '2026-11-29T20:00:01.000003Z' }),
    ];
    const r = await get('/api/v1/admin/decisions?limit=2', fakeDb({ decisions: rows }));
    expect(r.body.decisions.map((d: { verification_id: string }) => d.verification_id)).toEqual(['a', 'b']);
    expect(r.body.next_before).toBe('2026-11-29T20:00:02.000002Z');
    const last = await get('/api/v1/admin/decisions?limit=3', fakeDb({ decisions: rows }));
    expect(last.body.decisions).toHaveLength(3);
    expect(last.body.next_before).toBeNull();
  });

  it.each([
    'limit=0',
    'limit=201',
    'limit=-1',
    'limit=abc',
    'limit=10.5',
    'limit=1e2',
    'limit=',
    'limit=5&limit=6',
    'before=yesterday',
    'before=2026-11-29',
    'before=2026-02-30T00:00:00Z',
    'before=2026-11-29T25:00:00Z',
    'before=2026-11-29T20:00:00',
    `before=${encodeURIComponent("2026-11-29T20:00:00Z'; select 1;--")}`,
    'decision=clear',
    'decision=APPROVED',
    `agent=${encodeURIComponent("AG1'--")}`,
    'agent=THIRTEEN-CHARS',
    'agent=',
    'format=xml',
    'format=csv&limit=1001',
  ])('rejects %s with 400 invalid_request and never queries', async (qs) => {
    const db = fakeDb();
    const r = await get(`/api/v1/admin/decisions?${qs}`, db);
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: 'invalid_request' });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('accepts the bounds: limit 1 and 200, and 1000 for csv', async () => {
    const db = fakeDb();
    const codes = [
      (await get('/api/v1/admin/decisions?limit=1', db)).status,
      (await get('/api/v1/admin/decisions?limit=200', db)).status,
      (await get('/api/v1/admin/decisions?limit=201&format=csv', db)).status,
      (await get('/api/v1/admin/decisions?limit=1000&format=csv', db)).status,
      (await get('/api/v1/admin/decisions?before=2026-11-29T20:00:00Z', db)).status,
    ];
    expect(codes).toEqual([200, 200, 200, 200, 200]);
  });

  it('database failure: 503', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const r = await get('/api/v1/admin/decisions', { query: jest.fn(async () => Promise.reject(new Error('boom'))) } as never);
    spy.mockRestore();
    expect([r.status, r.body]).toEqual([503, { error: 'temporarily_unavailable' }]);
  });
});

describe('GET /admin/decisions?format=csv', () => {
  it('headers, header row in the JSON key order, RFC 4180 quoting and the formula guard', async () => {
    const db = fakeDb({
      decisions: [
        event({ reason: '=HYPERLINK("http://evil","x")' }),
        event({ verification_id: 'b', reason: 'high velocity, split payments', full_name: '@cmd' }),
        event({ verification_id: 'c', reason: 'line one\nline two', fail_safe_cause: '-1+1', xgboost_fraud_prob: -0.5 }),
        event({ verification_id: 'd', reason: null, escrow_status: null }),
      ],
    });
    const r = await get('/api/v1/admin/decisions?format=csv', db);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(r.headers['content-disposition']).toMatch(/^attachment; filename="decisions-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(r.headers['cache-control']).toBe('no-store');
    // the CSV default limit is the CSV maximum
    expect(db.query.mock.calls[0][1]).toEqual([null, null, null, 1001]);
    const lines = (r.body as string).split('\r\n');
    expect(lines[0]).toBe(CSV_COLUMNS.join(','));
    expect(lines[1]).toContain(`"'=HYPERLINK(""http://evil"",""x"")"`);
    expect(lines[2]).toContain(`"high velocity, split payments",`);
    expect(lines[2]).toContain(`,'@cmd,`);
    expect(r.body).toContain(`"line one\nline two"`);
    expect(r.body).toContain(`,'-1+1,`);
    expect(r.body).toContain(',-0.5,'); // a plain negative number is data, not a formula
    expect(lines).toHaveLength(6); // header + 4 rows (one has an embedded newline) + the final line end
  });

  it('an empty export is just the header row', async () => {
    const r = await get('/api/v1/admin/decisions?format=csv', fakeDb());
    expect(r.body).toBe(`${CSV_COLUMNS.join(',')}\r\n`);
  });

  it('CSV_COLUMNS are exactly the JSON keys in order', () => {
    const json = decisionJson({
      verificationId: 'x', evaluatedAt: new Date(0), receipt: 'r', agentCode: null, agentName: 'n', amount: 0, decision: 'CLEAR', triggeredLayer: null,
      layer2Adjudicated: null, isoScore: null, xgbProb: null, modelVersion: 'v', isFailSafe: false, failSafeCause: null, reason: null, escrowStatus: null,
      quarantineReason: null, holdHours: null, kind: 'INITIAL',
    });
    expect([...CSV_COLUMNS]).toEqual(Object.keys(json));
  });
});

describe('isIsoTimestamp', () => {
  it.each([
    ['2026-11-29T20:00:00Z', true],
    ['2026-11-29T20:00:00.5Z', true],
    ['2026-11-29T20:00:00.123456Z', true],
    ['2026-11-29T23:00:00+03:00', true],
    ['2026-02-29T00:00:00Z', false],
    ['2024-02-29T00:00:00Z', true],
    ['2026-13-01T00:00:00Z', false],
    ['2026-11-29 20:00:00Z', false],
    ['1999-01-01T00:00:00Z', false],
    ['2026-11-29T20:00:00.1234567Z', false],
  ])('%s -> %s', (s, ok) => expect(isIsoTimestamp(s)).toBe(ok));
});
