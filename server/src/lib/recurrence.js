/**
 * FILE: server/src/lib/recurrence.js
 *
 * WHAT:  The calendar rules for RECURRING expenses (rent, subscriptions, SIPs...): given the date
 *        of one occurrence, when is the next one?
 *
 *   WEEKLY    every 7 days
 *   MONTHLY   the same day of every month. Short months use their last day, but the rule
 *             REMEMBERS the real day, so "the 31st" goes  Jan 31 -> Feb 28 -> Mar 31 -> Apr 30 -> May 31
 *             (it does not drift to the 28th forever).
 *   YEARLY    the same day and month every year. 29 Feb becomes 28 Feb in normal years and
 *             returns to 29 Feb in leap years.
 *
 * HOW:   A rule stores two "anchors" taken from its start date: anchorDay (1-31) and anchorMonth
 *        (1-12). Every next date is calculated FROM THE ANCHOR, never from the previous
 *        (possibly shortened) date. That one idea is what prevents drifting.
 *
 * CONNECTS TO: lib/recurringRun.js (creates the expenses), routes/recurring.js, calendar.js.
 */
import { addDays, daysInMonth, parseISO, toISO } from './calendar.js';

export const FREQUENCIES = ['WEEKLY', 'MONTHLY', 'YEARLY'];

/** The anchors to store on a new rule, from its first date. */
export function anchorsFor(startDate) {
  const { m, d } = parseISO(startDate);
  return { anchorDay: d, anchorMonth: m };
}

/** The occurrence that comes right after `iso` (which must itself be an occurrence). */
export function nextAfter({ frequency, anchorDay, anchorMonth }, iso) {
  const { y, m } = parseISO(iso);
  switch (frequency) {
    case 'WEEKLY':
      return addDays(iso, 7);
    case 'MONTHLY': {
      const ny = m === 12 ? y + 1 : y;
      const nm = m === 12 ? 1 : m + 1;
      return toISO(ny, nm, Math.min(anchorDay, daysInMonth(ny, nm)));
    }
    case 'YEARLY': {
      const ny = y + 1;
      return toISO(ny, anchorMonth, Math.min(anchorDay, daysInMonth(ny, anchorMonth)));
    }
    default:
      throw new Error(`Unknown frequency: ${frequency}`);
  }
}

/**
 * The first occurrence that is today or later, walking forward from `occurrence`.
 * Used when a paused rule is resumed: missed dates are SKIPPED, not added in a flood.
 * (The loop limit is only a safety net; a weekly rule paused for 100 years needs 5,200 steps.)
 */
export function firstOnOrAfter(rule, occurrence, today, limit = 10_000) {
  let current = occurrence;
  for (let i = 0; i < limit && current < today; i++) current = nextAfter(rule, current);
  return current;
}

/** What the screen shows: ACTIVE, PAUSED (by you), or ENDED (the end date passed). */
export const ruleStatus = (r) => (r.active ? 'ACTIVE' : r.endDate && r.nextDate > r.endDate ? 'ENDED' : 'PAUSED');

/** A rule as the API returns it. One function, used by the model's toJSON AND the routes. */
export function ruleToJSON(r) {
  return {
    id: String(r._id),
    name: r.name,
    amountPaise: r.amountPaise,
    category: r.category,
    frequency: r.frequency,
    startDate: r.startDate,
    endDate: r.endDate ?? null,
    nextDate: r.nextDate,
    lastRunDate: r.lastRunDate ?? null,
    active: r.active,
    status: ruleStatus(r),
  };
}
