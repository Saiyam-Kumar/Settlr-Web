/**
 * FILE: server/src/models/InvestmentTransaction.js
 *
 * WHAT:  Money moving in or out of a holding.
 *          BUY   you put money in (a lump sum, a monthly SIP instalment)
 *          SELL  you took money out (you redeemed units, the FD matured)
 *        These give the "invested" and "withdrawn" totals, and the dates for the annual return.
 *
 * sipId is set on BUYs that a SIP plan created. The partial unique index (sipId + date) lets a plan
 * create at most ONE purchase per day, which is what makes catching up safe to repeat
 * (same idea as recurringId on personal expenses).
 */
import mongoose from 'mongoose';
import { TX_KINDS } from '../lib/wealthConstants.js';

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    holdingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Holding', required: true },
    kind: { type: String, required: true, enum: TX_KINDS },
    amountPaise: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: 'Must be whole paise' } },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    note: { type: String, trim: true, maxlength: 100 },
    sipId: { type: mongoose.Schema.Types.ObjectId, ref: 'SipPlan' },
  },
  { timestamps: true },
);
schema.index({ holdingId: 1, date: -1 });
schema.index({ sipId: 1, date: 1 }, { unique: true, partialFilterExpression: { sipId: { $exists: true } } });

export const InvestmentTransaction = mongoose.model('InvestmentTransaction', schema);
