/**
 * FILE: server/src/lib/tripExpense.js
 *
 * WHAT:  buildExpenseShares(memberIds, body) checks a new trip expense against the trip's real
 *        members and calculates everyone's share.
 * THE RULES (the server's side of "never trust the browser"):
 *   1. the payer must be a member of THIS trip
 *   2. everyone in the split must be a member of THIS trip (no outsiders in your accounts)
 *   3. shares are computed HERE with computeSplit(), so they always add up exactly. The browser
 *      only says HOW to split; it never says what the result is.
 * Errors become friendly 400 responses (AppError) the form can show.
 * CONNECTS TO: routes/trips.js, lib/split.js.
 */
import { AppError } from './errors.js';
import { computeSplit, SplitError } from './split.js';

export function buildExpenseShares(memberIds, body) {
  if (!memberIds.has(body.payerMemberId)) {
    throw new AppError(400, 'Choose who paid from this trip’s members.', { payerMemberId: ['Choose who paid'] });
  }
  if (body.inputs.some((i) => !memberIds.has(i.memberId))) {
    throw new AppError(400, 'Everyone in the split must be a member of this trip.', { inputs: ['Unknown member in the split'] });
  }
  try {
    return computeSplit(body.splitMode, body.amountPaise, body.inputs);
  } catch (e) {
    if (e instanceof SplitError) throw new AppError(400, e.message, { inputs: [e.message] });
    throw e;
  }
}
