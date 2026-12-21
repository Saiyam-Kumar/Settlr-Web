/**
 * FILE: server/src/models/Liability.js
 *
 * WHAT:  Money you owe (a home loan, a credit card balance...). Only the amount STILL OWED is kept;
 *        update it when it changes. Net worth = what you own - what you owe (routes/networth.js).
 */
import mongoose from 'mongoose';
import { LIABILITY_TYPES } from '../lib/wealthConstants.js';

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, required: true, enum: LIABILITY_TYPES },
    outstandingPaise: { type: Number, required: true, min: 0, validate: { validator: Number.isInteger, message: 'Must be whole paise' } },
  },
  { timestamps: true },
);
schema.index({ userId: 1 });

export const Liability = mongoose.model('Liability', schema);
