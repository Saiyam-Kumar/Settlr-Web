/**
 * FILE: server/src/routes/analytics.js
 *
 * WHAT:  The numbers for the Analytics page (mounted at /api/analytics in app.js):
 *
 *   GET /?months=6&includeTrips=0
 *        months        1, 3, 6 or 12: how many calendar months to look at, ending with this month
 *        includeTrips  1 = also count YOUR SHARE of shared trip expenses (default 0)
 *
 * The answer (see lib/analytics.js): total, average per month, change versus the same number of
 * months just before, spending by category, month by month, and the biggest expenses.
 *
 * HOW:   it loads the matching expense rows (this period AND the one before, for the
 *        comparison) and hands them to the pure function buildAnalytics(). All the maths lives
 *        there, where it is easy to test. This file only fetches and shapes the data.
 *
 * TRIP SHARES: for each trip you are in, we find YOUR member id, then take your share of each
 *        trip expense (not what the whole group paid), because this page answers
 *        "where does MY money go?". Payments between friends ("settlements") are not spending
 *        and are never counted.
 *
 * SECURITY: requireAuth; every query is scoped to req.userId (or to trips you are a member of).
 */
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/errors.js';
import { buildAnalytics } from '../lib/analytics.js';
import { analyticsQuerySchema } from '../lib/budgetSchemas.js';
import { cleanQuery } from '../lib/personalSchemas.js';
import { monthOf, monthsEnding, shiftMonth } from '../lib/calendar.js';
import { monthRange } from '../lib/dates.js';
import { makeCatchUp } from '../lib/recurringRun.js';
import { requireAuth } from '../middleware/auth.js';
import { logCatchUpError } from '../middleware/catchUp.js';
import { PersonalExpense as RealPersonal } from '../models/PersonalExpense.js';
import { RecurringExpense as RealRecurring } from '../models/RecurringExpense.js';
import { Trip as RealTrip } from '../models/Trip.js';
import { TripExpense as RealTripExpense } from '../models/TripExpense.js';

const sid = (x) => String(x);

export function createAnalyticsRouter({ PersonalExpense, RecurringExpense, Trip, TripExpense }) {
  const router = Router();
  router.use(requireAuth);
  const catchUp = makeCatchUp({ RecurringExpense, PersonalExpense }, logCatchUpError);

  /** Your share of every trip expense in the date range, as spending rows. */
  async function tripRows(userId, from, to) {
    const trips = await Trip.find({ 'members.userId': userId });
    const mine = new Map();
    for (const t of trips) {
      const me = t.members.find((m) => m.userId && sid(m.userId) === sid(userId));
      if (me) mine.set(sid(t._id), { memberId: sid(me._id), tripName: t.name });
    }
    if (mine.size === 0) return [];

    const expenses = await TripExpense.find({ tripId: { $in: [...mine.keys()] }, date: { $gte: from, $lte: to } });
    const rows = [];
    for (const e of expenses) {
      const info = mine.get(sid(e.tripId));
      const share = e.shares.find((s) => sid(s.memberId) === info.memberId);
      if (share && share.paise > 0) rows.push({ name: e.name, paise: share.paise, category: e.category, date: e.date, source: 'trip', tripName: info.tripName });
    }
    return rows;
  }

  router.get('/', async (req, res) => {
    const parsed = analyticsQuerySchema.safeParse(cleanQuery(req.query));
    if (!parsed.success) throw new AppError(400, 'Invalid options.', z.flattenError(parsed.error).fieldErrors);
    const { months: count, includeTrips } = parsed.data;

    await catchUp(req); // recurring rent etc. must be included; also sets req.today
    const months = monthsEnding(monthOf(req.today), count);
    const previousMonths = monthsEnding(shiftMonth(months[0], -1), count);
    const periodStart = monthRange(months[0]).start;
    const from = monthRange(previousMonths[0]).start;
    const to = monthRange(months[months.length - 1]).end;

    const personal = await PersonalExpense.find({ userId: req.userId, date: { $gte: from, $lte: to } });
    const rows = personal.map((e) => ({ name: e.name, paise: e.amountPaise, category: e.category, date: e.date, source: 'personal' }));
    if (includeTrips) rows.push(...(await tripRows(req.userId, from, to)));

    res.json({
      months: count,
      from: periodStart,
      to,
      includeTrips,
      ...buildAnalytics({ rows: rows.filter((r) => r.date >= periodStart), previousRows: rows.filter((r) => r.date < periodStart), months }),
    });
  });

  return router;
}

export default createAnalyticsRouter({ PersonalExpense: RealPersonal, RecurringExpense: RealRecurring, Trip: RealTrip, TripExpense: RealTripExpense });
