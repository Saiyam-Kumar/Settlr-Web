/**
 * FILE: server/src/lib/categories.js
 *
 * WHAT:  The one list of expense categories the whole server accepts.
 * WHY:   One list means the validation (zod), the database model (Mongoose) and the
 *        CSV export always agree. To add a category later you change ONE line here.
 * CONNECTS TO: personalSchemas.js (validation), models/PersonalExpense.js (database).
 */
export const CATEGORIES = ['Food', 'Travel', 'Shopping', 'Bills', 'Entertainment', 'Education', 'Other'];

// Budgets can be set per category, or for "Overall" (everything together)
export const BUDGET_KEYS = ['Overall', ...CATEGORIES];
