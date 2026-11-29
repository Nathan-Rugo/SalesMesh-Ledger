import { describe, expect, it } from 'vitest';
import { ledgerView, modelView, systemBody } from '@/test/fixtures/system';
import { environmentLine, shortSha } from '../../domain/entities/system-info';
import { toSystemInfo } from './system-info-dto';

describe('GET /api/v1/system/info validator', () => {
  it('maps the whole body (times to epoch ms, thresholds to camelCase)', () => {
    const s = toSystemInfo(systemBody())!;
    expect(s.environment).toEqual({ daraja: 'sandbox', stkEnabled: true, payoutsEnabled: true, fabricEnabled: true, region: 'eu-north-1' });
    expect(s.build).toEqual({ gatewayVersion: '1.0.0', node: 'v24.9.0' });
    expect(s.model).toMatchObject({
      version: 'v1.1.0',
      loaded: true,
      thresholds: { quarantineIsolation: 0.72, quarantineXgb: 0.85, filterIsolation: 0.45, reviewXgb: 0.5 },
      trainedAt: Date.parse('2026-11-11T12:15:00Z'),
      datasetRows: 86528,
    });
    expect(s.model!.featureColumns).toHaveLength(6);
    expect(s.ledger).toMatchObject({
      status: 'ok',
      channel: 'commissionchannel',
      committedEscrows: 9,
      lastCommitted: { blockNumber: 42, at: Date.parse('2026-11-29T20:00:00.000Z') },
    });
    expect(s.generatedAt).toBe(Date.parse('2026-11-30T03:00:00.000Z'));
  });

  it('accepts the nullable parts: no model, no region, no block yet, no trained_at / rows, no block time', () => {
    const s = toSystemInfo(
      systemBody({
        model: null,
        environment: { daraja: 'production', stk_enabled: false, payouts_enabled: false, fabric_enabled: false, region: null },
        ledger: ledgerView({ enabled: false, status: 'disabled', last_committed: null }),
      })
    )!;
    expect(s.model).toBeNull();
    expect(s.environment.region).toBeNull();
    expect(s.ledger.lastCommitted).toBeNull();
    expect(toSystemInfo(systemBody({ model: modelView({ trained_at: null, dataset_rows: null, shap_units: null }) }))!.model).toMatchObject({ trainedAt: null, datasetRows: null });
    expect(toSystemInfo(systemBody({ ledger: ledgerView({ last_committed: { block_number: 1, tx_id: 'x', at: null } }) }))!.ledger.lastCommitted).toEqual({
      blockNumber: 1,
      txId: 'x',
      at: null,
    });
  });

  it.each([
    ['not an object', null],
    ['unknown daraja', systemBody({ environment: { daraja: 'live', stk_enabled: true, payouts_enabled: true, fabric_enabled: true, region: null } })],
    ['flag not boolean', systemBody({ environment: { daraja: 'sandbox', stk_enabled: 'yes', payouts_enabled: true, fabric_enabled: true, region: null } })],
    ['no build', systemBody({ build: undefined })],
    ['model missing a threshold', systemBody({ model: modelView({ thresholds: { quarantine_isolation_threshold: 0.7 } }) })],
    ['model features not strings', systemBody({ model: modelView({ feature_columns: [1] }) })],
    ['model rows negative', systemBody({ model: modelView({ dataset_rows: -1 }) })],
    ['model trained_at garbage', systemBody({ model: modelView({ trained_at: 'soon' }) })],
    ['model is an array', systemBody({ model: [] })],
    ['unknown ledger status', systemBody({ ledger: ledgerView({ status: 'great' }) })],
    ['outbox count negative', systemBody({ ledger: ledgerView({ outbox: { pending: -1, failed: 0, oldest_pending_at: null } }) })],
    ['outbox time garbage', systemBody({ ledger: ledgerView({ outbox: { pending: 1, failed: 0, oldest_pending_at: 'x' } }) })],
    ['last block malformed', systemBody({ ledger: ledgerView({ last_committed: { block_number: 'x', tx_id: 'a', at: null } }) })],
    ['no generated_at', systemBody({ generated_at: 'never' })],
  ])('malformed (%s) -> null, never a crash', (_n, body) => {
    expect(toSystemInfo(body)).toBeNull();
  });
});

describe('system info copy helpers', () => {
  it('shortSha keeps the head of a long digest and a short value whole', () => {
    expect(shortSha('a'.repeat(64))).toBe(`${'a'.repeat(12)}…`);
    expect(shortSha('abc')).toBe('abc');
  });

  it('environmentLine: Daraja | Fabric | Model', () => {
    expect(environmentLine(toSystemInfo(systemBody())!)).toBe('Daraja sandbox | Fabric testnet | Model v1.1.0');
    const off = toSystemInfo(systemBody({ model: null, environment: { daraja: 'production', stk_enabled: true, payouts_enabled: true, fabric_enabled: false, region: null } }))!;
    expect(environmentLine(off)).toBe('Daraja production | Fabric off | Model offline');
  });
});
