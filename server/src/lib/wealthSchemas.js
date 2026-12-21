/**
 * FILE: server/src/lib/wealthSchemas.js
 *
 * WHAT:  What a valid request looks like for income, holdings, investments, SIPs, goals and
 *        liabilities (zod, same idea as the other *Schemas.js files). The server rebuilds every body
 *        from the schema's OUTPUT, so unknown fields are dropped.
 */
import { z } from 'zod';
import { isRealDate } from './dates.js';
import { FREQUENCIES } from './recurrence.js';
import { EARLIEST_DATE, HOLDING_TYPES, INCOME_CATEGORIES, LIABILITY_TYPES, TX_KINDS } from './wealthConstants.js';

const MAX_PAISE = 100_000_000_000; // ₹100 crore: portfolios can be big

const positive = (what) =>
  z.number(`Enter ${what}`).int('Amount must be whole paise').min(1, 'Amount must be greater than zero').max(MAX_PAISE, 'That amount is too large');
const zeroOrMore = (what) =>
  z.number(`Enter ${what}`).int('Amount must be whole paise').min(0, 'Amount cannot be negative').max(MAX_PAISE, 'That amount is too large');

const date = (message = 'Enter a valid date') =>
  z.string(message).refine(isRealDate, message).refine((d) => d >= EARLIEST_DATE, 'That date is too far in the past');

const name = (max) => z.string().trim().min(1, 'Enter a name').max(max, `Keep the name under ${max} characters`);
const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

// ---------------------------------------------------------------- income
export const incomeSchema = z.object({
  source: z.string().trim().min(1, 'Enter where it came from').max(100, 'Keep it under 100 characters'),
  amountPaise: positive('an amount'),
  category: z.enum(INCOME_CATEGORIES, 'Choose a category'),
  date: date(),
});

// ---------------------------------------------------------------- holdings
export const holdingCreateSchema = z.object({
  name: name(80),
  type: z.enum(HOLDING_TYPES, 'Choose what kind of holding it is'),
  valuePaise: zeroOrMore('what it is worth now'),
  investedPaise: positive('how much you invested').optional(),
  investedDate: date('Enter the date you invested').optional(),
});
export const holdingUpdateSchema = z.object({ name: name(80), type: z.enum(HOLDING_TYPES, 'Choose what kind of holding it is') });
export const valueSchema = z.object({ valuePaise: zeroOrMore('what it is worth now') });

export const transactionSchema = z.object({
  kind: z.enum(TX_KINDS, 'Choose invest or withdraw'),
  amountPaise: positive('an amount'),
  date: date(),
  note: z.string().trim().max(100, 'Keep the note under 100 characters').optional(),
});

// ---------------------------------------------------------------- SIP plans
export const sipCreateSchema = z
  .object({
    amountPaise: positive('the instalment amount'),
    frequency: z.enum(FREQUENCIES, 'Choose how often'),
    startDate: date('Enter the first date'),
    endDate: date('Enter a valid end date').nullish(),
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, { path: ['endDate'], message: 'The end date cannot be before the start date' });

export const sipUpdateSchema = z.object({
  amountPaise: positive('the instalment amount'),
  endDate: date('Enter a valid end date').nullish(),
  active: z.boolean('Choose active or paused'),
});

// ---------------------------------------------------------------- goals and liabilities
export const goalSchema = z.object({
  name: name(80),
  targetPaise: positive('the amount you are aiming for'),
  targetDate: date('Enter a valid target date').nullish(),
});
export const goalHoldingsSchema = z.object({ holdingIds: z.array(id).max(100, 'Too many holdings') });

export const liabilitySchema = z.object({
  name: name(80),
  type: z.enum(LIABILITY_TYPES, 'Choose a type'),
  outstandingPaise: zeroOrMore('how much is still owed'),
});
