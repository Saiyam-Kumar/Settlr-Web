/**
 * FILE: server/test/investments.http.test.js
 *
 * WHAT:  Checks the holdings API end to end (with the in-memory database): adding holdings, valuing
 *        them, investing and withdrawing, the safety rules, SIP plans (catch-up, pause/resume, limits)
 *        and that nobody can see or touch anyone else's holdings.
 * HOW:   dates are relative to today's real date. Amounts are paise (100000 = ₹1,000).
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { agentFor, createApiApp, createFakeDb, newId, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { addDays, utcToday } = await import('../src/lib/calendar.js');
const { anchorsFor } = await import('../src/lib/recurrence.js');

const TODAY = utcToday();
let db, app, asha, ravi, as;
beforeEach(async () => {
  db = createFakeDb();
  app = await createApiApp(db);
  [asha, ravi] = await Promise.all([db.addUser('Asha'), db.addUser('Ravi')]);
  as = (u) => agentFor(app, u);
});

const newHolding = (over = {}) => ({ name: 'Index fund', type: 'MUTUAL_FUND', valuePaise: 600_000, investedPaise: 500_000, investedDate: addDays(TODAY, -365), ...over });
const create = (user, over) => as(user).post('/api/investments/holdings').send(newHolding(over));
const idOf = async (user, over) => (await create(user, over)).body.id;
const detail = async (user, id) => (await as(user).get(`/api/investments/holdings/${id}`)).body;
const tx = (user, id, over = {}) => as(user).post(`/api/investments/holdings/${id}/transactions`).send({ kind: 'BUY', amountPaise: 10_000, date: TODAY, ...over });
const sipBody = (over = {}) => ({ amountPaise: 500_000, frequency: 'MONTHLY', startDate: addDays(TODAY, 10), ...over });
const sip = (user, id, over) => as(user).post(`/api/investments/holdings/${id}/sips`).send(sipBody(over));

test('every investments route needs a sign-in', async () => {
  const id = newId();
  const routes = [['get', '/portfolio'], ['post', '/holdings'], ['put', `/holdings/${id}`], ['delete', `/holdings/${id}`], ['get', `/holdings/${id}`], ['post', `/holdings/${id}/value`],
    ['post', `/holdings/${id}/transactions`], ['delete', `/holdings/${id}/transactions/${id}`], ['post', `/holdings/${id}/sips`], ['put', `/sips/${id}`], ['delete', `/sips/${id}`]];
  for (const [method, path] of routes) assert.equal((await request(app)[method](`/api/investments${path}`)).status, 401, `${method} ${path}`);
});

test('an empty portfolio is all zeros', async () => {
  const res = await as(asha).get('/api/investments/portfolio');
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.holdings, res.body.allocation, res.body.totals.valuePaise, res.body.totals.gainPaise], [[], [], 0, null]);
});

// =================================================================== creating holdings
test('add a holding with what you invested: gain, gain % and the annual return are worked out', async () => {
  const res = await create(asha, { investedDate: addDays(TODAY, -365), investedPaise: 500_000, valuePaise: 550_000 });
  assert.equal(res.status, 201);
  assert.match(res.body.id, /^[a-f0-9]{24}$/);
  const h = res.body.holdings[0];
  assert.deepEqual([h.name, h.type, h.valuePaise, h.investedPaise, h.gainPaise, h.gainPercent, h.annualReturnPercent], ['Index fund', 'MUTUAL_FUND', 550_000, 500_000, 50_000, 10, 10]);
  assert.equal(h.valueDate, TODAY);
  assert.equal(res.body.totals.valuePaise, 550_000);
  assert.deepEqual(res.body.allocation.map((a) => [a.type, a.percent]), [['MUTUAL_FUND', 100]]);
});

test('add a holding with only a value: no invented gain, but it counts in the total', async () => {
  const res = await create(asha, { name: 'Savings account', type: 'CASH', valuePaise: 250_000, investedPaise: undefined, investedDate: undefined });
  const h = res.body.holdings[0];
  assert.deepEqual([h.valuePaise, h.investedPaise, h.gainPaise, h.gainPercent, h.annualReturnPercent], [250_000, 0, null, null, null]);
  assert.equal(res.body.totals.valuePaise, 250_000);
  assert.equal(res.body.totals.gainPaise, null);
});

test('the invested date defaults to today when only an amount is given', async () => {
  await create(asha, { investedDate: undefined });
  assert.equal(db.InvestmentTransaction._all()[0].date, TODAY);
});

test('validation on create', async () => {
  const bad = await as(asha).post('/api/investments/holdings').send({ name: '', type: 'LOTTERY', valuePaise: -5 });
  assert.equal(bad.status, 400);
  for (const f of ['name', 'type', 'valuePaise']) assert.ok(bad.body.fields[f], f);
  for (const valuePaise of [10.5, '100', null, 100_000_000_001]) assert.equal((await create(asha, { valuePaise })).status, 400, String(valuePaise));
  assert.equal((await create(asha, { investedPaise: 0 })).status, 400);
  assert.equal((await create(asha, { name: 'x'.repeat(81) })).status, 400);
  const future = await create(asha, { investedDate: addDays(TODAY, 3) });
  assert.equal(future.status, 400);
  assert.ok(future.body.fields.investedDate);
  const lonelyDate = await create(asha, { investedPaise: undefined });
  assert.equal(lonelyDate.status, 400);
  assert.ok(lonelyDate.body.fields.investedPaise);
  assert.equal(db.Holding._count(), 0, 'nothing was saved');
  assert.equal((await create(asha, { valuePaise: 0 })).status, 201, 'zero is fine (it can be topped up later)');
});

test('at most 100 holdings per person', async () => {
  for (let i = 0; i < 100; i++) await db.Holding.create({ userId: asha._id, name: `H${i}`, type: 'STOCK', valuePaise: 1, valueDate: TODAY });
  const res = await create(asha);
  assert.equal(res.status, 409);
  assert.match(res.body.message, /100/);
  assert.equal((await create(ravi)).status, 201);
});

test('unknown fields in the body are ignored', async () => {
  await as(asha).post('/api/investments/holdings').send({ ...newHolding(), userId: ravi._id, goalId: newId(), valueDate: '2000-01-01' });
  const h = db.Holding._all()[0];
  assert.equal(String(h.userId), String(asha._id));
  assert.equal(h.goalId, undefined);
  assert.equal(h.valueDate, TODAY);
});

// =================================================================== rename and delete
test('rename and re-type a holding', async () => {
  const id = await idOf(asha);
  const res = await as(asha).put(`/api/investments/holdings/${id}`).send({ name: 'Nifty 50 fund', type: 'MUTUAL_FUND', valuePaise: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.body.holdings[0].name, 'Nifty 50 fund');
  assert.equal(res.body.holdings[0].valuePaise, 600_000, 'the value cannot be changed through this call');
  assert.equal((await as(asha).put(`/api/investments/holdings/${id}`).send({ name: '', type: 'GOLD' })).status, 400);
});

test('deleting a holding also deletes its transactions and SIP plans, and nothing else', async () => {
  const keep = await idOf(asha, { name: 'Keep' });
  const drop = await idOf(asha, { name: 'Drop' });
  await sip(asha, drop, { startDate: addDays(TODAY, 5) });
  await sip(asha, keep, { startDate: addDays(TODAY, 5) });
  const res = await as(asha).delete(`/api/investments/holdings/${drop}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.holdings.map((h) => h.name), ['Keep']);
  assert.equal(db.InvestmentTransaction._count(), 1);
  assert.equal(db.SipPlan._count(), 1);
  assert.equal((await as(asha).get(`/api/investments/holdings/${drop}`)).status, 404);
});

// =================================================================== the value
test('update the value: it is worth what you say from today on', async () => {
  const id = await idOf(asha);
  const res = await as(asha).post(`/api/investments/holdings/${id}/value`).send({ valuePaise: 777_000 });
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.holding.valuePaise, res.body.holding.valueDate, res.body.holding.gainPaise], [777_000, TODAY, 277_000]);
  for (const valuePaise of [-1, 1.5, '5', null]) assert.equal((await as(asha).post(`/api/investments/holdings/${id}/value`).send({ valuePaise })).status, 400, String(valuePaise));
  assert.equal((await as(asha).post(`/api/investments/holdings/${id}/value`).send({ valuePaise: 0 })).body.holding.valuePaise, 0, 'worth nothing is allowed');
});

// =================================================================== transactions
test('investing more: a purchase dated AFTER the last valuation raises the value', async () => {
  const id = await idOf(asha);
  await db.Holding.findOneAndUpdate({ _id: id }, { $set: { valueDate: addDays(TODAY, -10) } }); // last valued 10 days ago
  const res = await tx(asha, id, { amountPaise: 25_000, date: addDays(TODAY, -2) });
  assert.equal(res.status, 201);
  assert.equal(res.body.holding.valuePaise, 625_000);
  assert.equal(res.body.holding.investedPaise, 525_000);
  assert.deepEqual(res.body.transactions.map((t) => [t.kind, t.amountPaise, t.sip]), [['BUY', 25_000, false], ['BUY', 500_000, false]]);
});

test('the same day: money moved AFTER you typed the value changes it; before you typed it, it is already inside', async () => {
  const id = await idOf(asha); // valued today
  assert.equal((await tx(asha, id, { amountPaise: 50_000, date: TODAY })).body.holding.valuePaise, 650_000, 'a top-up recorded after the value was set adds to it');
  assert.equal((await tx(asha, id, { kind: 'SELL', amountPaise: 20_000, date: TODAY })).body.holding.valuePaise, 630_000);
  // now type today's value from the broker app: it already includes both movements, so nothing is counted twice
  const typed = await as(asha).post(`/api/investments/holdings/${id}/value`).send({ valuePaise: 640_000 });
  assert.equal(typed.body.holding.valuePaise, 640_000);
  assert.equal((await detail(asha, id)).holding.valuePaise, 640_000);
});

test('withdrawing everything on the day you added the holding brings the value to zero', async () => {
  const id = await idOf(asha);
  assert.equal((await tx(asha, id, { kind: 'SELL', amountPaise: 600_000, date: TODAY })).body.holding.valuePaise, 0);
});

test('a purchase dated on or before the last valuation is assumed to be inside that value already', async () => {
  const id = await idOf(asha);
  const res = await tx(asha, id, { amountPaise: 25_000, date: addDays(TODAY, -30) });
  assert.equal(res.body.holding.valuePaise, 600_000, 'value unchanged');
  assert.equal(res.body.holding.investedPaise, 525_000, 'but it still counts as invested');
});

test('withdrawing lowers the value and counts as money taken out', async () => {
  const id = await idOf(asha);
  await db.Holding.findOneAndUpdate({ _id: id }, { $set: { valueDate: addDays(TODAY, -10) } });
  const res = await tx(asha, id, { kind: 'SELL', amountPaise: 100_000, date: addDays(TODAY, -1), note: 'Redeemed units' });
  assert.equal(res.status, 201);
  assert.deepEqual([res.body.holding.valuePaise, res.body.holding.withdrawnPaise, res.body.holding.gainPaise], [500_000, 100_000, 100_000]);
  assert.equal(res.body.transactions[0].note, 'Redeemed units');
});

test('you cannot withdraw more than the holding is worth, and the message says what to do', async () => {
  const id = await idOf(asha);
  const res = await tx(asha, id, { kind: 'SELL', amountPaise: 600_001 });
  assert.equal(res.status, 400);
  assert.match(res.body.fields.amountPaise[0], /worth right now/);
  assert.match(res.body.fields.amountPaise[0], /update its value first/);
  assert.equal((await tx(asha, id, { kind: 'SELL', amountPaise: 600_000 })).status, 201, 'exactly everything is fine');
  assert.equal((await detail(asha, id)).holding.valuePaise, 0);
  const after = await tx(asha, id, { kind: 'SELL', amountPaise: 1 });
  assert.equal(after.status, 400, 'and now there is nothing left to withdraw');
});

test('transaction validation: no future dates, no bad kinds, whole positive amounts', async () => {
  const id = await idOf(asha);
  const future = await tx(asha, id, { date: addDays(TODAY, 1) });
  assert.equal(future.status, 400);
  assert.ok(future.body.fields.date);
  for (const over of [{ kind: 'GIFT' }, { amountPaise: 0 }, { amountPaise: -5 }, { amountPaise: 1.5 }, { date: '2026-02-30' }, { note: 'x'.repeat(101) }]) {
    assert.equal((await tx(asha, id, over)).status, 400, JSON.stringify(over));
  }
});

test('delete a transaction; a wrong id or another holding\'s transaction is not found', async () => {
  const id = await idOf(asha);
  const other = await idOf(asha, { name: 'Other' });
  const first = (await detail(asha, id)).transactions[0].id;
  assert.equal((await as(asha).delete(`/api/investments/holdings/${other}/transactions/${first}`)).status, 404, 'belongs to a different holding');
  assert.equal((await as(asha).delete(`/api/investments/holdings/${id}/transactions/not-an-id`)).status, 404);
  const res = await as(asha).delete(`/api/investments/holdings/${id}/transactions/${first}`);
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.transactions, res.body.holding.investedPaise, res.body.holding.gainPaise], [[], 0, null]);
});

test('the detail view lists transactions newest first', async () => {
  const id = await idOf(asha);
  await tx(asha, id, { amountPaise: 1_000, date: addDays(TODAY, -5) });
  await tx(asha, id, { amountPaise: 2_000, date: addDays(TODAY, -1) });
  assert.deepEqual((await detail(asha, id)).transactions.map((t) => t.amountPaise), [2_000, 1_000, 500_000]);
});

// =================================================================== SIP plans
test('a SIP that starts later adds nothing yet', async () => {
  const id = await idOf(asha);
  const res = await sip(asha, id);
  assert.equal(res.status, 201);
  assert.equal(res.body.createdNow, 0);
  assert.deepEqual(res.body.sips.map((s) => [s.amountPaise, s.frequency, s.status]), [[500_000, 'MONTHLY', 'ACTIVE']]);
  assert.equal(db.InvestmentTransaction._count(), 1);
});

test('a SIP that started in the past adds those purchases right away, flagged as SIP', async () => {
  const id = await idOf(asha);
  const res = await sip(asha, id, { frequency: 'WEEKLY', startDate: addDays(TODAY, -14), amountPaise: 100_000 });
  assert.equal(res.body.createdNow, 3);
  const sipTxs = res.body.transactions.filter((t) => t.sip);
  assert.equal(sipTxs.length, 3);
  assert.deepEqual(sipTxs.map((t) => t.date).sort(), [addDays(TODAY, -14), addDays(TODAY, -7), TODAY]);
  assert.equal(res.body.holding.investedPaise, 500_000 + 300_000);
  assert.equal(res.body.sips[0].nextDate, addDays(TODAY, 7));
});

test('SIP purchases dated before the valuation are inside the value; one due after it raises the value', async () => {
  const id = await idOf(asha); // valued today
  const before = await sip(asha, id, { frequency: 'WEEKLY', startDate: addDays(TODAY, -7), amountPaise: 100_000 });
  // purchases: last week's (dated before the valuation: assumed inside it) and today's (created after the value
  // was typed: it adds)
  assert.equal(before.body.holding.valuePaise, 700_000);
  // pretend the value was last typed 30 days ago: now the purchases came after it
  await db.Holding.findOneAndUpdate({ _id: id }, { $set: { valueDate: addDays(TODAY, -30) } });
  assert.equal((await detail(asha, id)).holding.valuePaise, 800_000, 'two purchases of 100,000 after the valuation date');
});

test('opening the screens again never doubles SIP purchases', async () => {
  const id = await idOf(asha);
  await sip(asha, id, { frequency: 'WEEKLY', startDate: addDays(TODAY, -7), amountPaise: 100_000 });
  for (let i = 0; i < 3; i++) {
    await as(asha).get('/api/investments/portfolio');
    await as(asha).get('/api/networth');
    await as(asha).get('/api/goals');
  }
  assert.equal(db.InvestmentTransaction._all().filter((t) => t.sipId).length, 2);
});

test('three screens opening at the same instant still add each SIP purchase once', async () => {
  const id = await idOf(asha);
  await db.SipPlan.create({ userId: asha._id, holdingId: id, amountPaise: 100_000, frequency: 'WEEKLY', startDate: addDays(TODAY, -21), nextDate: addDays(TODAY, -21), ...anchorsFor(addDays(TODAY, -21)), active: true });
  await Promise.all([as(asha).get('/api/investments/portfolio'), as(asha).get('/api/networth'), as(asha).get('/api/goals'), as(asha).get('/api/investments/portfolio')]);
  const dates = db.InvestmentTransaction._all().filter((t) => t.sipId).map((t) => t.date).sort();
  assert.deepEqual(dates, [addDays(TODAY, -21), addDays(TODAY, -14), addDays(TODAY, -7), TODAY]);
});

test('SIP validation, the start-date window and the 20 plan limit', async () => {
  const id = await idOf(asha);
  const bad = await as(asha).post(`/api/investments/holdings/${id}/sips`).send({ amountPaise: 0, frequency: 'DAILY', startDate: 'soon' });
  assert.equal(bad.status, 400);
  for (const f of ['amountPaise', 'frequency', 'startDate']) assert.ok(bad.body.fields[f], f);
  assert.equal((await sip(asha, id, { startDate: addDays(TODAY, -400) })).status, 400);
  assert.equal((await sip(asha, id, { startDate: addDays(TODAY, 400) })).status, 400);
  assert.equal((await sip(asha, id, { startDate: addDays(TODAY, 5), endDate: addDays(TODAY, 4) })).status, 400);
  for (let i = 0; i < 20; i++) await db.SipPlan.create({ userId: asha._id, holdingId: id, amountPaise: 1, frequency: 'MONTHLY', startDate: addDays(TODAY, 30), nextDate: addDays(TODAY, 30), ...anchorsFor(addDays(TODAY, 30)), active: true });
  const full = await sip(asha, id);
  assert.equal(full.status, 409);
  assert.match(full.body.message, /20/);
});

test('pause, resume (skips missed days), change the amount, end date', async () => {
  const id = await idOf(asha);
  const created = await sip(asha, id, { frequency: 'WEEKLY', startDate: addDays(TODAY, 3) });
  const sipId = created.body.sips[0].id;
  const put = (over) => as(asha).put(`/api/investments/sips/${sipId}`).send({ amountPaise: 500_000, active: true, ...over });
  const paused = await put({ active: false });
  assert.equal(paused.body.sips[0].status, 'PAUSED');
  const changed = await put({ amountPaise: 750_000 });
  assert.deepEqual([changed.body.sips[0].amountPaise, changed.body.sips[0].status], [750_000, 'ACTIVE']);
  assert.equal((await put({ amountPaise: 0 })).status, 400);
  assert.equal((await put({ endDate: addDays(TODAY, 1) })).status, 400, 'before the start date');
  const ended = await put({ endDate: addDays(TODAY, 3) });
  assert.equal(ended.body.sips[0].endDate, addDays(TODAY, 3));
});

test('deleting a SIP keeps the purchases it already made', async () => {
  const id = await idOf(asha);
  const created = await sip(asha, id, { frequency: 'WEEKLY', startDate: addDays(TODAY, -7), amountPaise: 100_000 });
  const res = await as(asha).delete(`/api/investments/sips/${created.body.sips[0].id}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.sips, []);
  assert.equal(db.InvestmentTransaction._all().filter((t) => t.sipId).length, 2);
  assert.equal((await as(asha).delete(`/api/investments/sips/${created.body.sips[0].id}`)).status, 404);
});

// =================================================================== privacy
test('privacy: nobody can see or change anyone else\'s holdings, transactions or SIP plans', async () => {
  const id = await idOf(ravi, { name: 'Ravi private' });
  const ravisTx = (await detail(ravi, id)).transactions[0].id;
  const ravisSip = (await sip(ravi, id)).body.sips[0].id;

  assert.deepEqual((await as(asha).get('/api/investments/portfolio')).body.holdings, []);
  const attempts = [
    ['get', `/holdings/${id}`], ['put', `/holdings/${id}`], ['delete', `/holdings/${id}`], ['post', `/holdings/${id}/value`], ['post', `/holdings/${id}/transactions`],
    ['delete', `/holdings/${id}/transactions/${ravisTx}`], ['post', `/holdings/${id}/sips`], ['put', `/sips/${ravisSip}`], ['delete', `/sips/${ravisSip}`],
  ];
  for (const [method, path] of attempts) {
    const res = await as(asha)[method](`/api/investments${path}`).send({ name: 'x', type: 'GOLD', valuePaise: 1, kind: 'BUY', amountPaise: 1, date: TODAY, frequency: 'MONTHLY', startDate: addDays(TODAY, 5), active: true });
    assert.equal(res.status, 404, `${method} ${path} leaked (${res.status})`);
  }
  assert.equal((await detail(ravi, id)).holding.name, 'Ravi private', 'untouched');
});

test('bad ids are clean 404s', async () => {
  for (const path of ['/holdings/not-an-id', '/holdings/123', '/sips/zzz']) assert.equal((await as(asha).get(`/api/investments${path}`)).status, 404, path);
});

test('portfolio totals add up across several holdings', async () => {
  await create(asha, { name: 'A', type: 'STOCK', valuePaise: 300_000, investedPaise: 200_000, investedDate: addDays(TODAY, -400) });
  await create(asha, { name: 'B', type: 'GOLD', valuePaise: 100_000, investedPaise: 150_000, investedDate: addDays(TODAY, -400) });
  const { totals, allocation } = (await as(asha).get('/api/investments/portfolio')).body;
  assert.deepEqual([totals.valuePaise, totals.investedPaise, totals.gainPaise, totals.gainPercent], [400_000, 350_000, 50_000, 14.3]);
  assert.deepEqual(allocation.map((a) => [a.type, a.percent]), [['STOCK', 75], ['GOLD', 25]]);
});
