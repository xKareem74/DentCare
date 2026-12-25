/**
 * When the clinic is open, and small helpers for times of day.
 *
 * Booking used to offer every half hour from 6 in the morning to midnight, and
 * the calendar drew all of them. The clinic now says its own hours once, in
 * Settings, and everything that shows a time follows.
 *
 * Hours are whole numbers; a close of 24 is midnight at the end of the day.
 */
export const DEFAULT_HOURS = { open: 9, close: 22, closedDays: [] };

export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function getClinicHours(clinicInfo) {
  const saved = clinicInfo?.hours || {};
  const open = Number(saved.open ?? DEFAULT_HOURS.open);
  const close = Number(saved.close ?? DEFAULT_HOURS.close);
  const closedDays = Array.isArray(saved.closedDays) ? saved.closedDays.map(Number) : [];
  // Hours that make no sense would draw an empty calendar.
  if (!(open >= 0 && close <= 24 && close > open)) return { ...DEFAULT_HOURS, closedDays };
  return { open, close, closedDays };
}

/** "HH:MM", or the older "h:mm AM", as minutes since midnight. Null if neither. */
export function toMinutes(time) {
  const match = String(time || '').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const period = match[3]?.toUpperCase();
  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  return hour * 60 + Number(match[2]);
}

export function fromMinutes(minutes) {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function timeLabel(time) {
  const minutes = typeof time === 'number' ? time % 1440 : toMinutes(time);
  if (minutes === null || Number.isNaN(minutes)) return time || '';
  const hour = Math.floor(minutes / 60);
  const rest = String(minutes % 60).padStart(2, '0');
  return `${hour % 12 || 12}:${rest} ${hour >= 12 ? 'PM' : 'AM'}`;
}

export const hourLabel = (hour) => `${hour % 12 || 12} ${hour % 24 >= 12 ? 'PM' : 'AM'}`;

/** Is the clinic closed on this 'YYYY-MM-DD'? */
export function isClosedOn(hours, dateStr) {
  if (!dateStr) return false;
  return hours.closedDays.includes(new Date(`${dateStr}T00:00:00`).getDay());
}

const spanOf = (apt) => {
  const start = toMinutes(apt.appointment_time);
  return start === null ? null : { start, end: start + (Number(apt.duration) || 30) };
};

/**
 * The hours a calendar must draw: the clinic's, stretched to cover any booking
 * outside them. A booking must never be saved and then not shown.
 */
export function visibleHours(hours, appointments = []) {
  let { open, close } = hours;
  appointments.forEach((apt) => {
    const span = spanOf(apt);
    if (!span) return;
    open = Math.min(open, Math.floor(span.start / 60));
    close = Math.max(close, Math.min(24, Math.ceil(span.end / 60)));
  });
  return { open, close };
}

/** Bookings with where they sit side by side when they overlap. */
export function layOut(appointments) {
  const items = appointments
    .map((apt) => ({ apt, ...spanOf(apt) }))
    .filter((item) => item.start !== undefined && item.start !== null)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  let cluster = [];
  let clusterEnd = -1;
  const close = () => {
    const columns = Math.max(0, ...cluster.map((i) => i.column + 1));
    cluster.forEach((i) => {
      i.columns = columns;
    });
    cluster = [];
  };
  items.forEach((item) => {
    if (item.start >= clusterEnd) close();
    const taken = new Set(cluster.filter((i) => i.end > item.start).map((i) => i.column));
    item.column = 0;
    while (taken.has(item.column)) item.column += 1;
    cluster.push(item);
    clusterEnd = Math.max(cluster.length === 1 ? 0 : clusterEnd, item.end);
  });
  close();
  return items;
}

/** Gaps of at least `atLeast` minutes between `from` and closing time. */
export function freeSlots(hours, appointments, { from = 0, atLeast = 30 } = {}) {
  const gaps = [];
  let cursor = Math.max(hours.open * 60, from);
  layOut(appointments).forEach(({ start, end }) => {
    if (Math.min(start, hours.close * 60) - cursor >= atLeast)
      gaps.push({ start: cursor, end: start });
    cursor = Math.max(cursor, end);
  });
  if (hours.close * 60 - cursor >= atLeast) gaps.push({ start: cursor, end: hours.close * 60 });
  return gaps;
}
