/** GET /api/v1/system/info without a database or an ml-engine: RBAC, shape, ledger status, model card and its failure modes. */

import crypto from 'crypto';
import express from 'express';
import { signAccessToken } from '../src/auth/tokens';
import { SystemController } from '../src/controllers/system.controller';
import { ledgerSnapshot } from '../src/repositories/system.repository';
import { createSystemRouter } from '../src/routes/system.routes';
import { ledgerInfo, ModelInfoClient, parseModelInfo, MODEL_CACHE_MS, MODEL_FAILURE_CACHE_MS } from '../src/services/system_info.service';
import { listen } from './support/http';

const MODEL_BODY = {
  model_version: 'v1.1.0',
  model_sha256: 'a'.repeat(64),
  feature_columns: ['velocity_v_i', 'split_ratio_r_s', 'entropy_gaps', 'agent_zscore', 'amount_to_median_ratio', 'recipient_reuse_count'],
  thresholds: { quarantine_isolation_threshold: 0.72, quarantine_xgb_threshold: 0.85, filter_isolation_threshold: 0.45, review_xgb_threshold: 0.5 },
  review_xgb_threshold: 0.5,
  training_metadata: { trained_at: '2026-11-11T12:15:00Z', dataset_rows: 86528, library_versions: { xgboost: '2.1.3' } },
  library_versions: { 'scikit-learn': '1.6.1', xgboost: '2.1.3' },
  shap_attribution_units: 'xgboost_log_odds_margin_uncalibrated',
  decision_policy: {},
};
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

const SNAP = { pending: 0, failed: 0, oldestPendingAt: null, committedEscrows: 9, lastCommitted: { blockNumber: 42, txId: 'ab12', at: new Date('2026-11-29T20:00:00Z') } };

/** Routes the three ledger reads by their SQL. */
function db(over: { outbox?: Record<string, unknown>; last?: Record<string, unknown> | null; fail?: boolean } = {}) {
  const query = jest.fn(async (sql: string) => {
    if (over.fail) throw new Error('connection refused');
    if (sql.includes('FROM ledger_outbox WHERE status IN')) return { rows: [{ pending: 2, failed: 0, oldest_pending_at: null, ...over.outbox }] };
    if (sql.includes('count(*)::int AS n FROM escrow_accounts')) return { rows: [{ n: 9 }] };
    if (sql.includes('ORDER BY e.ledger_block_number DESC')) {
      return { rows: over.last === null ? [] : [{ ledger_block_number: '42', ledger_tx_id: 'ab12', committed_at: new Date('2026-11-29T20:00:00Z'), ...over.last }] };
    }
    throw new Error(`unexpected SQL: ${sql}`);
  });
  return { query };
}

const bearer = async (role: 'MERCHANT_ADMIN' | 'SALES_AGENT') => ({
  Authorization: `Bearer ${(await signAccessToken({ userId: crypto.randomUUID(), role, pinChangeRequired: false })).token}`,
});

async function server(d: ReturnType<typeof db>, model: { get: () => Promise<unknown> }) {
  const app = express();
  app.use('/api/v1/system', createSystemRouter(new SystemController(d as never, model as never)));
  return listen(app);
}

describe('GET /system/info', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    jest.restoreAllMocks();
  });

  it('agent and admin both get the contract shape, no-store, and no secret or phone', async () => {
    process.env.FABRIC_ENABLED = 'true';
    process.env.STK_ENABLED = 'true';
    process.env.PAYOUTS_ENABLED = 'true';
    process.env.DARAJA_ENVIRONMENT = 'sandbox';
    process.env.AWS_REGION = 'eu-north-1';
    const d = db();
    const srv = await server(d, { get: async () => parseModelInfo(MODEL_BODY) });
    const [a, m] = [await srv.request('GET', '/api/v1/system/info', { headers: await bearer('SALES_AGENT') }), await srv.request('GET', '/api/v1/system/info', { headers: await bearer('MERCHANT_ADMIN') })];
    await srv.close();
    expect([a.status, m.status]).toEqual([200, 200]);
    expect(a.headers['cache-control']).toBe('no-store');
    expect(a.body.environment).toEqual({ daraja: 'sandbox', stk_enabled: true, payouts_enabled: true, fabric_enabled: true, region: 'eu-north-1' });
    expect(a.body.build).toEqual({ gateway_version: '1.0.0', node: process.version });
    expect(a.body.model).toMatchObject({
      version: 'v1.1.0',
      sha256: 'a'.repeat(64),
      loaded: true,
      thresholds: { quarantine_isolation_threshold: 0.72, quarantine_xgb_threshold: 0.85, filter_isolation_threshold: 0.45, review_xgb_threshold: 0.5 },
      library_versions: { 'scikit-learn': '1.6.1', xgboost: '2.1.3' },
      trained_at: '2026-11-11T12:15:00Z',
      dataset_rows: 86528,
      shap_units: 'xgboost_log_odds_margin_uncalibrated',
    });
    expect(a.body.model.feature_columns).toHaveLength(6);
    expect(a.body.ledger).toEqual({
      enabled: true,
      status: 'ok',
      channel: 'commissionchannel',
      outbox: { pending: 2, failed: 0, oldest_pending_at: null },
      last_committed: { block_number: 42, tx_id: 'ab12', at: '2026-11-29T20:00:00.000Z' },
      committed_escrows: 9,
    });
    expect(Date.parse(a.body.generated_at)).not.toBeNaN();
    expect(JSON.stringify(a.body)).not.toMatch(/PASSKEY|SECRET|HMAC|254\d{9}/);
  });

  it('401 without a valid token, and the database is never queried', async () => {
    const d = db();
    const srv = await server(d, { get: async () => null });
    const none = await srv.request('GET', '/api/v1/system/info');
    const bad = await srv.request('GET', '/api/v1/system/info', { headers: { Authorization: 'Bearer a.b.c' } });
    await srv.close();
    expect([none.status, bad.status]).toEqual([401, 401]);
    expect(d.query).not.toHaveBeenCalled();
  });

  it('model null (engine unreachable) still returns the ledger', async () => {
    const srv = await server(db(), { get: async () => null });
    const r = await srv.request('GET', '/api/v1/system/info', { headers: await bearer('SALES_AGENT') });
    await srv.close();
    expect(r.status).toBe(200);
    expect(r.body.model).toBeNull();
    expect(r.body.ledger.committed_escrows).toBe(9);
  });

  it('a database failure is 503 temporarily_unavailable and logs only the message', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const srv = await server(db({ fail: true }), { get: async () => null });
    const r = await srv.request('GET', '/api/v1/system/info', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ error: 'temporarily_unavailable' });
    expect(log).toHaveBeenCalledWith('[System] request failed:', 'connection refused');
  });

  it('no committed escrow yet: last_committed is null', async () => {
    const srv = await server(db({ last: null }), { get: async () => null });
    const r = await srv.request('GET', '/api/v1/system/info', { headers: await bearer('SALES_AGENT') });
    await srv.close();
    expect(r.body.ledger.last_committed).toBeNull();
  });

  it('production only when DARAJA_ENVIRONMENT says so; the flags default to off', async () => {
    delete process.env.STK_ENABLED;
    delete process.env.PAYOUTS_ENABLED;
    delete process.env.FABRIC_ENABLED;
    delete process.env.AWS_REGION;
    process.env.DARAJA_ENVIRONMENT = ' Production ';
    const srv = await server(db(), { get: async () => null });
    const r = await srv.request('GET', '/api/v1/system/info', { headers: await bearer('SALES_AGENT') });
    await srv.close();
    expect(r.body.environment).toEqual({ daraja: 'production', stk_enabled: false, payouts_enabled: false, fabric_enabled: false, region: null });
    expect(r.body.ledger.status).toBe('disabled');
  });
});

describe('ledger status', () => {
  const now = new Date('2026-11-30T03:00:00Z');
  const on = { FABRIC_ENABLED: 'true' } as NodeJS.ProcessEnv;

  it('disabled when Fabric is off, whatever the outbox holds', () => {
    expect(ledgerInfo({ ...SNAP, failed: 3 }, {} as NodeJS.ProcessEnv, now).status).toBe('disabled');
  });
  it('degraded on a failed row, or a pending row older than 10 minutes; ok otherwise (and at exactly 10 minutes)', () => {
    expect(ledgerInfo({ ...SNAP, failed: 1 }, on, now).status).toBe('degraded');
    expect(ledgerInfo({ ...SNAP, pending: 1, oldestPendingAt: new Date(now.getTime() - 10 * 60_000 - 1) }, on, now).status).toBe('degraded');
    expect(ledgerInfo({ ...SNAP, pending: 1, oldestPendingAt: new Date(now.getTime() - 10 * 60_000) }, on, now).status).toBe('ok');
    expect(ledgerInfo(SNAP, on, now).status).toBe('ok');
  });
  it('FABRIC_CHANNEL overrides the default channel', () => {
    expect(ledgerInfo(SNAP, { FABRIC_CHANNEL: ' mychannel ' } as NodeJS.ProcessEnv, now).channel).toBe('mychannel');
  });
});

describe('ledgerSnapshot', () => {
  it('maps the three reads (BIGINT block as a number) and defaults an empty database', async () => {
    const s = await ledgerSnapshot(db({ outbox: { pending: 1, failed: 2, oldest_pending_at: new Date('2026-11-30T02:00:00Z') } }) as never);
    expect(s).toEqual({ pending: 1, failed: 2, oldestPendingAt: new Date('2026-11-30T02:00:00Z'), committedEscrows: 9, lastCommitted: { blockNumber: 42, txId: 'ab12', at: new Date('2026-11-29T20:00:00Z') } });
    const e = await ledgerSnapshot({ query: async () => ({ rows: [] }) } as never);
    expect(e).toEqual({ pending: 0, failed: 0, oldestPendingAt: null, committedEscrows: 0, lastCommitted: null });
  });
});

describe('parseModelInfo', () => {
  it('reads trained_at and dataset_rows from training_metadata, null when absent', () => {
    expect(parseModelInfo(MODEL_BODY)).toMatchObject({ trained_at: '2026-11-11T12:15:00Z', dataset_rows: 86528 });
    const bare = parseModelInfo({ ...MODEL_BODY, training_metadata: {}, shap_attribution_units: undefined });
    expect(bare).toMatchObject({ trained_at: null, dataset_rows: null, shap_units: null });
  });
  it('falls back to the top-level review threshold', () => {
    const { review_xgb_threshold: _drop, ...t } = MODEL_BODY.thresholds;
    expect(parseModelInfo({ ...MODEL_BODY, thresholds: t })?.thresholds.review_xgb_threshold).toBe(0.5);
  });
  it.each([
    ['not an object', 'nope'],
    ['no version', { ...MODEL_BODY, model_version: '' }],
    ['no digest', { ...MODEL_BODY, model_sha256: 5 }],
    ['a threshold missing', { ...MODEL_BODY, thresholds: { quarantine_isolation_threshold: 0.7 } }],
    ['a threshold NaN-ish', { ...MODEL_BODY, thresholds: { ...MODEL_BODY.thresholds, quarantine_xgb_threshold: null } }],
    ['feature_columns wrong', { ...MODEL_BODY, feature_columns: [1, 2] }],
  ])('rejects %s', (_n, body) => {
    expect(parseModelInfo(body)).toBeNull();
  });
});

describe('ModelInfoClient', () => {
  const env = { ML_SERVICE_URL: 'http://ml:8000/' } as NodeJS.ProcessEnv;

  it('calls <ML_SERVICE_URL>/model/info and caches the card for 60 s', async () => {
    let t = 1_000;
    const f = jest.fn(async () => ok(MODEL_BODY));
    const c = new ModelInfoClient(f as never, env, () => t);
    expect((await c.get())?.version).toBe('v1.1.0');
    t += MODEL_CACHE_MS - 1;
    await c.get();
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]).toEqual(['http://ml:8000/model/info', expect.objectContaining({ headers: { Accept: 'application/json' } })]);
    t += 1;
    await c.get();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('never throws: a refused call, a 503 and a bad body are all null, retried after 10 s', async () => {
    let t = 1_000;
    const replies = [
      () => Promise.reject(new TypeError('fetch failed')),
      () => Promise.resolve({ ok: false, status: 503, json: async () => ({ error: 'model_not_loaded' }) } as unknown as Response),
      () => Promise.resolve(ok({ model_version: 'v1' })),
      () => Promise.resolve(ok(MODEL_BODY)),
    ];
    const f = jest.fn(() => replies.shift()!());
    const c = new ModelInfoClient(f as never, env, () => t);
    for (let i = 0; i < 3; i++) {
      expect(await c.get()).toBeNull();
      t += MODEL_FAILURE_CACHE_MS - 1;
      expect(await c.get()).toBeNull(); // still cached
      expect(f).toHaveBeenCalledTimes(i + 1);
      t += 1;
    }
    expect((await c.get())?.version).toBe('v1.1.0');
  });

  it('gives up after 2 seconds (aborts the call) and answers null', async () => {
    jest.useFakeTimers();
    try {
      const f = jest.fn((_u: string, init: RequestInit) => new Promise<Response>((_r, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))));
      const c = new ModelInfoClient(f as never, env);
      const p = c.get();
      await jest.advanceTimersByTimeAsync(2_000);
      expect(await p).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('concurrent callers share one call', async () => {
    const f = jest.fn(async () => ok(MODEL_BODY));
    const c = new ModelInfoClient(f as never, env);
    await Promise.all([c.get(), c.get(), c.get()]);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
