/**
 * FILE: server/src/lib/expenseQuery.js
 *
 * WHAT:  buildFilter(userId, filters) turns the filters from the browser into a MongoDB
 *        query object.
 *
 * THE MOST IMPORTANT LINE:  the filter ALWAYS starts with { userId }. Every query for
 *        expenses therefore only ever sees THIS user's rows. Users can never read each
 *        other's data, even if they guess an id.
 *
 * OTHER RULES:
 *   - an explicit from/to date range wins over "month" (same rule as Settlr Desktop)
 *   - "all" categories means no category filter
 *   - the search text q is ESCAPED before it becomes a regular expression, so someone
 *     typing  .*(a+)+$  searches for those literal characters. Otherwise a crafted search
 *     could make the database spin forever (a "ReDoS" attack).
 *
 * CONNECTS TO: routes/personal.js (list, summary and CSV export all use it).
 */
import mongoose from 'mongoose';
import { monthRange } from './dates.js';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function buildFilter(userId, { month, from, to, category, q } = {}) {
  // ObjectId is MongoDB's id type. Aggregations do not convert strings for us, so we do.
  const filter = { userId: new mongoose.Types.ObjectId(userId) };

  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = from;
    if (to) filter.date.$lte = to;
  } else if (month) {
    const { start, end } = monthRange(month);
    filter.date = { $gte: start, $lte: end };
  }

  if (category && category !== 'all') filter.category = category;
  if (q) filter.name = { $regex: escapeRegex(q), $options: 'i' }; // 'i' = ignore upper/lower case

  return filter;
}
