/**
 * FILE: server/src/lib/dates.js
 *
 * WHAT:  Small date helpers. Expense dates are stored as TEXT in the form YYYY-MM-DD
 *        (for example "2026-12-04").
 *
 * WHY TEXT, NOT A DATE OBJECT?  This text sorts correctly ("2026-12-04" > "2026-11-30"),
 *        can be compared with >= and <= for "this month" filters, and never shifts by a day
 *        because of time zones (a real Date object can).
 *
 * FUNCTIONS:
 *   isRealDate(text)      true only for real calendar days ("2026-02-30" is rejected)
 *   monthRange("2026-02") the first and last day of that month  -> { start, end }
 *   currentMonth()        "2026-12" for today
 *   lastMonths(6)         the last 6 months, oldest first (used by the dashboard chart)
 *
 * CONNECTS TO: personalSchemas.js, expenseQuery.js and routes/personal.js.
 */
export function isRealDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  // If the date "rolled over" (Feb 30 becomes Mar 2) the pieces will not match the input
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); // day 0 of next month = last day of this one
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

export function currentMonth(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Last n months as YYYY-MM, oldest first, ending with `now`'s month. */
export function lastMonths(n, now = new Date()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}
