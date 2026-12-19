/**
 * FILE: server/src/lib/analytics.js
 *
 * WHAT:  Turns a list of spending ROWS into the numbers on the Analytics page: the total,
 *        the average per month, change against the previous period, spending by category,
 *        month by month, and the biggest single expenses.
 *
 * A ROW is { name, paise, category, date: "YYYY-MM-DD", source: "personal" | "trip", tripName? }.
 *   - personal expenses become rows with their full amount
 *   - (optional) trip expenses become rows with only YOUR SHARE of them, because "where does MY
 *     money go" means what a trip cost you, not what the whole group paid
 *
 * `months` is the list of months being looked at, oldest first (for example the last 6).
 * `previousRows` are the rows of the SAME NUMBER of months just before, for the comparison.
 *
 * changePercent is null when the previous period had no spending (a percentage of zero is
 * meaningless), otherwise a whole number, negative when you spent less.
 */
import { CATEGORIES } from './categories.js';
import { monthOf } from './calendar.js';

const TOP_COUNT = 5;

export function buildAnalytics({ rows, previousRows = [], months }) {
  const monthSet = new Set(months);
  const inPeriod = rows.filter((r) => monthSet.has(monthOf(r.date)));

  const totalPaise = inPeriod.reduce((s, r) => s + r.paise, 0);
  const previousTotalPaise = previousRows.reduce((s, r) => s + r.paise, 0);

  const byCategory = CATEGORIES.map((category) => {
    const mine = inPeriod.filter((r) => r.category === category);
    const paise = mine.reduce((s, r) => s + r.paise, 0);
    return { category, paise, count: mine.length, percent: totalPaise ? Math.round((paise * 1000) / totalPaise) / 10 : 0 };
  })
    .filter((c) => c.paise > 0)
    .sort((a, b) => b.paise - a.paise);

  const monthTotals = new Map(months.map((m) => [m, 0]));
  for (const r of inPeriod) monthTotals.set(monthOf(r.date), monthTotals.get(monthOf(r.date)) + r.paise);

  const topExpenses = [...inPeriod]
    .sort((a, b) => b.paise - a.paise || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, TOP_COUNT)
    .map(({ name, paise, category, date, source, tripName }) => ({ name, paise, category, date, source, ...(tripName ? { tripName } : {}) }));

  return {
    totalPaise,
    count: inPeriod.length,
    averagePerMonthPaise: Math.round(totalPaise / months.length),
    previousTotalPaise,
    changePercent: previousTotalPaise > 0 ? Math.round(((totalPaise - previousTotalPaise) * 100) / previousTotalPaise) : null,
    byCategory,
    byMonth: months.map((month) => ({ month, paise: monthTotals.get(month) })),
    topExpenses,
    biggestCategory: byCategory[0]?.category ?? null,
  };
}
