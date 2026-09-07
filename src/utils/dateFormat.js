import { format, parseISO, isValid } from 'date-fns';

/**
 * How dates are shown, in one place.
 *
 * The app wrote "Sep 6, 2026" in thirty-eight separate spots — month first,
 * which reads as American and is genuinely ambiguous to everyone else: 06/09
 * means two different days depending on who is reading it. A clinic outside the
 * United States needs day first.
 *
 * These wrap date-fns rather than replacing it, so callers keep passing the
 * same values they always did — a 'YYYY-MM-DD' string from the database, an ISO
 * timestamp, or a Date. Storage format is untouched: the database keeps
 * 'YYYY-MM-DD', which sorts correctly and is not a display concern.
 */

/** Accepts what the database and the pickers actually hand us. */
function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return isValid(value) ? value : null;
  const parsed = parseISO(String(value));
  return isValid(parsed) ? parsed : null;
}

/** 06/09/2026 — the everyday one. */
export function formatDate(value, fallback = '') {
  const date = toDate(value);
  return date ? format(date, 'dd/MM/yyyy') : fallback;
}

/** 06/09/26 — where the column is tight. */
export function formatDateShort(value, fallback = '') {
  const date = toDate(value);
  return date ? format(date, 'dd/MM/yy') : fallback;
}

/** 6 Sep 2026 — unambiguous in any locale, for headings and print. */
export function formatDateLong(value, fallback = '') {
  const date = toDate(value);
  return date ? format(date, 'd MMM yyyy') : fallback;
}

/** Monday, 6 September — for a day's heading. */
export function formatDayHeading(value, fallback = '') {
  const date = toDate(value);
  return date ? format(date, 'EEEE, d MMMM') : fallback;
}

/** 06/09/2026 14:30 */
export function formatDateTime(value, fallback = '') {
  const date = toDate(value);
  return date ? format(date, 'dd/MM/yyyy HH:mm') : fallback;
}

/** 2:30 PM, from a Date or a 'HH:mm' string. */
export function formatTime(value, fallback = '') {
  if (!value) return fallback;
  if (typeof value === 'string' && /^\d{1,2}:\d{2}/.test(value)) {
    const [hours, minutes] = value.split(':').map(Number);
    const suffix = hours >= 12 ? 'PM' : 'AM';
    return `${hours % 12 || 12}:${String(minutes || 0).padStart(2, '0')} ${suffix}`;
  }
  const date = toDate(value);
  return date ? format(date, 'h:mm a') : fallback;
}

/**
 * Today in the clinic's own timezone, as the database stores it.
 *
 * Not toISOString(): that converts to UTC first, so east of Greenwich the small
 * hours resolve to yesterday. This has caused real bugs here more than once.
 */
export function todayIso(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}
