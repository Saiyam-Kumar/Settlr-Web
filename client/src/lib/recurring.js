/**
 * FILE: client/src/lib/recurring.js
 *
 * WHAT:  Plain-English wording for recurring rules, so the screen can say
 *        "Monthly on the 5th" or "Every year on 29 Feb" instead of showing codes.
 *
 * Month-end days are explained honestly: a rule on the 31st says "(last day in shorter months)".
 */
import { prettyDate } from './dates.js';

export const FREQUENCY_LABELS = { WEEKLY: 'Weekly', MONTHLY: 'Monthly', YEARLY: 'Yearly' };

export function ordinal(n) {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffix[(v - 20) % 10] || suffix[v] || suffix[0]}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Monthly on the 5th", "Every Friday", "Yearly on 5 Mar" */
export function describeRule({ frequency, startDate }) {
  const [y, m, d] = startDate.split('-').map(Number);
  if (frequency === 'WEEKLY') return `Every ${WEEKDAYS[new Date(y, m - 1, d).getDay()]}`;
  if (frequency === 'MONTHLY') return `Monthly on the ${ordinal(d)}${d > 28 ? ' (last day in shorter months)' : ''}`;
  return `Yearly on ${d} ${MONTHS[m - 1]}`;
}

export { prettyDate };
