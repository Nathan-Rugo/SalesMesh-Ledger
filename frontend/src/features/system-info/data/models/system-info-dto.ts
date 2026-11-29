import type { EnvironmentInfo, LedgerStatus, ModelCard, SystemInfo } from '../../domain/entities/system-info';

// Validators for GET /api/v1/system/info (system.controller.ts). Each returns null on any malformed
// field: the caller reports `unexpected`, never crashes.

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const time = (v: unknown): number => (isStr(v) ? Date.parse(v) : NaN);
/** null stays null; a bad timestamp is undefined (malformed). */
const timeOrNull = (v: unknown): number | null | undefined => (v === null ? null : Number.isFinite(time(v)) ? time(v) : undefined);
const LEDGER_STATES = ['ok', 'degraded', 'disabled'] as const;

function toEnvironment(v: unknown): EnvironmentInfo | null {
  if (!isObj(v) || (v.daraja !== 'sandbox' && v.daraja !== 'production')) return null;
  if (typeof v.stk_enabled !== 'boolean' || typeof v.payouts_enabled !== 'boolean' || typeof v.fabric_enabled !== 'boolean') return null;
  if (v.region !== null && !isStr(v.region)) return null;
  return { daraja: v.daraja, stkEnabled: v.stk_enabled, payoutsEnabled: v.payouts_enabled, fabricEnabled: v.fabric_enabled, region: v.region };
}

function toModel(v: unknown): ModelCard | null {
  if (!isObj(v) || !isStr(v.version) || !isStr(v.sha256) || typeof v.loaded !== 'boolean') return null;
  const t = v.thresholds;
  if (!isObj(t) || !isNum(t.quarantine_isolation_threshold) || !isNum(t.quarantine_xgb_threshold) || !isNum(t.filter_isolation_threshold) || !isNum(t.review_xgb_threshold))
    return null;
  if (!Array.isArray(v.feature_columns) || !v.feature_columns.every(isStr)) return null;
  if (!isObj(v.library_versions) || !Object.values(v.library_versions).every(isStr)) return null;
  const trainedAt = timeOrNull(v.trained_at);
  if (trainedAt === undefined || (v.dataset_rows !== null && !isCount(v.dataset_rows)) || (v.shap_units !== null && !isStr(v.shap_units))) return null;
  return {
    version: v.version,
    sha256: v.sha256,
    loaded: v.loaded,
    thresholds: {
      quarantineIsolation: t.quarantine_isolation_threshold,
      quarantineXgb: t.quarantine_xgb_threshold,
      filterIsolation: t.filter_isolation_threshold,
      reviewXgb: t.review_xgb_threshold,
    },
    featureColumns: v.feature_columns,
    libraryVersions: v.library_versions as Record<string, string>,
    trainedAt,
    datasetRows: v.dataset_rows,
    shapUnits: v.shap_units,
  };
}

function toLedger(v: unknown): LedgerStatus | null {
  if (!isObj(v) || typeof v.enabled !== 'boolean' || !LEDGER_STATES.includes(v.status as never) || !isStr(v.channel) || !isCount(v.committed_escrows)) return null;
  const o = v.outbox;
  if (!isObj(o) || !isCount(o.pending) || !isCount(o.failed)) return null;
  const oldest = timeOrNull(o.oldest_pending_at);
  if (oldest === undefined) return null;
  let lastCommitted: LedgerStatus['lastCommitted'] = null;
  if (v.last_committed !== null) {
    const l = v.last_committed;
    const at = isObj(l) ? timeOrNull(l.at) : undefined;
    if (!isObj(l) || !isCount(l.block_number) || !isStr(l.tx_id) || at === undefined) return null;
    lastCommitted = { blockNumber: l.block_number, txId: l.tx_id, at };
  }
  return {
    enabled: v.enabled,
    status: v.status as LedgerStatus['status'],
    channel: v.channel,
    outbox: { pending: o.pending, failed: o.failed, oldestPendingAt: oldest },
    lastCommitted,
    committedEscrows: v.committed_escrows,
  };
}

/** GET /api/v1/system/info. */
export function toSystemInfo(body: unknown): SystemInfo | null {
  if (!isObj(body)) return null;
  const environment = toEnvironment(body.environment);
  const model = body.model === null ? null : toModel(body.model);
  const ledger = toLedger(body.ledger);
  const generatedAt = time(body.generated_at);
  const b = body.build;
  if (!environment || !ledger || (model === null && body.model !== null) || !Number.isFinite(generatedAt)) return null;
  if (!isObj(b) || !isStr(b.gateway_version) || !isStr(b.node)) return null;
  return { environment, build: { gatewayVersion: b.gateway_version, node: b.node }, model, ledger, generatedAt };
}
