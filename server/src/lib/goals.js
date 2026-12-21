/**
 * FILE: server/src/lib/goals.js
 *
 * WHAT:  Progress towards a savings goal. SAVED is the current value of the holdings linked to the goal.
 *
 *   percent            saved / target, rounded down (can pass 100 if you overshoot)
 *   remainingPaise     what is still missing (0 once achieved)
 *   status             ACHIEVED (saved >= target), OVERDUE (target date passed, not achieved), ACTIVE
 *   monthlyNeededPaise remaining / months left. Months left is days to the target date / 30.44, rounded
 *                      UP, at least 1. It assumes NO investment growth, so it is a plain "savings
 *                      needed" figure, not a forecast. Only given for ACTIVE goals that have a date.
 */
import { daysBetween } from './calendar.js';

export function goalProgress(goal, linked, today) {
  const savedPaise = linked.reduce((s, h) => s + h.valuePaise, 0);
  const remainingPaise = Math.max(0, goal.targetPaise - savedPaise);
  const achieved = savedPaise >= goal.targetPaise;
  const status = achieved ? 'ACHIEVED' : goal.targetDate && goal.targetDate < today ? 'OVERDUE' : 'ACTIVE';

  let monthsLeft = null;
  let monthlyNeededPaise = null;
  if (status === 'ACTIVE' && goal.targetDate) {
    monthsLeft = Math.max(1, Math.ceil(daysBetween(today, goal.targetDate) / 30.4375));
    monthlyNeededPaise = Math.ceil(remainingPaise / monthsLeft);
  }

  return {
    id: String(goal._id ?? goal.id),
    name: goal.name,
    targetPaise: goal.targetPaise,
    targetDate: goal.targetDate ?? null,
    savedPaise,
    remainingPaise,
    percent: Math.floor((savedPaise * 100) / goal.targetPaise),
    status,
    monthsLeft,
    monthlyNeededPaise,
    holdings: linked.map((h) => ({ id: h.id, name: h.name, valuePaise: h.valuePaise })),
  };
}
