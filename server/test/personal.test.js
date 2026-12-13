/**
 * FILE: server/test/personal.test.js
 *
 * WHAT:  Automatic checks for the personal-expenses API that run WITHOUT MongoDB:
 *          - every route refuses requests that are not signed in (401)
 *          - bad bodies / filters / ids are rejected with clear errors (400 / 404)
 *          - the filter builder always scopes to the user and treats search text literally
 *          - the CSV neutralises spreadsheet formulas
 *          - the Mongoose model rejects fractional paise and unknown categories
 * HOW:   we sign a real login token with the test secret so requests get past requireAuth,
 *        then check what happens BEFORE the database would be touched.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import request from 'supertest';

const USER_ID = '65f1a2b3c4d5e6f708192a3b';
const SECRET = 'y'.repeat(40);
let app;
let cookie;

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://localhost:27017/settlr-test';
  process.env.JWT_SECRET = SECRET;
  const { createApp } = await import('../src/app.js');
  app = createApp();
  cookie = `token=${jwt.sign({ sub: USER_ID }, SECRET)}`;
});

const valid = { name: 'Lunch', amountPaise: 25000, category: 'Food', date: '2026-10-29' };

// ---------- security: every route needs a session ----------
test('all personal-expense routes require sign-in', async () => {
  for (const [method, path] of [['get', ''], ['get', '/summary'], ['get', '/export.csv'], ['post', ''], ['put', '/abc'], ['delete', '/abc']]) {
    const res = await request(app)[method](`/api/personal-expenses${path}`);
    assert.equal(res.status, 401, `${method.toUpperCase()} ${path || '/'} should be 401`);
  }
});

// ---------- validation (runs before the database) ----------
test('create rejects bad bodies with field errors', async () => {
  const res = await request(app)
    .post('/api/personal-expenses')
    .set('Cookie', cookie)
    .send({ name: '', amountPaise: 12.5, category: 'Gambling', date: '2026-02-30' });
  assert.equal(res.status, 400);
  for (const field of ['name', 'amountPaise', 'category', 'date']) assert.ok(res.body.fields[field], `${field} should have an error`);
});

test('create rejects negative, zero and huge amounts', async () => {
  for (const amountPaise of [-100, 0, 10_000_000_001]) {
    const res = await request(app).post('/api/personal-expenses').set('Cookie', cookie).send({ ...valid, amountPaise });
    assert.equal(res.status, 400, `amount ${amountPaise}`);
  }
});

test('amount must be a number, not a string', async () => {
  const res = await request(app).post('/api/personal-expenses').set('Cookie', cookie).send({ ...valid, amountPaise: '250' });
  assert.equal(res.status, 400);
});

test('list rejects invalid filters', async () => {
  for (const qs of ['month=2026-13', 'from=nope', 'category=Gambling', 'limit=9999', 'page=0']) {
    const res = await request(app).get(`/api/personal-expenses?${qs}`).set('Cookie', cookie);
    assert.equal(res.status, 400, qs);
  }
});

test('a malformed id is a clean 404, not a crash', async () => {
  const res = await request(app).put('/api/personal-expenses/not-an-id').set('Cookie', cookie).send(valid);
  assert.equal(res.status, 404);
  const del = await request(app).delete('/api/personal-expenses/not-an-id').set('Cookie', cookie);
  assert.equal(del.status, 404);
});

// ---------- pure logic ----------
test('buildFilter always scopes to the user', async () => {
  const { buildFilter } = await import('../src/lib/expenseQuery.js');
  const f = buildFilter(USER_ID, {});
  assert.equal(f.userId.toString(), USER_ID);
  assert.equal(f.date, undefined);
});

test('buildFilter: month, explicit range wins, category, search', async () => {
  const { buildFilter } = await import('../src/lib/expenseQuery.js');
  assert.deepEqual(buildFilter(USER_ID, { month: '2026-02' }).date, { $gte: '2026-02-01', $lte: '2026-02-28' });
  assert.deepEqual(buildFilter(USER_ID, { month: '2024-02' }).date, { $gte: '2024-02-01', $lte: '2024-02-29' }); // leap year
  assert.deepEqual(buildFilter(USER_ID, { month: '2026-02', from: '2026-03-05' }).date, { $gte: '2026-03-05' });
  assert.equal(buildFilter(USER_ID, { category: 'Food' }).category, 'Food');
  assert.equal(buildFilter(USER_ID, { category: 'all' }).category, undefined);
});

test('search text can never act as a regular expression', async () => {
  const { buildFilter } = await import('../src/lib/expenseQuery.js');
  const f = buildFilter(USER_ID, { q: '.*(a+)+$' });
  const re = new RegExp(f.name.$regex, 'i');
  assert.ok(re.test('cost .*(a+)+$ here'));
  assert.ok(!re.test('anything else'), 'metacharacters must be matched literally');
});

test('date helpers', async () => {
  const { isRealDate, lastMonths, currentMonth } = await import('../src/lib/dates.js');
  assert.ok(isRealDate('2024-02-29'));
  assert.ok(!isRealDate('2026-02-29'));
  assert.ok(!isRealDate('2026-13-01'));
  assert.ok(!isRealDate('26-1-1'));
  assert.deepEqual(lastMonths(3, new Date(2026, 0, 15)), ['2025-11', '2025-12', '2026-01']);
  assert.equal(currentMonth(new Date(2026, 9, 30)), '2026-10');
});

test('csv: header, amounts and escaping', async () => {
  const { personalExpensesCsv } = await import('../src/lib/csv.js');
  const csv = personalExpensesCsv([
    { date: '2026-10-29', name: 'Dinner, with "friends"', category: 'Food', amountPaise: 123456 },
    { date: '2026-10-28', name: 'Taxi', category: 'Travel', amountPaise: 5 },
  ]);
  assert.ok(csv.startsWith('\uFEFFDate,Name,Category,Amount (INR)\r\n'));
  assert.ok(csv.includes('"Dinner, with ""friends"""'));
  assert.ok(csv.includes('1234.56'));
  assert.ok(csv.includes('0.05'));
});

test('csv: spreadsheet formulas are neutralised', async () => {
  const { personalExpensesCsv } = await import('../src/lib/csv.js');
  const csv = personalExpensesCsv([{ date: '2026-10-29', name: '=HYPERLINK("http://evil")', category: 'Other', amountPaise: 100 }]);
  assert.ok(!/\r\n=HYPERLINK/.test(csv) && !csv.includes(',=HYPERLINK'));
  assert.ok(csv.includes(`'=HYPERLINK`));
});

// ---------- model (validates without a database connection) ----------
test('model rejects fractional paise and unknown categories', async () => {
  const { PersonalExpense } = await import('../src/models/PersonalExpense.js');
  const ok = new PersonalExpense({ ...valid, userId: USER_ID });
  assert.equal(ok.validateSync(), undefined);

  const bad = new PersonalExpense({ ...valid, userId: USER_ID, amountPaise: 10.5, category: 'Nope' });
  const errors = bad.validateSync().errors;
  assert.ok(errors.amountPaise && errors.category);
});

test('model JSON hides internals', async () => {
  const { PersonalExpense } = await import('../src/models/PersonalExpense.js');
  const json = new PersonalExpense({ ...valid, userId: USER_ID }).toJSON();
  assert.deepEqual(Object.keys(json).sort(), ['amountPaise', 'category', 'date', 'id', 'name']);
});
