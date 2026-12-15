/**
 * FILE: server/src/models/TripSettlement.js
 *
 * WHAT:  The "tripsettlements" collection: one document each time someone records
 *        "I paid <person> ₹X" to settle a debt inside a trip.
 * IMPORTANT: Settlr RECORDS payments, it does not move money. Friends pay by UPI or cash, then
 *        mark it here so everyone's balance updates.
 */
import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    fromMemberId: { type: mongoose.Schema.Types.ObjectId, required: true },
    toMemberId: { type: mongoose.Schema.Types.ObjectId, required: true },
    amountPaise: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: 'Must be whole paise' } },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export const TripSettlement = mongoose.model('TripSettlement', schema);
