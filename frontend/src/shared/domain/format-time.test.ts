import { describe, expect, it } from 'vitest';
import { formatNairobi, nairobiDay } from './format-time';

describe('Nairobi time', () => {
  it('shows UTC+3 whatever the device zone is', () => {
    expect(formatNairobi('2026-11-30T06:45:00Z', 'time')).toBe('09:45');
    expect(formatNairobi('2026-11-30T06:45:00Z', 'date')).toBe('30 Nov 2026');
    expect(formatNairobi('2026-11-30T06:45:00Z')).toContain('09:45');
  });

  it('crosses midnight into the next Nairobi day', () => {
    expect(nairobiDay('2026-11-29T21:30:00Z')).toBe('2026-11-30');
    expect(nairobiDay('2026-11-29T20:59:00Z')).toBe('2026-11-29');
  });

  it('accepts epoch milliseconds and dates, and says n/a for anything unusable', () => {
    expect(formatNairobi(Date.UTC(2026, 10, 30, 6, 45), 'time')).toBe('09:45');
    expect(formatNairobi(new Date('2026-11-30T06:45:00Z'), 'time')).toBe('09:45');
    expect(formatNairobi(null)).toBe('n/a');
    expect(formatNairobi(undefined)).toBe('n/a');
    expect(formatNairobi('not a date')).toBe('n/a');
  });
});
