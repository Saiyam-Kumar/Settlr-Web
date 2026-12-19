/**
 * FILE: server/test/budgets.test.js
 *
 * WHAT:  Checks monthly budgets:
 *          - the status maths: ok / warn at 80% / over, exact at every boundary
 *          - how a month's spending is added up per category and "Overall"
 *          - the HTTP API: sign-in, validation, set / replace / remove, months, privacy
 * HOW:   dates are built from today's real date (this month, last month), so the tests stay
 *        correct whenever they run. Amounts are paise: 100000 = ₹1,000.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { agentFor, createApiApp, createFakeDb, newId, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { budgetStatus, summarizeBudgets, WARN_PERCENT } = await import('../src/lib/budgets.js');
const { monthOf, shiftMonth, utcToday } = await import('../src/lib/calendar.js');
const { monthRange } = await import('../src/lib/dates.js');

// =================================================================== status maths
test('status: the boundaries are exact (79.99%, 80%, 100%, one paisa over)', () => {
  const limit = 100_000;
  assert.equal(WARN_PERCENT, 80);
  assert.equal(budgetStatus(0, limit), 'ok');
  assert.equal(budgetStatus(79_999, limit), 'ok');
  assert.equal(budgetStatus(80_000, limit), 'warn');
  assert.equal(budgetStatus(99_999, limit), 'warn');
  assert.equal(budgetStatus(100_000, limit), 'warn', 'exactly at the limit is a warning, not "over"');
  assert.equal(budgetStatus(100_001, limit), 'over');
  assert.equal(budgetStatus(500_000, limit), 'over');
});

test('status: works for tiny and awkward limits without rounding errors', () => {
  assert.equal(budgetStatus(79, 99), 'ok'); // 79.8% of 99 is under 80%... 79*100=7900 < 99*80=7920
  assert.equal(budgetStatus(80, 99), 'warn'); // 8000 >= 7920
  assert.equal(budgetStatus(1, 1), 'warn');
  assert.equal(budgetStatus(2, 1), 'over');
  assert.equal(budgetStatus(0, 1), 'ok');
});

const exp = (category, amountPaise) => ({ category, amountPaise });

test('summary: each category is measured against its own limit', () => {
  const out = summarizeBudgets({
    budgets: [{ id: 'b1', key: 'Food', limitPaise: 100_000 }, { id: 'b2', key: 'Travel', limitPaise: 50_000 }],
    expenses: [exp('Food', 30_000), exp('Food', 55_000), exp('Travel', 60_000), exp('Shopping', 9_000)],
  });
  assert.deepEqual(out.budgets.map((b) => [b.key, b.spentPaise, b.remainingPaise, b.percent, b.status]), [
    ['Food', 85_000, 15_000, 85, 'warn'],
    ['Travel', 60_000, -10_000, 120, 'over'],
  ]);
  assert.equal(out.totalSpentPaise, 154_000);
});

test('summary: "Overall" counts every category, and comes first', () => {
  const out = summarizeBudgets({
    budgets: [{ id: 'b1', key: 'Food', limitPaise: 100_000 }, { id: 'b2', key: 'Overall', limitPaise: 200_000 }],
    expenses: [exp('Food', 50_000), exp('Bills', 100_000), exp('Other', 10_000)],
  });
  assert.deepEqual(out.budgets.map((b) => b.key), ['Overall', 'Food']);
  assert.equal(out.budgets[0].spentPaise, 160_000);
  assert.equal(out.budgets[0].percent, 80);
  assert.equal(out.budgets[0].status, 'warn');
});

test('summary: spending in categories with no budget is listed, biggest first', () => {
  const out = summarizeBudgets({
    budgets: [{ id: 'b1', key: 'Food', limitPaise: 100_000 }],
    expenses: [exp('Food', 1), exp('Shopping', 5_000), exp('Bills', 9_000), exp('Shopping', 6_000)],
  });
  assert.deepEqual(out.unbudgeted, [{ category: 'Shopping', spentPaise: 11_000 }, { category: 'Bills', spentPaise: 9_000 }]);
});

test('summary: percent is rounded DOWN so "80%" always means at least 80%', () => {
  const out = summarizeBudgets({ budgets: [{ id: 'b', key: 'Food', limitPaise: 1000 }], expenses: [exp('Food', 799)] });
  assert.equal(out.budgets[0].percent, 79);
  assert.equal(out.budgets[0].status, 'ok');
  const at = summarizeBudgets({ budgets: [{ id: 'b', key: 'Food', limitPaise: 1000 }], expenses: [exp('Food', 800)] });
  assert.equal(at.budgets[0].percent, 80);
  assert.equal(at.budgets[0].status, 'warn');
});

test('summary: no budgets and no expenses is simply empty', () => {
  assert.deepEqual(summarizeBudgets({ budgets: [], expenses: [] }), { budgets: [], unbudgeted: [], totalSpentPaise: 0 });
});

// =================================================================== the API
const TODAY = utcToday();
const THIS = monthOf(TODAY);
const LAST = shiftMonth(THIS, -1);
const firstOf = (m) => monthRange(m).start;
const lastOf = (m) => monthRange(m).end;

let db, app, asha, ravi, as;
beforeEach(async () => {
  db = createFakeDb();
  app = await createApiApp(db);
  [asha, ravi] = await Promise.all([db.addUser('Asha'), db.addUser('Ravi')]);
  as = (u) => agentFor(app, u);
});
const spend = (user, category, amountPaise, date = `${THIS}-01`) => db.PersonalExpense.create({ userId: user._id, name: `${category} item`, amountPaise, category, date });

test('every budgets route needs a sign-in', async () => {
  for (const [method, path] of [['get', ''], ['put', '/Food'], ['delete', '/Food']]) {
    const res = await request(app)[method](`/api/budgets${path}`);
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});

test('starts empty: no budgets, this month, nothing spent', async () => {
  const res = await as(asha).get('/api/budgets');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { month: THIS, budgets: [], unbudgeted: [], totalSpentPaise: 0 });
});

test('set a limit, see it measured against this month\'s spending', async () => {
  await spend(asha, 'Food', 40_000);
  await spend(asha, 'Food', 45_000, lastOf(THIS) < TODAY ? lastOf(THIS) : `${THIS}-02`);
  const set = await as(asha).put('/api/budgets/Food').send({ limitPaise: 100_000 });
  assert.equal(set.status, 200);
  const food = set.body.budgets.find((b) => b.key === 'Food');
  assert.deepEqual([food.limitPaise, food.spentPaise, food.remainingPaise, food.percent, food.status], [100_000, 85_000, 15_000, 85, 'warn']);
  assert.equal(set.body.month, THIS);
});

test('setting a budget again replaces it (never two for one category)', async () => {
  await as(asha).put('/api/budgets/Food').send({ limitPaise: 100_000 });
  const second = await as(asha).put('/api/budgets/Food').send({ limitPaise: 250_000 });
  assert.equal(second.body.budgets.length, 1);
  assert.equal(second.body.budgets[0].limitPaise, 250_000);
  assert.equal(db.Budget._count(), 1);
});

test('"Overall" works like a category and counts everything', async () => {
  await spend(asha, 'Food', 30_000);
  await spend(asha, 'Bills', 70_000);
  const res = await as(asha).put('/api/budgets/Overall').send({ limitPaise: 120_000 });
  assert.equal(res.body.budgets[0].key, 'Overall');
  assert.equal(res.body.budgets[0].spentPaise, 100_000);
  assert.equal(res.body.budgets[0].status, 'warn');
});

test('remove a budget; removing one that is not there is a clean 404', async () => {
  await as(asha).put('/api/budgets/Food').send({ limitPaise: 100_000 });
  const res = await as(asha).delete('/api/budgets/Food');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.budgets, []);
  assert.equal((await as(asha).delete('/api/budgets/Food')).status, 404);
});

test('limits must be whole, positive and sensible', async () => {
  for (const limitPaise of [0, -5, 10.5, '1000', null, NaN, 10_000_000_001, undefined]) {
    const res = await as(asha).put('/api/budgets/Food').send({ limitPaise });
    assert.equal(res.status, 400, JSON.stringify(limitPaise));
    assert.ok(res.body.fields.limitPaise, 'has a field message');
  }
  assert.equal(db.Budget._count(), 0);
});

test('only Overall and the real categories can have a budget', async () => {
  for (const key of ['Gym', 'food', 'overall', 'Food%20', '__proto__', 'Overall2']) {
    assert.equal((await as(asha).put(`/api/budgets/${key}`).send({ limitPaise: 1000 })).status, 400, key);
    assert.equal((await as(asha).delete(`/api/budgets/${key}`)).status, 400, key);
  }
});

test('extra fields in the body are ignored (nobody can set another user\'s id)', async () => {
  const res = await as(asha).put('/api/budgets/Food').send({ limitPaise: 5000, userId: ravi._id, key: 'Travel', id: 'x' });
  assert.equal(res.status, 200);
  assert.deepEqual(db.Budget._all().map((b) => [String(b.userId), b.key, b.limitPaise]), [[String(asha._id), 'Food', 5000]]);
});

test('months: only that month\'s spending counts, first and last day included', async () => {
  await spend(asha, 'Food', 1_000, firstOf(LAST));
  await spend(asha, 'Food', 2_000, lastOf(LAST));
  await spend(asha, 'Food', 4_000, firstOf(THIS));
  await spend(asha, 'Food', 8_000, lastOf(THIS));
  await spend(asha, 'Food', 16_000, firstOf(shiftMonth(THIS, 1)));
  await as(asha).put('/api/budgets/Food').send({ limitPaise: 100_000 });

  const last = (await as(asha).get(`/api/budgets?month=${LAST}`)).body;
  assert.equal(last.month, LAST);
  assert.equal(last.budgets[0].spentPaise, 3_000);
  const now = (await as(asha).get(`/api/budgets?month=${THIS}`)).body;
  assert.equal(now.budgets[0].spentPaise, 12_000);
  assert.equal((await as(asha).get('/api/budgets')).body.month, THIS, 'default is this month');
});

test('a bad month is rejected', async () => {
  for (const month of ['2026-13', '2026-00', '26-01', 'December', '2026-1', '']) {
    const res = await as(asha).get(`/api/budgets?month=${encodeURIComponent(month)}`);
    if (month === '') assert.equal(res.status, 200, 'empty means default');
    else assert.equal(res.status, 400, month);
  }
});

test('privacy: your budgets and spending are yours alone', async () => {
  await spend(ravi, 'Food', 99_999);
  await as(ravi).put('/api/budgets/Food').send({ limitPaise: 5_000 });
  const mine = (await as(asha).get('/api/budgets')).body;
  assert.deepEqual(mine.budgets, []);
  assert.equal(mine.totalSpentPaise, 0);
  assert.equal((await as(asha).delete('/api/budgets/Food')).status, 404, 'cannot remove his budget');
  assert.equal((await as(ravi).get('/api/budgets')).body.budgets.length, 1, 'his is untouched');
});

test('unbudgeted spending is reported so nothing hides', async () => {
  await spend(asha, 'Shopping', 7_000);
  await spend(asha, 'Food', 3_000);
  await as(asha).put('/api/budgets/Food').send({ limitPaise: 10_000 });
  const res = (await as(asha).get('/api/budgets')).body;
  assert.deepEqual(res.unbudgeted, [{ category: 'Shopping', spentPaise: 7_000 }]);
});

test('recurring rent that is due counts toward the budget without anyone adding it', async () => {
  const day = `${THIS}-01`;
  await db.RecurringExpense.create({
    userId: asha._id, name: 'Rent', amountPaise: 90_000, category: 'Bills', frequency: 'MONTHLY',
    startDate: day, nextDate: day, anchorDay: 1, anchorMonth: Number(THIS.slice(5)), active: true,
  });
  await as(asha).put('/api/budgets/Bills').send({ limitPaise: 100_000 });
  const res = (await as(asha).get('/api/budgets')).body;
  assert.equal(res.budgets[0].spentPaise, 90_000);
  assert.equal(res.budgets[0].status, 'warn');
  assert.equal(db.PersonalExpense._count(), 1);
});

test('a stranger id in the URL cannot reach anything', async () => {
  assert.equal((await as(asha).get(`/api/budgets/${newId()}`)).status, 404);
});
