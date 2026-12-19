/**
 * FILE: server/src/lib/budgetSchemas.js
 *
 * WHAT:  What a valid request looks like for budgets, recurring rules, analytics and the account
 *        pages (zod schemas, same idea as personalSchemas.js and tripSchemas.js).
 *        The server rebuilds every body from the schema's OUTPUT, so unknown fields are dropped.
 */
import { z } from 'zod';
import { BUDGET_KEYS, CATEGORIES } from './categories.js';
import { isRealDate } from './dates.js';
import { FREQUENCIES } from './recurrence.js';

const MAX_PAISE = 10_000_000_000; // ₹10 crore

const paise = (what) =>
  z
    .number(`Enter ${what}`)
    .int('Amount must be whole paise')
    .min(1, 'Amount must be greater than zero')
    .max(MAX_PAISE, 'That amount is too large');

const date = (message = 'Enter a valid date') => z.string(message).refine(isRealDate, message);

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Invalid month');

// ---------------------------------------------------------------- budgets
export const budgetKeySchema = z.enum(BUDGET_KEYS);
export const budgetBodySchema = z.object({ limitPaise: paise('a monthly limit') });
export const monthQuerySchema = z.object({ month: month.optional() });

// ---------------------------------------------------------------- recurring rules
const ruleFields = {
  name: z.string().trim().min(1, 'Enter a name').max(100, 'Keep the name under 100 characters'),
  amountPaise: paise('an amount'),
  category: z.enum(CATEGORIES, 'Choose a category'),
};

export const createRecurringSchema = z
  .object({
    ...ruleFields,
    frequency: z.enum(FREQUENCIES, 'Choose how often it repeats'),
    startDate: date('Enter the first date'),
    endDate: date('Enter a valid end date').nullish(), // null or missing = never ends
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, { path: ['endDate'], message: 'The end date cannot be before the start date' });

// Frequency and start date are fixed once a rule exists (delete and recreate to change them)
export const updateRecurringSchema = z.object({
  ...ruleFields,
  endDate: date('Enter a valid end date').nullish(),
  active: z.boolean('Choose active or paused'),
});

// ---------------------------------------------------------------- analytics
export const analyticsQuerySchema = z.object({
  months: z.coerce.number().int().refine((n) => [1, 3, 6, 12].includes(n), 'Choose 1, 3, 6 or 12 months').default(6),
  includeTrips: z
    .enum(['1', '0', 'true', 'false'])
    .transform((v) => v === '1' || v === 'true')
    .default(false),
});

// ---------------------------------------------------------------- account
export const profileSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(80, 'Keep your name under 80 characters'),
});

export const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(8, 'Use at least 8 characters').max(128, 'Use at most 128 characters'),
});
