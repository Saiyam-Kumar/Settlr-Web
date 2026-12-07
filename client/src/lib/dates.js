/**
 * FILE: client/src/lib/dates.js
 *
 * WHAT:  Date helpers for the screen. Dates travel as "YYYY-MM-DD" text.
 *   todayISO()        today's date in the USER's time zone (toISOString would use UTC and
 *                     can be a day off in India late at night)
 *   monthLabel(ym)    "2026-12" -> "Dec 2026"
 *   monthOptions(n)   the last n months for the month dropdown, newest first
 *   prettyDate(iso)   "2026-12-04" -> "4 Dec 2026"
 */
const pad = (n) => String(n).padStart(2, '0');

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'short', year: 'numeric' });
}

export function monthOptions(n = 24) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    return { value, label: monthLabel(value) };
  });
}

export function prettyDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
