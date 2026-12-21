/**
 * FILE: server/src/models/NetWorthSnapshot.js
 *
 * WHAT:  What your net worth was in a given month, so the page can draw a history line.
 *        One row per user per month (unique index), overwritten whenever you look during that month,
 *        so it always holds the LATEST figure for the month.
 *
 * HONEST LIMIT: Settlr cannot know what you were worth in months before you started using it, so the
 *        history only grows from the first time you open Net worth. (Months you never open are gaps.)
 */
import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    assetsPaise: { type: Number, required: true },
    liabilitiesPaise: { type: Number, required: true },
  },
  { timestamps: true },
);
schema.index({ userId: 1, month: 1 }, { unique: true });

export const NetWorthSnapshot = mongoose.model('NetWorthSnapshot', schema);
