import {
  format,
  endOfDay,
  endOfMonth,
  isWithinInterval,
  parseISO,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from 'date-fns';

/**
 * Which records belong to a reporting period.
 *
 * This lived inline in Reports, where nothing could test it, and it was wrong
 * in a way nobody could see: a record with no date counted as inside every
 * period. Procedures were filtered on whichever of three date columns passed
 * first, and one of those — date_performed — is empty for anything not yet
 * carried out. So every treatment plan ever recorded counted towards every
 * period, and "This Month" reported figures six months old.
 */

/**
 * Whole days at both ends. `null` means all time.
 *
 * A preset of the form `month:2026-09` is a named calendar month. "Last 30
 * days" is the wrong question when someone wants to know how September went,
 * and it moves under them: the same report run a week later covers a different
 * period and the figures quietly change.
 */
export function resolveRange(preset, custom = {}, now = new Date()) {
  if (typeof preset === 'string' && preset.startsWith('month:')) {
    const [year, month] = preset.slice(6).split('-').map(Number);
    if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
    const first = new Date(year, month - 1, 1);
    return { start: startOfMonth(first), end: endOfMonth(first) };
  }

  switch (preset) {
    case '7d':
      return { start: startOfDay(subDays(now, 7)), end: endOfDay(now) };
    case '30d':
      return { start: startOfDay(subDays(now, 30)), end: endOfDay(now) };
    case 'month':
      return { start: startOfMonth(now), end: endOfMonth(now) };
    case '3m':
      return { start: startOfDay(subMonths(now, 3)), end: endOfDay(now) };
    case 'custom': {
      const start = parseISO(custom.start || '');
      const end = parseISO(custom.end || '');
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
      return { start: startOfDay(start), end: endOfDay(end) };
    }
    default:
      return null;
  }
}

/**
 * Is this date inside the period? A missing or unreadable date is NOT — a
 * record the app cannot place in time does not belong in a figure for a month.
 */
export function isInRange(dateStr, range) {
  if (!range) return true; // all time
  if (!dateStr) return false;
  const date = parseISO(dateStr);
  if (Number.isNaN(date.getTime())) return false;
  if (range.start > range.end) return false;
  return isWithinInterval(date, { start: range.start, end: range.end });
}

/**
 * The one date a procedure belongs to: when it was done, else when it is
 * planned for, else when it was written down.
 */
export function procedureDate(treatment) {
  return treatment?.date_performed || treatment?.planned_date || treatment?.created_at || null;
}

/**
 * The date a charge belongs to: when the work was done, not when somebody got
 * round to typing it in.
 */
/**
 * The last `count` calendar months, newest first, as pickable options.
 * Value is the `month:YYYY-MM` form resolveRange understands.
 */
export function recentMonths(count = 12, now = new Date()) {
  const months = [];
  for (let back = 0; back < count; back += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const value = `month:${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    months.push({ value, label: format(date, 'MMMM yyyy'), date });
  }
  return months;
}

export function chargeDate(item) {
  return item?.service_date || item?.created_at || null;
}
