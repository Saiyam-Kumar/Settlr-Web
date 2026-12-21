/**
 * FILE: server/test/networth.test.js
 *
 * WHAT:  Checks net worth (what you own minus what you owe): the figures, the monthly snapshots that
 *        make the history line, liabilities (add / change / remove / limits) and privacy.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { agentFor, createApiApp, createFakeDb, newId, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { monthOf, shiftMonth, utcToday } = await import('../src/lib/calendar.js');

const TODAY = utcToday();
const THIS = monthOf(TODAY);
let db, app, asha, ravi, as;
beforeEach(async () => {
  db = createFakeDb();
  app = await createApiApp(db);
  [asha, ravi] = await Promise.all([db.addUser('Asha'), db.addUser('Ravi')]);
  as = (u) => agentFor(app, u);
});

// the value was typed a minute ago, so anything entered now (even dated today) came AFTER it
const holding = (user, name, type, valuePaise) => db.Holding.create({ userId: user._id, name, type, valuePaise, valueDate: TODAY, valueSetAt: new Date(Date.now() - 60_000) });
const liab = (over = {}) => ({ name: 'Home loan', type: 'Home loan', outstandingPaise: 4_000_000, ...over });
const addLiab = (user, over) => as(user).post('/api/networth/liabilities').send(liab(over));
const get = (user) => as(user).get('/api/networth');

test('every net worth route needs a sign-in', async () => {
  const id = newId();
  for (const [method, path] of [['get', ''], ['post', '/liabilities'], ['put', `/liabilities/${id}`], ['delete', `/liabilities/${id}`]]) {
    assert.equal((await request(app)[method](`/api/networth${path}`)).status, 401, `${method} ${path}`);
  }
});

test('starts at zero', async () => {
  const res = await get(asha);
  assert.deepEqual([res.status, res.body.assetsPaise, res.body.liabilitiesPaise, res.body.netWorthPaise, res.body.assets, res.body.liabilities], [200, 0, 0, 0, [], []]);
});

test('net worth = everything you own (including cash) minus everything you owe', async () => {
  await holding(asha, 'Index fund', 'MUTUAL_FUND', 600_000);
  await holding(asha, 'Gold', 'GOLD', 300_000);
  await holding(asha, 'Bank', 'CASH', 100_000);
  await addLiab(asha, { outstandingPaise: 250_000 });
  await addLiab(asha, { name: 'Card', type: 'Credit card', outstandingPaise: 50_000 });
  const res = (await get(asha)).body;
  assert.deepEqual([res.assetsPaise, res.liabilitiesPaise, res.netWorthPaise], [1_000_000, 300_000, 700_000]);
  assert.deepEqual(res.assets.map((a) => [a.type, a.valuePaise]), [['MUTUAL_FUND', 600_000], ['GOLD', 300_000], ['CASH', 100_000]]);
  assert.deepEqual(res.liabilities.map((l) => l.name), ['Home loan', 'Card'], 'biggest first');
});

test('net worth can be negative', async () => {
  await holding(asha, 'Bank', 'CASH', 10_000);
  const res = await addLiab(asha, { outstandingPaise: 5_000_000 });
  assert.equal(res.body.netWorthPaise, -4_990_000);
});

test('holdings valued after a SIP purchase keep net worth up to date', async () => {
  const h = await holding(asha, 'Fund', 'MUTUAL_FUND', 100_000);
  await db.InvestmentTransaction.create({ userId: asha._id, holdingId: h._id, kind: 'BUY', amountPaise: 25_000, date: TODAY });
  assert.equal((await get(asha)).body.assetsPaise, 125_000, 'bought after the value was typed');
});

test('each look saves this month\'s snapshot, one row per month, the latest figure wins', async () => {
  await holding(asha, 'Fund', 'MUTUAL_FUND', 500_000);
  await get(asha);
  await get(asha);
  assert.equal(db.NetWorthSnapshot._count(), 1);
  await addLiab(asha, { outstandingPaise: 100_000 });
  const snap = db.NetWorthSnapshot._all()[0];
  assert.deepEqual([snap.month, snap.assetsPaise, snap.liabilitiesPaise], [THIS, 500_000, 100_000]);
});

test('history lists the months in order with net worth worked out', async () => {
  const past = (m, assets, liabilities) => db.NetWorthSnapshot.create({ userId: asha._id, month: m, assetsPaise: assets, liabilitiesPaise: liabilities });
  await past(shiftMonth(THIS, -2), 800_000, 300_000);
  await past(shiftMonth(THIS, -4), 600_000, 350_000);
  await holding(asha, 'Fund', 'MUTUAL_FUND', 1_000_000);
  const h = (await get(asha)).body.history;
  assert.deepEqual(h.map((x) => x.month), [shiftMonth(THIS, -4), shiftMonth(THIS, -2), THIS]);
  assert.deepEqual(h.map((x) => x.netWorthPaise), [250_000, 500_000, 1_000_000]);
});

test('history keeps at most the latest 36 months', async () => {
  for (let i = 1; i <= 40; i++) await db.NetWorthSnapshot.create({ userId: asha._id, month: shiftMonth(THIS, -i), assetsPaise: 1, liabilitiesPaise: 0 });
  const h = (await get(asha)).body.history;
  assert.equal(h.length, 36);
  assert.equal(h.at(-1).month, THIS);
});

test('liabilities: add, change the amount, remove', async () => {
  const id = (await addLiab(asha)).body.liabilities[0].id;
  const changed = await as(asha).put(`/api/networth/liabilities/${id}`).send(liab({ outstandingPaise: 3_500_000 }));
  assert.equal(changed.status, 200);
  assert.deepEqual([changed.body.liabilities[0].outstandingPaise, changed.body.liabilitiesPaise], [3_500_000, 3_500_000]);
  const gone = await as(asha).delete(`/api/networth/liabilities/${id}`);
  assert.deepEqual([gone.status, gone.body.liabilities, gone.body.liabilitiesPaise], [200, [], 0]);
  assert.equal((await as(asha).delete(`/api/networth/liabilities/${id}`)).status, 404);
});

test('liability validation: zero outstanding is allowed, negatives and fractions are not', async () => {
  const bad = await as(asha).post('/api/networth/liabilities').send({ name: '', type: 'Mortgage', outstandingPaise: -1 });
  assert.equal(bad.status, 400);
  for (const f of ['name', 'type', 'outstandingPaise']) assert.ok(bad.body.fields[f], f);
  for (const outstandingPaise of [10.5, '100', null, 100_000_000_001]) assert.equal((await addLiab(asha, { outstandingPaise })).status, 400, String(outstandingPaise));
  assert.equal((await addLiab(asha, { outstandingPaise: 0 })).status, 201);
});

test('at most 20 liabilities per person', async () => {
  for (let i = 0; i < 20; i++) await db.Liability.create({ userId: asha._id, name: `L${i}`, type: 'Other', outstandingPaise: 1 });
  assert.equal((await addLiab(asha)).status, 409);
  assert.equal((await addLiab(ravi)).status, 201);
});

test('privacy: your figures, history and liabilities are yours alone', async () => {
  await holding(ravi, 'Ravi fund', 'STOCK', 9_000_000);
  const id = (await addLiab(ravi)).body.liabilities[0].id;
  const mine = (await get(asha)).body;
  assert.deepEqual([mine.netWorthPaise, mine.liabilities, mine.history.length], [0, [], 1]);
  assert.equal((await as(asha).put(`/api/networth/liabilities/${id}`).send(liab())).status, 404);
  assert.equal((await as(asha).delete(`/api/networth/liabilities/${id}`)).status, 404);
  assert.equal((await as(asha).delete('/api/networth/liabilities/not-an-id')).status, 404);
  assert.equal(db.NetWorthSnapshot._all().filter((s) => String(s.userId) === String(ravi._id)).length, 1);
});
