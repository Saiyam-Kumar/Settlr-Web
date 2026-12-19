/**
 * FILE: server/test/recurring.test.js
 *
 * WHAT:  Checks the recurring-expense API: creating rules, validation, the start-date window,
 *        the 50-rule limit, editing, pausing, resuming (which skips missed days), end dates,
 *        deleting, and that nobody can touch anyone else's rules. Also that opening the expense
 *        list or the summary adds what is due, using the browser's date.
 * HOW:   dates are relative to today's real date so the tests are always valid.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { agentFor, createApiApp, createFakeDb, newId, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { addDays, monthOf, utcToday } = await import('../src/lib/calendar.js');
const { anchorsFor } = await import('../src/lib/recurrence.js');

const TODAY = utcToday();
let db, app, asha, ravi, as;
beforeEach(async () => {
  db = createFakeDb();
  app = await createApiApp(db);
  [asha, ravi] = await Promise.all([db.addUser('Asha'), db.addUser('Ravi')]);
  as = (u) => agentFor(app, u);
});

const body = (over = {}) => ({ name: 'Rent', amountPaise: 1_500_000, category: 'Bills', frequency: 'MONTHLY', startDate: addDays(TODAY, 10), ...over });
const create = (user, over) => as(user).post('/api/recurring').send(body(over));
const rule = (user, over = {}) => {
  const startDate = over.startDate ?? addDays(TODAY, 10);
  return db.RecurringExpense.create({ userId: user._id, name: 'Rent', amountPaise: 1_500_000, category: 'Bills', frequency: 'WEEKLY', startDate, nextDate: startDate, ...anchorsFor(startDate), active: true, ...over });
};

test('every recurring route needs a sign-in', async () => {
  const id = newId();
  for (const [method, path] of [['get', ''], ['post', ''], ['put', `/${id}`], ['delete', `/${id}`]]) {
    assert.equal((await request(app)[method](`/api/recurring${path}`)).status, 401, `${method} ${path}`);
  }
});

test('create: a rule that starts later adds nothing yet', async () => {
  const res = await create(asha);
  assert.equal(res.status, 201);
  assert.equal(res.body.createdNow, 0);
  assert.equal(res.body.items.length, 1);
  const r = res.body.items[0];
  assert.deepEqual([r.name, r.amountPaise, r.category, r.frequency, r.status, r.endDate], ['Rent', 1_500_000, 'Bills', 'MONTHLY', 'ACTIVE', null]);
  assert.equal(r.nextDate, r.startDate);
  assert.equal(db.PersonalExpense._count(), 0);
});

test('create: a start date of today (or earlier) adds the expenses straight away', async () => {
  const res = await create(asha, { frequency: 'WEEKLY', startDate: addDays(TODAY, -14), name: 'Tiffin' });
  assert.equal(res.status, 201);
  assert.equal(res.body.createdNow, 3, 'two weeks ago, one week ago, today');
  assert.deepEqual(db.PersonalExpense._all().map((e) => e.date).sort(), [addDays(TODAY, -14), addDays(TODAY, -7), TODAY]);
  assert.equal(res.body.items[0].nextDate, addDays(TODAY, 7));
});

test('create: the new expenses are flagged as coming from a rule', async () => {
  await create(asha, { startDate: TODAY });
  const stored = db.PersonalExpense._all()[0];
  assert.ok(stored.recurringId);
  assert.equal(stored.date, TODAY);
});

test('create: bad bodies get a message per field and save nothing', async () => {
  const bad = await as(asha).post('/api/recurring').send({ name: '', amountPaise: 10.5, category: 'Gym', frequency: 'DAILY', startDate: '2026-02-30', endDate: 'soon' });
  assert.equal(bad.status, 400);
  for (const f of ['name', 'amountPaise', 'category', 'frequency', 'startDate', 'endDate']) assert.ok(bad.body.fields[f], f);
  for (const amountPaise of [0, -1, '5', null, 10_000_000_001]) assert.equal((await create(asha, { amountPaise })).status, 400, String(amountPaise));
  assert.equal((await create(asha, { name: 'x'.repeat(101) })).status, 400);
  assert.equal(db.RecurringExpense._count(), 0);
});

test('create: the end date cannot be before the start date', async () => {
  const res = await create(asha, { startDate: addDays(TODAY, 5), endDate: addDays(TODAY, 4) });
  assert.equal(res.status, 400);
  assert.ok(res.body.fields.endDate);
  assert.equal((await create(asha, { startDate: addDays(TODAY, 5), endDate: addDays(TODAY, 5) })).status, 201, 'same day is allowed');
});

test('create: the start date must be within a year either way (a typo cannot flood your expenses)', async () => {
  const old = await create(asha, { startDate: addDays(TODAY, -400) });
  assert.equal(old.status, 400);
  assert.match(old.body.fields.startDate[0], /a year ago/);
  const far = await create(asha, { startDate: addDays(TODAY, 400) });
  assert.equal(far.status, 400);
  assert.match(far.body.fields.startDate[0], /a year ahead/);
  assert.equal((await create(asha, { startDate: addDays(TODAY, -365), frequency: 'YEARLY' })).status, 201);
  assert.ok(db.PersonalExpense._count() >= 1, 'the valid yearly rule added its expenses (a year back is 1 or 2, depending on the leap year)');
});

test('create: at most 50 rules per person', async () => {
  for (let i = 0; i < 50; i++) await rule(asha, { name: `Rule ${i}` });
  const res = await create(asha);
  assert.equal(res.status, 409);
  assert.match(res.body.message, /50/);
  assert.equal((await create(ravi)).status, 201, 'the limit is per person');
});

test('create: fields that are not part of the schema are ignored', async () => {
  const res = await as(asha).post('/api/recurring').send({ ...body(), userId: ravi._id, nextDate: '2000-01-01', active: false, anchorDay: 3 });
  assert.equal(res.status, 201);
  const stored = db.RecurringExpense._all()[0];
  assert.equal(String(stored.userId), String(asha._id));
  assert.equal(stored.nextDate, stored.startDate);
  assert.equal(stored.active, true);
  assert.equal(stored.anchorDay, Number(stored.startDate.slice(8)));
});

test('list: active rules first, then paused, then ended, soonest first', async () => {
  await rule(asha, { name: 'Paused', active: false, nextDate: addDays(TODAY, 1), startDate: addDays(TODAY, 1) });
  await rule(asha, { name: 'Later', startDate: addDays(TODAY, 20) });
  await rule(asha, { name: 'Soon', startDate: addDays(TODAY, 3) });
  await rule(asha, { name: 'Ended', active: false, startDate: addDays(TODAY, 100), endDate: addDays(TODAY, 100), nextDate: addDays(TODAY, 107) });
  const res = await as(asha).get('/api/recurring');
  assert.deepEqual(res.body.items.map((r) => [r.name, r.status]), [['Soon', 'ACTIVE'], ['Later', 'ACTIVE'], ['Paused', 'PAUSED'], ['Ended', 'ENDED']]);
});

test('edit: name, amount, category and end date change; frequency and start date cannot', async () => {
  const id = (await create(asha)).body.items[0].id;
  const end = addDays(TODAY, 200);
  const res = await as(asha).put(`/api/recurring/${id}`).send({ name: 'Flat rent', amountPaise: 1_600_000, category: 'Other', endDate: end, active: true, frequency: 'WEEKLY', startDate: '2020-01-01' });
  assert.equal(res.status, 200);
  const r = res.body.items[0];
  assert.deepEqual([r.name, r.amountPaise, r.category, r.endDate, r.frequency], ['Flat rent', 1_600_000, 'Other', end, 'MONTHLY']);
  assert.notEqual(r.startDate, '2020-01-01');
});

test('edit: new amounts apply to FUTURE expenses only, never to ones already added', async () => {
  const created = await create(asha, { frequency: 'WEEKLY', startDate: addDays(TODAY, -7) });
  assert.equal(created.body.createdNow, 2);
  await as(asha).put(`/api/recurring/${created.body.items[0].id}`).send({ name: 'Tiffin', amountPaise: 2_000_000, category: 'Bills', active: true });
  assert.ok(db.PersonalExpense._all().every((e) => e.amountPaise === 1_500_000 && e.name === 'Rent'));
});

test('edit: validation errors, an end date before the start, a bad id', async () => {
  const id = (await create(asha)).body.items[0].id;
  const put = (b, rid = id) => as(asha).put(`/api/recurring/${rid}`).send(b);
  const ok = { name: 'Rent', amountPaise: 1000, category: 'Bills', active: true };
  assert.equal((await put({ ...ok, name: '' })).status, 400);
  assert.equal((await put({ ...ok, active: 'yes' })).status, 400);
  assert.equal((await put({ ...ok, endDate: addDays(TODAY, 1) })).status, 400, 'before the start date');
  assert.equal((await put(ok, 'not-an-id')).status, 404);
  assert.equal((await put(ok, newId())).status, 404);
});

test('pause: a paused rule adds nothing, even as time passes', async () => {
  await rule(asha, { startDate: addDays(TODAY, -30), nextDate: addDays(TODAY, -30) });
  const id = db.RecurringExpense._all()[0]._id;
  const res = await as(asha).put(`/api/recurring/${id}`).send({ name: 'Rent', amountPaise: 1_500_000, category: 'Bills', active: false });
  assert.equal(res.body.items[0].status, 'PAUSED');
  const before = db.PersonalExpense._count();
  await as(asha).get('/api/recurring');
  await as(asha).get('/api/budgets');
  assert.equal(db.PersonalExpense._count(), before);
});

test('resume: missed days are SKIPPED, not added in one go', async () => {
  const startDate = addDays(TODAY, -90);
  const r = await rule(asha, { frequency: 'WEEKLY', startDate, nextDate: addDays(TODAY, -60), active: false });
  const res = await as(asha).put(`/api/recurring/${r._id}`).send({ name: 'Rent', amountPaise: 1_500_000, category: 'Bills', active: true });
  assert.equal(res.status, 200);
  const added = db.PersonalExpense._all();
  assert.ok(added.every((e) => e.date === TODAY), 'if anything was added it is only for today, never the 8 missed weeks');
  assert.ok(added.length <= 1);
  const item = res.body.items[0];
  assert.equal(item.status, 'ACTIVE');
  assert.ok(item.nextDate > TODAY && item.nextDate <= addDays(TODAY, 7), `next date ${item.nextDate} should be within the coming week`);
});

test('resume: a rule whose end date has passed cannot be resumed until the date is moved', async () => {
  const r = await rule(asha, { frequency: 'WEEKLY', startDate: addDays(TODAY, -60), endDate: addDays(TODAY, -40), nextDate: addDays(TODAY, -39), active: false });
  const put = (b) => as(asha).put(`/api/recurring/${r._id}`).send({ name: 'Rent', amountPaise: 1_500_000, category: 'Bills', ...b });
  const blocked = await put({ active: true, endDate: addDays(TODAY, -40) });
  assert.equal(blocked.status, 400);
  assert.ok(blocked.body.fields.endDate);
  const fixed = await put({ active: true, endDate: addDays(TODAY, 100) });
  assert.equal(fixed.status, 200);
  assert.equal(fixed.body.items[0].status, 'ACTIVE');
  const cleared = await put({ active: true, endDate: null });
  assert.equal(cleared.body.items[0].endDate, null);
});

test('edit: an end date before the next occurrence finishes the rule; on the occurrence day it still runs once', async () => {
  // a weekly rule that has just added today's expense, so its next date is a week away
  const created = await create(asha, { frequency: 'WEEKLY', startDate: TODAY });
  const item = created.body.items[0];
  assert.equal(item.nextDate, addDays(TODAY, 7));
  const put = (endDate) => as(asha).put(`/api/recurring/${item.id}`).send({ name: 'Rent', amountPaise: 1_500_000, category: 'Bills', active: true, endDate });

  const finished = await put(addDays(TODAY, 3));
  assert.equal(finished.status, 200);
  assert.equal(finished.body.items[0].status, 'ENDED', 'no occurrence is left before the end date');

  // extend it again and resume: the rule is alive
  const alive = await put(addDays(TODAY, 7));
  assert.equal(alive.status, 200);
  assert.equal(alive.body.items[0].status, 'ACTIVE', 'ending on the occurrence day itself still includes that day');
});

test('delete: the rule goes, the expenses it already added stay', async () => {
  const created = await create(asha, { frequency: 'WEEKLY', startDate: addDays(TODAY, -7) });
  const res = await as(asha).delete(`/api/recurring/${created.body.items[0].id}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.items, []);
  assert.equal(db.PersonalExpense._count(), 2);
  await as(asha).get('/api/recurring');
  assert.equal(db.PersonalExpense._count(), 2, 'nothing new is added after deleting');
  assert.equal((await as(asha).delete(`/api/recurring/${created.body.items[0].id}`)).status, 404);
});

test('privacy: you cannot see, change or delete someone else\'s rules', async () => {
  const mine = (await create(asha)).body.items[0].id;
  assert.deepEqual((await as(ravi).get('/api/recurring')).body.items, []);
  assert.equal((await as(ravi).put(`/api/recurring/${mine}`).send({ name: 'Hacked', amountPaise: 1, category: 'Bills', active: false })).status, 404);
  assert.equal((await as(ravi).delete(`/api/recurring/${mine}`)).status, 404);
  const still = (await as(asha).get('/api/recurring')).body.items[0];
  assert.deepEqual([still.name, still.status], ['Rent', 'ACTIVE']);
});

test('the browser\'s date (X-Today) decides what is due, within one day of the server', async () => {
  const r = await rule(asha, { frequency: 'WEEKLY', startDate: addDays(TODAY, 1), nextDate: addDays(TODAY, 1) });
  // the server thinks it is TODAY, so tomorrow's expense is not due...
  await as(asha).get('/api/recurring');
  assert.equal(db.PersonalExpense._count(), 0);
  // ...but for a user in India it is already tomorrow
  await as(asha).get('/api/recurring').set('X-Today', addDays(TODAY, 1));
  assert.equal(db.PersonalExpense._count(), 1);
  // a made-up date a month ahead is ignored: it would otherwise add a month of expenses
  await as(asha).get('/api/recurring').set('X-Today', addDays(TODAY, 30));
  assert.equal(db.PersonalExpense._count(), 1);
  assert.equal((await db.RecurringExpense.findById(r._id)).nextDate, addDays(TODAY, 8));
});

test('opening the summary or the expense list also catches up (checked with the monthly month)', async () => {
  const startDate = `${monthOf(TODAY)}-01`;
  await rule(asha, { frequency: 'MONTHLY', startDate, nextDate: startDate, name: 'Rent' });
  await as(asha).get('/api/budgets'); // any spending screen triggers the catch-up
  assert.deepEqual(db.PersonalExpense._all().map((e) => e.name), ['Rent']);
});
