/**
 * FILE: server/src/lib/calendar.js
 *
 * WHAT:  Small date helpers that work on plain "YYYY-MM-DD" text (the way Settlr stores dates)
 *        and months written "YYYY-MM". Used by recurring expenses, budgets and analytics.
 *
 * WHY TEXT AND NOT Date OBJECTS?  An expense date is a calendar day ("5 March"), not a moment.
 *        Date objects drag time zones in, and "5 March" can turn into "4 March" for someone in
 *        another country. All the maths below uses UTC arithmetic on the numbers only, so the
 *        answer is the same on every server in every time zone.
 *
 *   addDays("2026-02-27", 2)        -> "2026-03-01"
 *   daysInMonth(2028, 2)            -> 29
 *   shiftMonth("2026-01", -2)       -> "2025-11"
 *   monthsEnding("2026-12", 3)      -> ["2026-10", "2026-11", "2026-12"]
 *   pickToday("2026-12-19", now)    -> the browser's date, if it is believable (see below)
 */
import { isRealDate } from './dates.js';

const pad = (n) => String(n).padStart(2, '0');

export const toISO = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

export function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

/** How many days a month has. month is 1 to 12. */
export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate(); // day 0 of next month = last day of this one
}

export function addDays(iso, n) {
  const { y, m, d } = parseISO(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n)); // Date.UTC rolls over months and years for us
  return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Whole days from a to b (b later = positive). */
export function daysBetween(a, b) {
  const pa = parseISO(a);
  const pb = parseISO(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000);
}

export const monthOf = (iso) => iso.slice(0, 7);

export function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`;
}

/** The n months that END with endMonth, oldest first. monthsEnding("2026-12", 3) -> Oct, Nov, Dec. */
export function monthsEnding(endMonth, n) {
  return Array.from({ length: n }, (_, i) => shiftMonth(endMonth, i - (n - 1)));
}

export const utcToday = (now = new Date()) => now.toISOString().slice(0, 10);

/**
 * "What is today's date?" The SERVER does not know the user's time zone, but their browser does,
 * and sends it in the X-Today header. We trust it only within one day of the server's own UTC
 * date (the most any real time zone can differ), so nobody can use it to jump months ahead.
 */
export function pickToday(claimed, now = new Date()) {
  const server = utcToday(now);
  if (typeof claimed !== 'string' || !isRealDate(claimed)) return server;
  return Math.abs(daysBetween(server, claimed)) <= 1 ? claimed : server;
}
