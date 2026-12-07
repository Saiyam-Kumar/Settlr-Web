/**
 * FILE: client/src/lib/split.js
 *
 * WHAT:  A COPY of the server's server/src/lib/split.js (same file, same logic).
 *        computeSplit(mode, totalPaise, inputs) -> exact paise per person.
 *
 * WHY A COPY IN THE BROWSER?  So the screen can show a LIVE PREVIEW of everyone's share
 *        while you type, with no waiting for the server (the landing-page demo uses it
 *        too). The SERVER still recomputes the real split when you save, and never trusts
 *        what the browser sends. If you change the rules in one file, change the other.
 *
 * (See server/src/lib/split.js for the full explanation of the largest-remainder method.)
 */
export const SPLIT_MODES = ['EQUAL', 'EXACT', 'PERCENT', 'SHARES'];

export class SplitError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SplitError';
  }
}

/**
 * @param mode   one of SPLIT_MODES
 * @param totalPaise positive integer
 * @param inputs [{ memberId, value }] participants only.
 *               value is ignored for EQUAL, paise for EXACT, a percentage for PERCENT, a share count for SHARES.
 * @returns [{ memberId, paise }] in the same order as inputs
 */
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

  const rows = items.map(({ memberId, weight }) => {
    const exact = (totalPaise * weight) / sum;
    const floor = Math.floor(exact + 1e-9);
    return { memberId, paise: floor, fraction: exact - floor };
  });

  let left = totalPaise - rows.reduce((s, r) => s + r.paise, 0);
  // Array.prototype.sort is stable, so ties keep input order
  const order = [...rows].sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; left > 0 && i < order.length; i++, left--) order[i].paise += 1;

  return rows.map(({ memberId, paise }) => ({ memberId, paise }));
}
