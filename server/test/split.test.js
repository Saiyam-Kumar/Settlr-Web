/**
 * FILE: server/test/split.test.js
 *
 * WHAT:  Checks all four split modes and the bad-input cases.
 * HOW:   `people(1, 1, 1)` is a small helper that builds [{memberId:1,value:1}, ...]
 *        so the tests stay short. The most important rule tested everywhere:
 *        the shares must ALWAYS add up to the total.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSplit, SplitError } from '../src/lib/split.js';

const people = (...values) => values.map((value, i) => ({ memberId: i + 1, value }));
const sum = (shares) => shares.reduce((s, r) => s + r.paise, 0);
const paise = (shares) => shares.map((r) => r.paise);

test('equal split never loses a paisa', () => {
  const shares = computeSplit('EQUAL', 10000, people(1, 1, 1)); // ₹100 among 3
  assert.equal(sum(shares), 10000);
  assert.deepEqual(paise(shares), [3334, 3333, 3333]); // first person gets the extra paisa
});

test('percent split follows percentages', () => {
  assert.deepEqual(paise(computeSplit('PERCENT', 100000, people(50, 30, 20))), [50000, 30000, 20000]);
});

test('percents must total 100', () => {
  assert.throws(() => computeSplit('PERCENT', 100000, people(50, 30, 10)), SplitError);
});

test('shares split proportionally and always add up', () => {
  assert.deepEqual(paise(computeSplit('SHARES', 90000, people(2, 1))), [60000, 30000]);
  assert.equal(sum(computeSplit('SHARES', 10001, people(1, 1, 1, 2))), 10001); // awkward numbers still add up
});

test('exact amounts must match the total', () => {
  assert.deepEqual(paise(computeSplit('EXACT', 50000, people(20000, 30000))), [20000, 30000]);
  assert.throws(() => computeSplit('EXACT', 50000, people(20000, 25000)), SplitError);
});

test('rejects bad input', () => {
  assert.throws(() => computeSplit('EQUAL', 1000, []), SplitError); // nobody selected
  assert.throws(() => computeSplit('EQUAL', 0, people(1)), SplitError); // zero total
  assert.throws(() => computeSplit('EQUAL', 100.5, people(1)), SplitError); // not whole paise
  assert.throws(() => computeSplit('NOPE', 1000, people(1)), SplitError); // unknown mode
  assert.throws(() => computeSplit('EQUAL', 1000, [{ memberId: 1 }, { memberId: 1 }]), SplitError); // same person twice
});