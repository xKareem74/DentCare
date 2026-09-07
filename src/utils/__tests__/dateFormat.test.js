import {
  formatDate,
  formatDateShort,
  formatDateLong,
  formatDayHeading,
  formatDateTime,
  formatTime,
  todayIso,
} from '../dateFormat';

describe('formatDate', () => {
  it('puts the day first', () => {
    expect(formatDate('2026-09-06')).toBe('06/09/2026');
  });

  it('is not ambiguous about which number is the month', () => {
    // 3 February, not 2 March.
    expect(formatDate('2026-02-03')).toBe('03/02/2026');
  });

  it('accepts a full timestamp', () => {
    expect(formatDate('2026-09-06T14:30:00')).toBe('06/09/2026');
  });

  it('accepts a Date', () => {
    expect(formatDate(new Date(2026, 8, 6))).toBe('06/09/2026');
  });

  it('gives the fallback for nothing', () => {
    expect(formatDate(null)).toBe('');
    expect(formatDate(undefined, '—')).toBe('—');
    expect(formatDate('', '—')).toBe('—');
  });

  it('gives the fallback for something unreadable', () => {
    expect(formatDate('not a date', '—')).toBe('—');
  });
});

describe('the other shapes', () => {
  it('shortens the year', () => {
    expect(formatDateShort('2026-09-06')).toBe('06/09/26');
  });

  it('spells the month where there is room', () => {
    expect(formatDateLong('2026-09-06')).toBe('6 Sep 2026');
  });

  it('names the day for a heading', () => {
    expect(formatDayHeading('2026-09-06')).toBe('Sunday, 6 September');
  });

  it('adds the time', () => {
    expect(formatDateTime('2026-09-06T14:30:00')).toBe('06/09/2026 14:30');
  });
});

describe('formatTime', () => {
  it('reads a stored HH:mm', () => {
    expect(formatTime('14:30')).toBe('2:30 PM');
    expect(formatTime('09:05')).toBe('9:05 AM');
  });

  it('handles midnight and noon', () => {
    expect(formatTime('00:00')).toBe('12:00 AM');
    expect(formatTime('12:00')).toBe('12:00 PM');
  });

  it('gives the fallback for nothing', () => {
    expect(formatTime('', '—')).toBe('—');
  });
});

describe('todayIso', () => {
  it('keeps the storage format', () => {
    expect(todayIso(new Date(2026, 8, 6))).toBe('2026-09-06');
  });

  it('pads single digits', () => {
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  // toISOString() converts to UTC first, so east of Greenwich the small hours
  // resolve to the previous day. That has caused real bugs in this app.
  it('uses the local day, not the UTC one', () => {
    const justAfterMidnight = new Date(2026, 8, 6, 0, 30);
    expect(todayIso(justAfterMidnight)).toBe('2026-09-06');
  });
});
