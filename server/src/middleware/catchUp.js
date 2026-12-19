/**
 * FILE: server/src/middleware/catchUp.js
 *
 * WHAT:  catchUp(req): "make sure this user's recurring rules have added everything that is due".
 *        Routes that show spending call it first, so rent and subscriptions are always up to date
 *        when you look (see lib/recurringRun.js for how, and why it is safe to repeat).
 *
 * It also sets req.today, the user's calendar date (from the browser's X-Today header, checked by
 * calendar.pickToday). Budgets and analytics use req.today to know which month is "this month".
 *
 * This file wires the REAL models. Tests build their own with the in-memory fakes.
 */
import { env } from '../config/env.js';
import { makeCatchUp } from '../lib/recurringRun.js';
import { PersonalExpense } from '../models/PersonalExpense.js';
import { RecurringExpense } from '../models/RecurringExpense.js';

export const logCatchUpError = (err) => {
  if (env.NODE_ENV !== 'test') console.error('Recurring catch-up failed:', err.message);
};

export const catchUp = makeCatchUp({ RecurringExpense, PersonalExpense }, logCatchUpError);
