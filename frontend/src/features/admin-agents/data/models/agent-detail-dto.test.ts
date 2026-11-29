import { describe, expect, it } from 'vitest';
import { agentView } from '@/test/fake-gateway';
import { agentDetailBody, agentExtras, decisionView, trustEventView } from '@/test/fixtures/admin-agents';
import { toAgentDetail } from './agent-detail-dto';
import { toAgents } from './agents-dto';

describe('GET /api/v1/admin/agents/:code validator', () => {
  it('maps the contract body: money to cents, times kept as ISO strings', () => {
    const d = toAgentDetail(
      agentDetailBody({
        escrow: {
          held: { count: 1, amount: 1.1 },
          quarantined: { count: 1, amount: 2 },
          released: { count: 0, amount: 0 },
          claimed: { count: 0, amount: 0 },
          remitted: { count: 2, amount: 0.3 },
        },
        payouts: { paid_total: 1500, last_paid_at: '2026-11-28T10:00:00.000Z', unresolved: 1 },
      })
    )!;
    expect(d.agentCode).toBe('AG101');
    expect(d.msisdn).toBe('2547******78');
    expect(d.outlet).toEqual({ code: 'OUT-NBI-01', region: 'Nairobi', monthlyBaselineCents: 15_000_000 });
    expect(d.trust).toEqual({
      rating: 0.1,
      scoredTxnCount: 3,
      history: [{ at: '2026-11-29T21:00:00.000Z', cause: 'OPERATOR_ADJUST', old: 0.5, new: 0.1, delta: -0.4, detail: 'demo: low-trust scenario' }],
    });
    expect(d.escrow.held).toEqual({ count: 1, cents: 110 });
    expect(d.escrow.remitted).toEqual({ count: 2, cents: 30 });
    expect(d.payouts).toEqual({ paidCents: 150_000, lastPaidAt: '2026-11-28T10:00:00.000Z', unresolved: 1 });
    expect(d.decisions[0]).toMatchObject({ receipt: 'SGH12ABC34', amountCents: 100, decision: 'QUARANTINE', escrowStatus: 'QUARANTINED', rescore: false, isFailSafe: false });
  });

  it('tolerates a missing outlet, member_since, detail, scores and escrow status (null)', () => {
    const d = toAgentDetail(
      agentDetailBody({
        agent: { ...agentDetailBody().agent, outlet: null, member_since: null },
        trust: { rating: 0.5, scored_txn_count: 0, history: [trustEventView({ detail: null })] },
        recent_decisions: [decisionView({ iso_score: null, xgb_prob: null, escrow_status: null, triggered_layer: null, reason: null, kind: 'RESCORE' })],
      })
    )!;
    expect(d.outlet).toBeNull();
    expect(d.memberSince).toBeNull();
    expect(d.trust.history[0]!.detail).toBeNull();
    expect(d.decisions[0]).toMatchObject({ isoScore: null, xgbProb: null, escrowStatus: null, triggeredLayer: null, reason: null, rescore: true });
  });

  it.each([
    ['not an object', null],
    ['no trust', { ...agentDetailBody(), trust: undefined }],
    ['rating not a number', { ...agentDetailBody(), trust: { rating: '0.5', scored_txn_count: 1, history: [] } }],
    ['history not a list', { ...agentDetailBody(), trust: { rating: 0.5, scored_txn_count: 1, history: {} } }],
    ['bad history event', { ...agentDetailBody(), trust: { rating: 0.5, scored_txn_count: 1, history: [trustEventView({ delta: 'x' })] } }],
    ['missing escrow bucket', { ...agentDetailBody(), escrow: { held: { count: 0, amount: 0 } } }],
    ['negative escrow amount', { ...agentDetailBody(), escrow: { ...agentDetailBody().escrow, held: { count: 1, amount: -1 } } }],
    ['payouts malformed', { ...agentDetailBody(), payouts: { paid_total: 'x', last_paid_at: null, unresolved: 0 } }],
    ['unknown decision', { ...agentDetailBody(), recent_decisions: [decisionView({ decision: 'MAYBE' })] }],
    ['decision missing receipt', { ...agentDetailBody(), recent_decisions: [decisionView({ receipt: undefined })] }],
    ['activated not boolean', { ...agentDetailBody(), agent: { ...agentDetailBody().agent, activated: 'yes' } }],
    ['outlet without baseline', { ...agentDetailBody(), agent: { ...agentDetailBody().agent, outlet: { code: 'X', region: 'Y' } } }],
  ])('malformed (%s) -> null, never a crash', (_n, body) => {
    expect(toAgentDetail(body)).toBeNull();
  });
});

describe('GET /api/v1/admin/agents additive fields (4a)', () => {
  it('maps trust, outlet, last activity, escrow counts and commission in cents', () => {
    const [a] = toAgents({ agents: [agentView(agentExtras())] })!;
    expect(a).toMatchObject({
      trustRating: 0.5,
      scoredTxnCount: 3,
      outlet: { code: 'OUT-NBI-01', region: 'Nairobi' },
      lastActivityAt: '2026-11-29T20:00:00.000Z',
      escrow: { held: 1, quarantined: 2 },
      lifetimeCommissionCents: 1250,
    });
  });

  it('missing fields stay undefined and null stays null, so an older gateway still works', () => {
    const [old] = toAgents({ agents: [agentView()] })!;
    expect(old!.trustRating).toBeUndefined();
    expect(old!.outlet).toBeUndefined();
    const [n] = toAgents({ agents: [agentView(agentExtras({ trust_rating: null, outlet: null, last_activity_at: null }))] })!;
    expect(n).toMatchObject({ trustRating: null, outlet: null, lastActivityAt: null });
  });

  it.each([
    ['rating a string', { trust_rating: '0.5' }],
    ['outlet without a region', { outlet: { code: 'X' } }],
    ['escrow without quarantined', { escrow: { held: 1 } }],
    ['negative commission', { lifetime_commission: -1 }],
    ['last activity a number', { last_activity_at: 5 }],
  ])('present but malformed (%s) -> null', (_n, extra) => {
    expect(toAgents({ agents: [agentView(agentExtras(extra))] })).toBeNull();
  });
});
