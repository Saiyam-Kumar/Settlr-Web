/**
 * FILE: server/test/investments.logic.test.js
 *
 * WHAT:  Checks the money maths of Drop 4 with no database and no HTTP:
 *          - XIRR (the annual return): known answers, edge cases, and a property test that the answer
 *            really balances the cash flows
 *          - the current value of a holding (value you typed + purchases after it)
 *          - gain, gain %, "no cost basis", portfolio totals and allocation
 *          - goal progress and "monthly needed"
 *          - income vs spending by month
 *          - the shared rule-editing helpers used by SIP plans
 * HOW:   fixed dates and amounts in paise (100000 = ₹1,000), so the answers never change.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { addDays } = await import('../src/lib/calendar.js');
const { currentValue, holdingFigures, summarizePortfolio, xirr, MIN_DAYS_FOR_ANNUAL_RETURN } = await import('../src/lib/investments.js');
const { goalProgress } = await import('../src/lib/goals.js');
const { summarizeIncome } = await import('../src/lib/incomeSummary.js');
const { applyRuleEdit, assertStartWindow, sipToJSON } = await import('../src/lib/ruleEdit.js');
const { AppError } = await import('../src/lib/errors.js');

const near = (actual, expected, tolerance, message) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message ?? ''} expected about ${expected}, got ${actual}`);
const buy = (date, amountPaise) => ({ kind: 'BUY', amountPaise, date });
const sell = (date, amountPaise) => ({ kind: 'SELL', amountPaise, date });

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =================================================================== XIRR
test('xirr: 10% over exactly one year is 10%', () => {
  near(xirr([{ date: '2025-01-01', paise: -100_000 }, { date: '2026-01-01', paise: 110_000 }]), 0.1, 1e-6);
});

test('xirr: 21% over two years is 10% a year (compounding)', () => {
  const start = '2024-03-01';
  near(xirr([{ date: start, paise: -100_000 }, { date: addDays(start, 730), paise: 121_000 }]), 0.1, 1e-6);
});

test('xirr: a loss is a negative rate', () => {
  near(xirr([{ date: '2025-01-01', paise: -100_000 }, { date: '2026-01-01', paise: 90_000 }]), -0.1, 1e-6);
});

test('xirr: no gain and no loss is zero', () => {
  near(xirr([{ date: '2025-01-01', paise: -100_000 }, { date: '2025-09-01', paise: 100_000 }]), 0, 1e-8);
});

test('xirr: money invested later counts for less time than money invested earlier', () => {
  // 100k in for a year and 100k in for half a year, worth 230k at the end: more than 15%, less than 30%
  const r = xirr([{ date: '2025-01-01', paise: -100_000 }, { date: '2025-07-02', paise: -100_000 }, { date: '2026-01-01', paise: 230_000 }]);
  assert.ok(r > 0.15 && r < 0.3, String(r));
});

test('xirr: withdrawals along the way are handled', () => {
  const flows = [{ date: '2025-01-01', paise: -100_000 }, { date: '2025-07-01', paise: 50_000 }, { date: '2026-01-01', paise: 60_000 }];
  const r = xirr(flows);
  assert.ok(r !== null && r > 0 && r < 0.2, String(r));
});

test('xirr: cannot be worked out without both money out and money in', () => {
  assert.equal(xirr([{ date: '2025-01-01', paise: -100_000 }, { date: '2026-01-01', paise: -5 }]), null);
  assert.equal(xirr([{ date: '2025-01-01', paise: 100_000 }, { date: '2026-01-01', paise: 5 }]), null);
  assert.equal(xirr([]), null);
  assert.equal(xirr([{ date: '2025-01-01', paise: -100_000 }]), null);
  assert.equal(xirr([{ date: '2025-01-01', paise: 0 }, { date: '2026-01-01', paise: 0 }]), null);
});

test(`xirr: needs at least ${MIN_DAYS_FOR_ANNUAL_RETURN} days (a one-week "annual" return is meaningless)`, () => {
  assert.equal(xirr([{ date: '2026-01-01', paise: -100_000 }, { date: '2026-01-08', paise: 101_000 }]), null);
  assert.equal(xirr([{ date: '2026-01-01', paise: -100_000 }, { date: '2026-01-30', paise: 101_000 }]), null, '29 days');
  assert.notEqual(xirr([{ date: '2026-01-01', paise: -100_000 }, { date: '2026-01-31', paise: 101_000 }]), null, '30 days');
});

test('xirr: order of the flows does not matter', () => {
  const a = [{ date: '2025-01-01', paise: -100_000 }, { date: '2025-06-01', paise: -50_000 }, { date: '2026-01-01', paise: 170_000 }];
  near(xirr(a), xirr([...a].reverse()), 1e-12);
});

test('xirr: PROPERTY - the rate it returns balances the cash flows to (nearly) zero', () => {
  const rand = rng(8080);
  for (let trial = 0; trial < 300; trial++) {
    const start = '2023-01-01';
    const buys = Array.from({ length: 1 + Math.floor(rand() * 8) }, () => ({ date: addDays(start, Math.floor(rand() * 700)), paise: -(1_000 + Math.floor(rand() * 500_000)) }));
    const invested = -buys.reduce((s, b) => s + b.paise, 0);
    const finalValue = Math.round(invested * (0.5 + rand() * 1.5)); // between -50% and +100% of what went in
    const flows = [...buys, { date: addDays(start, 760 + Math.floor(rand() * 200)), paise: finalValue }];
    const r = xirr(flows);
    if (r === null) continue; // too short a span, which is allowed to give no answer
    const t0 = flows.map((f) => f.date).sort()[0];
    const npv = flows.reduce((s, f) => s + f.paise / (1 + r) ** (Math.round((new Date(f.date) - new Date(t0)) / 86_400_000) / 365), 0);
    assert.ok(Math.abs(npv) < 1, `trial ${trial}: NPV at the returned rate should be ~0, was ${npv} (rate ${r})`);
  }
});

// =================================================================== current value
const H = (valuePaise, valueDate) => ({ valuePaise, valueDate });

test('value: the value you typed is the value, with no transactions', () => {
  assert.equal(currentValue(H(500_000, '2026-06-01'), []), 500_000);
});

test('value: purchases AFTER the valuation date are added, withdrawals subtracted', () => {
  const txs = [buy('2026-06-02', 10_000), buy('2026-07-01', 5_000), sell('2026-07-15', 3_000)];
  assert.equal(currentValue(H(500_000, '2026-06-01'), txs), 500_000 + 10_000 + 5_000 - 3_000);
});

test('value: purchases ON or BEFORE the valuation date are already inside the value you typed', () => {
  const txs = [buy('2026-06-01', 99_999), buy('2026-05-31', 99_999), sell('2026-05-01', 99_999)];
  assert.equal(currentValue(H(500_000, '2026-06-01'), txs), 500_000);
});

test('value: on the valuation day itself, the ORDER things were entered in decides', () => {
  const holding = { valuePaise: 500_000, valueDate: '2026-06-01', valueSetAt: '2026-06-01T10:00:00Z' };
  const enteredBefore = { ...buy('2026-06-01', 40_000), createdAt: '2026-06-01T09:59:00Z' };
  const enteredAfter = { ...buy('2026-06-01', 7_000), createdAt: '2026-06-01T10:01:00Z' };
  const sameMoment = { ...buy('2026-06-01', 1_000), createdAt: '2026-06-01T10:00:00Z' };
  assert.equal(currentValue(holding, [enteredBefore]), 500_000, 'entered before the value was typed: already inside it');
  assert.equal(currentValue(holding, [enteredAfter]), 507_000, 'entered after: it adds');
  assert.equal(currentValue(holding, [sameMoment]), 500_000, 'a tie counts as inside');
  assert.equal(currentValue(holding, [{ ...sell('2026-06-01', 9_000), createdAt: '2026-06-01T11:00:00Z' }]), 491_000, 'a later withdrawal the same day lowers it');
  assert.equal(currentValue(holding, [{ ...buy('2026-05-31', 5_000), createdAt: '2026-06-01T11:00:00Z' }]), 500_000, 'backfilling an EARLIER date never changes the value, however late you enter it');
});

test('value: it never goes below zero', () => {
  assert.equal(currentValue(H(1_000, '2026-06-01'), [sell('2026-06-05', 50_000)]), 0);
});

// =================================================================== one holding
const TODAY = '2026-12-18';

test('holding: gain is value + withdrawn - invested', () => {
  const f = holdingFigures(H(90_000, '2026-12-18'), [buy('2025-12-18', 100_000), sell('2026-06-18', 30_000)], TODAY);
  assert.equal(f.investedPaise, 100_000);
  assert.equal(f.withdrawnPaise, 30_000);
  assert.equal(f.valuePaise, 90_000);
  assert.equal(f.gainPaise, 20_000, '90 + 30 - 100');
  assert.equal(f.gainPercent, 20);
  assert.equal(f.firstDate, '2025-12-18');
  assert.ok(f.annualReturnPercent > 0);
});

test('holding: a loss is negative and rounds the same way as a gain (half away from zero)', () => {
  const f = holdingFigures(H(87_650, TODAY), [buy('2025-12-18', 100_000)], TODAY);
  assert.equal(f.gainPaise, -12_350);
  assert.equal(f.gainPercent, -12.4, '-12.35% rounds to -12.4');
  near(f.annualReturnPercent, -12.4, 0.2);
  assert.equal(holdingFigures(H(112_350, TODAY), [buy('2025-12-18', 100_000)], TODAY).gainPercent, 12.4, '+12.35% rounds to 12.4: the same size, the same way');
});

test('holding: 10% in exactly a year reports 10.0% a year', () => {
  const f = holdingFigures(H(110_000, '2026-12-18'), [buy('2025-12-18', 100_000)], '2026-12-18');
  assert.equal(f.annualReturnPercent, 10);
});

test('holding: with no recorded purchases there is no gain figure (it is not guessed)', () => {
  const f = holdingFigures(H(250_000, TODAY), [], TODAY);
  assert.deepEqual([f.investedPaise, f.gainPaise, f.gainPercent, f.annualReturnPercent, f.firstDate], [0, null, null, null, null]);
  assert.equal(f.valuePaise, 250_000, 'but the value still counts');
});

test('holding: money only just invested has a gain but no annual return yet', () => {
  const f = holdingFigures(H(101_000, TODAY), [buy(addDays(TODAY, -5), 100_000)], TODAY);
  assert.equal(f.gainPaise, 1_000);
  assert.equal(f.annualReturnPercent, null);
});

test('holding: a fully redeemed holding keeps its history (value 0, gain from the withdrawals)', () => {
  const f = holdingFigures(H(0, TODAY), [buy('2025-01-01', 100_000), sell('2026-01-01', 112_000)], TODAY);
  assert.equal(f.valuePaise, 0);
  assert.equal(f.gainPaise, 12_000);
  near(f.annualReturnPercent, 12, 0.2);
});

// =================================================================== portfolio
const holdings = [
  { _id: 'h1', name: 'Index fund', type: 'MUTUAL_FUND', valuePaise: 600_000, valueDate: TODAY, goalId: 'g1' },
  { _id: 'h2', name: 'Gold coins', type: 'GOLD', valuePaise: 300_000, valueDate: '2026-10-18' },
  { _id: 'h3', name: 'Savings account', type: 'CASH', valuePaise: 100_000, valueDate: TODAY },
];
const txs = [
  { holdingId: 'h1', ...buy('2025-12-18', 500_000) },
  { holdingId: 'h2', ...buy('2025-12-18', 250_000) },
  { holdingId: 'h2', ...buy('2026-12-01', 20_000) }, // after its valuation: the value goes up by this
];

test('portfolio: per-holding rows, totals and allocation', () => {
  const p = summarizePortfolio({ holdings, transactions: txs, today: TODAY });
  const byName = Object.fromEntries(p.holdings.map((h) => [h.name, h]));
  assert.equal(byName['Gold coins'].valuePaise, 320_000, '300k valued, plus 20k bought after');
  assert.equal(byName['Gold coins'].staleDays, 61);
  assert.equal(byName['Index fund'].goalId, 'g1');
  assert.equal(byName['Savings account'].goalId, null);
  assert.equal(p.totals.valuePaise, 600_000 + 320_000 + 100_000);
  assert.equal(p.totals.investedPaise, 770_000, 'the cash holding has no purchases, so it is left out of the gain maths');
  assert.equal(p.totals.gainPaise, 600_000 + 320_000 - 770_000);
  assert.equal(p.totals.gainPercent, 19.5, '150,000 gain on 770,000 invested');
  assert.ok(p.totals.annualReturnPercent > 0);
});

test('portfolio: allocation adds up and is sorted by size', () => {
  const p = summarizePortfolio({ holdings, transactions: txs, today: TODAY });
  assert.deepEqual(p.allocation.map((a) => a.type), ['MUTUAL_FUND', 'GOLD', 'CASH']);
  assert.equal(p.allocation.reduce((s, a) => s + a.valuePaise, 0), p.totals.valuePaise);
  near(p.allocation.reduce((s, a) => s + a.percent, 0), 100, 0.3);
});

test('portfolio: an empty portfolio is all zeros and nulls', () => {
  const p = summarizePortfolio({ holdings: [], transactions: [], today: TODAY });
  assert.deepEqual(p.holdings, []);
  assert.deepEqual(p.allocation, []);
  assert.deepEqual(p.totals, { valuePaise: 0, investedPaise: 0, withdrawnPaise: 0, gainPaise: null, gainPercent: null, annualReturnPercent: null });
});

test('portfolio: transactions of other holdings never leak in, and zero-value holdings leave the chart', () => {
  const p = summarizePortfolio({
    holdings: [{ _id: 'a', name: 'A', type: 'STOCK', valuePaise: 0, valueDate: TODAY }, { _id: 'b', name: 'B', type: 'STOCK', valuePaise: 1_000, valueDate: TODAY }],
    transactions: [{ holdingId: 'a', ...buy('2026-01-01', 5_000) }, { holdingId: 'ghost', ...buy('2026-01-01', 9_999_999) }],
    today: TODAY,
  });
  assert.equal(p.holdings.find((h) => h.name === 'A').investedPaise, 5_000);
  assert.equal(p.totals.investedPaise, 5_000);
  assert.deepEqual(p.allocation.map((a) => a.type), ['STOCK']);
});

// =================================================================== goals
const goal = (over = {}) => ({ _id: 'g1', name: 'Emergency fund', targetPaise: 1_000_000, ...over });
const linked = (...values) => values.map((valuePaise, i) => ({ id: `h${i}`, name: `H${i}`, valuePaise }));

test('goal: progress from linked holdings, rounded down', () => {
  const g = goalProgress(goal(), linked(300_000, 399_999), TODAY);
  assert.deepEqual([g.savedPaise, g.remainingPaise, g.percent, g.status], [699_999, 300_001, 69, 'ACTIVE']);
  assert.equal(g.monthsLeft, null, 'no target date, no monthly figure');
  assert.equal(g.holdings.length, 2);
});

test('goal: achieved at exactly the target, and over 100% when you overshoot', () => {
  assert.equal(goalProgress(goal(), linked(1_000_000), TODAY).status, 'ACHIEVED');
  const over = goalProgress(goal(), linked(1_250_000), TODAY);
  assert.deepEqual([over.status, over.percent, over.remainingPaise], ['ACHIEVED', 125, 0]);
  assert.equal(over.monthlyNeededPaise, null);
});

test('goal: monthly amount needed = what is left / months left (rounded up, no growth assumed)', () => {
  const g = goalProgress(goal({ targetPaise: 1_000_000, targetDate: '2027-06-18' }), linked(400_000), TODAY);
  assert.equal(g.monthsLeft, 6, '182 days is just under 6 months, rounded up');
  assert.equal(g.monthlyNeededPaise, 100_000);
  assert.equal(goalProgress(goal({ targetDate: '2027-06-18' }), linked(999_999 - 100_000), TODAY).monthlyNeededPaise, Math.ceil(100_001 / 6));
});

test('goal: a target date tomorrow still counts as one month, a past date is overdue', () => {
  const soon = goalProgress(goal({ targetDate: '2026-12-19' }), linked(0), TODAY);
  assert.deepEqual([soon.status, soon.monthsLeft, soon.monthlyNeededPaise], ['ACTIVE', 1, 1_000_000]);
  const late = goalProgress(goal({ targetDate: '2026-12-01' }), linked(10), TODAY);
  assert.deepEqual([late.status, late.monthsLeft, late.monthlyNeededPaise], ['OVERDUE', null, null]);
  assert.equal(goalProgress(goal({ targetDate: '2026-12-18' }), linked(0), TODAY).status, 'ACTIVE', 'today itself is not yet overdue');
});

test('goal: a goal with nothing linked has zero progress', () => {
  const g = goalProgress(goal(), [], TODAY);
  assert.deepEqual([g.savedPaise, g.percent, g.remainingPaise], [0, 0, 1_000_000]);
});

// =================================================================== income summary
test('income: saved = income - spent, rate is a whole percent, null without income', () => {
  const months = ['2026-10', '2026-11', '2026-12'];
  const out = summarizeIncome({
    months,
    income: [{ date: '2026-11-01', amountPaise: 80_000 }, { date: '2026-11-15', amountPaise: 20_000 }, { date: '2026-12-01', amountPaise: 100_000 }, { date: '2026-09-30', amountPaise: 999 }],
    spent: [{ date: '2026-10-05', amountPaise: 5_000 }, { date: '2026-11-20', amountPaise: 62_500 }, { date: '2026-12-02', amountPaise: 130_000 }],
  });
  assert.deepEqual(out.map((m) => [m.month, m.incomePaise, m.spentPaise, m.savedPaise, m.savingsRate]), [
    ['2026-10', 0, 5_000, -5_000, null],
    ['2026-11', 100_000, 62_500, 37_500, 38],
    ['2026-12', 100_000, 130_000, -30_000, -30],
  ]);
});

// =================================================================== shared rule helpers
const rule = (over = {}) => ({ frequency: 'MONTHLY', anchorDay: 5, anchorMonth: 1, startDate: '2026-01-05', nextDate: '2026-12-05', active: true, ...over });

test('rules: start dates are limited to a year either way', () => {
  assertStartWindow(addDays(TODAY, -366), TODAY);
  assertStartWindow(addDays(TODAY, 366), TODAY);
  assert.throws(() => assertStartWindow(addDays(TODAY, -367), TODAY), (e) => e instanceof AppError && e.fields.startDate[0].includes('a year ago'));
  assert.throws(() => assertStartWindow(addDays(TODAY, 367), TODAY), (e) => e instanceof AppError && e.fields.startDate[0].includes('a year ahead'));
});

test('rules: pausing, resuming (skips missed days) and ending', () => {
  const r = rule({ frequency: 'WEEKLY', startDate: '2026-01-01', nextDate: '2026-02-05' });
  applyRuleEdit(r, { endDate: undefined, active: false }, TODAY);
  assert.equal(r.active, false);
  applyRuleEdit(r, { endDate: undefined, active: true }, TODAY);
  assert.ok(r.nextDate >= TODAY && r.nextDate <= addDays(TODAY, 7), r.nextDate);
  applyRuleEdit(r, { endDate: addDays(TODAY, -1), active: true }, TODAY); // ends before the next date: finished
  assert.equal(r.active, false);
  assert.throws(() => applyRuleEdit(r, { endDate: addDays(TODAY, -1), active: true }, TODAY), (e) => e instanceof AppError && Boolean(e.fields.endDate), 'cannot resume a rule that already ended');
  assert.throws(() => applyRuleEdit(rule(), { endDate: '2025-12-31', active: true }, TODAY), (e) => e.fields.endDate[0].includes('before the start'));
});

test('sip: how a plan is shown to the screen', () => {
  const json = sipToJSON({ _id: 's1', holdingId: 'h1', amountPaise: 500_000, frequency: 'MONTHLY', startDate: '2026-01-05', nextDate: '2027-01-05', active: false, endDate: '2026-12-31' });
  assert.deepEqual([json.id, json.holdingId, json.status, json.lastRunDate, json.endDate], ['s1', 'h1', 'ENDED', null, '2026-12-31']);
  assert.equal(sipToJSON({ _id: 's', holdingId: 'h', amountPaise: 1, frequency: 'WEEKLY', startDate: '2026-01-01', nextDate: '2026-01-08', active: true }).status, 'ACTIVE');
});
