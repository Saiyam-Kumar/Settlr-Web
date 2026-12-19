/**
 * FILE: server/src/routes/personal.js
 *
 * WHAT:  The personal-expenses API (mounted at /api/personal-expenses in app.js):
 *
 *   GET    /                list with filters + paging, plus the total of what matched
 *   GET    /summary         numbers for the dashboard (this month, all time, 6 months, recent)
 *   GET    /export.csv      the same filters, downloaded as a CSV file
 *   POST   /                add an expense
 *   PUT    /:id             edit an expense
 *   DELETE /:id             delete an expense
 *
 * SECURITY (read this, it is the heart of the file):
 *   1. router.use(requireAuth) runs first: nobody gets past without a valid login.
 *   2. Every database query includes the logged-in user's id (req.userId), so you can
 *      only ever see, edit or delete YOUR OWN expenses. Even a correct expense id belonging
 *      to someone else just returns "not found".
 *   3. Bodies and filters are checked by zod schemas before the database is touched.
 *   4. The body is rebuilt from the schema's output, so a user cannot sneak in extra
 *      fields (like userId) - "mass assignment" is impossible.
 *
 * ROUTE ORDER: /summary and /export.csv are declared BEFORE /:id. Otherwise Express
 *   would think "summary" is an id.
 *
 * PAGINATION: ?page=2&limit=25 -> skip 25 rows, return 25. hasMore tells the browser
 *   whether a "Load more" button is needed.
 *
 * RECURRING: the three GET routes call catchUp() first, so expenses that a recurring rule should
 *   have added by now (rent, subscriptions) are there when you look. (It runs AFTER the filters are
 *   checked, so a bad request never touches the database.)
 *
 * CONNECTS TO: models/PersonalExpense.js, lib/*.js (schemas, filter builder, csv, dates),
 *              middleware/auth.js (requireAuth) and validate.js.
 */
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AppError } from '../lib/errors.js';
import { currentMonth, lastMonths, monthRange } from '../lib/dates.js';
import { personalExpensesCsv } from '../lib/csv.js';
import { buildFilter } from '../lib/expenseQuery.js';
import { cleanQuery, expenseBodySchema, listQuerySchema } from '../lib/personalSchemas.js';
import { requireAuth } from '../middleware/auth.js';
import { catchUp } from '../middleware/catchUp.js';
import { validateBody } from '../middleware/validate.js';
import { PersonalExpense } from '../models/PersonalExpense.js';

const router = Router();
router.use(requireAuth); // every route below needs a signed-in user

const EXPORT_LIMIT = 50_000;

function parseQuery(query) {
  const result = listQuerySchema.safeParse(cleanQuery(query));
  if (!result.success) throw new AppError(400, 'Invalid filters.', z.flattenError(result.error).fieldErrors);
  return result.data;
}

function parseId(id) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(404, 'Expense not found.');
  return id;
}

// One aggregation that returns { totalPaise, count } for any filter
const sumAndCount = (filter) =>
  PersonalExpense.aggregate([{ $match: filter }, { $group: { _id: null, totalPaise: { $sum: '$amountPaise' }, count: { $sum: 1 } } }]);

// ---------- GET / : list ----------
router.get('/', async (req, res) => {
  const query = parseQuery(req.query);
  await catchUp(req); // recurring rent/subscriptions that are due get added first (lib/recurringRun.js)
  const filter = buildFilter(req.userId, query);

  // Run the list query and the total query at the same time
  const [items, [totals]] = await Promise.all([
    PersonalExpense.find(filter)
      .sort({ date: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    sumAndCount(filter),
  ]);

  const count = totals?.count ?? 0;
  res.json({
    items,
    page: query.page,
    limit: query.limit,
    count,
    totalPaise: totals?.totalPaise ?? 0,
    hasMore: query.page * query.limit < count,
  });
});

// ---------- GET /summary : dashboard numbers ----------
router.get('/summary', async (req, res) => {
  await catchUp(req);
  const { start, end } = monthRange(currentMonth());
  const months = lastMonths(6);
  const base = buildFilter(req.userId, {});

  const [[thisMonth], [allTime], byMonthRows, recent] = await Promise.all([
    sumAndCount({ ...base, date: { $gte: start, $lte: end } }),
    sumAndCount(base),
    PersonalExpense.aggregate([
      { $match: { ...base, date: { $gte: `${months[0]}-01` } } },
      // first 7 characters of "2026-12-04" are "2026-12": group the totals by month
      { $group: { _id: { $substrBytes: ['$date', 0, 7] }, paise: { $sum: '$amountPaise' } } },
    ]),
    PersonalExpense.find(base).sort({ date: -1, _id: -1 }).limit(5),
  ]);

  const byMonthMap = new Map(byMonthRows.map((r) => [r._id, r.paise]));
  res.json({
    thisMonthPaise: thisMonth?.totalPaise ?? 0,
    allTimePaise: allTime?.totalPaise ?? 0,
    byMonth: months.map((m) => ({ month: m, paise: byMonthMap.get(m) ?? 0 })), // months with no spending become 0
    recent,
  });
});

// ---------- GET /export.csv ----------
router.get('/export.csv', async (req, res) => {
  const query = parseQuery(req.query);
  await catchUp(req);
  const expenses = await PersonalExpense.find(buildFilter(req.userId, query))
    .sort({ date: -1, _id: -1 })
    .limit(EXPORT_LIMIT)
    .lean(); // lean = plain objects, faster for big exports

  const today = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="settlr-expenses-${today}.csv"`); // makes the browser download it
  res.send(personalExpensesCsv(expenses));
});

// ---------- POST / : create ----------
router.post('/', validateBody(expenseBodySchema), async (req, res) => {
  const expense = await PersonalExpense.create({ ...req.body, userId: req.userId });
  res.status(201).json({ expense });
});

// ---------- PUT /:id : edit ----------
router.put('/:id', validateBody(expenseBodySchema), async (req, res) => {
  // Filtering by userId as well means you can only ever change your OWN expenses
  const expense = await PersonalExpense.findOneAndUpdate({ _id: parseId(req.params.id), userId: req.userId }, req.body, {
    new: true, // return the updated document
    runValidators: true,
  });
  if (!expense) throw new AppError(404, 'Expense not found.');
  res.json({ expense });
});

// ---------- DELETE /:id ----------
router.delete('/:id', async (req, res) => {
  const result = await PersonalExpense.deleteOne({ _id: parseId(req.params.id), userId: req.userId });
  if (result.deletedCount === 0) throw new AppError(404, 'Expense not found.');
  res.json({ ok: true });
});

export default router;
