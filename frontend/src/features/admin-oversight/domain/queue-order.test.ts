import { describe, expect, it } from 'vitest';
import { filterFrozen, NO_FILTER, queueStats, reasonKeyOf, sortFrozen, type FrozenItem } from './entities/oversight';

let n = 0;
/** A frozen item with sensible defaults; tests override only what they care about. */
const item = (o: Partial<FrozenItem> & { prob?: number | null } = {}): FrozenItem => {
  const { prob, ...rest } = o;
  n += 1;
  return {
    id: `e-${String(n).padStart(2, '0')}`,
    agentCode: 'AG101',
    agentName: 'Wanjiku Mwangi',
    amountCents: 10_000,
    reason: 'model_decision',
    securityHold: false,
    receipt: `RCPT${n}`,
    frozenAt: 1_000,
    reviewedAt: null,
    overdue: false,
    risk:
      prob === null
        ? null
        : {
            decision: 'QUARANTINE',
            isoScore: 0.6,
            xgbProb: prob ?? 0.9,
            modelVersion: 'v1.1.0',
            shap: null,
          },
    ...rest,
  };
};
const ids = (xs: readonly FrozenItem[]) => xs.map((x) => x.id);

describe('sortFrozen', () => {
  it('urgency: overdue first, then awaiting a decision, then highest risk, then longest waiting', () => {
    const overdue = item({ overdue: true, prob: 0.5 });
    const kept = item({ reviewedAt: 5_000, prob: 0.99 });
    const risky = item({ prob: 0.97 });
    const calm = item({ prob: 0.6 });
    const older = item({ prob: 0.6, frozenAt: 500 });
    expect(ids(sortFrozen([kept, calm, older, risky, overdue], 'urgency'))).toEqual(ids([overdue, risky, older, calm, kept]));
  });

  it('risk: highest score first; an item with no score sinks; ties go to the larger amount', () => {
    const none = item({ prob: null });
    const high = item({ prob: 0.98, amountCents: 100 });
    const highBig = item({ prob: 0.98, amountCents: 900 });
    const low = item({ prob: 0.55 });
    expect(ids(sortFrozen([none, low, high, highBig], 'risk'))).toEqual(ids([highBig, high, low, none]));
  });

  it('amount, newest and agent orders', () => {
    const a = item({ amountCents: 500, frozenAt: 10, agentCode: 'AG300' });
    const b = item({ amountCents: 9_000, frozenAt: 30, agentCode: 'AG100' });
    const c = item({ amountCents: 2_000, frozenAt: 20, agentCode: 'AG200' });
    expect(ids(sortFrozen([a, b, c], 'amount'))).toEqual(ids([b, c, a]));
    expect(ids(sortFrozen([a, b, c], 'newest'))).toEqual(ids([b, c, a]));
    expect(ids(sortFrozen([a, b, c], 'agent'))).toEqual(ids([b, c, a]));
  });

  it('is stable (the same input always gives the same order) and does not change its input', () => {
    const xs = [item({ prob: 0.9 }), item({ prob: 0.9 }), item({ prob: 0.9 })];
    const before = ids(xs);
    expect(ids(sortFrozen([...xs].reverse(), 'urgency'))).toEqual(ids(sortFrozen(xs, 'urgency')));
    expect(ids(xs)).toEqual(before);
  });
});

describe('filterFrozen and reasonKeyOf', () => {
  const sec = item({
    securityHold: true,
    reason: 'security_hold',
    agentCode: 'AG200',
    agentName: 'Otieno Odhiambo',
  });
  const trust = item({
    reason: 'trust_below_threshold',
    agentCode: 'AG200',
    agentName: 'Otieno Odhiambo',
  });
  const model = item({ reason: 'model_decision' });
  const noCode = item({
    agentCode: null,
    agentName: 'Walk-in Agent',
    reason: null,
  });

  it('a security hold outranks the recorded reason; no reason is "unknown"', () => {
    expect(reasonKeyOf(item({ securityHold: true, reason: 'model_decision' }))).toBe('security_hold');
    expect(reasonKeyOf(noCode)).toBe('unknown');
  });

  it('filters by reason, by agent (the name when there is no code), and by both', () => {
    const all = [sec, trust, model, noCode];
    expect(filterFrozen(all, NO_FILTER)).toHaveLength(4);
    expect(ids(filterFrozen(all, { reason: 'trust_below_threshold', agent: 'all' }))).toEqual(ids([trust]));
    expect(ids(filterFrozen(all, { reason: 'all', agent: 'AG200' }))).toEqual(ids([sec, trust]));
    expect(ids(filterFrozen(all, { reason: 'all', agent: 'Walk-in Agent' }))).toEqual(ids([noCode]));
    expect(filterFrozen(all, { reason: 'model_decision', agent: 'AG200' })).toEqual([]);
  });
});

describe('queueStats', () => {
  it('an empty queue has zero totals and no average risk', () => {
    expect(queueStats([])).toMatchObject({
      count: 0,
      valueCents: 0,
      overdue: 0,
      awaitingDecision: 0,
      securityHolds: 0,
      avgRisk: null,
      byReason: [],
      byAgent: [],
    });
  });

  it('totals the value, counts overdue / awaiting / security holds, and averages only scored items', () => {
    const xs = [
      item({ amountCents: 100_00, overdue: true, prob: 1 }),
      item({ amountCents: 50_00, prob: 0.5 }),
      item({ amountCents: 25_00, reviewedAt: 9, prob: null }),
      item({
        amountCents: 5_00,
        securityHold: true,
        reason: 'security_hold',
        prob: null,
      }),
    ];
    const s = queueStats(xs);
    expect(s.count).toBe(4);
    expect(s.valueCents).toBe(180_00);
    expect(s.overdue).toBe(1);
    expect(s.awaitingDecision).toBe(2); // the kept-held one and the security hold do not count
    expect(s.securityHolds).toBe(1);
    expect(s.avgRisk).toBeCloseTo(0.75);
  });

  it('groups by reason (most frequent first) and by agent (most value first)', () => {
    const xs = [
      item({
        agentCode: 'AG200',
        agentName: 'Otieno',
        amountCents: 300,
        reason: 'trust_below_threshold',
      }),
      item({
        agentCode: 'AG101',
        agentName: 'Wanjiku',
        amountCents: 100,
        reason: 'model_decision',
      }),
      item({
        agentCode: 'AG101',
        agentName: 'Wanjiku',
        amountCents: 100,
        reason: 'model_decision',
      }),
    ];
    const s = queueStats(xs);
    expect(s.byReason).toEqual([
      { reason: 'model_decision', count: 2 },
      { reason: 'trust_below_threshold', count: 1 },
    ]);
    expect(s.byAgent.map((a) => [a.key, a.count, a.cents])).toEqual([
      ['AG200', 1, 300],
      ['AG101', 2, 200],
    ]);
  });
});
