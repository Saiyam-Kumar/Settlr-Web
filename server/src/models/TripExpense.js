/**
 * FILE: server/src/models/TripExpense.js
 *
 * WHAT:  The "tripexpenses" collection: one document per shared expense in a trip.
 * KEY DESIGN IDEA: the SHARES are stored INSIDE the expense:
 *   { name: "Hotel", amountPaise: 300000, payerMemberId: A, shares: [ {memberId: A, paise: 100000}, ... ] }
 *   An expense and its shares are always read and written together. MongoDB writes one document
 *   atomically, so you can never end up with an expense whose shares are missing or do not add up.
 * inputs = what the person typed for the split (percentages, share counts, exact amounts). We keep
 *   it so that editing an expense can show the original values, not only the final amounts.
 * createdBy = the user who entered it (decides who may edit or delete it).
 */
import mongoose from 'mongoose';
import { CATEGORIES } from '../lib/categories.js';
import { SPLIT_MODES } from '../lib/split.js';

const shareSchema = new mongoose.Schema(
  {
    memberId: { type: mongoose.Schema.Types.ObjectId, required: true },
    paise: { type: Number, required: true, min: 0, validate: { validator: Number.isInteger, message: 'Must be whole paise' } },
  },
  { _id: false },
);

const inputSchema = new mongoose.Schema(
  {
    memberId: { type: mongoose.Schema.Types.ObjectId, required: true },
    value: { type: Number },
  },
  { _id: false },
);

const schema = new mongoose.Schema(
  {
    tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    amountPaise: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: 'Must be whole paise' } },
    category: { type: String, required: true, enum: CATEGORIES },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    payerMemberId: { type: mongoose.Schema.Types.ObjectId, required: true },
    splitMode: { type: String, required: true, enum: SPLIT_MODES },
    shares: { type: [shareSchema], default: [] },
    inputs: { type: [inputSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export const TripExpense = mongoose.model('TripExpense', schema);
