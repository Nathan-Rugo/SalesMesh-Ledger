/** GET /api/v1/agents/me without a database: RBAC, own-data-only, shape, CSV guard and the 503 path. */

import crypto from 'crypto';
import express from 'express';
import { signAccessToken } from '../src/auth/tokens';
import { AgentSelfController } from '../src/controllers/agent_self.controller';
import { createAgentSelfRouter } from '../src/routes/agent_self.routes';
import { listen } from './support/http';

const USER_A = crypto.randomUUID();
const USER_B = crypto.randomUUID();
const AGENT_A = crypto.randomUUID();
const AGENT_B = crypto.randomUUID();

const at = (iso: string) => new Date(iso);
const stmt = (receipt: string, over: Record<string, unknown> = {}) => ({
  at: at('2026-11-29T10:00:00.000Z'),
  mpesa_receipt_id: receipt,
  amount: 1,
  escrow_status: 'HELD',
  release_due_at: at('2026-11-30T10:00:00.000Z'),
  quarantine_reason: null,
  decision: 'CLEAR',
  ...over,
});

/** A database that answers by the agent id in the first parameter, like the real queries are keyed. */
function fakeDb(opts: { fail?: boolean; disabled?: boolean; statementA?: Record<string, unknown>[] } = {}) {
  const byAgent: Record<string, Record<string, unknown>[]> = {
    [AGENT_A]: opts.statementA ?? [stmt('AAA1111111'), stmt('=CMD|calc', { quarantine_reason: 'model_decision', escrow_status: 'QUARANTINED', decision: 'QUARANTINE' })],
    [AGENT_B]: [stmt('BBB2222222')],
  };
  const codes: Record<string, string> = { [AGENT_A]: 'AG-A', [AGENT_B]: 'AG-B' };
  const agentOf: Record<string, string> = { [USER_A]: AGENT_A, [USER_B]: AGENT_B };
  const query = jest.fn(async (sql: string, values: unknown[] = []) => {
    if (opts.fail) throw new Error('connection refused');
    const id = values[0] as string;
    if (sql.includes('FROM sales_agents a JOIN users u ON u.user_id = a.user_id')) {
      const agentId = agentOf[id];
      return { rows: agentId ? [{ agent_id: agentId, agent_code: codes[agentId], disabled: opts.disabled === true }] : [] };
    }
    if (sql.includes('FROM agent_trust_events')) {
      return { rows: [{ created_at: at('2026-11-28T09:00:00.000Z'), cause: 'HOLD_MATURED_CLEAN', delta: 0.025, new_rating: 0.525, detail: 'operator note' }] };
    }
    if (sql.includes('FROM transactions t')) return { rows: byAgent[id] ?? [] };
    if (sql.includes('FROM sales_agents a')) {
      return {
        rows: [
          {
            agent_code: codes[id], full_name: `Agent ${codes[id]}`, outlet_code: 'OUT-NBI-01', region: 'Nairobi', member_since: at('2026-10-01T05:00:00.000Z'),
            rating: 0.525, scored_txn_count: 3, earned_total: 12.5, held: 3, quarantined: 2, released: 5, paid_total: 0,
          },
        ],
      };
    }
    throw new Error(`unexpected sql: ${sql}`);
  });
  return { query };
}

async function server(db: ReturnType<typeof fakeDb>) {
  const app = express();
  app.use('/api/v1/agents', createAgentSelfRouter(new AgentSelfController(db as never)));
  return listen(app);
}
const bearer = async (role: 'MERCHANT_ADMIN' | 'SALES_AGENT', userId: string) => ({
  Authorization: `Bearer ${(await signAccessToken({ userId, role, pinChangeRequired: false })).token}`,
});

describe('GET /agents/me', () => {
  it('returns the caller\'s profile, trust (no detail), summary and statement in the contract shape', async () => {
    const db = fakeDb();
    const srv = await server(db);
    const r = await srv.request('GET', '/api/v1/agents/me', { headers: await bearer('SALES_AGENT', USER_A) });
    await srv.close();
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body.profile).toEqual({ agent_code: 'AG-A', full_name: 'Agent AG-A', outlet: { code: 'OUT-NBI-01', region: 'Nairobi' }, member_since: '2026-10-01T05:00:00.000Z' });
    expect(r.body.trust).toEqual({ rating: 0.525, scored_txn_count: 3, history: [{ at: '2026-11-28T09:00:00.000Z', cause: 'HOLD_MATURED_CLEAN', delta: 0.025, new: 0.525 }] });
    expect(r.body.summary).toEqual({ earned_total: 12.5, held: 3, quarantined: 2, released: 5, paid_total: 0 });
    expect(r.body.statement[0]).toEqual({
      at: '2026-11-29T10:00:00.000Z', receipt: 'AAA1111111', amount: 1, status: 'HELD', release_due_at: '2026-11-30T10:00:00.000Z', quarantine_reason: null, decision: 'CLEAR',
    });
    expect(JSON.stringify(r.body)).not.toContain('operator note');
  });

  it('an agent cannot read another agent\'s statement: the rows follow the token, never the request', async () => {
    const db = fakeDb();
    const srv = await server(db);
    const headers = await bearer('SALES_AGENT', USER_B);
    const plain = await srv.request('GET', '/api/v1/agents/me', { headers });
    // Every way of naming someone else is ignored.
    const spoof = await srv.request('GET', `/api/v1/agents/me?agent=AG-A&agent_code=AG-A&agent_id=${AGENT_A}&user_id=${USER_A}`, { headers: { ...headers, 'X-Agent-Code': 'AG-A' } });
    const csv = await srv.request('GET', `/api/v1/agents/me?format=csv&agent_id=${AGENT_A}`, { headers });
    await srv.close();

    for (const r of [plain, spoof]) {
      expect(r.status).toBe(200);
      expect(r.body.statement.map((s: { receipt: string }) => s.receipt)).toEqual(['BBB2222222']);
      expect(r.body.profile.agent_code).toBe('AG-B');
    }
    expect(csv.body).toContain('BBB2222222');
    expect(csv.body).not.toContain('AAA1111111');
    // Every query that read data was keyed by agent B's id (or by B's user id to find it); agent A's ids never reached SQL.
    const params = db.query.mock.calls.map((c) => c[1]?.[0]);
    expect(params).not.toContain(AGENT_A);
    expect(params).not.toContain(USER_A);
    expect(new Set(params)).toEqual(new Set([USER_B, AGENT_B]));
  });

  it('csv: header, attachment, formula-safe cells', async () => {
    const srv = await server(fakeDb());
    const r = await srv.request('GET', '/api/v1/agents/me?format=csv', { headers: await bearer('SALES_AGENT', USER_A) });
    await srv.close();
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(r.headers['content-disposition']).toMatch(/^attachment; filename="statement-\d{4}-\d{2}-\d{2}\.csv"$/);
    const lines = String(r.body).split('\r\n');
    expect(lines[0]).toBe('at,receipt,amount,status,release_due_at,quarantine_reason,decision');
    expect(lines[1]).toBe('2026-11-29T10:00:00.000Z,AAA1111111,1,HELD,2026-11-30T10:00:00.000Z,,CLEAR');
    expect(lines[2]).toContain(",'=CMD|calc,");
    expect(lines[2]).toContain('model_decision');
  });

  it('a merchant admin token is 403, no token is 401, and the database is never queried', async () => {
    const db = fakeDb();
    const srv = await server(db);
    const a = await srv.request('GET', '/api/v1/agents/me', { headers: await bearer('MERCHANT_ADMIN', USER_A) });
    const b = await srv.request('GET', '/api/v1/agents/me');
    await srv.close();
    expect([a.status, b.status]).toEqual([403, 401]);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('a user without an agent row is 404 not_found; a disabled user is 403 account_disabled', async () => {
    const srv = await server(fakeDb());
    const none = await srv.request('GET', '/api/v1/agents/me', { headers: await bearer('SALES_AGENT', crypto.randomUUID()) });
    await srv.close();
    expect([none.status, none.body]).toEqual([404, { error: 'not_found' }]);

    const srv2 = await server(fakeDb({ disabled: true }));
    const off = await srv2.request('GET', '/api/v1/agents/me', { headers: await bearer('SALES_AGENT', USER_A) });
    await srv2.close();
    expect([off.status, off.body]).toEqual([403, { error: 'account_disabled' }]);
  });

  it('a database failure is 503 temporarily_unavailable and only the message is logged', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const srv = await server(fakeDb({ fail: true }));
    const r = await srv.request('GET', '/api/v1/agents/me', { headers: await bearer('SALES_AGENT', USER_A) });
    await srv.close();
    expect([r.status, r.body]).toEqual([503, { error: 'temporarily_unavailable' }]);
    expect(spy).toHaveBeenCalledWith('[AgentSelf] request failed:', 'connection refused');
    spy.mockRestore();
  });
});
