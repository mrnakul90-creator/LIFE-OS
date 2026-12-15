// dates.js — all day logic uses the phone's LOCAL date (e.g. IST), never UTC.
// A "date key" is a 'YYYY-MM-DD' string for a local calendar day.

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar day for a Date, as 'YYYY-MM-DD'. */
export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse a date key into a local Date at 00:00. */
export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** True if the string is a real calendar date in 'YYYY-MM-DD' form. */
export function isValidKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return dateKey(parseKey(key)) === key;
}

export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(key) {
  return parseKey(key).getDay();
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Is this routine due on the given day? */
export function isScheduled(routine, key) {
  const s = routine.schedule || { type: 'daily' };
  if (s.type === 'daily') return true;
  if (s.type === 'days') return Array.isArray(s.days) && s.days.includes(weekday(key));
  if (s.type === 'once') return s.date === key;
  return false;
}

export function describeSchedule(schedule) {
  const s = schedule || { type: 'daily' };
  if (s.type === 'daily') return 'Every day';
  if (s.type === 'days') {
    if (s.days.length === 7) return 'Every day';
    return s.days.map((d) => WEEKDAYS[d]).join(', ');
  }
  if (s.type === 'once') return `Once · ${formatShort(s.date)}`;
  return '';
}

/** Milliseconds from `now` until the next local midnight. */
export function msUntilMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

export function formatLong(key) {
  return parseKey(key).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
}

export function formatShort(key) {
  return parseKey(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
