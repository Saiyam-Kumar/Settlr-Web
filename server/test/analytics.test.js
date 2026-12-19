/**
 * FILE: server/test/analytics.test.js
 *
 * WHAT:  Checks the Analytics numbers:
 *          - the pure maths (totals, averages, % change, category shares, top expenses)
 *          - the API: periods of 1/3/6/12 months, the comparison with the previous period,
 *            "include my share of trips", future dates, privacy, and bad options
 * HOW:   the maths tests use fixed dates. The API tests build dates from today's real date.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { agentFor, createApiApp, createFakeDb, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { buildAnalytics } = await import('../src/lib/analytics.js');
const { monthOf, monthsEnding, shiftMonth, utcToday } = await import('../src/lib/calendar.js');
const { monthRange } = await import('../src/lib/dates.js');

// =================================================================== the maths
const row = (date, category, paise, name = `${category} ${date}`, source = 'personal', tripName) => ({ name, paise, category, date, source, ...(tripName ? { tripName } : {}) });
const MONTHS = ['2026-10', '2026-11', '2026-12'];

test('maths: total, count, average per month and the month-by-month list', () => {
  const out = buildAnalytics({
    months: MONTHS,
    rows: [row('2026-10-05', 'Food', 30_000), row('2026-11-05', 'Food', 60_000), row('2026-12-31', 'Bills', 90_000)],
  });
  assert.equal(out.totalPaise, 180_000);
  assert.equal(out.count, 3);
  assert.equal(out.averagePerMonthPaise, 60_000);
  assert.deepEqual(out.byMonth, [{ month: '2026-10', paise: 30_000 }, { month: '2026-11', paise: 60_000 }, { month: '2026-12', paise: 90_000 }]);
});

test('maths: months with no spending are listed as zero (so charts have no gaps)', () => {
  const out = buildAnalytics({ months: MONTHS, rows: [row('2026-11-10', 'Food', 500)] });
  assert.deepEqual(out.byMonth.map((m) => m.paise), [0, 500, 0]);
});

test('maths: rows outside the chosen months are ignored', () => {
  const out = buildAnalytics({ months: MONTHS, rows: [row('2026-09-30', 'Food', 1), row('2026-10-01', 'Food', 10), row('2027-01-01', 'Food', 100)] });
  assert.equal(out.totalPaise, 10);
});

test('maths: categories are sorted by spending with shares that read as one decimal', () => {
  const out = buildAnalytics({ months: MONTHS, rows: [row('2026-10-01', 'Food', 1), row('2026-10-01', 'Bills', 2), row('2026-10-01', 'Travel', 6)] });
  assert.deepEqual(out.byCategory.map((c) => [c.category, c.paise, c.percent, c.count]), [['Travel', 6, 66.7, 1], ['Bills', 2, 22.2, 1], ['Food', 1, 11.1, 1]]);
  assert.equal(out.biggestCategory, 'Travel');
});

test('maths: categories with no spending are left out', () => {
  const out = buildAnalytics({ months: MONTHS, rows: [row('2026-10-01', 'Food', 5)] });
  assert.deepEqual(out.byCategory.map((c) => c.category), ['Food']);
});

test('maths: change against the previous period, whole percent, negative when you spent less', () => {
  const rows = [row('2026-12-01', 'Food', 150)];
  assert.equal(buildAnalytics({ months: MONTHS, rows, previousRows: [row('2026-08-01', 'Food', 100)] }).changePercent, 50);
  assert.equal(buildAnalytics({ months: MONTHS, rows, previousRows: [row('2026-08-01', 'Food', 300)] }).changePercent, -50);
  assert.equal(buildAnalytics({ months: MONTHS, rows, previousRows: [row('2026-08-01', 'Food', 150)] }).changePercent, 0);
  assert.equal(buildAnalytics({ months: MONTHS, rows, previousRows: [row('2026-08-01', 'Food', 3)] }).changePercent, 4900);
});

test('maths: no previous spending means "no comparison" (null), not infinity', () => {
  const out = buildAnalytics({ months: MONTHS, rows: [row('2026-12-01', 'Food', 150)], previousRows: [] });
  assert.equal(out.changePercent, null);
  assert.equal(out.previousTotalPaise, 0);
});

test('maths: the five biggest expenses, ties broken by the newer date', () => {
  const rows = [10, 50, 20, 50, 40, 30, 5].map((paise, i) => row(`2026-12-0${i + 1}`, 'Food', paise, `item${i + 1}`));
  const out = buildAnalytics({ months: MONTHS, rows });
  assert.deepEqual(out.topExpenses.map((e) => e.name), ['item4', 'item2', 'item5', 'item6', 'item3']);
  assert.equal(out.topExpenses.length, 5);
});

test('maths: trip rows keep their source and trip name; personal rows have no trip name', () => {
  const out = buildAnalytics({ months: MONTHS, rows: [row('2026-12-01', 'Travel', 900, 'Hotel', 'trip', 'Goa'), row('2026-12-02', 'Food', 100, 'Lunch')] });
  assert.deepEqual(out.topExpenses[0], { name: 'Hotel', paise: 900, category: 'Travel', date: '2026-12-01', source: 'trip', tripName: 'Goa' });
  assert.equal('tripName' in out.topExpenses[1], false);
});

test('maths: nothing at all is all zeros and nulls, without dividing by zero', () => {
  const out = buildAnalytics({ months: MONTHS, rows: [] });
  assert.deepEqual([out.totalPaise, out.count, out.averagePerMonthPaise, out.changePercent, out.biggestCategory], [0, 0, 0, null, null]);
  assert.deepEqual(out.byCategory, []);
  assert.deepEqual(out.topExpenses, []);
});

test('maths: PROPERTY - category totals and month totals both add up to the grand total', () => {
  let seed = 99;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const cats = ['Food', 'Travel', 'Bills', 'Shopping', 'Other'];
  for (let trial = 0; trial < 200; trial++) {
    const rows = Array.from({ length: Math.floor(rand() * 40) }, () => row(`2026-${String(10 + Math.floor(rand() * 3))}-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}`, cats[Math.floor(rand() * 5)], 1 + Math.floor(rand() * 100_000)));
    const out = buildAnalytics({ months: MONTHS, rows });
    assert.equal(out.byCategory.reduce((s, c) => s + c.paise, 0), out.totalPaise);
    assert.equal(out.byMonth.reduce((s, m) => s + m.paise, 0), out.totalPaise);
    assert.equal(out.byCategory.reduce((s, c) => s + c.count, 0), out.count);
  }
});

// =================================================================== the API
const TODAY = utcToday();
const THIS = monthOf(TODAY);
const first = (m) => monthRange(m).start;
const last = (m) => monthRange(m).end;

let db, app, asha, ravi, as;
beforeEach(async () => {
  db = createFakeDb();
  app = await createApiApp(db);
  [asha, ravi] = await Promise.all([db.addUser('Asha'), db.addUser('Ravi')]);
  as = (u) => agentFor(app, u);
});
const spend = (user, category, amountPaise, date, name = `${category} item`) => db.PersonalExpense.create({ userId: user._id, name, amountPaise, category, date });
const get = (user, qs = '') => as(user).get(`/api/analytics${qs}`);

test('every analytics route needs a sign-in', async () => {
  assert.equal((await request(app).get('/api/analytics')).status, 401);
});

test('defaults: six months ending with this month, personal spending only', async () => {
  await spend(asha, 'Food', 1_000, `${THIS}-01`);
  const res = await get(asha);
  assert.equal(res.status, 200);
  assert.equal(res.body.months, 6);
  assert.equal(res.body.includeTrips, false);
  assert.deepEqual(res.body.byMonth.map((m) => m.month), monthsEnding(THIS, 6));
  assert.equal(res.body.totalPaise, 1_000);
  assert.equal(res.body.from, first(shiftMonth(THIS, -5)));
});

test('the period length decides which expenses count', async () => {
  await spend(asha, 'Food', 1, `${THIS}-01`);
  await spend(asha, 'Food', 10, last(shiftMonth(THIS, -2)));
  await spend(asha, 'Food', 100, first(shiftMonth(THIS, -5)));
  await spend(asha, 'Food', 1_000, last(shiftMonth(THIS, -6)));
  await spend(asha, 'Food', 10_000, first(shiftMonth(THIS, -11)));
  const total = async (m) => (await get(asha, `?months=${m}`)).body.totalPaise;
  assert.equal(await total(1), 1);
  assert.equal(await total(3), 11);
  assert.equal(await total(6), 111);
  assert.equal(await total(12), 11_111);
});

test('comparison: the previous period is the same number of months just before', async () => {
  await spend(asha, 'Food', 6_000, `${THIS}-01`);
  await spend(asha, 'Food', 4_000, first(shiftMonth(THIS, -3))); // previous 3 months
  await spend(asha, 'Food', 99_999, first(shiftMonth(THIS, -9))); // older than both: not counted
  const res = (await get(asha, '?months=3')).body;
  assert.equal(res.totalPaise, 6_000);
  assert.equal(res.previousTotalPaise, 4_000);
  assert.equal(res.changePercent, 50);
});

test('expenses dated in the future (next month or later) never count', async () => {
  await spend(asha, 'Food', 500, `${THIS}-01`);
  await spend(asha, 'Food', 9_999, first(shiftMonth(THIS, 1)));
  assert.equal((await get(asha, '?months=12')).body.totalPaise, 500);
});

test('categories, top expenses and averages come through the API', async () => {
  await spend(asha, 'Food', 30_000, `${THIS}-01`, 'Dinner');
  await spend(asha, 'Travel', 70_000, `${THIS}-01`, 'Flight');
  const res = (await get(asha, '?months=1')).body;
  assert.deepEqual(res.byCategory.map((c) => [c.category, c.percent]), [['Travel', 70], ['Food', 30]]);
  assert.deepEqual(res.topExpenses.map((e) => e.name), ['Flight', 'Dinner']);
  assert.equal(res.averagePerMonthPaise, 100_000);
  assert.equal(res.biggestCategory, 'Travel');
});

test('privacy: other people\'s spending is never included', async () => {
  await spend(ravi, 'Food', 77_000, `${THIS}-01`);
  const res = (await get(asha, '?months=12')).body;
  assert.equal(res.totalPaise, 0);
  assert.equal(res.count, 0);
});

test('options are validated', async () => {
  for (const qs of ['?months=2', '?months=0', '?months=24', '?months=abc', '?months=6.5', '?includeTrips=yes', '?includeTrips=2']) {
    assert.equal((await get(asha, qs)).status, 400, qs);
  }
  for (const qs of ['?months=1', '?months=3', '?months=6', '?months=12', '?includeTrips=1', '?includeTrips=true', '?includeTrips=0', '?months=&includeTrips=']) {
    assert.equal((await get(asha, qs)).status, 200, qs);
  }
});

// ----- trip shares
async function trip(name, memberDefs) {
  const t = await db.Trip.create({ name, ownerId: memberDefs[0].userId ?? asha._id, inviteCode: Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, 'A'), members: memberDefs });
  return { t, ids: Object.fromEntries(t.members.map((m) => [m.name, String(m._id)])) };
}
const tripExpense = (t, ids, over) =>
  db.TripExpense.create({ tripId: t._id, name: 'Hotel', amountPaise: 120_000, category: 'Travel', date: `${THIS}-01`, payerMemberId: ids.Asha, splitMode: 'EQUAL', createdBy: asha._id, shares: [{ memberId: ids.Asha, paise: 40_000 }, { memberId: ids.Ravi, paise: 40_000 }, { memberId: ids.Kabir, paise: 40_000 }], ...over });

test('trip shares: off by default, and when on it adds YOUR SHARE (not the whole bill)', async () => {
  const { t, ids } = await trip('Goa', [{ name: 'Asha', userId: asha._id }, { name: 'Ravi', userId: ravi._id }, { name: 'Kabir' }]);
  await tripExpense(t, ids);
  await spend(asha, 'Food', 5_000, `${THIS}-01`);

  const without = (await get(asha, '?months=1')).body;
  assert.equal(without.totalPaise, 5_000);

  const withTrips = (await get(asha, '?months=1&includeTrips=1')).body;
  assert.equal(withTrips.totalPaise, 45_000, '5,000 personal + 40,000 her third of the hotel');
  assert.equal(withTrips.includeTrips, true);
  assert.deepEqual(withTrips.byCategory.map((c) => [c.category, c.paise]), [['Travel', 40_000], ['Food', 5_000]]);
  const hotel = withTrips.topExpenses[0];
  assert.deepEqual([hotel.name, hotel.paise, hotel.source, hotel.tripName], ['Hotel', 40_000, 'trip', 'Goa']);
});

test('trip shares: each person sees their own share of the same expense', async () => {
  const { t, ids } = await trip('Goa', [{ name: 'Asha', userId: asha._id }, { name: 'Ravi', userId: ravi._id }, { name: 'Kabir' }]);
  await tripExpense(t, ids, { shares: [{ memberId: ids.Asha, paise: 70_000 }, { memberId: ids.Ravi, paise: 20_000 }, { memberId: ids.Kabir, paise: 30_000 }] });
  assert.equal((await get(asha, '?months=1&includeTrips=1')).body.totalPaise, 70_000);
  assert.equal((await get(ravi, '?months=1&includeTrips=1')).body.totalPaise, 20_000);
});

test('trip shares: a trip you are not in, an expense you are not part of, and a zero share add nothing', async () => {
  const other = await trip('Not mine', [{ name: 'Ravi', userId: ravi._id }, { name: 'Asha' }, { name: 'Kabir' }]); // "Asha" here is a name, not her account
  await tripExpense(other.t, other.ids, { shares: [{ memberId: other.ids.Ravi, paise: 120_000 }] });
  const mine = await trip('Mine', [{ name: 'Asha', userId: asha._id }, { name: 'Ravi', userId: ravi._id }, { name: 'Kabir' }]);
  await tripExpense(mine.t, mine.ids, { shares: [{ memberId: mine.ids.Ravi, paise: 100_000 }, { memberId: mine.ids.Asha, paise: 0 }] });
  assert.equal((await get(asha, '?months=1&includeTrips=1')).body.totalPaise, 0);
});

test('trip shares: respect the chosen months and ignore payments between friends', async () => {
  const { t, ids } = await trip('Goa', [{ name: 'Asha', userId: asha._id }, { name: 'Ravi', userId: ravi._id }, { name: 'Kabir' }]);
  await tripExpense(t, ids, { date: first(shiftMonth(THIS, -4)) });
  await db.TripSettlement.create({ tripId: t._id, fromMemberId: ids.Asha, toMemberId: ids.Ravi, amountPaise: 99_999, createdBy: asha._id });
  assert.equal((await get(asha, '?months=3&includeTrips=1')).body.totalPaise, 0);
  assert.equal((await get(asha, '?months=6&includeTrips=1')).body.totalPaise, 40_000, 'settlements are not spending');
});

test('recurring expenses that are due are included without anyone adding them', async () => {
  const day = `${THIS}-01`;
  await db.RecurringExpense.create({ userId: asha._id, name: 'Rent', amountPaise: 80_000, category: 'Bills', frequency: 'MONTHLY', startDate: day, nextDate: day, anchorDay: 1, anchorMonth: Number(THIS.slice(5)), active: true });
  assert.equal((await get(asha, '?months=1')).body.totalPaise, 80_000);
});
