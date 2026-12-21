/**
 * FILE: server/src/models/Goal.js
 *
 * WHAT:  Something you are saving for ("Emergency fund ₹3,00,000", "Europe trip by Jun 2027").
 *        How much you have SAVED is not stored here: it is the current value of the holdings you
 *        linked to the goal (Holding.goalId), worked out in lib/goals.js.
 */
import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    targetPaise: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: 'Must be whole paise' } },
    targetDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
  },
  { timestamps: true },
);
schema.index({ userId: 1 });

export const Goal = mongoose.model('Goal', schema);
