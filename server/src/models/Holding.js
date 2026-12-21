/**
 * FILE: server/src/models/Holding.js
 *
 * WHAT:  One thing you own: a mutual fund, a stock, a fixed deposit, gold, your PPF, a bank balance...
 *
 * THE VALUE (important): Settlr does not know live prices. You tell it what the holding is worth
 *   (valuePaise) as of a date (valueDate), usually by copying it from your broker or bank app.
 *   The CURRENT value is then worked out, never stored:
 *        current value = valuePaise + purchases made AFTER the valuation - withdrawals made AFTER it
 *   where "after" means dated after valueDate, or dated ON valueDate but entered after valueSetAt
 *   (see lib/investments.js). So backdated entries and SIP purchases adjust the value correctly, and
 *   nothing needs "adding up" that could go wrong half way.
 *
 * goalId: the goal this holding counts towards (optional). A holding counts for at most one goal.
 */
import mongoose from 'mongoose';
import { HOLDING_TYPES } from '../lib/wealthConstants.js';

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, required: true, enum: HOLDING_TYPES },
    valuePaise: { type: Number, required: true, min: 0, validate: { validator: Number.isInteger, message: 'Must be whole paise' } },
    valueDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    // The exact moment the value was typed. It settles same-day order: a transaction entered AFTER this
    // moment adjusts the value; one entered before it is already inside the value you typed.
    valueSetAt: { type: Date, required: true },
    goalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Goal' },
  },
  { timestamps: true },
);
schema.index({ userId: 1 });

export const Holding = mongoose.model('Holding', schema);
