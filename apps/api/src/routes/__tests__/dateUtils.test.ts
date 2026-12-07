// Tests run with TZ=America/Los_Angeles (set in vitest.config.ts).
// This is the critical timezone for catching the midnight-UTC off-by-one bug:
// new Date("2026-12-05T00:00:00Z") in Pacific time = Dec 4, not Dec 5.
import { describe, it, expect } from 'vitest';
import { dateRange, parseKickoff } from '@footyprophet/shared';

describe('parseKickoff', () => {
  it('converts midnight UTC to local midnight so the calendar date matches UTC', () => {
    // Without the fix, new Date("2026-12-05T00:00:00Z").getDate() === 4 in Pacific.
    const d = parseKickoff('2026-12-05T00:00:00.000Z');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11); // December (0-indexed)
    expect(d.getDate()).toBe(5);   // Dec 5, not Dec 4
  });

  it('also handles the Z-without-milliseconds form', () => {
    const d = parseKickoff('2026-12-06T00:00:00Z');
    expect(d.getDate()).toBe(6);
  });

  it('leaves non-midnight timestamps (real kickoffs) unchanged', () => {
    const iso = '2026-12-05T19:45:00.000Z';
    expect(parseKickoff(iso).getTime()).toBe(new Date(iso).getTime());
  });
});

describe('dateRange — TZ=America/Los_Angeles', () => {
  it('shows Dec 5–7 for matches with midnight-UTC placeholders on Dec 5, 6, 7', () => {
    // This is the exact bug the user reported: without parseKickoff these would
    // appear as Dec 4, 5, 6 in Pacific time and dateRange returned "Dec 4–6".
    expect(dateRange([
      '2026-12-05T00:00:00.000Z',
      '2026-12-06T00:00:00.000Z',
      '2026-12-07T00:00:00.000Z',
    ])).toBe('Dec 5–7');
  });

  it('shows the correct range for real kickoff timestamps', () => {
    expect(dateRange([
      '2026-12-05T19:45:00.000Z',
      '2026-12-07T14:00:00.000Z',
    ])).toBe('Dec 5–7');
  });

  it('formats cross-month range with spaces around the dash', () => {
    expect(dateRange([
      '2026-11-30T00:00:00.000Z',
      '2026-12-02T00:00:00.000Z',
    ])).toBe('Nov 30 – Dec 2');
  });

  it('formats a single date without a dash', () => {
    expect(dateRange(['2026-12-05T00:00:00.000Z'])).toBe('Dec 5');
  });

  it('sorts matches so earliest is always first', () => {
    expect(dateRange([
      '2026-12-07T00:00:00.000Z',
      '2026-12-05T00:00:00.000Z',
    ])).toBe('Dec 5–7');
  });

  it('returns empty string for no matches', () => {
    expect(dateRange([])).toBe('');
  });
});
