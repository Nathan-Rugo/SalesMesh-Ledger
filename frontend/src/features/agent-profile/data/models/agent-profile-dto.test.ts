import { describe, expect, it } from 'vitest';
import { meBody, statementLineView, trustEventView } from '@/test/fixtures/agent-profile';
import { toAgentSelf } from './agent-profile-dto';

describe('toAgentSelf', () => {
  it('maps the contract body: KES decimals become integer cents, timestamps become epoch ms', () => {
    const r = toAgentSelf(meBody())!;
    expect(r.profile).toEqual({ agentCode: 'AG101', fullName: 'Wanjiku Mwangi', outletCode: 'OUT-NBI-01', region: 'Nairobi', memberSince: Date.parse('2026-10-01T05:00:00.000Z') });
    expect(r.trust).toEqual({
      rating: 0.525,
      scoredTxnCount: 3,
      history: [{ at: Date.parse('2026-11-28T09:00:00.000Z'), cause: 'HOLD_MATURED_CLEAN', delta: 0.025, newRating: 0.525 }],
    });
    expect(r.summary).toEqual({ earnedTotalCents: 1250, heldCents: 300, quarantinedCents: 200, releasedCents: 500, paidTotalCents: 0 });
    expect(r.statement[0]).toMatchObject({ receipt: 'SGH12ABC34', amountCents: 100, status: 'HELD', quarantineReason: null, decision: 'CLEAR' });
  });

  it('rounds float noise to the cent and accepts a null agent code and a null decision', () => {
    const r = toAgentSelf(meBody({ profile: { agent_code: null }, summary: { earned_total: 0.1 + 0.2 }, statement: [statementLineView({ amount: 4.35, decision: null })] }))!;
    expect(r.profile.agentCode).toBeNull();
    expect(r.summary.earnedTotalCents).toBe(30);
    expect(r.statement[0]).toMatchObject({ amountCents: 435, decision: null });
  });

  it('an empty statement and empty history are valid', () => {
    const r = toAgentSelf(meBody({ trust: { history: [] }, statement: [] }))!;
    expect([r.trust.history, r.statement]).toEqual([[], []]);
  });

  it.each([
    ['not an object', null],
    ['an array', []],
    ['no profile', { ...meBody(), profile: undefined }],
    ['profile without an outlet', meBody({ profile: { outlet: null } })],
    ['a bad member_since', meBody({ profile: { member_since: 'yesterday' } })],
    ['rating above 1', meBody({ trust: { rating: 1.5 } })],
    ['a fractional scored_txn_count', meBody({ trust: { scored_txn_count: 1.5 } })],
    ['a history row with a string delta', meBody({ trust: { history: [trustEventView({ delta: '0.1' })] } })],
    ['a history row with a bad time', meBody({ trust: { history: [trustEventView({ at: 'x' })] } })],
    ['history that is not a list', meBody({ trust: { history: {} } })],
    ['a negative total', meBody({ summary: { held: -1 } })],
    ['a string total', meBody({ summary: { paid_total: '0' } })],
    ['a missing total', meBody({ summary: { released: undefined } })],
    ['an unknown escrow status', meBody({ statement: [statementLineView({ status: 'LOST' })] })],
    ['a statement row without a receipt', meBody({ statement: [statementLineView({ receipt: 7 })] })],
    ['a statement row with a bad due time', meBody({ statement: [statementLineView({ release_due_at: null })] })],
    ['a numeric quarantine reason', meBody({ statement: [statementLineView({ quarantine_reason: 3 })] })],
    ['one bad row among good ones', meBody({ statement: [statementLineView(), statementLineView({ amount: 'a' })] })],
  ])('rejects %s', (_name, body) => {
    expect(toAgentSelf(body)).toBeNull();
  });
});
