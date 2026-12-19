/**
 * FILE: server/src/models/PersonalExpense.js
 *
 * WHAT:  The blueprint for the "personalexpenses" collection in MongoDB:
 *        one document per expense a user records for themselves.
 *
 * FIELDS:
 *   userId       which user owns it (a reference to the users collection)
 *   name         "Lunch"
 *   amountPaise  a WHOLE number of paise (never a decimal)
 *   category     one of the allowed categories
 *   date         "YYYY-MM-DD" text (see lib/dates.js for why text)
 *
 * THE INDEX:  schema.index({ userId: 1, date: -1 }) tells MongoDB to keep expenses
 *        pre-sorted by user and newest date. Our main query is exactly "this user's
 *        expenses, newest first", so it stays fast even with thousands of rows.
 *
 * toJSON:  controls what the browser receives: a clean { id, name, amountPaise,
 *        category, date } and nothing internal (no __v, no userId, no timestamps).
 *
 * CONNECTS TO: routes/personal.js. Mirrors the rules in personalSchemas.js.
 */
import mongoose from 'mongoose';
import { CATEGORIES } from '../lib/categories.js';

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'Must be whole paise' },
    },
    category: { type: String, required: true, enum: CATEGORIES },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    // Set only on expenses that a recurring rule created (see lib/recurringRun.js)
    recurringId: { type: mongoose.Schema.Types.ObjectId, ref: 'RecurringExpense' },
  },
  { timestamps: true },
);

schema.index({ userId: 1, date: -1 });
// One rule can create at most ONE expense per day. This is what makes catching up safe to repeat
// (partial: expenses without a recurringId are not affected at all).
schema.index({ recurringId: 1, date: 1 }, { unique: true, partialFilterExpression: { recurringId: { $exists: true } } });

schema.set('toJSON', {
  transform: (_doc, ret) => ({
    id: ret._id.toString(),
    name: ret.name,
    amountPaise: ret.amountPaise,
    category: ret.category,
    date: ret.date,
    ...(ret.recurringId ? { recurring: true } : {}), // only present for expenses a recurring rule created
  }),
});

export const PersonalExpense = mongoose.model('PersonalExpense', schema);
