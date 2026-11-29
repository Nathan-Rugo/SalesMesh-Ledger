import { describe, expect, it } from 'vitest';
import { decisionView, decisionsBody, overviewBody } from '@/test/fixtures/admin-console';
import { toDecision, toDecisionPage, toOverview } from './admin-console-dto';

describe('toOverview', () => {
  it('maps counts, KES to cents and the seven days', () => {
    const o = toOverview(overviewBody())!;
    expect(o.transactions.window).toEqual({ count: 20, cents: 20050 });
    expect(o.escrow.quarantined).toEqual({ count: 6, cents: 650 });
    expect(o.decisions.window).toEqual({ clear: 14, quarantine: 5, review: 1, failSafe: 1 });
    expect(o.decisions.byDay).toHaveLength(7);
    expect(o.avgRisk).toBe(0.414);
    expect(o.generatedAt).toBe(Date.parse('2026-11-30T06:45:00.000Z'));
  });

  it('a null average (nothing scored) is kept as null', () => {
    expect(toOverview(overviewBody({ risk: { avg_xgb_prob_window: null } }))!.avgRisk).toBeNull();
  });

  it.each([
    ['not an object', null],
    ['no agents', overviewBody({ agents: undefined })],
    ['negative count', overviewBody({ agents: { total: -1, activated: 0, disabled: 0 } })],
    ['fractional count', overviewBody({ agents: { total: 1.5, activated: 0, disabled: 0 } })],
    ['string amount', overviewBody({ transactions: { today: { count: 1, amount: '12' }, window: { count: 1, amount: 1 } } })],
    ['by_day not an array', overviewBody({ decisions: { window: { clear: 0, quarantine: 0, review: 0, fail_safe: 0 }, by_day: {} } })],
    ['bad day entry', overviewBody({ decisions: { window: { clear: 0, quarantine: 0, review: 0, fail_safe: 0 }, by_day: [{ date: 'Mon', clear: 0, quarantine: 0, review: 0 }] } })],
    ['bad generated_at', overviewBody({ generated_at: 'later' })],
    ['avg is a string', overviewBody({ risk: { avg_xgb_prob_window: '0.4' } })],
  ])('rejects %s', (_name, body) => expect(toOverview(body)).toBeNull());
});

describe('toDecision and toDecisionPage', () => {
  it('maps one decision', () => {
    expect(toDecision(decisionView())).toMatchObject({
      id: 'v-1',
      amountCents: 100,
      decision: 'QUARANTINE',
      layer: 2,
      isoScore: 0.6249,
      xgbProb: 1,
      escrowStatus: 'QUARANTINED',
      rescore: false,
    });
  });

  it('a body without kind is an initial decision; RESCORE is flagged', () => {
    const noKind: Record<string, unknown> = decisionView();
    delete noKind.kind;
    expect(toDecision(noKind)!.rescore).toBe(false);
    expect(toDecision(decisionView({ kind: 'RESCORE' }))!.rescore).toBe(true);
  });

  it('keeps nulls (fail-safe has no scores or layer; no escrow yet)', () => {
    const d = toDecision(
      decisionView({ is_fail_safe: true, fail_safe_cause: 'ml_timeout', triggered_layer: null, iso_score: null, xgb_prob: null, escrow_status: null, reason: null })
    )!;
    expect([d.failSafe, d.layer, d.isoScore, d.xgbProb, d.escrowStatus, d.reason]).toEqual([true, null, null, null, null, null]);
  });

  it.each([
    ['unknown decision', { decision: 'APPROVED' }],
    ['bad time', { evaluated_at: 'soon' }],
    ['string score', { xgb_prob: '0.5' }],
    ['non-boolean fail-safe', { is_fail_safe: 'no' }],
    ['negative amount', { amount: -1 }],
    ['unknown kind', { kind: 'OTHER' }],
    ['numeric agent', { agent_code: 7 }],
  ])('rejects %s', (_name, patch) => expect(toDecision(decisionView(patch))).toBeNull());

  it('a page needs an array and a valid cursor; one bad row rejects the page', () => {
    expect(toDecisionPage(decisionsBody([decisionView()], '2026-11-29T20:00:00.123456Z'))).toMatchObject({ nextBefore: '2026-11-29T20:00:00.123456Z' });
    expect(toDecisionPage(decisionsBody([]))).toEqual({ decisions: [], nextBefore: null });
    expect(toDecisionPage({ decisions: 'x', next_before: null })).toBeNull();
    expect(toDecisionPage(decisionsBody([], 'not a date'))).toBeNull();
    expect(toDecisionPage(decisionsBody([], ''))).toBeNull();
    expect(toDecisionPage(decisionsBody([decisionView(), { nope: true }]))).toBeNull();
  });
});
