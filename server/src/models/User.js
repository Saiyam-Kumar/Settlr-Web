/**
 * FILE: server/src/models/User.js
 *
 * WHAT:  The "shape" of a user in MongoDB. A MODEL = a blueprint for one collection.
 *        This blueprint creates a collection called "users".
 *
 * WHY:   MongoDB itself accepts any data. Mongoose models add rules: which fields
 *        exist, their types, which are required, which must be unique. That stops
 *        bad or half-empty users being saved.
 *
 * HOW IT'S BUILT:
 *   - A Schema lists the fields and their rules.
 *   - email is unique and lowercased, so "Ravi@x.com" and "ravi@x.com" are one account.
 *   - passwordHash has select:false, which means database queries do NOT return it
 *     unless we ask on purpose (.select('+passwordHash')). A forgotten line of code
 *     therefore can never leak it to the browser.
 *   - passwordHash is optional because people who sign in with Google have no password.
 *   - toPublic() returns ONLY the safe fields we want the browser to see.
 *
 * CONNECTS TO: used by routes/auth.js (create and find users). Later models such as
 *              PersonalExpense will store the user's _id to say "this expense is mine".
 */
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, select: false }, // never returned by default
    googleId: { type: String, unique: true, sparse: true }, // sparse: many users may have none
    avatar: { type: String },
    theme: { type: String, enum: ['light', 'dark'], default: 'light' },
  },
  { timestamps: true }, // Mongoose adds createdAt and updatedAt for us
);

// The safe version of a user that we send to the browser
userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    avatar: this.avatar ?? null,
    theme: this.theme,
  };
};

export const User = mongoose.model('User', userSchema);