/** GET /api/v1/admin/agents without a database: RBAC on the route, masking and shape in the controller. */

import crypto from 'crypto';
import express from 'express';
import { signAccessToken } from '../src/auth/tokens';
import { AdminController } from '../src/controllers/admin.controller';
import { createAdminRouter } from '../src/routes/admin.routes';
import { listen } from './support/http';

const row = (o: Record<string, unknown> = {}) => ({
  agent_code: 'AG1',
  full_name: 'Jane Wanjiku',
  phone_number: '254712345678',
  disabled: false,
  activated: true,
  dest_status: 'ACTIVE',
  dest_msisdn: '254799999999',
  trust_rating: 0.5,
  scored_txn_count: 3,
  outlet_code: 'OUT-NBI-01',
  region: 'Nairobi',
  last_activity_at: new Date('2026-11-29T20:00:00.000Z'),
  escrow_held: 1,
  escrow_quarantined: 2,
  lifetime_commission: 12.5,
  ...o,
});
// Demo console (4a): the additive fields the directory now carries.
const extras = {
  trust_rating: 0.5,
  scored_txn_count: 3,
  outlet: { code: 'OUT-NBI-01', region: 'Nairobi' },
  last_activity_at: '2026-11-29T20:00:00.000Z',
  escrow: { held: 1, quarantined: 2 },
  lifetime_commission: 12.5,
};

async function server(rows: unknown[]) {
  const db = { query: jest.fn(async () => ({ rows })) };
  const app = express();
  app.use('/api/v1/admin', createAdminRouter(new AdminController(undefined, db as never)));
  return { srv: await listen(app), db };
}
const bearer = async (role: 'MERCHANT_ADMIN' | 'SALES_AGENT') => ({
  Authorization: `Bearer ${(await signAccessToken({ userId: crypto.randomUUID(), role, pinChangeRequired: false })).token}`,
});

describe('GET /admin/agents', () => {
  it('admin: masked phones only, snake_case shape', async () => {
    const { srv } = await server([
      row(),
      row({
        agent_code: null,
        activated: false,
        disabled: true,
        dest_status: null,
        dest_msisdn: null,
        trust_rating: null,
        scored_txn_count: 0,
        outlet_code: null,
        region: null,
        last_activity_at: null,
        escrow_held: 0,
        escrow_quarantined: 0,
        lifetime_commission: 0,
      }),
    ]);
    const r = await srv.request('GET', '/api/v1/admin/agents', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    expect(r.status).toBe(200);
    expect(r.body.agents).toEqual([
      { agent_code: 'AG1', full_name: 'Jane Wanjiku', msisdn: '2547******78', activated: true, disabled: false, payout: { status: 'ACTIVE', msisdn: '2547******99' }, ...extras },
      {
        agent_code: null,
        full_name: 'Jane Wanjiku',
        msisdn: '2547******78',
        activated: false,
        disabled: true,
        payout: null,
        ...extras,
        trust_rating: null,
        scored_txn_count: 0,
        outlet: null,
        last_activity_at: null,
        escrow: { held: 0, quarantined: 0 },
        lifetime_commission: 0,
      },
    ]);
    expect(JSON.stringify(r.body)).not.toContain('254712345678');
  });

  it('a row without the new columns still maps (null / zero defaults), never a crash', async () => {
    const { srv } = await server([{ agent_code: 'AG9', full_name: 'Old Row', phone_number: '254712345678', disabled: false, activated: true }]);
    const r = await srv.request('GET', '/api/v1/admin/agents', { headers: await bearer('MERCHANT_ADMIN') });
    await srv.close();
    expect(r.body.agents[0]).toMatchObject({ trust_rating: null, scored_txn_count: 0, outlet: null, last_activity_at: null, escrow: { held: 0, quarantined: 0 }, lifetime_commission: 0 });
  });

  it('agent token 403 and no token 401, and the database is never queried', async () => {
    const { srv, db } = await server([row()]);
    const a = await srv.request('GET', '/api/v1/admin/agents', { headers: await bearer('SALES_AGENT') });
    const b = await srv.request('GET', '/api/v1/admin/agents');
    await srv.close();
    expect([a.status, b.status]).toEqual([403, 401]);
    expect(db.query).not.toHaveBeenCalled();
  });
});
