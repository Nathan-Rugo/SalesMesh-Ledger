/** GET /api/v1/admin/agents/:code without a database: RBAC, code validation, masking, shape, no refs, 404 and 503. */

import crypto from 'crypto';
import express from 'express';
import { signAccessToken } from '../src/auth/tokens';
import { AdminAgentsController } from '../src/controllers/admin_agents.controller';
import { createAdminAgentsRouter } from '../src/routes/admin_agents.routes';
import { listen } from './support/http';

const AGENT_ID = '11111111-2222-3333-4444-555555555555';
const SECRET_REF = 'operator:11111111-2222-3333-4444-555555555555:TICKET-77';

const profile = (o: Record<string, unknown> = {}) => ({
  agent_id: AGENT_ID,
  agent_code: 'AG101',
  full_name: 'Wanjiku Mwangi',
  phone_number: '254712345678',
  disabled: false,
  activated: true,
  member_since: new Date('2026-10-01T06:00:00.000Z'),
  trust_rating: 0.1,
  scored_txn_count: 3,
  outlet_code: 'OUT-NBI-01',
  region: 'Nairobi',
  monthly_baseline: 150000,
  ...o,
});

const decisionRow = (o: Record<string, unknown> = {}) => ({
  verification_id: 'v-1',
  evaluated_at: new Date('2026-11-29T20:00:00.000Z'),
  mpesa_receipt_id: 'SGH12ABC34',
  amount: 1,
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

interface Fixture {
  profile?: unknown[];
  events?: unknown[];
  escrow?: unknown[];
  payouts?: unknown[];
  decisions?: unknown[];
  fail?: boolean;
}

/** A Db double that answers by the table the SQL reads, and records every call. */
function server(f: Fixture = {}) {
  const db = {
    query: jest.fn(async (sql: string) => {
      if (f.fail) throw new Error('connection refused');
      if (sql.includes('FROM sales_agents a')) return { rows: f.profile ?? [profile()] };
      if (sql.includes('FROM agent_trust_events')) {
        return {
          rows: f.events ?? [
            { created_at: new Date('2026-11-29T21:00:00.000Z'), cause: 'OPERATOR_ADJUST', old_rating: 0.5, new_rating: 0.1, delta: -0.4, detail: 'demo: low-trust scenario' },
          ],
        };
      }
      if (sql.includes('FROM escrow_accounts e JOIN transactions')) {
        return { rows: f.escrow ?? [{ status: 'HELD', n: 1, amount: 1 }, { status: 'QUARANTINED', n: 1, amount: 2 }] };
      }
      if (sql.includes('FROM payouts')) return { rows: f.payouts ?? [{ paid_total: 0, last_paid_at: null, unresolved: 0 }] };
      if (sql.includes('FROM verification_events')) return { rows: f.decisions ?? [decisionRow()] };
      throw new Error(`unexpected SQL: ${sql}`);
    }),
  };
  const app = express();
  app.use('/api/v1/admin', createAdminAgentsRouter(new AdminAgentsController(db as never)));
  return listen(app).then((srv) => ({ srv, db }));
}

const bearer = async (role: 'MERCHANT_ADMIN' | 'SALES_AGENT') => ({
  Authorization: `Bearer ${(await signAccessToken({ userId: crypto.randomUUID(), role, pinChangeRequired: false })).token}`,
});

describe('GET /admin/agents/:code', () => {
  it('admin: the contract shape, masked phone, zero-filled escrow, decisions with the agent identity', async () => {
    const { srv } = await server();
    const r = await srv.request('GET', '/api/v1/admin/agents/AG101', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toEqual({
      agent: {
        agent_code: 'AG101',
        full_name: 'Wanjiku Mwangi',
        msisdn: '2547******78',
        activated: true,
        disabled: false,
        member_since: '2026-10-01T06:00:00.000Z',
        outlet: { code: 'OUT-NBI-01', region: 'Nairobi', monthly_baseline: 150000 },
      },
      trust: {
        rating: 0.1,
        scored_txn_count: 3,
        history: [{ at: '2026-11-29T21:00:00.000Z', cause: 'OPERATOR_ADJUST', old: 0.5, new: 0.1, delta: -0.4, detail: 'demo: low-trust scenario' }],
      },
      escrow: {
        held: { count: 1, amount: 1 },
        quarantined: { count: 1, amount: 2 },
        released: { count: 0, amount: 0 },
        claimed: { count: 0, amount: 0 },
        remitted: { count: 0, amount: 0 },
      },
      payouts: { paid_total: 0, last_paid_at: null, unresolved: 0 },
      recent_decisions: [
        {
          verification_id: 'v-1',
          evaluated_at: '2026-11-29T20:00:00.000Z',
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
        },
      ],
    });
  });

  it('never returns the raw phone, the agent id or a trust-event ref', async () => {
    const { srv } = await server({
      events: [{ created_at: new Date('2026-11-29T21:00:00.000Z'), cause: 'OPERATOR_ADJUST', ref: SECRET_REF, old_rating: 0.5, new_rating: 0.1, delta: -0.4, detail: null }],
    });
    const r = await srv.request('GET', '/api/v1/admin/agents/AG101', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    const text = JSON.stringify(r.body);
    expect(text).not.toContain('254712345678');
    expect(text).not.toContain(AGENT_ID);
    expect(text).not.toContain(SECRET_REF);
    expect(r.body.trust.history[0]).not.toHaveProperty('ref');
  });

  it('matches the code upper-cased and parameterised', async () => {
    const { srv, db } = await server();
    await srv.request('GET', '/api/v1/admin/agents/%20ag101', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    const [sql, params] = db.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(params).toEqual(['AG101']);
    expect(sql).not.toContain('AG101');
    // The follow-up reads use the agent id found, never the code from the URL.
    for (const c of db.query.mock.calls.slice(1)) expect((c as unknown as [string, unknown[]])[1][0]).toBe(AGENT_ID);
  });

  it('an agent with no activity: empty history, zero totals, no outlet', async () => {
    const { srv } = await server({ profile: [profile({ outlet_code: null, region: null, monthly_baseline: null, member_since: null })], events: [], escrow: [], decisions: [] });
    const r = await srv.request('GET', '/api/v1/admin/agents/AG101', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    expect(r.body.agent.outlet).toBeNull();
    expect(r.body.agent.member_since).toBeNull();
    expect(r.body.trust.history).toEqual([]);
    expect(r.body.recent_decisions).toEqual([]);
    expect(r.body.escrow.held).toEqual({ count: 0, amount: 0 });
  });

  it('payouts: paid total, last paid time and unresolved count', async () => {
    const { srv } = await server({ payouts: [{ paid_total: 1500, last_paid_at: new Date('2026-11-28T10:00:00.000Z'), unresolved: 1 }] });
    const r = await srv.request('GET', '/api/v1/admin/agents/AG101', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    expect(r.body.payouts).toEqual({ paid_total: 1500, last_paid_at: '2026-11-28T10:00:00.000Z', unresolved: 1 });
  });

  it('unknown code: 404 not_found', async () => {
    const { srv } = await server({ profile: [] });
    const r = await srv.request('GET', '/api/v1/admin/agents/AG999', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    expect([r.status, r.body]).toEqual([404, { error: 'not_found' }]);
  });

  it.each([['x'.repeat(33)], ['AG%2001'], ['AG%00'], ['A%27%3B--'], ['%20%20']])('malformed code %s: 404 and the database is never queried', async (code) => {
    const { srv, db } = await server();
    const r = await srv.request('GET', `/api/v1/admin/agents/${code}`, { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    expect([r.status, r.body]).toEqual([404, { error: 'not_found' }]);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('agent token 403 and no token 401, and the database is never queried', async () => {
    const { srv, db } = await server();
    const a = await srv.request('GET', '/api/v1/admin/agents/AG101', { headers: await bearer('SALES_AGENT') });
    const b = await srv.request('GET', '/api/v1/admin/agents/AG101');
    await srv.close();
    expect([a.status, b.status]).toEqual([403, 401]);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('a database failure: 503 temporarily_unavailable, no detail leaked', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { srv } = await server({ fail: true });
    const r = await srv.request('GET', '/api/v1/admin/agents/AG101', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    expect([r.status, r.body]).toEqual([503, { error: 'temporarily_unavailable' }]);
    expect(spy).toHaveBeenCalledWith('[AdminAgents] request failed:', 'connection refused');
    spy.mockRestore();
  });
});
