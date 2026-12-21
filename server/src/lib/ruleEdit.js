/**
 * FILE: server/src/lib/ruleEdit.js
 *
 * WHAT:  The editing rules that recurring expenses AND SIP plans share, so both behave identically:
 *
 *   assertStartWindow   the first date may be up to a year back (so a rule that began this month is
 *                       added straight away) and up to a year ahead. A typo like 2016 can never flood
 *                       your records.
 *   applyRuleEdit       change the end date / pause / resume:
 *                         - an end date before the rule's start is refused
 *                         - RESUMING skips the days you missed (it does not add them all at once)
 *                         - resuming a rule whose end date has already passed is refused, with a hint
 *                         - setting an end date before the next due day finishes the rule
 *   sipToJSON           how a SIP plan is shown to the screen (same status words as expense rules)
 */
import { AppError } from './errors.js';
import { addDays } from './calendar.js';
import { firstOnOrAfter, ruleStatus } from './recurrence.js';

export const WINDOW_DAYS = 366;
const CHECK = 'Please check the highlighted fields.';

export function assertStartWindow(startDate, today) {
  if (startDate < addDays(today, -WINDOW_DAYS)) throw new AppError(400, CHECK, { startDate: ['The start date can be at most a year ago.'] });
  if (startDate > addDays(today, WINDOW_DAYS)) throw new AppError(400, CHECK, { startDate: ['The start date can be at most a year ahead.'] });
}

/** Mutates `rule` (a document) and throws a friendly 400 when the change makes no sense. */
export function applyRuleEdit(rule, { endDate, active }, today) {
  if (endDate && endDate < rule.startDate) {
    throw new AppError(400, CHECK, { endDate: ['The end date cannot be before the start date.'] });
  }
  const resuming = active && !rule.active;
  rule.endDate = endDate ?? undefined;
  rule.active = active;
  if (resuming) rule.nextDate = firstOnOrAfter(rule, rule.nextDate, today); // skip what was missed

  if (rule.active && rule.endDate && rule.nextDate > rule.endDate) {
    if (resuming) {
      throw new AppError(400, CHECK, { endDate: ['That end date has already passed, so there is nothing left to add. Choose a later date.'] });
    }
    rule.active = false; // the new end date is before the next due day: the rule is finished
  }
}

export function sipToJSON(s) {
  return {
    id: String(s._id),
    holdingId: String(s.holdingId),
    amountPaise: s.amountPaise,
    frequency: s.frequency,
    startDate: s.startDate,
    endDate: s.endDate ?? null,
    nextDate: s.nextDate,
    lastRunDate: s.lastRunDate ?? null,
    active: s.active,
    status: ruleStatus(s),
  };
}
