/**
 * FILE: server/src/models/SipPlan.js
 *
 * WHAT:  A SIP (systematic investment plan): "put ₹5,000 into this fund on the 5th of every month".
 *        It is a repeat rule exactly like a recurring expense (lib/recurrence.js works out the dates,
 *        lib/recurringRun.js adds the purchases when you open Settlr), but each due day becomes a BUY
 *        on the holding instead of an expense.
 *
 *        Settlr RECORDS your SIP; it does not place orders anywhere. Set up the real SIP with your
 *        fund house or broker, then add the same plan here so your numbers stay up to date.
 */
import mongoose from 'mongoose';
import { FREQUENCIES } from '../lib/recurrence.js';

const isoDate = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    holdingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Holding', required: true },
    amountPaise: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: 'Must be whole paise' } },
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
schema.index({ userId: 1, active: 1, nextDate: 1 });
schema.index({ holdingId: 1 });

export const SipPlan = mongoose.model('SipPlan', schema);
