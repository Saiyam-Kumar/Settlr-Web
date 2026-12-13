/**
 * FILE: server/src/lib/personalSchemas.js
 *
 * WHAT:  The RULES for data coming into the personal-expenses endpoints (zod schemas):
 *          expenseBodySchema  what a valid expense looks like (create and edit)
 *          listQuerySchema    what valid filters look like (?month=...&category=...)
 *
 * WHY:   The browser can send anything, including from a hacker's script. These rules
 *        are the gatekeeper. Anything that does not match is refused with a clear message.
 *
 * KEY RULES:
 *   - amountPaise is a WHOLE NUMBER of paise (₹250.50 = 25050), at least 1, at most ₹10 crore.
 *     It must be a number (not "250"), so floating-point rupees never enter the system.
 *   - name is trimmed, 1 to 100 characters.
 *   - category must be one of CATEGORIES.
 *   - date must be a real calendar date.
 *   - filters: blank values count as "not set"; limit is capped at 200 so nobody can ask
 *     for a million rows at once.
 *
 * CONNECTS TO: routes/personal.js (uses both schemas), categories.js, dates.js.
 */
import { z } from 'zod';
import { CATEGORIES } from './categories.js';
import { isRealDate } from './dates.js';

const date = z.string().refine(isRealDate, 'Enter a valid date');

export const expenseBodySchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(100, 'Keep the name under 100 characters'),
  amountPaise: z
    .number('Enter an amount')
    .int('Amount must be whole paise')
    .min(1, 'Amount must be greater than zero')
    .max(10_000_000_000, 'That amount is too large'),
  category: z.enum(CATEGORIES, 'Choose a category'),
  date,
});

const optionalDate = z.string().refine(isRealDate, 'Invalid date').optional();

export const listQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Invalid month').optional(),
  from: optionalDate,
  to: optionalDate,
  category: z.enum([...CATEGORIES, 'all']).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/** Drops blank query values so "?month=&category=" behaves like "no filter". */
export function cleanQuery(query) {
  return Object.fromEntries(Object.entries(query).filter(([, v]) => typeof v === 'string' && v.trim() !== ''));
}
