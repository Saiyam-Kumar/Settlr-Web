/**
 * FILE: server/src/lib/split.js
 *
 * WHAT:  computeSplit(mode, totalPaise, inputs) decides how much each person owes
 *        for ONE expense. Four modes:
 *          EQUAL    everyone pays the same
 *          EXACT    each person has a fixed amount (must add up to the total)
 *          PERCENT  each person has a percentage (must add up to 100)
 *          SHARES   each person has a number of "shares" (2 shares pays double 1 share)
 *
 * WHY:   The shares must ALWAYS add up to exactly the total. If they didn't, balances
 *        would be off by a few paise and nobody could ever fully "settle up".
 *
 * INPUT:   mode        'EQUAL' | 'EXACT' | 'PERCENT' | 'SHARES'
 *          totalPaise  whole number, e.g. 100000 for ₹1,000
 *          inputs      [{ memberId, value }], participants ONLY
 *                      value is ignored for EQUAL, is PAISE for EXACT,
 *                      a percentage for PERCENT, a share count for SHARES
 * OUTPUT:  [{ memberId, paise }]  in the same order as the inputs
 *
 * HOW IT'S BUILT:
 *   1. Validate the basics (positive integer total, at least one person, no duplicates).
 *   2. EXACT is simple: just check that the amounts add up to the total.
 *   3. The other three modes all become the SAME problem: "split a total in proportion
 *      to weights". EQUAL = everyone has weight 1, PERCENT = weight is the percentage,
 *      SHARES = weight is the share count. So they all use allocate() below.
 *
 * allocate() = the "largest remainder" method. Example: 10000 paise, 3 people:
 *      each exact share = 3333.33...   -> round DOWN to 3333 each = 9999 so far
 *      1 paisa is left over            -> give it to whoever had the biggest fraction
 *      (all tie, so the first person) -> 3334, 3333, 3333  = 10000 exactly
 *
 * CONNECTS TO: the shared-expense routes (Stage 9) call this on the SERVER, so we never
 *              trust shares sent by the browser. SplitError is turned into a clean
 *              "400 Bad Request" message by the error handler we will extend.
 */

export const SPLIT_MODES = ['EQUAL', 'EXACT', 'PERCENT', 'SHARES'];

// A special error type for "the user entered a bad split" (safe to show them)
export class SplitError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SplitError';
  }
}

export function computeSplit(mode, totalPaise, inputs) {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) throw new SplitError('Enter a positive amount.');
  if (!Array.isArray(inputs) || inputs.length === 0) throw new SplitError('Select at least one participant.');
  if (new Set(inputs.map((i) => i.memberId)).size !== inputs.length) throw new SplitError('A member appears twice.');

  switch (mode) {
    case 'EQUAL':
      return allocate(totalPaise, inputs.map((i) => ({ memberId: i.memberId, weight: 1 })));

    case 'EXACT': {
      let sum = 0;
      const out = inputs.map((i) => {
        if (!Number.isInteger(i.value) || i.value < 0) throw new SplitError('Amounts must be whole paise and not negative.');
        sum += i.value;
        return { memberId: i.memberId, paise: i.value };
      });
      if (sum !== totalPaise) {
        throw new SplitError(`Amounts add up to ${sum / 100} but the total is ${totalPaise / 100}.`);
      }
      return out;
    }

    case 'PERCENT': {
      const sum = inputs.reduce((s, i) => s + Number(i.value), 0);
      // 0.01 of tolerance so 33.33 + 33.33 + 33.34 is accepted
      if (Math.abs(sum - 100) > 0.01) {
        throw new SplitError(`Percentages add up to ${sum.toFixed(2)}%, they must total 100%.`);
      }
      return allocate(totalPaise, inputs.map((i) => ({ memberId: i.memberId, weight: Number(i.value) })));
    }

    case 'SHARES':
      return allocate(totalPaise, inputs.map((i) => ({ memberId: i.memberId, weight: Number(i.value) })));

    default:
      throw new SplitError('Unknown split mode.');
  }
}

/** Largest-remainder allocation: proportional to weights; leftover paise go to the biggest fractions. */
function allocate(totalPaise, items) {
  let sum = 0;
  for (const { weight } of items) {
    if (!Number.isFinite(weight) || weight < 0) throw new SplitError('Values cannot be negative.');
    sum += weight;
  }
  if (sum <= 0) throw new SplitError('Enter values greater than zero.');

  // Step 1: each person's exact share, rounded DOWN (the tiny 1e-9 avoids float noise)
  const rows = items.map(({ memberId, weight }) => {
    const exact = (totalPaise * weight) / sum;
    const floor = Math.floor(exact + 1e-9);
    return { memberId, paise: floor, fraction: exact - floor };
  });

  // Step 2: how many paise are still unassigned after rounding down?
  let left = totalPaise - rows.reduce((s, r) => s + r.paise, 0);

  // Step 3: give one extra paisa each to the people with the biggest fractions.
  // (sort() is stable, so ties keep input order: the first person wins a tie)
  const order = [...rows].sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; left > 0 && i < order.length; i++, left--) order[i].paise += 1;

  return rows.map(({ memberId, paise }) => ({ memberId, paise }));
}