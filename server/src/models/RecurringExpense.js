/**
 * FILE: server/src/models/RecurringExpense.js
 *
 * WHAT:  A RULE that adds a personal expense by itself on a schedule: rent on the 1st, Netflix
 *        on the 12th, a yearly insurance premium. The rule is not an expense; lib/recurringRun.js
 *        creates a real PersonalExpense for each due date.
 *
 * FIELDS:
 *   frequency      WEEKLY | MONTHLY | YEARLY
 *   startDate      the first occurrence (also where anchorDay/anchorMonth come from, see lib/recurrence.js)
 *   endDate        optional last day; after it the rule finishes by itself
 *   nextDate       the next occurrence that has NOT been created yet. This single field is what the
 *                  generator moves forward, one occurrence at a time.
 *   lastRunDate    the most recent occurrence that was created
 *   active         false = paused, or finished after endDate
 *
 * `status` in the JSON is what the screen shows: ACTIVE, PAUSED or ENDED.
 */
import mongoose from 'mongoose';
import { CATEGORIES } from '../lib/categories.js';
import { FREQUENCIES, ruleToJSON } from '../lib/recurrence.js';

const isoDate = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };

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
    frequency: { type: String, required: true, enum: FREQUENCIES },
    anchorDay: { type: Number, required: true, min: 1, max: 31 },
    anchorMonth: { type: Number, required: true, min: 1, max: 12 },
    startDate: { ...isoDate, required: true },
    endDate: isoDate,
    nextDate: { ...isoDate, required: true },
    lastRunDate: isoDate,
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// The catch-up query: "this user's active rules that are due"
schema.index({ userId: 1, active: 1, nextDate: 1 });

schema.set('toJSON', { transform: (_doc, ret) => ruleToJSON(ret) });

export const RecurringExpense = mongoose.model('RecurringExpense', schema);
