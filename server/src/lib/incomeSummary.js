/**
 * FILE: server/src/lib/incomeSummary.js
 *
 * WHAT:  Income against spending, month by month.
 *   saved        = income - spent (negative when you spent more than you earned)
 *   savingsRate  = saved / income as a whole percent, or null when there was no income that month
 * "Spent" is your PERSONAL expenses (the same number Budgets uses), not shared trip costs.
 */
import { monthOf } from './calendar.js';

const sumInto = (rows, months) => {
  const totals = new Map(months.map((m) => [m, 0]));
  for (const r of rows) {
    const m = monthOf(r.date);
    if (totals.has(m)) totals.set(m, totals.get(m) + r.amountPaise);
  }
  return totals;
};

export function summarizeIncome({ income, spent, months }) {
  const incomeBy = sumInto(income, months);
  const spentBy = sumInto(spent, months);
  return months.map((month) => {
    const incomePaise = incomeBy.get(month);
    const spentPaise = spentBy.get(month);
    const savedPaise = incomePaise - spentPaise;
    return { month, incomePaise, spentPaise, savedPaise, savingsRate: incomePaise > 0 ? Math.round((savedPaise * 100) / incomePaise) : null };
  });
}
