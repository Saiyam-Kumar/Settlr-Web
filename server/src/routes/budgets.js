/**
 * FILE: server/src/routes/budgets.js
 *
 * WHAT:  Monthly budgets (mounted at /api/budgets in app.js):
 *
 *   GET    /?month=YYYY-MM     every budget with how much of it is used that month
 *   PUT    /:key               set or change a limit.  body { limitPaise }   (:key = a category, or Overall)
 *   DELETE /:key               remove a limit
 *
 * Every answer is the SAME shape (the full picture for the month), so the screen just replaces
 * what it shows after each change, like the trips page does.
 *
 * HOW "SPENT" WORKS: it is never stored. Each request adds up that month's personal expenses
 *   (lib/budgets.js), so a budget can never disagree with the expense list. Only PERSONAL
 *   expenses count; a trip's shared costs have their own screen.
 *
 * SECURITY: requireAuth, and every query includes req.userId, so you only ever see or change your own.
 * CONNECTS TO: lib/budgets.js, lib/budgetSchemas.js, middleware/catchUp.js (so recurring rent counts).
 */
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/errors.js';
import { monthOf } from '../lib/calendar.js';
import { monthRange } from '../lib/dates.js';
import { summarizeBudgets } from '../lib/budgets.js';
import { budgetBodySchema, budgetKeySchema, monthQuerySchema } from '../lib/budgetSchemas.js';
import { cleanQuery } from '../lib/personalSchemas.js';
import { makeCatchUp } from '../lib/recurringRun.js';
import { logCatchUpError } from '../middleware/catchUp.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Budget as RealBudget } from '../models/Budget.js';
import { PersonalExpense as RealPersonal } from '../models/PersonalExpense.js';
import { RecurringExpense as RealRecurring } from '../models/RecurringExpense.js';

export function createBudgetsRouter({ Budget, PersonalExpense, RecurringExpense }) {
  const router = Router();
  router.use(requireAuth);
  const catchUp = makeCatchUp({ RecurringExpense, PersonalExpense }, logCatchUpError);

  function parseMonth(req) {
    const parsed = monthQuerySchema.safeParse(cleanQuery(req.query)); // empty values (?month=) count as "not set", like the expense list
    if (!parsed.success) throw new AppError(400, 'Invalid month.', z.flattenError(parsed.error).fieldErrors);
    return parsed.data.month;
  }

  function parseKey(raw) {
    const parsed = budgetKeySchema.safeParse(raw);
    if (!parsed.success) throw new AppError(400, 'Unknown budget. Choose Overall or a category.');
    return parsed.data;
  }

  /** The full picture for one month. */
  async function picture(req, month) {
    const { start, end } = monthRange(month);
    const [budgets, expenses] = await Promise.all([
      Budget.find({ userId: req.userId }),
      PersonalExpense.find({ userId: req.userId, date: { $gte: start, $lte: end } }),
    ]);
    return { month, ...summarizeBudgets({ budgets, expenses }) };
  }

  router.get('/', async (req, res) => {
    const requested = parseMonth(req);
    await catchUp(req); // also sets req.today
    res.json(await picture(req, requested ?? monthOf(req.today)));
  });

  router.put('/:key', validateBody(budgetBodySchema), async (req, res) => {
    const key = parseKey(req.params.key);
    const requested = parseMonth(req);
    const change = () =>
      Budget.findOneAndUpdate({ userId: req.userId, key }, { $set: { limitPaise: req.body.limitPaise } }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
    try {
      await change();
    } catch (err) {
      if (err?.code !== 11000) throw err;
      await change(); // two requests created it at the same instant: the second one now just updates it
    }
    await catchUp(req);
    res.json(await picture(req, requested ?? monthOf(req.today)));
  });

  router.delete('/:key', async (req, res) => {
    const key = parseKey(req.params.key);
    const requested = parseMonth(req);
    const result = await Budget.deleteOne({ userId: req.userId, key });
    if (result.deletedCount === 0) throw new AppError(404, 'There is no budget set for that.');
    await catchUp(req);
    res.json(await picture(req, requested ?? monthOf(req.today)));
  });

  return router;
}

export default createBudgetsRouter({ Budget: RealBudget, PersonalExpense: RealPersonal, RecurringExpense: RealRecurring });
