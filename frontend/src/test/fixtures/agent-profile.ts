/** Bodies of GET /api/v1/agents/me (agent_self.controller.ts), for the agent-profile, ledger and account tests. */

export const ME = '/api/v1/agents/me';
export const ME_CSV = '/api/v1/agents/me?format=csv';

export const trustEventView = (o: Record<string, unknown> = {}) => ({
  at: '2026-11-28T09:00:00.000Z', // 12:00 Nairobi
  cause: 'HOLD_MATURED_CLEAN',
  delta: 0.025,
  new: 0.525,
  ...o,
});

/** A statement row; the default is a HELD payment far in the future so it is "In escrow" whatever day the test runs. */
export const statementLineView = (o: Record<string, unknown> = {}) => ({
  at: '2026-11-29T10:00:00.000Z', // 13:00 Nairobi
  receipt: 'SGH12ABC34',
  amount: 1,
  status: 'HELD',
  release_due_at: '2099-11-30T06:45:00.000Z', // 09:45 Nairobi
  quarantine_reason: null,
  decision: 'CLEAR',
  ...o,
});

/** The whole /agents/me body; `profile`, `trust` and `summary` merge into their defaults. */
export const meBody = (o: { profile?: Record<string, unknown>; trust?: Record<string, unknown>; summary?: Record<string, unknown>; statement?: unknown[] } = {}) => ({
  profile: {
    agent_code: 'AG101',
    full_name: 'Wanjiku Mwangi',
    outlet: { code: 'OUT-NBI-01', region: 'Nairobi' },
    member_since: '2026-10-01T05:00:00.000Z',
    ...o.profile,
  },
  trust: { rating: 0.525, scored_txn_count: 3, history: [trustEventView()], ...o.trust },
  summary: { earned_total: 12.5, held: 3, quarantined: 2, released: 5, paid_total: 0, ...o.summary },
  statement: o.statement ?? [statementLineView()],
});
