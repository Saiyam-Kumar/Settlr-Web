/**
 * FILE: server/src/lib/includeMember.js
 * Puts a newly added trip member into the trip's earlier expenses.
 *   Equally -> they pay an equal part.   Shares -> they get 1 share.
 *   Exact and Percent are left alone: those numbers were typed by hand, so edit them yourself.
 */
import { computeSplit } from './split.js';

export async function includeMemberInExpenses(TripExpense, tripId, memberId) {
  const expenses = await TripExpense.find({ tripId });
  for (const expense of expenses) {
    if (expense.splitMode !== 'EQUAL' && expense.splitMode !== 'SHARES') continue;
    const saved = expense.inputs?.length ? expense.inputs : expense.splitMode === 'EQUAL' ? expense.shares : [];
    if (!saved.length || saved.some((i) => String(i.memberId) === memberId)) continue;
    const inputs = saved.map((i) => ({ memberId: String(i.memberId), value: expense.splitMode === 'SHARES' ? i.value : undefined }));
    inputs.push({ memberId, value: expense.splitMode === 'SHARES' ? 1 : undefined });
    expense.inputs = inputs;
    expense.shares = computeSplit(expense.splitMode, expense.amountPaise, inputs);
    await expense.save();
  }
}
