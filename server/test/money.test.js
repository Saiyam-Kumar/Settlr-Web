/**
 * FILE: server/test/money.test.js
 *
 * WHAT:  Automatic checks for money.js.
 * WHY:   Tests are a safety net. If we change money.js later and break something,
 *        `npm test` tells us immediately, before a user ever sees the bug.
 * HOW:   Each test() has a description and some assert lines.
 *        assert.equal(actual, expected) fails the test if they differ.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatINR, parseRupeesToPaise } from '../src/lib/money.js';

test('formats Indian lakh grouping', () => {
  assert.equal(formatINR(0), '₹0.00');
  assert.equal(formatINR(99950), '₹999.50');
  assert.equal(formatINR(100000), '₹1,000.00');
  assert.equal(formatINR(123456750), '₹12,34,567.50'); // lakh style, not 1,234,567
  assert.equal(formatINR(-250000), '-₹2,500.00');
});

test('parses only valid amounts', () => {
  assert.equal(parseRupeesToPaise('250.50'), 25050);
  assert.equal(parseRupeesToPaise('1,200'), 120000); // commas are allowed
  assert.equal(parseRupeesToPaise('12.345'), null); // 3 decimals: rejected
  assert.equal(parseRupeesToPaise('-5'), null); // negative: rejected
  assert.equal(parseRupeesToPaise('abc'), null);
  assert.equal(parseRupeesToPaise(''), null);
  assert.equal(parseRupeesToPaise('0'), null); // must be greater than zero
});