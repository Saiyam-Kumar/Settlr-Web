/**
 * FILE: server/src/models/Income.js
 *
 * WHAT:  One income entry: "Salary, ₹85,000, on 1 Dec". Amounts are whole paise like everywhere else.
 *        Income is compared with your personal spending to show what you saved (routes/income.js).
 */
import mongoose from 'mongoose';
import { INCOME_CATEGORIES } from '../lib/wealthConstants.js';

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    source: { type: String, required: true, trim: true, maxlength: 100 },
    amountPaise: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: 'Must be whole paise' } },
    category: { type: String, required: true, enum: INCOME_CATEGORIES },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  },
  { timestamps: true },
);
schema.index({ userId: 1, date: -1 });

schema.set('toJSON', {
  transform: (_doc, ret) => ({ id: String(ret._id), source: ret.source, amountPaise: ret.amountPaise, category: ret.category, date: ret.date }),
});

export const Income = mongoose.model('Income', schema);
