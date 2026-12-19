/**
 * FILE: server/src/lib/budgets.js
 *
 * WHAT:  The maths behind budgets: for one month, how much of each limit is used, and is it
 *        fine, close to the limit, or over?
 *
 * STATUS RULES (spent compared with the limit, in whole paise; no rounding tricks):
 *     ok     less than 80% used
 *     warn   80% used up to and INCLUDING exactly 100%  ("close to the limit" / "right at it")
 *     over   more than 100% used
 *   percent is rounded DOWN, so a bar that says "80%" always really is 80% or more.
 *
 * INPUT:  budgets   [{ id, key, limitPaise }]   key is a category or "Overall"
 *         expenses  [{ category, amountPaise }] the month's personal expenses
 * OUTPUT: { budgets: [...], unbudgeted: [...], totalSpentPaise }
 *   "Overall" counts everything. unbudgeted lists categories you spent on that have no limit.
 */
import { BUDGET_KEYS, CATEGORIES } from './categories.js';

export const WARN_PERCENT = 80;

export function budgetStatus(spentPaise, limitPaise) {
  if (spentPaise > limitPaise) return 'over';
  if (spentPaise * 100 >= limitPaise * WARN_PERCENT) return 'warn';
  return 'ok';
}

export function summarizeBudgets({ budgets, expenses }) {
  const spentBy = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  let totalSpentPaise = 0;
  for (const e of expenses) {
    spentBy[e.category] = (spentBy[e.category] ?? 0) + e.amountPaise;
    totalSpentPaise += e.amountPaise;
  }

  const rows = [...budgets]
    .sort((a, b) => BUDGET_KEYS.indexOf(a.key) - BUDGET_KEYS.indexOf(b.key)) // Overall first, then in category order
    .map((b) => {
      const spentPaise = b.key === 'Overall' ? totalSpentPaise : spentBy[b.key] ?? 0;
      return {
        id: String(b.id ?? b._id),
        key: b.key,
        limitPaise: b.limitPaise,
        spentPaise,
        remainingPaise: b.limitPaise - spentPaise, // negative when over
        percent: Math.floor((spentPaise * 100) / b.limitPaise),
        status: budgetStatus(spentPaise, b.limitPaise),
      };
    });

  const budgeted = new Set(budgets.map((b) => b.key));
  const unbudgeted = CATEGORIES.filter((c) => !budgeted.has(c) && spentBy[c] > 0)
    .map((category) => ({ category, spentPaise: spentBy[category] }))
    .sort((a, b) => b.spentPaise - a.spentPaise);

  return { budgets: rows, unbudgeted, totalSpentPaise };
}
