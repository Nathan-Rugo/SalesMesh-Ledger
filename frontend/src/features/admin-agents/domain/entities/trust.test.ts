import { describe, expect, it } from 'vitest';
import { formatRating, signedDelta, trustBand, trustCauseLabel, trustPercent } from './trust';

describe('trust rating words', () => {
  it.each([
    [0, 'low'],
    [0.1, 'low'],
    [0.39, 'low'],
    [0.4, 'building'],
    [0.5, 'building'],
    [0.69, 'building'],
    [0.7, 'trusted'],
    [1, 'trusted'],
  ])('%s reads %s', (rating, band) => {
    expect(trustBand(rating)).toBe(band);
  });

  it('the bar width is a whole percent, clamped to 0..100', () => {
    expect([trustPercent(0.5), trustPercent(0.025), trustPercent(-1), trustPercent(7)]).toEqual([50, 3, 0, 100]);
    expect([formatRating(0.5), formatRating(0.613), formatRating(0.1)]).toEqual(['50%', '61%', '10%']);
  });
});

describe('trust history wording', () => {
  it('the delta always carries a sign', () => {
    expect([signedDelta(0.025), signedDelta(-0.4), signedDelta(0)]).toEqual(['+2.5 pts', '-40 pts', '0 pts']);
  });

  it('causes read in plain language; an unknown cause is still shown', () => {
    expect(trustCauseLabel('OPERATOR_ADJUST')).toBe('Adjusted by an operator');
    expect(trustCauseLabel('HOLD_MATURED_CLEAN')).toMatch(/matured/);
    expect(trustCauseLabel('SECURITY_PENALTY')).toMatch(/Penalty/);
    expect(trustCauseLabel('STATEMENT_CONFIRMED')).toMatch(/statement/);
    expect(trustCauseLabel('SOMETHING_NEW')).toBe('Other change');
  });
});
