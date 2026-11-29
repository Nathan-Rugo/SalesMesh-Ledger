/** What GET /api/v1/system/info reports (docs/api/demo-console-contracts.md section 1). Times are epoch milliseconds. */

export interface EnvironmentInfo {
  readonly daraja: 'sandbox' | 'production';
  readonly stkEnabled: boolean;
  readonly payoutsEnabled: boolean;
  readonly fabricEnabled: boolean;
  readonly region: string | null;
}

export interface Thresholds {
  readonly quarantineIsolation: number;
  readonly quarantineXgb: number;
  readonly filterIsolation: number;
  readonly reviewXgb: number;
}

export interface ModelCard {
  readonly version: string;
  /** The full SHA-256 of the model artefact. */
  readonly sha256: string;
  readonly loaded: boolean;
  readonly thresholds: Thresholds;
  /** ml-engine feature names, in model order. */
  readonly featureColumns: readonly string[];
  readonly libraryVersions: Readonly<Record<string, string>>;
  readonly trainedAt: number | null;
  readonly datasetRows: number | null;
  readonly shapUnits: string | null;
}

export type LedgerHealth = 'ok' | 'degraded' | 'disabled';

export interface LedgerStatus {
  readonly enabled: boolean;
  readonly status: LedgerHealth;
  readonly channel: string;
  readonly outbox: { readonly pending: number; readonly failed: number; readonly oldestPendingAt: number | null };
  readonly lastCommitted: { readonly blockNumber: number; readonly txId: string; readonly at: number | null } | null;
  readonly committedEscrows: number;
}

export interface SystemInfo {
  readonly environment: EnvironmentInfo;
  readonly build: { readonly gatewayVersion: string; readonly node: string };
  /** null: the model service did not answer. */
  readonly model: ModelCard | null;
  readonly ledger: LedgerStatus;
  readonly generatedAt: number;
}

/** The first characters of a digest, enough to compare by eye. */
export const shortSha = (sha: string, n = 12): string => (sha.length > n ? `${sha.slice(0, n)}…` : sha);

/** The four decision thresholds in plain words, in the order a payment meets them. */
export const THRESHOLD_COPY: readonly { readonly key: keyof Thresholds; readonly label: string; readonly meaning: string }[] = [
  { key: 'filterIsolation', label: 'Fast pass (layer 1)', meaning: 'An oddness score below this is cleared at once; the payment looks like normal sales.' },
  { key: 'quarantineIsolation', label: 'Hard stop (layer 1)', meaning: 'An oddness score at or above this freezes the commission at once, without a second opinion.' },
  { key: 'reviewXgb', label: 'Review line (layer 2)', meaning: 'A fraud probability at or above this is marked for review.' },
  { key: 'quarantineXgb', label: 'Freeze line (layer 2)', meaning: 'A fraud probability at or above this freezes the commission.' },
];

/** The slim environment line, e.g. "Daraja sandbox | Fabric testnet | Model v1.1.0". */
export function environmentLine(s: SystemInfo): string {
  return [`Daraja ${s.environment.daraja}`, s.environment.fabricEnabled ? 'Fabric testnet' : 'Fabric off', s.model ? `Model ${s.model.version}` : 'Model offline'].join(' | ');
}
