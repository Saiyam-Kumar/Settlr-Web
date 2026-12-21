/**
 * FILE: server/src/routes/recurring.js
 *
 * WHAT:  Recurring expense RULES (mounted at /api/recurring in app.js): rent, subscriptions,
 *        a yearly premium... anything that should add itself to your expenses.
 *
 *   GET    /        all your rules
 *   POST   /        create a rule.   body { name, amountPaise, category, frequency, startDate, endDate? }
 *   PUT    /:id     change a rule.   body { name, amountPaise, category, endDate, active }
 *   DELETE /:id     delete a rule (expenses it already added stay)
 *
 * Every answer is { items: [all your rules] }, plus (when creating) createdNow: how many expenses
 * were added straight away because the start date was today or in the past.
 *
 * RULES OF THE ROAD:
 *   - the start date may be up to a year in the past (so rent that began this month is added) and
 *     up to a year ahead. This stops a typo like 2016 from adding ten years of expenses.
 *   - at most 50 rules per person.
 *   - frequency and start date cannot be edited (delete and recreate): changing them would
 *     rewrite which days already have an expense.
 *   - PAUSE then RESUME skips the days you missed. It does not add them in one go.
 *
 * CONNECTS TO: lib/recurrence.js (dates), lib/recurringRun.js (adding the expenses).
 */
import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { anchorsFor, ruleStatus, ruleToJSON } from '../lib/recurrence.js';
import { applyRuleEdit, assertStartWindow } from '../lib/ruleEdit.js';
import { createRecurringSchema, updateRecurringSchema } from '../lib/budgetSchemas.js';
import { makeCatchUp } from '../lib/recurringRun.js';
import { requireAuth } from '../middleware/auth.js';
import { logCatchUpError } from '../middleware/catchUp.js';
import { validateBody } from '../middleware/validate.js';
import { PersonalExpense as RealPersonal } from '../models/PersonalExpense.js';
import { RecurringExpense as RealRecurring } from '../models/RecurringExpense.js';

const MAX_RULES = 50;
const isId = (x) => /^[a-f\d]{24}$/i.test(String(x));

const STATUS_ORDER = { ACTIVE: 0, PAUSED: 1, ENDED: 2 };

export function createRecurringRouter({ RecurringExpense, PersonalExpense }) {
  const router = Router();
  router.use(requireAuth);
  const catchUp = makeCatchUp({ RecurringExpense, PersonalExpense }, logCatchUpError);

  const listAll = async (userId) => {
    const rules = await RecurringExpense.find({ userId });
    // active first, then paused, then ended; soonest next date first within each
    rules.sort((a, b) => STATUS_ORDER[ruleStatus(a)] - STATUS_ORDER[ruleStatus(b)] || (a.nextDate < b.nextDate ? -1 : a.nextDate > b.nextDate ? 1 : 0));
    return rules.map(ruleToJSON);
  };

  const findMine = async (req) => {
    if (!isId(req.params.id)) throw new AppError(404, 'Recurring expense not found.');
    const rule = await RecurringExpense.findOne({ _id: req.params.id, userId: req.userId });
    if (!rule) throw new AppError(404, 'Recurring expense not found.');
    return rule;
  };

  router.get('/', async (req, res) => {
    await catchUp(req);
    res.json({ items: await listAll(req.userId) });
  });

  router.post('/', validateBody(createRecurringSchema), async (req, res) => {
    await catchUp(req); // sets req.today
    const { startDate } = req.body;
    assertStartWindow(startDate, req.today);
    if ((await RecurringExpense.countDocuments({ userId: req.userId })) >= MAX_RULES) {
      throw new AppError(409, `You can have at most ${MAX_RULES} recurring expenses. Delete one you no longer need.`);
    }

    await RecurringExpense.create({
      userId: req.userId,
      name: req.body.name,
      amountPaise: req.body.amountPaise,
      category: req.body.category,
      frequency: req.body.frequency,
      startDate,
      endDate: req.body.endDate ?? undefined,
      nextDate: startDate,
      ...anchorsFor(startDate),
      active: true,
    });

    const createdNow = await catchUp(req); // start date today or earlier: add those expenses right away
    res.status(201).json({ items: await listAll(req.userId), createdNow });
  });

  router.put('/:id', validateBody(updateRecurringSchema), async (req, res) => {
    const rule = await findMine(req);
    await catchUp(req); // sets req.today, and settles anything due first
    const fresh = await RecurringExpense.findOne({ _id: rule._id, userId: req.userId }); // the catch-up may have moved it
    const { name, amountPaise, category, endDate, active } = req.body;
    fresh.name = name;
    fresh.amountPaise = amountPaise;
    fresh.category = category;
    applyRuleEdit(fresh, { endDate, active }, req.today);

    await fresh.save();
    await catchUp(req); // a resumed rule may be due today
    res.json({ items: await listAll(req.userId) });
  });

  router.delete('/:id', async (req, res) => {
    const rule = await findMine(req);
    await rule.deleteOne();
    res.json({ items: await listAll(req.userId) });
  });

  return router;
}

export default createRecurringRouter({ RecurringExpense: RealRecurring, PersonalExpense: RealPersonal });
