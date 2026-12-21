/**
 * FILE: server/test/account.test.js
 *
 * WHAT:  Checks the Settings API:
 *          - reading your profile (and whether you use a password or Google)
 *          - changing your name (and that nothing else can be changed through it)
 *          - changing your password: current password required, Google-only accounts, real hashing
 *          - the data backup: what it contains, and that it contains ONLY your data
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { agentFor, createApiApp, createFakeDb, newId, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { addDays, utcToday } = await import('../src/lib/calendar.js');

const TODAY = utcToday();
let db, app, asha, ravi, googler, as;
beforeEach(async () => {
  db = createFakeDb();
  app = await createApiApp(db);
  asha = await db.addUser('Asha', 'asha@example.com', { passwordHash: await bcrypt.hash('old-password-1', 4) });
  ravi = await db.addUser('Ravi', 'ravi@example.com', { passwordHash: await bcrypt.hash('ravis-password', 4) });
  googler = await db.addUser('Gita', 'gita@example.com', { googleId: 'google-123' });
  as = (u) => agentFor(app, u);
});

test('every account route needs a sign-in', async () => {
  for (const [method, path] of [['get', ''], ['patch', '/profile'], ['post', '/password'], ['get', '/export']]) {
    assert.equal((await request(app)[method](`/api/account${path}`)).status, 401, `${method} ${path}`);
  }
});

// =================================================================== profile
test('profile: shows who you are and how you sign in, never the password hash', async () => {
  const res = await as(asha).get('/api/account');
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.user.name, res.body.user.email, res.body.hasPassword, res.body.hasGoogle], ['Asha', 'asha@example.com', true, false]);
  assert.ok(!JSON.stringify(res.body).includes('passwordHash'));
  assert.ok(!JSON.stringify(res.body).includes('$2'), 'no bcrypt hash anywhere');
  const g = (await as(googler).get('/api/account')).body;
  assert.deepEqual([g.hasPassword, g.hasGoogle], [false, true]);
});

test('profile: change your name (trimmed)', async () => {
  const res = await as(asha).patch('/api/account/profile').send({ name: '  Asha Verma  ' });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.name, 'Asha Verma');
  assert.equal((await as(asha).get('/api/account')).body.user.name, 'Asha Verma');
});

test('profile: empty, blank and over-long names are refused', async () => {
  for (const name of ['', '   ', 'x'.repeat(81), null, 42, undefined]) {
    const res = await as(asha).patch('/api/account/profile').send({ name });
    assert.equal(res.status, 400, JSON.stringify(name));
    assert.ok(res.body.fields.name);
  }
  assert.equal((await as(asha).get('/api/account')).body.user.name, 'Asha');
});

test('profile: nothing but the name can be changed (email, password, google id are ignored)', async () => {
  await as(asha).patch('/api/account/profile').send({ name: 'New', email: 'evil@example.com', passwordHash: 'x', googleId: 'g', _id: 'abc' });
  const stored = await db.User.findById(asha._id);
  assert.equal(stored.email, 'asha@example.com');
  assert.equal(stored.googleId, undefined);
  assert.ok(stored.passwordHash.startsWith('$2'));
  assert.equal(stored.name, 'New');
});

test('profile: you only ever change your own name', async () => {
  await as(asha).patch('/api/account/profile').send({ name: 'Changed' });
  assert.equal((await db.User.findById(ravi._id)).name, 'Ravi');
});

// =================================================================== password
const change = (user, body) => as(user).post('/api/account/password').send(body);

test('password: the right current password lets you set a new one, stored hashed', async () => {
  const res = await change(asha, { currentPassword: 'old-password-1', newPassword: 'brand-new-pass-2' });
  assert.equal(res.status, 200);
  const stored = await db.User.findById(asha._id);
  assert.notEqual(stored.passwordHash, 'brand-new-pass-2', 'never stored as typed');
  assert.equal(await bcrypt.compare('brand-new-pass-2', stored.passwordHash), true);
  assert.equal(await bcrypt.compare('old-password-1', stored.passwordHash), false, 'the old one stops working');
  assert.equal(stored.passwordHash.split('$')[2], '12', 'with the same strong setting as sign-up');
});

test('password: a wrong current password changes nothing and says which field is wrong', async () => {
  const before = (await db.User.findById(asha._id)).passwordHash;
  const res = await change(asha, { currentPassword: 'not-my-password', newPassword: 'brand-new-pass-2' });
  assert.equal(res.status, 400, 'a form error, not a 401 that would look like being signed out');
  assert.ok(res.body.fields.currentPassword);
  assert.equal((await db.User.findById(asha._id)).passwordHash, before);
});

test('password: the new password must be 8 to 128 characters and different from the old one', async () => {
  const short = await change(asha, { currentPassword: 'old-password-1', newPassword: 'short' });
  assert.equal(short.status, 400);
  assert.ok(short.body.fields.newPassword);
  assert.equal((await change(asha, { currentPassword: 'old-password-1', newPassword: 'x'.repeat(129) })).status, 400);
  const same = await change(asha, { currentPassword: 'old-password-1', newPassword: 'old-password-1' });
  assert.equal(same.status, 400);
  assert.ok(same.body.fields.newPassword);
  for (const body of [{}, { currentPassword: 'old-password-1' }, { newPassword: 'brand-new-pass-2' }, { currentPassword: 5, newPassword: 'brand-new-pass-2' }]) {
    assert.equal((await change(asha, body)).status, 400, JSON.stringify(body));
  }
});

test('password: Google-only accounts have no password to change', async () => {
  const res = await change(googler, { currentPassword: 'anything', newPassword: 'brand-new-pass-2' });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /Google/);
  assert.equal((await db.User.findById(googler._id)).passwordHash, undefined, 'no password was created');
});

test('password: you cannot change someone else\'s', async () => {
  const before = (await db.User.findById(ravi._id)).passwordHash;
  await change(asha, { currentPassword: 'ravis-password', newPassword: 'brand-new-pass-2' });
  assert.equal((await db.User.findById(ravi._id)).passwordHash, before);
});

// =================================================================== backup
async function seedAshaData() {
  await db.PersonalExpense.create({ userId: asha._id, name: 'Lunch', amountPaise: 25_000, category: 'Food', date: addDays(TODAY, -1) });
  await db.PersonalExpense.create({ userId: asha._id, name: 'Rent', amountPaise: 900_000, category: 'Bills', date: TODAY, recurringId: '0'.repeat(23) + '1' });
  await db.Budget.create({ userId: asha._id, key: 'Food', limitPaise: 500_000 });
  await db.RecurringExpense.create({ userId: asha._id, name: 'Rent', amountPaise: 900_000, category: 'Bills', frequency: 'MONTHLY', startDate: TODAY, nextDate: addDays(TODAY, 30), anchorDay: 1, anchorMonth: 1, active: true });
  const t = await db.Trip.create({ name: 'Goa', ownerId: asha._id, inviteCode: 'SECRETCD', members: [{ name: 'Asha', userId: asha._id }, { name: 'Ravi', userId: ravi._id }, { name: 'Kabir' }] });
  const id = Object.fromEntries(t.members.map((m) => [m.name, String(m._id)]));
  await db.TripExpense.create({ tripId: t._id, name: 'Hotel', amountPaise: 120_000, category: 'Travel', date: TODAY, payerMemberId: id.Asha, splitMode: 'EQUAL', createdBy: asha._id, shares: [{ memberId: id.Asha, paise: 40_000 }, { memberId: id.Ravi, paise: 40_000 }, { memberId: id.Kabir, paise: 40_000 }] });
  await db.TripSettlement.create({ tripId: t._id, fromMemberId: id.Ravi, toMemberId: id.Asha, amountPaise: 40_000, createdBy: ravi._id });
}

test('backup: downloads as a dated JSON file', async () => {
  const res = await as(asha).get('/api/account/export');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /application\/json/);
  assert.match(res.headers['content-disposition'], /^attachment; filename="settlr-backup-\d{4}-\d{2}-\d{2}\.json"$/);
  const data = JSON.parse(res.text);
  assert.equal(data.format, 'settlr-backup-v1');
  assert.match(data.note, /paise/);
  assert.deepEqual(data.profile, { name: 'Asha', email: 'asha@example.com' });
});

test('backup: contains your expenses, budgets, rules and trips in a readable form', async () => {
  await seedAshaData();
  const data = JSON.parse((await as(asha).get('/api/account/export')).text);
  assert.deepEqual(data.personalExpenses.map((e) => [e.name, e.amountPaise, e.recurring]), [['Rent', 900_000, true], ['Lunch', 25_000, false]], 'newest first');
  assert.deepEqual(data.budgets, [{ key: 'Food', limitPaise: 500_000 }]);
  assert.equal(data.recurringExpenses[0].name, 'Rent');
  const goa = data.trips[0];
  assert.deepEqual([goa.name, goa.youAre, goa.members], ['Goa', 'Asha', ['Asha', 'Ravi', 'Kabir']]);
  assert.deepEqual(goa.expenses[0], { date: TODAY, name: 'Hotel', amountPaise: 120_000, category: 'Travel', paidBy: 'Asha', splitMode: 'EQUAL', shares: [{ member: 'Asha', paise: 40_000 }, { member: 'Ravi', paise: 40_000 }, { member: 'Kabir', paise: 40_000 }] });
  assert.deepEqual([goa.payments[0].from, goa.payments[0].to, goa.payments[0].amountPaise], ['Ravi', 'Asha', 40_000]);
});

test('backup: never contains anyone else\'s data, emails, secrets or invite codes', async () => {
  await seedAshaData();
  await db.PersonalExpense.create({ userId: ravi._id, name: 'RAVI PRIVATE', amountPaise: 1, category: 'Food', date: TODAY });
  await db.Budget.create({ userId: ravi._id, key: 'Travel', limitPaise: 777 });
  const stranger = await db.Trip.create({ name: 'Stranger trip', ownerId: ravi._id, inviteCode: 'OTHERCOD', members: [{ name: 'Ravi', userId: ravi._id }] });
  await db.TripExpense.create({ tripId: stranger._id, name: 'Secret dinner', amountPaise: 5, category: 'Food', date: TODAY, payerMemberId: stranger.members[0]._id, splitMode: 'EQUAL', createdBy: ravi._id, shares: [{ memberId: stranger.members[0]._id, paise: 5 }] });

  const text = (await as(asha).get('/api/account/export')).text;
  for (const secret of ['RAVI PRIVATE', 'Stranger trip', 'Secret dinner', 'ravi@example.com', 'gita@example.com', 'SECRETCD', 'OTHERCOD', 'passwordHash', '$2a$', '$2b$', 'googleId', '777']) {
    assert.ok(!text.includes(secret), `the backup must not contain ${secret}`);
  }
  const data = JSON.parse(text);
  assert.equal(data.trips.length, 1);
  assert.equal(data.budgets.length, 1);
});

test('backup: includes income, investments with transactions and SIP plans, goals and liabilities', async () => {
  await db.Income.create({ userId: asha._id, source: 'Acme', amountPaise: 8_500_000, category: 'Salary', date: TODAY });
  const goal = await db.Goal.create({ userId: asha._id, name: 'Emergency fund', targetPaise: 1_000_000, targetDate: addDays(TODAY, 100) });
  const h = await db.Holding.create({ userId: asha._id, name: 'Index fund', type: 'MUTUAL_FUND', valuePaise: 600_000, valueDate: TODAY, valueSetAt: new Date(), goalId: goal._id });
  const sipId = newId();
  await db.InvestmentTransaction.create({ userId: asha._id, holdingId: h._id, kind: 'BUY', amountPaise: 500_000, date: addDays(TODAY, -90) });
  await db.InvestmentTransaction.create({ userId: asha._id, holdingId: h._id, kind: 'BUY', amountPaise: 50_000, date: addDays(TODAY, -30), sipId, note: 'SIP' });
  await db.SipPlan.create({ userId: asha._id, holdingId: h._id, amountPaise: 50_000, frequency: 'MONTHLY', startDate: addDays(TODAY, -60), nextDate: addDays(TODAY, 30), anchorDay: 1, anchorMonth: 1, active: true });
  await db.Liability.create({ userId: asha._id, name: 'Car loan', type: 'Car loan', outstandingPaise: 300_000 });

  const data = JSON.parse((await as(asha).get('/api/account/export')).text);
  assert.deepEqual(data.income, [{ date: TODAY, source: 'Acme', amountPaise: 8_500_000, category: 'Salary' }]);
  assert.deepEqual(data.goals, [{ name: 'Emergency fund', targetPaise: 1_000_000, targetDate: addDays(TODAY, 100) }]);
  assert.deepEqual(data.liabilities, [{ name: 'Car loan', type: 'Car loan', outstandingPaise: 300_000 }]);
  const inv = data.investments[0];
  assert.deepEqual([inv.name, inv.type, inv.valuePaise, inv.goal], ['Index fund', 'MUTUAL_FUND', 600_000, 'Emergency fund']);
  assert.deepEqual(inv.transactions.map((t) => [t.kind, t.amountPaise, t.fromSip]), [['BUY', 50_000, true], ['BUY', 500_000, false]], 'newest first');
  assert.equal(inv.sipPlans[0].frequency, 'MONTHLY');
});

test('backup: investments, income, goals and liabilities of other people never appear', async () => {
  await db.Income.create({ userId: ravi._id, source: 'RAVI SALARY', amountPaise: 1, category: 'Salary', date: TODAY });
  const rg = await db.Goal.create({ userId: ravi._id, name: 'RAVI GOAL', targetPaise: 1 });
  const rh = await db.Holding.create({ userId: ravi._id, name: 'RAVI FUND', type: 'STOCK', valuePaise: 1, valueDate: TODAY, valueSetAt: new Date(), goalId: rg._id });
  await db.InvestmentTransaction.create({ userId: ravi._id, holdingId: rh._id, kind: 'BUY', amountPaise: 1, date: TODAY, note: 'RAVI NOTE' });
  await db.Liability.create({ userId: ravi._id, name: 'RAVI LOAN', type: 'Other', outstandingPaise: 1 });
  const text = (await as(asha).get('/api/account/export')).text;
  for (const secret of ['RAVI SALARY', 'RAVI GOAL', 'RAVI FUND', 'RAVI NOTE', 'RAVI LOAN']) assert.ok(!text.includes(secret), secret);
});

test('backup: a brand-new account gets a valid, empty backup', async () => {
  const data = JSON.parse((await as(googler).get('/api/account/export')).text);
  assert.deepEqual([data.personalExpenses, data.budgets, data.recurringExpenses, data.trips, data.income, data.investments, data.goals, data.liabilities], [[], [], [], [], [], [], [], []]);
  assert.equal(data.profile.name, 'Gita');
});
