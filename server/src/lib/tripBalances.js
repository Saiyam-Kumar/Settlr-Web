/**
 * FILE: server/src/lib/tripBalances.js
 *
 * WHAT:  summarizeTrip({ members, expenses, settlements }) works out, for ONE trip:
 *          balances   each member's paid, share and net balance (positive = should receive)
 *          transfers  the fewest payments that settle everyone (who pays whom)
 *          totalPaise everything spent in the trip
 * WHY A PURE FUNCTION: plain data in, plain data out. No database, no Express, so it is easy to
 *        test and reuse (trip page, trip list, CSV).
 * THE MATHS (whole paise):  balance = paid - share + settlements sent - settlements received.
 *        Every expense's shares add up exactly to its amount, so all balances in a trip always
 *        add up to exactly 0: what some are owed, others owe.
 * CONNECTS TO: lib/settlement.js (netBalance, suggestTransfers), routes/trips.js.
 */
import { netBalance, suggestTransfers } from './settlement.js';

export function summarizeTrip({ members, expenses, settlements }) {
  const stats = new Map(members.map((m) => [String(m.id), { memberId: String(m.id), name: m.name, paid: 0, share: 0, sent: 0, received: 0 }]));
  let totalPaise = 0;

  for (const e of expenses) {
    totalPaise += e.amountPaise;
    const payer = stats.get(String(e.payerMemberId));
    if (payer) payer.paid += e.amountPaise;
    for (const s of e.shares) {
      const member = stats.get(String(s.memberId));
      if (member) member.share += s.paise;
    }
  }
  for (const s of settlements) {
    const from = stats.get(String(s.fromMemberId));
    const to = stats.get(String(s.toMemberId));
    if (from) from.sent += s.amountPaise;
    if (to) to.received += s.amountPaise;
  }

  const balances = [...stats.values()].map((s) => ({ memberId: s.memberId, name: s.name, paid: s.paid, share: s.share, paise: netBalance(s) }));
  const transfers = suggestTransfers(balances.map((b) => ({ memberId: b.memberId, name: b.name, balance: b.paise })));
  return { balances, transfers, totalPaise };
}
