/**
 * FILE: server/src/lib/settlement.js
 *
 * WHAT:  Two functions for "settling up" a trip:
 *          netBalance(...)       one person's balance
 *          suggestTransfers(...) the fewest payments that clear everyone
 *
 * WHY:   Instead of 10 people each paying each other, Settlr tells you exactly who
 *        pays whom, in as few payments as possible.
 *
 * netBalance = paid - share + sent - received            (all in paise)
 *      paid      what this person paid out of their own pocket for the trip
 *      share     what they SHOULD have paid (their part of every expense)
 *      sent      settlement payments they already made to others
 *      received  settlement payments others already made to them
 *      > 0  means "should receive money"      < 0  means "owes money"
 *
 * suggestTransfers HOW IT'S BUILT (a "greedy" method):
 *   1. Split people into DEBTORS (balance < 0) and CREDITORS (balance > 0).
 *   2. Sort both lists with the biggest amount first.
 *   3. Take the biggest debtor and biggest creditor. The debtor pays the SMALLER of
 *      the two amounts. That fully settles at least one of them.
 *   4. Repeat until nobody is left.
 *   Example: A is owed 1000, B is owed 200, C owes 200, D owes 1000
 *      D pays A 1000   (both done)
 *      C pays B 200    (both done)      -> 2 payments for 4 people
 *
 * CONNECTS TO: the balances route (Stage 9) builds the balance list from the database
 *              and calls suggestTransfers; React shows the result on the Settlements page.
 */

/** balance = paid - share + settlements sent - settlements received (all in paise) */
export function netBalance({ paid, share, sent = 0, received = 0 }) {
  return paid - share + sent - received;
}

/**
 * @param balances [{ memberId, name, balance }]  balance in paise (positive = should receive)
 * @returns [{ fromId, toId, fromName, toName, paise }]
 */
export function suggestTransfers(balances) {
  const debtors = []; // people who owe money (we store how much they still owe as `left`)
  const creditors = []; // people who are owed money
  for (const b of balances) {
    if (b.balance < 0) debtors.push({ id: b.memberId, name: b.name, left: -b.balance });
    else if (b.balance > 0) creditors.push({ id: b.memberId, name: b.name, left: b.balance });
  }

  const largestFirst = (a, b) => b.left - a.left;
  debtors.sort(largestFirst);
  creditors.sort(largestFirst);

  const transfers = [];
  let d = 0; // index into debtors
  let c = 0; // index into creditors
  while (d < debtors.length && c < creditors.length) {
    const debtor = debtors[d];
    const creditor = creditors[c];
    const pay = Math.min(debtor.left, creditor.left); // the smaller amount settles one side

    transfers.push({ fromId: debtor.id, toId: creditor.id, fromName: debtor.name, toName: creditor.name, paise: pay });

    debtor.left -= pay;
    creditor.left -= pay;
    if (debtor.left === 0) d++; // this debtor is finished, move to the next
    if (creditor.left === 0) c++; // this creditor is finished, move to the next
  }
  return transfers;
}