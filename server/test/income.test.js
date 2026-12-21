/**
 * FILE: server/test/income.test.js
 *
 * WHAT:  Checks the income API: adding, editing, deleting, the monthly picture (income vs spending,
 *        savings rate, six-month chart), validation, privacy, and that recurring rent counts as spending.
 * HOW:   dates are built from today's real date, so the tests stay valid whenever they run.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { agentFor, createApiApp, createFakeDb, newId, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { monthOf, monthsEnding, shiftMonth, utcToday } = await import('../src/lib/calendar.js');
const { monthRange } = await import('../src/lib/dates.js');

const TODAY = utcToday();
const THIS = monthOf(TODAY);
const LAST = shiftMonth(THIS, -1);
const first = (m) => monthRange(m).start;
const last = (m) => monthRange(m).end;

let db, app, asha, ravi, as;
beforeEach(async () => {
  db = createFakeDb();
  app = await createApiApp(db);
  [asha, ravi] = await Promise.all([db.addUser('Asha'), db.addUser('Ravi')]);
  as = (u) => agentFor(app, u);
});
const body = (over = {}) => ({ source: 'Acme Ltd salary', amountPaise: 8_500_000, category: 'Salary', date: `${THIS}-01`, ...over });
const add = (user, over) => as(user).post('/api/income').send(body(over));
const spend = (user, amountPaise, date) => db.PersonalExpense.create({ userId: user._id, name: 'x', amountPaise, category: 'Food', date });

test('every income route needs a sign-in', async () => {
  const id = newId();
  for (const [method, path] of [['get', ''], ['post', ''], ['put', `/${id}`], ['delete', `/${id}`]]) {
    assert.equal((await request(app)[method](`/api/income${path}`)).status, 401, `${method} ${path}`);
  }
});

test('starts empty: this month, zero everything, six months in the chart', async () => {
  const res = await as(asha).get('/api/income');
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.month, res.body.items, res.body.totalPaise, res.body.spentPaise, res.body.savedPaise, res.body.savingsRate], [THIS, [], 0, 0, 0, null]);
  assert.deepEqual(res.body.byMonth.map((m) => m.month), monthsEnding(THIS, 6));
});

test('add income: it appears, and the month shows saved = income - spent', async () => {
  await spend(asha, 2_000_000, `${THIS}-02`);
  const res = await add(asha);
  assert.equal(res.status, 201);
  assert.deepEqual(res.body.items.map((i) => [i.source, i.amountPaise, i.category, i.date]), [['Acme Ltd salary', 8_500_000, 'Salary', `${THIS}-01`]]);
  assert.deepEqual([res.body.totalPaise, res.body.spentPaise, res.body.savedPaise, res.body.savingsRate], [8_500_000, 2_000_000, 6_500_000, 76], '6.5M of 8.5M saved is 76.47%');
});

test('savings rate: negative when you spend more than you earn, null with no income', async () => {
  await add(asha, { amountPaise: 1_000_000 });
  await spend(asha, 1_500_000, `${THIS}-03`);
  const res = await as(asha).get('/api/income');
  assert.deepEqual([res.body.savedPaise, res.body.savingsRate], [-500_000, -50]);
  const none = await as(ravi).get('/api/income');
  assert.equal(none.body.savingsRate, null);
});

test('months: only that month counts, first and last day included, and the chart covers six months', async () => {
  await add(asha, { amountPaise: 100, date: first(LAST) });
  await add(asha, { amountPaise: 200, date: last(LAST) });
  await add(asha, { amountPaise: 400, date: first(THIS) });
  await add(asha, { amountPaise: 800, date: last(THIS) });
  await add(asha, { amountPaise: 1_600, date: first(shiftMonth(THIS, 1)) });
  const now = (await as(asha).get(`/api/income?month=${THIS}`)).body;
  assert.equal(now.totalPaise, 1_200);
  assert.equal(now.items.length, 2);
  const prev = (await as(asha).get(`/api/income?month=${LAST}`)).body;
  assert.equal(prev.totalPaise, 300);
  assert.deepEqual(prev.byMonth.map((m) => m.month), monthsEnding(LAST, 6));
  assert.equal(now.byMonth.at(-1).incomePaise, 1_200);
  assert.equal(now.byMonth.at(-2).incomePaise, 300);
});

test('items are newest first', async () => {
  await add(asha, { source: 'older', date: `${THIS}-01` });
  await add(asha, { source: 'newer', date: `${THIS}-02` });
  assert.deepEqual((await as(asha).get('/api/income')).body.items.map((i) => i.source), ['newer', 'older']);
});

test('edit and delete', async () => {
  const id = (await add(asha)).body.items[0].id;
  const edited = await as(asha).put(`/api/income/${id}`).send(body({ source: 'Bonus', amountPaise: 1_000_000, category: 'Business' }));
  assert.equal(edited.status, 200);
  assert.deepEqual(edited.body.items.map((i) => [i.source, i.amountPaise, i.category]), [['Bonus', 1_000_000, 'Business']]);
  const gone = await as(asha).delete(`/api/income/${id}`);
  assert.equal(gone.status, 200);
  assert.deepEqual(gone.body.items, []);
  assert.equal((await as(asha).delete(`/api/income/${id}`)).status, 404);
});

test('validation: every bad value is refused with a message per field', async () => {
  const bad = await as(asha).post('/api/income').send({ source: '', amountPaise: 10.5, category: 'Lottery', date: '2026-02-30' });
  assert.equal(bad.status, 400);
  for (const f of ['source', 'amountPaise', 'category', 'date']) assert.ok(bad.body.fields[f], f);
  for (const amountPaise of [0, -1, '100', null, 100_000_000_001]) assert.equal((await add(asha, { amountPaise })).status, 400, String(amountPaise));
  assert.equal((await add(asha, { source: 'x'.repeat(101) })).status, 400);
  assert.equal((await add(asha, { date: '1980-01-01' })).status, 400, 'too far back');
  assert.equal(db.Income._count(), 0);
});

test('unknown fields are ignored: nobody can write into someone else\'s account', async () => {
  await as(asha).post('/api/income').send({ ...body(), userId: ravi._id, id: 'x' });
  assert.deepEqual(db.Income._all().map((i) => String(i.userId)), [String(asha._id)]);
});

test('privacy: income is yours alone', async () => {
  const id = (await add(ravi)).body.items[0].id;
  assert.deepEqual((await as(asha).get('/api/income')).body.items, []);
  assert.equal((await as(asha).put(`/api/income/${id}`).send(body({ source: 'Hacked' }))).status, 404);
  assert.equal((await as(asha).delete(`/api/income/${id}`)).status, 404);
  assert.equal((await as(ravi).get('/api/income')).body.items[0].source, 'Acme Ltd salary');
});

test('bad ids and bad months are clean errors', async () => {
  assert.equal((await as(asha).delete('/api/income/not-an-id')).status, 404);
  assert.equal((await as(asha).put('/api/income/not-an-id').send(body())).status, 404);
  for (const month of ['2026-13', '26-01', 'December']) assert.equal((await as(asha).get(`/api/income?month=${month}`)).status, 400, month);
});

test('recurring rent that is due counts as spending without anyone adding it', async () => {
  const day = `${THIS}-01`;
  await db.RecurringExpense.create({ userId: asha._id, name: 'Rent', amountPaise: 1_500_000, category: 'Bills', frequency: 'MONTHLY', startDate: day, nextDate: day, anchorDay: 1, anchorMonth: Number(THIS.slice(5)), active: true });
  await add(asha);
  assert.equal((await as(asha).get('/api/income')).body.spentPaise, 1_500_000);
});
