import { resolveRange, isInRange, procedureDate, chargeDate, recentMonths } from '../dateRange';

// A fixed "now" so these read the same in every timezone and every month.
const NOW = new Date(2026, 8, 6, 15, 30); // 6 Sep 2026, 15:30 local

describe('resolveRange', () => {
  it('covers the whole calendar month', () => {
    const range = resolveRange('month', {}, NOW);
    expect(range.start.getDate()).toBe(1);
    expect(range.start.getMonth()).toBe(8);
    expect(range.end.getDate()).toBe(30);
    expect(range.end.getHours()).toBe(23);
  });

  it('runs "last 30 days" from the start of that day, not the current time', () => {
    const range = resolveRange('30d', {}, NOW);
    expect(range.start.getHours()).toBe(0);
    expect(range.start.getMinutes()).toBe(0);
  });

  it("runs to the end of today, so today's records are included", () => {
    const range = resolveRange('7d', {}, NOW);
    expect(range.end.getHours()).toBe(23);
  });

  it('returns null for all time', () => {
    expect(resolveRange('all', {}, NOW)).toBeNull();
    expect(resolveRange(undefined, {}, NOW)).toBeNull();
  });

  it('returns null for a custom range that is not two readable dates', () => {
    expect(resolveRange('custom', { start: 'nonsense', end: '2026-09-30' }, NOW)).toBeNull();
    expect(resolveRange('custom', {}, NOW)).toBeNull();
  });
});

describe('a named calendar month', () => {
  it('covers exactly that month, whatever "now" is', () => {
    const range = resolveRange('month:2026-02', {}, NOW);
    expect(range.start.getDate()).toBe(1);
    expect(range.start.getMonth()).toBe(1);
    expect(range.end.getDate()).toBe(28); // 2026 is not a leap year
    expect(range.end.getMonth()).toBe(1);
  });

  it('does not move as time passes, unlike "last 30 days"', () => {
    const asked = resolveRange('month:2026-09', {}, NOW);
    const askedLater = resolveRange('month:2026-09', {}, new Date(2027, 0, 1));
    expect(asked.start.getTime()).toBe(askedLater.start.getTime());
    expect(asked.end.getTime()).toBe(askedLater.end.getTime());
  });

  it('handles a leap February', () => {
    expect(resolveRange('month:2028-02', {}, NOW).end.getDate()).toBe(29);
  });

  it('ignores a malformed month', () => {
    expect(resolveRange('month:nonsense', {}, NOW)).toBeNull();
  });

  it('includes the first and last day', () => {
    const september = resolveRange('month:2026-09', {}, NOW);
    expect(isInRange('2026-09-01', september)).toBe(true);
    expect(isInRange('2026-09-30', september)).toBe(true);
    expect(isInRange('2026-08-31', september)).toBe(false);
    expect(isInRange('2026-10-01', september)).toBe(false);
  });
});

describe('recentMonths', () => {
  it('starts with the current month and counts back', () => {
    const months = recentMonths(3, NOW);
    expect(months.map((m) => m.label)).toEqual(['September 2026', 'August 2026', 'July 2026']);
  });

  it('gives values resolveRange understands', () => {
    const [current] = recentMonths(1, NOW);
    expect(current.value).toBe('month:2026-09');
    expect(resolveRange(current.value, {}, NOW).start.getMonth()).toBe(8);
  });

  it('crosses the year boundary', () => {
    const months = recentMonths(2, new Date(2026, 0, 15));
    expect(months.map((m) => m.label)).toEqual(['January 2026', 'December 2025']);
  });
});

describe('isInRange', () => {
  const september = resolveRange('month', {}, NOW);

  it('accepts a date inside the period', () => {
    expect(isInRange('2026-09-15', september)).toBe(true);
  });

  it('rejects a date before it', () => {
    expect(isInRange('2026-03-15', september)).toBe(false);
  });

  it('rejects a date after it', () => {
    expect(isInRange('2026-10-01', september)).toBe(false);
  });

  it('includes the first and last day of the period', () => {
    expect(isInRange('2026-09-01', september)).toBe(true);
    expect(isInRange('2026-09-30', september)).toBe(true);
  });

  // The bug: a blank date used to count as inside every period, which let every
  // un-performed treatment plan into every report.
  it('rejects a missing date rather than letting it through', () => {
    expect(isInRange(null, september)).toBe(false);
    expect(isInRange(undefined, september)).toBe(false);
    expect(isInRange('', september)).toBe(false);
  });

  it('rejects an unreadable date', () => {
    expect(isInRange('not a date', september)).toBe(false);
  });

  it('accepts everything when there is no period', () => {
    expect(isInRange('2019-01-01', null)).toBe(true);
    expect(isInRange(null, null)).toBe(true);
  });

  it('handles a full timestamp, not just a plain date', () => {
    expect(isInRange('2026-09-15T09:30:00.000Z', september)).toBe(true);
    expect(isInRange('2026-03-15T09:30:00.000Z', september)).toBe(false);
  });

  it('matches nothing when the period is back to front', () => {
    const inverted = { start: new Date(2026, 8, 30), end: new Date(2026, 8, 1) };
    expect(isInRange('2026-09-15', inverted)).toBe(false);
  });
});

describe('procedureDate', () => {
  it('prefers the date it was performed', () => {
    expect(
      procedureDate({ date_performed: '2026-09-01', planned_date: '2026-10-01', created_at: 'x' })
    ).toBe('2026-09-01');
  });

  it('falls back to the planned date', () => {
    expect(procedureDate({ planned_date: '2026-10-01', created_at: 'x' })).toBe('2026-10-01');
  });

  it('falls back to when it was written down', () => {
    expect(procedureDate({ created_at: '2026-03-01' })).toBe('2026-03-01');
  });

  it('gives nothing when it has no dates at all', () => {
    expect(procedureDate({})).toBeNull();
    expect(procedureDate(undefined)).toBeNull();
  });
});

describe('chargeDate', () => {
  it('prefers the date the work was done', () => {
    expect(chargeDate({ service_date: '2026-09-01', created_at: '2026-09-20' })).toBe('2026-09-01');
  });

  it('falls back to when it was entered', () => {
    expect(chargeDate({ created_at: '2026-09-20' })).toBe('2026-09-20');
  });

  it('gives nothing for a charge with no dates', () => {
    expect(chargeDate({})).toBeNull();
  });
});
