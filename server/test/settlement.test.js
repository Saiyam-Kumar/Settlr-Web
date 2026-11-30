/**
 * FILE: server/test/settlement.test.js
 *
 * WHAT:  Checks that suggested payments really settle everyone.
 * HOW:   The big test uses the example from the project plan: 4 friends spend ₹4,000
 *        (A paid ₹2,000, B ₹1,200, C ₹800, D nothing), each share ₹1,000.
 *        After applying the suggested payments, everyone's balance must be exactly 0.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestTransfers, netBalance } from '../src/lib/settlement.js';

test('transfers settle everyone', () => {
  const balances = [
    { memberId: 1, name: 'A', balance: netBalance({ paid: 200000, share: 100000 }) }, // +1000
    { memberId: 2, name: 'B', balance: netBalance({ paid: 120000, share: 100000 }) }, // +200
    { memberId: 3, name: 'C', balance: netBalance({ paid: 80000, share: 100000 }) }, //  -200
    { memberId: 4, name: 'D', balance: netBalance({ paid: 0, share: 100000 }) }, //     -1000
  ];
  const transfers = suggestTransfers(balances);

  // Pretend every payment happens, then check nobody still owes or is owed anything
  const net = Object.fromEntries(balances.map((b) => [b.memberId, b.balance]));
  for (const t of transfers) {
    net[t.fromId] += t.paise; // the payer's debt shrinks
    net[t.toId] -= t.paise; // the receiver's credit shrinks
  }
  assert.ok(Object.values(net).every((v) => v === 0));
  assert.ok(transfers.length <= 3, 'n people never need more than n-1 payments');
});

test('nobody owes when everything is even', () => {
  assert.deepEqual(suggestTransfers([{ memberId: 1, name: 'A', balance: 0 }, { memberId: 2, name: 'B', balance: 0 }]), []);
});

test('settlements reduce balances', () => {
  // B owed ₹400 and already paid ₹400 back, so the balance is 0
  assert.equal(netBalance({ paid: 0, share: 40000, sent: 40000 }), 0);
});