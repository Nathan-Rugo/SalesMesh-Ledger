/**
 * @file system_info.service.ts
 * @description What GET /api/v1/system/info reports (demo console, docs/api/demo-console-contracts.md §1): the
 * environment flags, the model card read from ml-engine's GET /model/info (2 s timeout, 60 s in-memory cache,
 * `null` on any failure, never throws) and the ledger status. Read-only; no secret, phone or key is ever included.
 */

import fs from 'fs';
import path from 'path';
import { fabricEnabled } from '../config/fabric';
import { isRecord } from '../domain/unknown';
import type { LedgerSnapshot } from '../repositories/system.repository';
import { stkEnabled } from '../routes/payments.routes';
import { payoutsEnabled } from './payout_destination.service';

export const MODEL_TIMEOUT_MS = 2_000;
export const MODEL_CACHE_MS = 60_000;
/** A failure is remembered briefly: a warming ml-engine must not look down for a full minute. */
export const MODEL_FAILURE_CACHE_MS = 10_000;
/** An undelivered outbox row older than this marks the ledger as degraded. */
export const OUTBOX_STALE_MS = 10 * 60_000;

export interface ModelCard {
  version: string;
  sha256: string;
  loaded: true;
  thresholds: {
    quarantine_isolation_threshold: number;
    quarantine_xgb_threshold: number;
    filter_isolation_threshold: number;
    review_xgb_threshold: number;
  };
  feature_columns: string[];
  library_versions: Record<string, string>;
  trained_at: string | null;
  dataset_rows: number | null;
  shap_units: string | null;
}

const THRESHOLD_KEYS = ['quarantine_isolation_threshold', 'quarantine_xgb_threshold', 'filter_isolation_threshold', 'review_xgb_threshold'] as const;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Maps ml-engine's ModelInfoResponse; null when the body is not that (a malformed card is never shown half-true). */
export function parseModelInfo(body: unknown): ModelCard | null {
  if (!isRecord(body) || !isStr(body.model_version) || !isStr(body.model_sha256) || !isRecord(body.thresholds)) return null;
  const t = body.thresholds;
  const review = isNum(t.review_xgb_threshold) ? t.review_xgb_threshold : body.review_xgb_threshold;
  if (!isNum(t.quarantine_isolation_threshold) || !isNum(t.quarantine_xgb_threshold) || !isNum(t.filter_isolation_threshold) || !isNum(review)) return null;
  if (!Array.isArray(body.feature_columns) || !body.feature_columns.every(isStr)) return null;
  const libs = isRecord(body.library_versions) ? body.library_versions : {};
  const meta = isRecord(body.training_metadata) ? body.training_metadata : {};
  const rows = isNum(meta.dataset_rows) ? meta.dataset_rows : isRecord(meta.dataset) && isNum(meta.dataset.rows) ? meta.dataset.rows : null;
  return {
    version: body.model_version.slice(0, 64),
    sha256: body.model_sha256.slice(0, 64),
    loaded: true,
    thresholds: {
      quarantine_isolation_threshold: t.quarantine_isolation_threshold,
      quarantine_xgb_threshold: t.quarantine_xgb_threshold,
      filter_isolation_threshold: t.filter_isolation_threshold,
      review_xgb_threshold: review,
    },
    feature_columns: body.feature_columns.slice(0, 32).map((c) => (c as string).slice(0, 64)),
    library_versions: Object.fromEntries(Object.entries(libs).filter(([, v]) => isStr(v)).slice(0, 32).map(([k, v]) => [k.slice(0, 64), (v as string).slice(0, 32)])),
    trained_at: isStr(meta.trained_at) && Number.isFinite(Date.parse(meta.trained_at)) ? meta.trained_at : null,
    dataset_rows: rows !== null && Number.isSafeInteger(rows) && rows >= 0 ? rows : null,
    shap_units: isStr(body.shap_attribution_units) ? body.shap_attribution_units.slice(0, 64) : null,
  };
}

/** Same address the risk client scores against (ML_SERVICE_URL). */
const mlUrl = (env: NodeJS.ProcessEnv): string => (env.ML_SERVICE_URL || 'http://localhost:8001').replace(/\/+$/, '');

export class ModelInfoClient {
  private cached: { card: ModelCard | null; until: number } | null = null;
  private inflight: Promise<ModelCard | null> | null = null;

  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly now: () => number = Date.now
  ) {}

  /** The model card, or null when ml-engine does not answer (in time, with 200, with a valid body). Never throws. */
  async get(): Promise<ModelCard | null> {
    if (this.cached && this.now() < this.cached.until) return this.cached.card;
    this.inflight ??= this.fetchCard().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetchCard(): Promise<ModelCard | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
    let card: ModelCard | null = null;
    try {
      const res = await this.fetchImpl(`${mlUrl(this.env)}/model/info`, { headers: { Accept: 'application/json' }, signal: controller.signal });
      const body: unknown = await res.json().catch(() => null); // always consume it so the socket returns to the pool
      card = res.ok ? parseModelInfo(body) : null;
    } catch {
      card = null; // timeout, refused, DNS: the screen says "not reachable"
    } finally {
      clearTimeout(timer);
    }
    this.cached = { card, until: this.now() + (card ? MODEL_CACHE_MS : MODEL_FAILURE_CACHE_MS) };
    return card;
  }
}

export const modelInfoClient = new ModelInfoClient();

/** `daraja` is production only on the production host (DARAJA_ENVIRONMENT, the key the Daraja client reads). */
export function environmentInfo(env: NodeJS.ProcessEnv = process.env) {
  return {
    daraja: (env.DARAJA_ENVIRONMENT ?? 'sandbox').trim().toLowerCase() === 'production' ? ('production' as const) : ('sandbox' as const),
    stk_enabled: stkEnabled(env),
    payouts_enabled: payoutsEnabled(env),
    fabric_enabled: fabricEnabled(env),
    region: env.AWS_REGION?.trim() || null,
  };
}

let version: string | null = null;
/** The gateway's package.json version (src/services and dist/services both sit two levels below it). */
function gatewayVersion(): string {
  if (version === null) {
    try {
      const v = (JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8')) as { version?: unknown }).version;
      version = typeof v === 'string' ? v : 'unknown';
    } catch {
      version = 'unknown';
    }
  }
  return version;
}

export function ledgerInfo(snap: LedgerSnapshot, env: NodeJS.ProcessEnv = process.env, now: Date = new Date()) {
  const enabled = fabricEnabled(env);
  const stale = snap.oldestPendingAt !== null && now.getTime() - snap.oldestPendingAt.getTime() > OUTBOX_STALE_MS;
  return {
    enabled,
    status: !enabled ? ('disabled' as const) : snap.failed > 0 || stale ? ('degraded' as const) : ('ok' as const),
    channel: env.FABRIC_CHANNEL?.trim() || 'commissionchannel',
    outbox: { pending: snap.pending, failed: snap.failed, oldest_pending_at: snap.oldestPendingAt?.toISOString() ?? null },
    last_committed: snap.lastCommitted && {
      block_number: snap.lastCommitted.blockNumber,
      tx_id: snap.lastCommitted.txId,
      at: snap.lastCommitted.at?.toISOString() ?? null,
    },
    committed_escrows: snap.committedEscrows,
  };
}

export function systemInfo(snap: LedgerSnapshot, model: ModelCard | null, env: NodeJS.ProcessEnv = process.env, now: Date = new Date()) {
  return {
    environment: environmentInfo(env),
    build: { gateway_version: gatewayVersion(), node: process.version },
    model,
    ledger: ledgerInfo(snap, env, now),
    generated_at: now.toISOString(),
  };
}
