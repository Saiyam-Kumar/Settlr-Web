/**
 * FILE: server/src/routes/income.js
 *
 * WHAT:  Your income (mounted at /api/income in app.js):
 *
 *   GET    /?month=YYYY-MM   income entries for that month + how it compares with your spending
 *   POST   /                 add income.  body { source, amountPaise, category, date }
 *   PUT    /:id              change an entry (same body)
 *   DELETE /:id              delete an entry
 *
 * Every answer has the same shape (the picture for the month), so the screen just replaces what it shows:
 *   items, totalPaise, spentPaise, savedPaise (= income - spent), savingsRate (whole %, or null with
 *   no income), and byMonth: the 6 months ending with this one, for the chart.
 *
 * "SPENT" is your PERSONAL expenses (the same figure Budgets uses). Recurring rent that is due is added
 * first (catchUp), so it counts. Shared trip costs are not included.
 *
 * SECURITY: requireAuth; every query includes req.userId.
 */
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/errors.js';
import { monthOf, monthsEnding } from '../lib/calendar.js';
import { monthRange } from '../lib/dates.js';
import { monthQuerySchema } from '../lib/budgetSchemas.js';
import { summarizeIncome } from '../lib/incomeSummary.js';
import { cleanQuery } from '../lib/personalSchemas.js';
import { makeCatchUp } from '../lib/recurringRun.js';
import { incomeSchema } from '../lib/wealthSchemas.js';
import { requireAuth } from '../middleware/auth.js';
import { logCatchUpError } from '../middleware/catchUp.js';
import { validateBody } from '../middleware/validate.js';
import { Income as RealIncome } from '../models/Income.js';
import { PersonalExpense as RealPersonal } from '../models/PersonalExpense.js';
import { RecurringExpense as RealRecurring } from '../models/RecurringExpense.js';

const isId = (x) => /^[a-f\d]{24}$/i.test(String(x));
const incomeJSON = (i) => ({ id: String(i._id), source: i.source, amountPaise: i.amountPaise, category: i.category, date: i.date });

export function createIncomeRouter({ Income, PersonalExpense, RecurringExpense }) {
  const router = Router();
  router.use(requireAuth);
  const catchUp = makeCatchUp({ RecurringExpense, PersonalExpense }, logCatchUpError);

  function parseMonth(req) {
    const parsed = monthQuerySchema.safeParse(cleanQuery(req.query));
    if (!parsed.success) throw new AppError(400, 'Invalid month.', z.flattenError(parsed.error).fieldErrors);
    return parsed.data.month;
  }

  async function picture(req, requestedMonth) {
    const month = requestedMonth ?? monthOf(req.today);
    const months = monthsEnding(month, 6);
    const from = monthRange(months[0]).start;
    const { start, end } = monthRange(month);

    const [income, spent] = await Promise.all([
      Income.find({ userId: req.userId, date: { $gte: from, $lte: end } }),
      PersonalExpense.find({ userId: req.userId, date: { $gte: from, $lte: end } }),
    ]);
    const byMonth = summarizeIncome({ income, spent, months });
    const current = byMonth[byMonth.length - 1];
    const items = income
      .filter((i) => i.date >= start)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(b._id).localeCompare(String(a._id))))
      .map(incomeJSON);

    return { month, items, totalPaise: current.incomePaise, spentPaise: current.spentPaise, savedPaise: current.savedPaise, savingsRate: current.savingsRate, byMonth };
  }

  const settle = async (req, res) => {
    const requested = parseMonth(req);
    await catchUp(req);
    res.json(await picture(req, requested));
  };

  router.get('/', settle);

  router.post('/', validateBody(incomeSchema), async (req, res) => {
    const requested = parseMonth(req);
    await Income.create({ userId: req.userId, ...req.body });
    await catchUp(req);
    res.status(201).json(await picture(req, requested));
  });

  router.put('/:id', validateBody(incomeSchema), async (req, res) => {
    const requested = parseMonth(req);
    if (!isId(req.params.id)) throw new AppError(404, 'Income entry not found.');
    const entry = await Income.findOne({ _id: req.params.id, userId: req.userId });
    if (!entry) throw new AppError(404, 'Income entry not found.');
    Object.assign(entry, req.body);
    await entry.save();
    await catchUp(req);
    res.json(await picture(req, requested));
  });

  router.delete('/:id', async (req, res) => {
    const requested = parseMonth(req);
    if (!isId(req.params.id)) throw new AppError(404, 'Income entry not found.');
    const result = await Income.deleteOne({ _id: req.params.id, userId: req.userId });
    if (result.deletedCount === 0) throw new AppError(404, 'Income entry not found.');
    await catchUp(req);
    res.json(await picture(req, requested));
  });

  return router;
}

export default createIncomeRouter({ Income: RealIncome, PersonalExpense: RealPersonal, RecurringExpense: RealRecurring });
