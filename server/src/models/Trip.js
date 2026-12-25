/**
 * FILE: server/src/models/Trip.js
 *
 * WHAT:  The "trips" collection: one document per trip, with its members INSIDE it.
 * WHY MEMBERS ARE EMBEDDED: they are always loaded with the trip and never more than a few dozen,
 *   so one read gets everything and adding/removing a member is one atomic write.
 * A MEMBER is { name, userId? }:
 *   - userId set: the person has a Settlr account and joined
 *   - userId empty: a friend without an account, just a name someone added. Later that friend can
 *     sign up and "claim" the name with the invite code. Expenses refer to people by member _id.
 * ownerId = the creator (can delete the trip, remove members, renew the code).
 * inviteCode = the unique 8-character code friends use to join.
 * The index on members.userId makes "all trips I am in" fast.
 */
import mongoose from 'mongoose';

const memberSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  left: { type: Boolean, default: false }, // left or was removed; kept so old expenses still add up
  formerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // lets the same account come back
});

const tripSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    inviteCode: { type: String, required: true, unique: true },
    members: { type: [memberSchema], default: [] },
  },
  { timestamps: true },
);

tripSchema.index({ 'members.userId': 1 });

export const Trip = mongoose.model('Trip', tripSchema);
