/**
 * FILE: server/src/models/Budget.js
 *
 * WHAT:  A monthly spending LIMIT: one per user per key, where the key is a category ("Food")
 *        or "Overall" (all categories together). The limit applies to EVERY month: it is a
 *        standing rule, not a number you re-enter monthly. How much was SPENT is never stored
 *        here; it is added up from your expenses each time (routes/budgets.js), so it can
 *        never go out of date.
 *
 * RULES: limitPaise is a whole number of paise, 1 or more. The unique index (userId + key)
 *        means setting a budget twice just replaces it.
 */
import mongoose from 'mongoose';
import { BUDGET_KEYS } from '../lib/categories.js';

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    key: { type: String, required: true, enum: BUDGET_KEYS },
    limitPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'Must be whole paise' },
    },
  },
  { timestamps: true },
);

schema.index({ userId: 1, key: 1 }, { unique: true });

schema.set('toJSON', {
  transform: (_doc, ret) => ({ id: ret._id.toString(), key: ret.key, limitPaise: ret.limitPaise }),
});

export const Budget = mongoose.model('Budget', schema);
