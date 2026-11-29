/** GET /api/v1/system/info bodies, as system.controller.ts sends them. */

export const modelView = (o: Record<string, unknown> = {}) => ({
  version: 'v1.1.0',
  sha256: 'a845' + 'c'.repeat(60),
  loaded: true,
  thresholds: { quarantine_isolation_threshold: 0.72, quarantine_xgb_threshold: 0.85, filter_isolation_threshold: 0.45, review_xgb_threshold: 0.5 },
  feature_columns: ['velocity_v_i', 'split_ratio_r_s', 'entropy_gaps', 'agent_zscore', 'amount_to_median_ratio', 'recipient_reuse_count'],
  library_versions: { 'scikit-learn': '1.6.1', xgboost: '2.1.3' },
  trained_at: '2026-11-11T12:15:00Z',
  dataset_rows: 86528,
  shap_units: 'xgboost_log_odds_margin_uncalibrated',
  ...o,
});

export const ledgerView = (o: Record<string, unknown> = {}) => ({
  enabled: true,
  status: 'ok',
  channel: 'commissionchannel',
  outbox: { pending: 0, failed: 0, oldest_pending_at: null },
  last_committed: { block_number: 42, tx_id: 'ab12' + 'e'.repeat(60), at: '2026-11-29T20:00:00.000Z' },
  committed_escrows: 9,
  ...o,
});

export const systemBody = (o: Record<string, unknown> = {}) => ({
  environment: { daraja: 'sandbox', stk_enabled: true, payouts_enabled: true, fabric_enabled: true, region: 'eu-north-1' },
  build: { gateway_version: '1.0.0', node: 'v24.9.0' },
  model: modelView(),
  ledger: ledgerView(),
  generated_at: '2026-11-30T03:00:00.000Z',
  ...o,
});
