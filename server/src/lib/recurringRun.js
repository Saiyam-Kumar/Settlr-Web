/**
 * FILE: server/src/lib/recurringRun.js
 *
 * WHAT:  materializeRules(): the shared engine that turns REPEAT RULES into real records. materializeDue()
 *        uses it for RECURRING EXPENSES, materializeSips() for SIP plans (Drop 4).
 *        Below, the examples talk about expenses: turns RECURRING RULES into real personal expenses ("rent" on the 1st
 *        becomes an expense dated the 1st). This is how recurring expenses "add themselves".
 *
 * WHEN IT RUNS: lazily, whenever you open something that shows your spending (the dashboard,
 *        the expense list, budgets, analytics, the recurring page). There is no background
 *        timer, which keeps Settlr simple and free to host: nobody looks at their spending
 *        without opening Settlr, so "caught up when you look" is indistinguishable from
 *        "added on the day".
 *
 * SAFE TO RUN OVER AND OVER, and from two browser tabs at once. Two protections:
 *   1. A UNIQUE INDEX on (recurringId, date) in the database: the same rule can never create
 *      two expenses for the same day. A second attempt just fails with error 11000, which we
 *      ignore.
 *   2. We CREATE the expense FIRST and only then move the rule forward. If the server dies in
 *      between, the next run simply tries the same day again (the index stops a duplicate) and
 *      carries on. Nothing is ever lost or doubled.
 *
 * LIMITS: at most MAX_PER_RULE days are added per rule per run (a weekly rule started a year ago
 *        is 52, fine). If you were away longer than that, the next visit continues from there.
 *
 * CONNECTS TO: lib/recurrence.js (the dates), models RecurringExpense + PersonalExpense (passed in,
 *              so tests can use the in-memory fakes).
 */
import { pickToday } from './calendar.js';
import { nextAfter } from './recurrence.js';

export const MAX_PER_RULE = 60;

const isDuplicate = (err) => err?.code === 11000;

/**
 * The shared engine. It works for ANY kind of "repeat rule" (recurring expenses, SIP plans...):
 *   Rule    the model holding the rules (needs userId, active, nextDate, endDate, anchors, frequency)
 *   create  (rule, date) => adds the real record for that day (an expense, an investment...).
 *           It must throw a duplicate-key error (code 11000) if that day already has one.
 * @returns {Promise<number>} how many records were created
 */
export async function materializeRules({ Rule, userId, today, create }) {
  const rules = await Rule.find({ userId, active: true, nextDate: { $lte: today } });
  let created = 0;

  for (const rule of rules) {
    let current = rule.nextDate;

    for (let i = 0; i < MAX_PER_RULE; i++) {
      const pastEnd = rule.endDate && current > rule.endDate;
      if (current > today || pastEnd) break;

      // 1) the record for this day (a duplicate is fine: it means it already exists)
      try {
        await create(rule, current);
        created++;
      } catch (err) {
        if (!isDuplicate(err)) throw err;
      }

      // 2) move the rule forward. Only ONE of two racing requests can do this move: the other
      //    sees nextDate already changed, gets null, and stops.
      const next = nextAfter(rule, current);
      const finished = Boolean(rule.endDate) && next > rule.endDate;
      const moved = await Rule.findOneAndUpdate(
        { _id: rule._id, nextDate: current, active: true },
        { $set: { nextDate: next, lastRunDate: current, active: !finished } },
        { new: true },
      );
      if (!moved) break;
      current = next;
    }
  }
  return created;
}

/** Recurring EXPENSES: each due day becomes a personal expense. */
export const materializeDue = ({ RecurringExpense, PersonalExpense }, userId, today) =>
  materializeRules({
    Rule: RecurringExpense,
    userId,
    today,
    create: (rule, date) =>
      PersonalExpense.create({ userId, name: rule.name, amountPaise: rule.amountPaise, category: rule.category, date, recurringId: rule._id }),
  });

/** SIP plans: each due day becomes a BUY on the holding (its value follows, see lib/investments.js). */
export const materializeSips = ({ SipPlan, InvestmentTransaction }, userId, today) =>
  materializeRules({
    Rule: SipPlan,
    userId,
    today,
    create: (rule, date) =>
      InvestmentTransaction.create({ userId, holdingId: rule.holdingId, kind: 'BUY', amountPaise: rule.amountPaise, date, note: 'SIP', sipId: rule._id }),
  });

/** Express glue: works out the user's "today", runs the catch-up, and never breaks the request. */
export function makeCatchUp(models, log = () => {}) {
  return async function catchUp(req) {
    req.today = pickToday(req.get('x-today'));
    try {
      return await materializeDue(models, req.userId, req.today);
    } catch (err) {
      log(err); // a failed catch-up must not stop you from seeing your data
      return 0;
    }
  };
}

/** The same glue for SIP plans (used by the investments and net worth routes). */
export function makeSipCatchUp(models, log = () => {}) {
  return async function sipCatchUp(req) {
    req.today = pickToday(req.get('x-today'));
    try {
      return await materializeSips(models, req.userId, req.today);
    } catch (err) {
      log(err);
      return 0;
    }
  };
}
