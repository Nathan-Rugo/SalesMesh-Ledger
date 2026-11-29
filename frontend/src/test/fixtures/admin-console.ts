/** Bodies of GET /api/v1/admin/overview and /decisions as admin_console.controller.ts sends them. */

export const overviewBody = (o: Record<string, unknown> = {}) => ({
  generated_at: '2026-11-30T06:45:00.000Z',
  window_days: 7,
  agents: { total: 4, activated: 3, disabled: 1 },
  transactions: { today: { count: 3, amount: 12 }, window: { count: 20, amount: 200.5 } },
  decisions: {
    window: { clear: 14, quarantine: 5, review: 1, fail_safe: 1 },
    by_day: [
      { date: '2026-11-24', clear: 2, quarantine: 1, review: 0 },
      { date: '2026-11-25', clear: 0, quarantine: 0, review: 0 },
      { date: '2026-11-26', clear: 3, quarantine: 0, review: 1 },
      { date: '2026-11-27', clear: 1, quarantine: 2, review: 0 },
      { date: '2026-11-28', clear: 4, quarantine: 0, review: 0 },
      { date: '2026-11-29', clear: 2, quarantine: 1, review: 0 },
      { date: '2026-11-30', clear: 2, quarantine: 1, review: 0 },
    ],
  },
  escrow: {
    held: { count: 3, amount: 3 },
    quarantined: { count: 6, amount: 6.5 },
    released_window: { count: 2, amount: 2 },
    claimed_window: { count: 1, amount: 1 },
  },
  risk: { avg_xgb_prob_window: 0.414 },
  payouts: { paid_window: { count: 0, amount: 0 }, unresolved: 0 },
  ...o,
});

export const decisionView = (o: Record<string, unknown> = {}) => ({
  verification_id: 'v-1',
  evaluated_at: '2026-11-29T20:00:00.123Z',
  receipt: 'SGH12ABC34',
  agent_code: 'AG101',
  agent_name: 'Wanjiku Mwangi',
  amount: 1,
  decision: 'QUARANTINE',
  triggered_layer: 2,
  layer2_adjudicated: true,
  iso_score: 0.6249,
  xgb_prob: 1,
  model_version: 'v1.1.0',
  is_fail_safe: false,
  fail_safe_cause: null,
  reason: 'Layer 2 calibrated probability above the quarantine threshold',
  escrow_status: 'QUARANTINED',
  quarantine_reason: 'model_decision',
  hold_hours: null,
  kind: 'INITIAL',
  ...o,
});

export const decisionsBody = (decisions: unknown[] = [decisionView()], nextBefore: string | null = null) => ({ decisions, next_before: nextBefore });
