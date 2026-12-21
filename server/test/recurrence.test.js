/**
 * FILE: server/test/recurrence.test.js
 *
 * WHAT:  Checks the recurring-expense engine:
 *          1. the calendar helpers (add days, month lengths, "what is today?")
 *          2. the repeat rules: weekly, monthly (31st never drifts), yearly (29 Feb)
 *          3. the generator that turns rules into real expenses: catches up, never doubles,
 *             survives two requests at once, stops at the end date, pauses and resumes
 * HOW:   the generator tests use the in-memory database (test-utils/fakeDb.js). Dates are fixed
 *        text like "2027-02-28", so the tests give the same answer on any day of any year.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeDb, newId, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { addDays, daysBetween, daysInMonth, monthsEnding, pickToday, shiftMonth } = await import('../src/lib/calendar.js');
const { anchorsFor, firstOnOrAfter, nextAfter } = await import('../src/lib/recurrence.js');
const { MAX_PER_RULE, makeCatchUp, materializeDue, materializeSips } = await import('../src/lib/recurringRun.js');

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =================================================================== calendar helpers
test('calendar: addDays crosses months, years and leap days', () => {
  assert.equal(addDays('2026-02-27', 2), '2026-03-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2028-02-28', 2), '2028-03-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2026-06-15', 0), '2026-06-15');
});

test('calendar: daysBetween and daysInMonth', () => {
  assert.equal(daysBetween('2026-01-01', '2026-01-31'), 30);
  assert.equal(daysBetween('2026-03-01', '2026-02-27'), -2);
  assert.equal(daysBetween('2028-02-01', '2028-03-01'), 29);
  assert.deepEqual([daysInMonth(2026, 2), daysInMonth(2028, 2), daysInMonth(2026, 4), daysInMonth(2026, 12)], [28, 29, 30, 31]);
  assert.equal(daysInMonth(1900, 2), 28, '1900 was not a leap year');
  assert.equal(daysInMonth(2000, 2), 29);
});

test('calendar: shiftMonth and monthsEnding', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-05', -17), '2024-12');
  assert.deepEqual(monthsEnding('2026-02', 4), ['2025-11', '2025-12', '2026-01', '2026-02']);
  assert.deepEqual(monthsEnding('2026-07', 1), ['2026-07']);
  assert.equal(monthsEnding('2026-07', 12).length, 12);
});

test('calendar: pickToday trusts the browser only within one day of the server', () => {
  const now = new Date('2026-12-18T10:00:00Z');
  assert.equal(pickToday('2026-12-18', now), '2026-12-18');
  assert.equal(pickToday('2026-12-19', now), '2026-12-19', 'India is ahead of UTC late in the day');
  assert.equal(pickToday('2026-12-17', now), '2026-12-17', 'the Americas are behind');
  assert.equal(pickToday('2026-12-25', now), '2026-12-18', 'a week ahead is not believable');
  assert.equal(pickToday('2030-01-01', now), '2026-12-18');
  for (const bad of ['', 'yesterday', '2026-02-30', '18-12-2026', null, undefined, 12345, ['2026-12-18']]) {
    assert.equal(pickToday(bad, now), '2026-12-18', JSON.stringify(bad));
  }
});

// =================================================================== repeat rules
const rule = (frequency, startDate) => ({ frequency, ...anchorsFor(startDate) });
const walk = (r, start, steps) => {
  const out = [start];
  for (let i = 0; i < steps; i++) out.push(nextAfter(r, out[out.length - 1]));
  return out;
};

test('rules: weekly repeats every 7 days, across month and year ends', () => {
  assert.deepEqual(walk(rule('WEEKLY', '2026-12-17'), '2026-12-17', 3), ['2026-12-17', '2026-12-24', '2026-12-31', '2027-01-07']);
});

test('rules: monthly on the 5th is the 5th every month', () => {
  assert.deepEqual(walk(rule('MONTHLY', '2026-11-05'), '2026-11-05', 3), ['2026-11-05', '2026-12-05', '2027-01-05', '2027-02-05']);
});

test('rules: monthly on the 31st uses the last day of short months but never drifts', () => {
  assert.deepEqual(walk(rule('MONTHLY', '2027-01-31'), '2027-01-31', 6), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31']);
  assert.deepEqual(walk(rule('MONTHLY', '2028-01-31'), '2028-01-31', 2), ['2028-01-31', '2028-02-29', '2028-03-31'], 'leap year February');
  assert.deepEqual(walk(rule('MONTHLY', '2027-01-30'), '2027-01-30', 2), ['2027-01-30', '2027-02-28', '2027-03-30']);
  assert.deepEqual(walk(rule('MONTHLY', '2027-01-29'), '2027-01-29', 2), ['2027-01-29', '2027-02-28', '2027-03-29']);
});

test('rules: a rule that starts on a short month day remembers that day', () => {
  // started 28 Feb: stays on the 28th (it is a real "28th" rule, not a clamped 31st)
  assert.deepEqual(walk(rule('MONTHLY', '2027-02-28'), '2027-02-28', 2), ['2027-02-28', '2027-03-28', '2027-04-28']);
});

test('rules: yearly on 29 February returns to the 29th in leap years', () => {
  assert.deepEqual(walk(rule('YEARLY', '2028-02-29'), '2028-02-29', 4), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  assert.deepEqual(walk(rule('YEARLY', '2026-03-05'), '2026-03-05', 2), ['2026-03-05', '2027-03-05', '2028-03-05']);
});

test('rules: anchors come from the start date and an unknown frequency is refused', () => {
  assert.deepEqual(anchorsFor('2026-07-31'), { anchorDay: 31, anchorMonth: 7 });
  assert.throws(() => nextAfter({ frequency: 'DAILY', anchorDay: 1, anchorMonth: 1 }, '2026-01-01'), /Unknown frequency/);
});

test('rules: PROPERTY - dates always move forward, by the right amount, on real days', () => {
  const rand = rng(31337);
  for (let trial = 0; trial < 500; trial++) {
    const y = 2020 + Math.floor(rand() * 12);
    const m = 1 + Math.floor(rand() * 12);
    const d = 1 + Math.floor(rand() * daysInMonth(y, m));
    const start = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

    const weekly = walk(rule('WEEKLY', start), start, 20);
    weekly.slice(1).forEach((x, i) => assert.equal(daysBetween(weekly[i], x), 7));

    const monthly = walk(rule('MONTHLY', start), start, 36);
    monthly.slice(1).forEach((x, i) => {
      assert.equal(x.slice(0, 7), shiftMonth(monthly[i].slice(0, 7), 1), `${start}: ${monthly[i]} -> ${x} must land in the next month`);
      const [ny, nm, nd] = x.split('-').map(Number);
      assert.equal(nd, Math.min(d, daysInMonth(ny, nm)), `${start}: day must be min(anchor, month length)`);
    });

    const yearly = walk(rule('YEARLY', start), start, 8);
    yearly.slice(1).forEach((x, i) => {
      const [py] = yearly[i].split('-').map(Number);
      const [ny, nm, nd] = x.split('-').map(Number);
      assert.equal(ny, py + 1);
      assert.equal(nm, m);
      assert.equal(nd, Math.min(d, daysInMonth(ny, m)));
    });
  }
});

test('rules: firstOnOrAfter skips what was missed and stops at today', () => {
  const weekly = rule('WEEKLY', '2026-01-01');
  assert.equal(firstOnOrAfter(weekly, '2026-01-01', '2026-01-01'), '2026-01-01', 'already today');
  assert.equal(firstOnOrAfter(weekly, '2026-01-01', '2026-01-02'), '2026-01-08');
  assert.equal(firstOnOrAfter(weekly, '2026-01-01', '2026-01-15'), '2026-01-15', 'lands exactly on today');
  assert.equal(firstOnOrAfter(weekly, '2026-01-15', '2026-01-01'), '2026-01-15', 'a future date stays put');
  const monthly = rule('MONTHLY', '2026-01-31');
  assert.equal(firstOnOrAfter(monthly, '2026-01-31', '2026-03-01'), '2026-03-31');
  assert.equal(firstOnOrAfter(rule('WEEKLY', '2000-01-01'), '2000-01-01', '2026-12-18', 50), addDays('2000-01-01', 350), 'the safety limit stops runaway loops');
});

// =================================================================== the generator
const USER = newId();
const OTHER = newId();

async function addRule(db, overrides = {}) {
  const startDate = overrides.startDate ?? '2026-01-05';
  return db.RecurringExpense.create({
    userId: USER, name: 'Rent', amountPaise: 1_500_000, category: 'Bills', frequency: 'MONTHLY',
    startDate, nextDate: startDate, ...anchorsFor(startDate), active: true, ...overrides,
  });
}
const expensesOf = (db) => db.PersonalExpense._all().sort((a, b) => (a.date < b.date ? -1 : 1));

test('generator: adds one expense per due date, with the rule\'s details, and moves the rule on', async () => {
  const db = createFakeDb();
  const r = await addRule(db, { name: 'Netflix', amountPaise: 64_900, category: 'Entertainment', startDate: '2026-01-12' });
  const created = await materializeDue(db, USER, '2026-04-20');
  assert.equal(created, 4);
  const rows = expensesOf(db);
  assert.deepEqual(rows.map((e) => e.date), ['2026-01-12', '2026-02-12', '2026-03-12', '2026-04-12']);
  assert.ok(rows.every((e) => e.name === 'Netflix' && e.amountPaise === 64_900 && e.category === 'Entertainment' && String(e.userId) === USER && String(e.recurringId) === String(r._id)));
  const after = await db.RecurringExpense.findById(r._id);
  assert.equal(after.nextDate, '2026-05-12');
  assert.equal(after.lastRunDate, '2026-04-12');
  assert.equal(after.active, true);
});

test('generator: running again adds nothing (safe to repeat)', async () => {
  const db = createFakeDb();
  await addRule(db);
  assert.equal(await materializeDue(db, USER, '2026-03-10'), 3);
  assert.equal(await materializeDue(db, USER, '2026-03-10'), 0);
  assert.equal(await materializeDue(db, USER, '2026-03-30'), 0);
  assert.equal(await materializeDue(db, USER, '2026-04-05'), 1, 'the next month arrives');
  assert.equal(db.PersonalExpense._count(), 4);
});

test('generator: a rule that is not due yet is left alone', async () => {
  const db = createFakeDb();
  const r = await addRule(db, { startDate: '2026-06-01' });
  assert.equal(await materializeDue(db, USER, '2026-05-31'), 0);
  assert.equal(db.PersonalExpense._count(), 0);
  assert.equal((await db.RecurringExpense.findById(r._id)).nextDate, '2026-06-01');
});

test('generator: weekly rules add every week up to and including today', async () => {
  const db = createFakeDb();
  await addRule(db, { frequency: 'WEEKLY', startDate: '2026-01-01', name: 'Tiffin' });
  assert.equal(await materializeDue(db, USER, '2026-01-29'), 5);
  assert.deepEqual(expensesOf(db).map((e) => e.date), ['2026-01-01', '2026-01-08', '2026-01-15', '2026-01-22', '2026-01-29']);
});

test('generator: paused rules and other people\'s rules are ignored', async () => {
  const db = createFakeDb();
  await addRule(db, { active: false, name: 'Paused' });
  await addRule(db, { userId: OTHER, name: 'Not mine' });
  assert.equal(await materializeDue(db, USER, '2026-06-30'), 0);
  assert.equal(db.PersonalExpense._count(), 0);
  assert.equal(await materializeDue(db, OTHER, '2026-02-10'), 2, 'the other person still gets theirs');
  assert.ok(db.PersonalExpense._all().every((e) => String(e.userId) === OTHER));
});

test('generator: stops after the end date and the rule finishes by itself', async () => {
  const db = createFakeDb();
  const r = await addRule(db, { startDate: '2026-01-05', endDate: '2026-03-20' });
  assert.equal(await materializeDue(db, USER, '2026-12-01'), 3, 'Jan, Feb, Mar only');
  assert.deepEqual(expensesOf(db).map((e) => e.date), ['2026-01-05', '2026-02-05', '2026-03-05']);
  const after = await db.RecurringExpense.findById(r._id);
  assert.equal(after.active, false, 'finished');
  assert.equal(after.nextDate, '2026-04-05');
  assert.equal(await materializeDue(db, USER, '2027-06-01'), 0);
});

test('generator: an end date on an occurrence day still includes that day', async () => {
  const db = createFakeDb();
  await addRule(db, { startDate: '2026-01-05', endDate: '2026-02-05' });
  assert.equal(await materializeDue(db, USER, '2026-12-01'), 2);
});

test(`generator: catches up at most ${MAX_PER_RULE} days per run, then carries on next time`, async () => {
  const db = createFakeDb();
  await addRule(db, { frequency: 'WEEKLY', startDate: '2026-01-01' });
  const today = '2027-06-01'; // about 74 weeks later
  assert.equal(await materializeDue(db, USER, today), MAX_PER_RULE);
  const second = await materializeDue(db, USER, today);
  assert.ok(second > 0 && second < MAX_PER_RULE);
  assert.equal(await materializeDue(db, USER, today), 0);
  const dates = expensesOf(db).map((e) => e.date);
  assert.equal(new Set(dates).size, dates.length, 'no date twice');
  assert.equal(dates.length, MAX_PER_RULE + second);
});

test('generator: two requests at the same instant never double-count', async () => {
  const db = createFakeDb();
  await addRule(db, { startDate: '2026-01-05' });
  const results = await Promise.all([materializeDue(db, USER, '2026-06-30'), materializeDue(db, USER, '2026-06-30'), materializeDue(db, USER, '2026-06-30')]);
  assert.equal(results.reduce((a, b) => a + b, 0), 6, 'Jan to Jun: six expenses in total across all three requests');
  const dates = expensesOf(db).map((e) => e.date);
  assert.deepEqual(dates, ['2026-01-05', '2026-02-05', '2026-03-05', '2026-04-05', '2026-05-05', '2026-06-05']);
});

test('generator: if the server stopped half way (expense saved, rule not moved), the next run repairs it', async () => {
  const db = createFakeDb();
  const r = await addRule(db, { startDate: '2026-01-05' });
  // simulate the crash: the January expense exists but the rule still points at January
  await db.PersonalExpense.create({ userId: USER, name: 'Rent', amountPaise: 1_500_000, category: 'Bills', date: '2026-01-05', recurringId: r._id });
  assert.equal(await materializeDue(db, USER, '2026-02-10'), 1, 'only February is new');
  assert.deepEqual(expensesOf(db).map((e) => e.date), ['2026-01-05', '2026-02-05']);
  assert.equal((await db.RecurringExpense.findById(r._id)).nextDate, '2026-03-05');
});

test('generator: ordinary expenses without a rule are never touched or blocked', async () => {
  const db = createFakeDb();
  await db.PersonalExpense.create({ userId: USER, name: 'Lunch', amountPaise: 20_000, category: 'Food', date: '2026-01-05' });
  await db.PersonalExpense.create({ userId: USER, name: 'Lunch', amountPaise: 20_000, category: 'Food', date: '2026-01-05' });
  assert.equal(db.PersonalExpense._count(), 2, 'duplicates are fine when no rule made them');
});

test('catch-up wrapper: sets today from the header and never lets a failure break the request', async () => {
  const logged = [];
  const broken = { RecurringExpense: { find: () => Promise.reject(new Error('database is down')) }, PersonalExpense: {} };
  const catchUp = makeCatchUp(broken, (e) => logged.push(e.message));
  const req = { userId: USER, get: (h) => (h === 'x-today' ? 'not-a-date' : undefined) };
  assert.equal(await catchUp(req), 0);
  assert.deepEqual(logged, ['database is down']);
  assert.match(req.today, /^\d{4}-\d{2}-\d{2}$/, 'falls back to the server date for a bad header');
});

// =================================================================== the same engine for SIP plans (Drop 4)
test('sip generator: each due day becomes one BUY on the holding, flagged with the plan', async () => {
  const db = createFakeDb();
  const holdingId = newId();
  const plan = await db.SipPlan.create({ userId: USER, holdingId, amountPaise: 500_000, frequency: 'MONTHLY', startDate: '2026-01-05', nextDate: '2026-01-05', ...anchorsFor('2026-01-05'), active: true });
  assert.equal(await materializeSips(db, USER, '2026-03-10'), 3);
  const rows = db.InvestmentTransaction._all().sort((a, b) => (a.date < b.date ? -1 : 1));
  assert.deepEqual(rows.map((r) => [r.date, r.kind, r.amountPaise]), [['2026-01-05', 'BUY', 500_000], ['2026-02-05', 'BUY', 500_000], ['2026-03-05', 'BUY', 500_000]]);
  assert.ok(rows.every((r) => String(r.sipId) === String(plan._id) && String(r.holdingId) === String(holdingId) && String(r.userId) === USER));
  assert.equal(await materializeSips(db, USER, '2026-03-10'), 0, 'safe to repeat');
});

test('sip generator: three requests at once never double a purchase, and a crash half way is repaired', async () => {
  const db = createFakeDb();
  const holdingId = newId();
  const plan = await db.SipPlan.create({ userId: USER, holdingId, amountPaise: 1_000, frequency: 'WEEKLY', startDate: '2026-01-01', nextDate: '2026-01-01', ...anchorsFor('2026-01-01'), active: true });
  const counts = await Promise.all([materializeSips(db, USER, '2026-01-29'), materializeSips(db, USER, '2026-01-29'), materializeSips(db, USER, '2026-01-29')]);
  assert.equal(counts.reduce((a, b) => a + b, 0), 5);
  assert.deepEqual(db.InvestmentTransaction._all().map((r) => r.date).sort(), ['2026-01-01', '2026-01-08', '2026-01-15', '2026-01-22', '2026-01-29']);

  // crash: the purchase for 5 Feb exists but the plan still points at it
  await db.InvestmentTransaction.create({ userId: USER, holdingId, kind: 'BUY', amountPaise: 1_000, date: '2026-02-05', note: 'SIP', sipId: plan._id });
  await db.SipPlan.findOneAndUpdate({ _id: plan._id }, { $set: { nextDate: '2026-02-05' } });
  assert.equal(await materializeSips(db, USER, '2026-02-05'), 0, 'already there: nothing added');
  assert.equal((await db.SipPlan.findById(plan._id)).nextDate, '2026-02-12', 'but the plan moved on');
});
