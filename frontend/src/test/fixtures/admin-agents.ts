/** Fixtures for the admin agent directory extras (4a) and the agent detail (4b), shaped as admin_agents.controller.ts sends them. */

/** The additive 4a fields of a row of GET /api/v1/admin/agents. */
export const agentExtras = (o: Record<string, unknown> = {}) => ({
  trust_rating: 0.5,
  scored_txn_count: 3,
  outlet: { code: 'OUT-NBI-01', region: 'Nairobi' },
  last_activity_at: '2026-11-29T20:00:00.000Z',
  escrow: { held: 1, quarantined: 2 },
  lifetime_commission: 12.5,
  ...o,
});

export const trustEventView = (o: Record<string, unknown> = {}) => ({
  at: '2026-11-29T21:00:00.000Z',
  cause: 'OPERATOR_ADJUST',
  old: 0.5,
  new: 0.1,
  delta: -0.4,
  detail: 'demo: low-trust scenario',
  ...o,
});

/** A row of recent_decisions (same shape as GET /api/v1/admin/decisions). */
export const decisionView = (o: Record<string, unknown> = {}) => ({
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
  reason: 'Layer 2 calibrated the isolation score and flagged it.',
  escrow_status: 'QUARANTINED',
  quarantine_reason: 'model_decision',
  hold_hours: null,
  kind: 'INITIAL',
  ...o,
});

const bucket = (count = 0, amount = 0) => ({ count, amount });

/** GET /api/v1/admin/agents/:code body. */
export const agentDetailBody = (o: Record<string, unknown> = {}) => ({
  agent: {
    agent_code: 'AG101',
    full_name: 'Wanjiku Mwangi',
    msisdn: '2547******78',
    activated: true,
    disabled: false,
    member_since: '2026-10-01T06:00:00.000Z',
    outlet: { code: 'OUT-NBI-01', region: 'Nairobi', monthly_baseline: 150000 },
  },
  trust: { rating: 0.1, scored_txn_count: 3, history: [trustEventView()] },
  escrow: { held: bucket(1, 1), quarantined: bucket(1, 2), released: bucket(), claimed: bucket(), remitted: bucket() },
  payouts: { paid_total: 0, last_paid_at: null, unresolved: 0 },
  recent_decisions: [decisionView()],
  ...o,
});
