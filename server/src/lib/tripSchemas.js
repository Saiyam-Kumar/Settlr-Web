/**
 * FILE: server/src/lib/tripSchemas.js
 *
 * WHAT:  The RULES for everything the browser may send to the trips endpoints (zod schemas).
 * WHY:   The browser can send anything, so every body is checked first. What passes is clean,
 *        typed, and stripped of unknown fields.
 * NOTES:
 *   - ids are 24-character hex strings (MongoDB ObjectIds); garbage ids are rejected up front.
 *   - an expense carries: what/how much/when, WHO PAID, HOW to split (EQUAL, EXACT, PERCENT,
 *     SHARES) and `inputs`: one entry per person in the split with their value (the meaning of
 *     "value" depends on the mode, see lib/split.js). The server recomputes the shares itself.
 *   - a settlement ("Ravi paid Meera") must involve two DIFFERENT people.
 */
import { z } from 'zod';
import { CATEGORIES } from './categories.js';
import { isRealDate } from './dates.js';
import { normalizeInviteCode } from './inviteCode.js';
import { SPLIT_MODES } from './split.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const name60 = z.string().trim().min(1, 'Enter a name').max(60, 'Keep it under 60 characters');
const codeField = z.string().transform(normalizeInviteCode).pipe(z.string().length(8, 'Invite codes have 8 letters and numbers'));

export const createTripSchema = z.object({ name: z.string().trim().min(1, 'Enter a trip name').max(60, 'Keep it under 60 characters') });
export const memberSchema = z.object({ name: name60 });
export const previewSchema = z.object({ code: codeField });
export const joinSchema = z.object({ code: codeField, claimMemberId: objectId.optional() });

export const tripExpenseSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(100, 'Keep the name under 100 characters'),
  amountPaise: z.number('Enter an amount').int('Amount must be whole paise').min(1, 'Amount must be greater than zero').max(10_000_000_000, 'That amount is too large'),
  category: z.enum(CATEGORIES, 'Choose a category'),
  date: z.string().refine(isRealDate, 'Enter a valid date'),
  payerMemberId: objectId,
  splitMode: z.enum(SPLIT_MODES, 'Choose how to split'),
  inputs: z.array(z.object({ memberId: objectId, value: z.number().finite().optional() })).min(1, 'Select at least one person').max(100),
});

export const settlementSchema = z
  .object({
    fromMemberId: objectId,
    toMemberId: objectId,
    amountPaise: z.number('Enter an amount').int().min(1, 'Amount must be greater than zero').max(10_000_000_000),
  })
  .refine((d) => d.fromMemberId !== d.toMemberId, { message: 'Choose two different people', path: ['toMemberId'] });
