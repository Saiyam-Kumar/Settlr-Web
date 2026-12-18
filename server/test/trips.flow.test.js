/**
 * FILE: server/test/trips.flow.test.js
 *
 * WHAT:  One whole trip, start to finish, through the real HTTP API (in-memory database).
 *        It is the "Goa" example from the project plan:
 *          Asha (owner), Ravi and Meera (join with the invite code), Kabir (added by name, no account)
 *          1. Hotel   ₹12,000  Asha paid   equal between 4
 *          2. Dinner  ₹3,500   Ravi paid   40/20/20/20 percent
 *          3. Cab     ₹1,800   Meera paid  shares 1/1/2/2
 *          4. Snacks  ₹901     Kabir paid  exact amounts for 3 people
 *        and checks every number: balances, who pays whom, settling up, undo, editing, deleting.
 * HOW:   the tests run in order and share one trip (the tests build on each other, like a story).
 *        All money is in paise, so ₹12,000 = 1_200_000.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { agentFor, createFakeDb, createTestApp, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();

let db, app, asha, ravi, meera, newbie, as;
let tripId, code;
const id = {}; // member ids by name: id.Asha, id.Ravi, ...
const money = {}; // expense ids by short name

const trip = async (user = asha) => (await as(user).get(`/api/trips/${tripId}`)).body;
const balanceOf = (t, name) => t.balances.find((b) => b.name === name).paise;
const sum = (xs) => xs.reduce((s, x) => s + x, 0);
const body = (over) => ({ category: 'Travel', date: '2026-10-29', splitMode: 'EQUAL', ...over });

before(async () => {
  db = createFakeDb();
  app = await createTestApp(db);
  [asha, ravi, meera, newbie] = await Promise.all(['Asha', 'Ravi', 'Meera', 'Newbie'].map((n) => db.addUser(n)));
  as = (user) => agentFor(app, user);
});

test('1. Asha creates the trip and gets an invite code', async () => {
  const res = await as(asha).post('/api/trips').send({ name: 'Goa 2026' });
  assert.equal(res.status, 201);
  tripId = res.body.trip.id;
  const t = await trip();
  code = t.trip.inviteCode;
  assert.equal(t.trip.isOwner, true);
  assert.deepEqual(t.members.map((m) => m.name), ['Asha']);
  id.Asha = t.members[0].id;
});

test('2. Ravi and Meera join with the code, Kabir is added by name', async () => {
  assert.equal((await as(ravi).post('/api/trips/join').send({ code: `${code.slice(0, 4)}-${code.slice(4).toLowerCase()}` })).status, 200, 'dashes and lower case are fine');
  assert.equal((await as(meera).post('/api/trips/join').send({ code })).status, 200);
  assert.equal((await as(ravi).post(`/api/trips/${tripId}/members`).send({ name: 'Kabir' })).status, 201, 'any member can add a friend');

  const t = await trip();
  assert.deepEqual(t.members.map((m) => m.name), ['Asha', 'Ravi', 'Meera', 'Kabir']);
  for (const m of t.members) id[m.name] = m.id;
  assert.deepEqual(t.members.map((m) => m.linked), [true, true, true, false]);
  assert.equal((await trip(ravi)).trip.isOwner, false);
  assert.equal((await trip(ravi)).trip.me, id.Ravi, 'each person is told which member they are');
});

test('3. four expenses in four split modes', async () => {
  const everyone = (vals = []) => ['Asha', 'Ravi', 'Meera', 'Kabir'].map((n, i) => ({ memberId: id[n], value: vals[i] }));

  const hotel = await as(asha).post(`/api/trips/${tripId}/expenses`).send(body({ name: 'Hotel', amountPaise: 1_200_000, payerMemberId: id.Asha, inputs: everyone() }));
  const dinner = await as(ravi).post(`/api/trips/${tripId}/expenses`).send(body({ name: 'Dinner', category: 'Food', date: '2026-10-30', amountPaise: 350_000, payerMemberId: id.Ravi, splitMode: 'PERCENT', inputs: everyone([40, 20, 20, 20]) }));
  const cab = await as(meera).post(`/api/trips/${tripId}/expenses`).send(body({ name: 'Cab', date: '2026-10-31', amountPaise: 180_000, payerMemberId: id.Meera, splitMode: 'SHARES', inputs: everyone([1, 1, 2, 2]) }));
  const snacks = await as(ravi).post(`/api/trips/${tripId}/expenses`).send(body({ name: 'Snacks', category: 'Food', date: '2026-11-01', amountPaise: 90_100, payerMemberId: id.Kabir, splitMode: 'EXACT', inputs: [{ memberId: id.Asha, value: 40_100 }, { memberId: id.Ravi, value: 20_000 }, { memberId: id.Meera, value: 30_000 }] }));
  for (const r of [hotel, dinner, cab, snacks]) assert.equal(r.status, 201, JSON.stringify(r.body));

  const t = snacks.body;
  assert.deepEqual(t.expenses.map((e) => e.name), ['Snacks', 'Cab', 'Dinner', 'Hotel'], 'newest date first');
  for (const e of t.expenses) {
    money[e.name] = e.id;
    assert.equal(sum(e.shares.map((s) => s.paise)), e.amountPaise, `${e.name}: shares add up`);
  }
  assert.deepEqual(t.expenses.find((e) => e.name === 'Dinner').shares.map((s) => s.paise), [140_000, 70_000, 70_000, 70_000]);
  assert.deepEqual(t.expenses.find((e) => e.name === 'Cab').shares.map((s) => s.paise), [30_000, 30_000, 60_000, 60_000]);
  assert.deepEqual(t.expenses.find((e) => e.name === 'Dinner').inputs.map((i) => i.value), [40, 20, 20, 20], 'what was typed is kept for editing');
});

test('4. balances and the fewest payments are exactly right', async () => {
  const t = await trip();
  assert.equal(t.totalPaise, 1_820_100);
  assert.equal(balanceOf(t, 'Asha'), 689_900);
  assert.equal(balanceOf(t, 'Ravi'), -70_000);
  assert.equal(balanceOf(t, 'Meera'), -280_000);
  assert.equal(balanceOf(t, 'Kabir'), -339_900);
  assert.equal(sum(t.balances.map((b) => b.paise)), 0);
  assert.deepEqual(t.transfers.map((x) => [x.fromName, x.toName, x.paise]), [['Kabir', 'Asha', 339_900], ['Meera', 'Asha', 280_000], ['Ravi', 'Asha', 70_000]]);
});

test('5. everyone sees the same trip, with their own permissions', async () => {
  const forAsha = await trip(asha);
  const forMeera = await trip(meera);
  assert.deepEqual(forAsha.balances, forMeera.balances);
  const canEdit = (t) => Object.fromEntries(t.expenses.map((e) => [e.name, e.canEdit]));
  assert.deepEqual(canEdit(forAsha), { Hotel: true, Dinner: true, Cab: true, Snacks: true }, 'the owner can edit everything');
  assert.deepEqual(canEdit(forMeera), { Hotel: false, Dinner: false, Cab: true, Snacks: false }, 'Meera only her own');
});

test('6. the trip list shows each person their own position', async () => {
  const a = (await as(asha).get('/api/trips')).body;
  assert.deepEqual(a.totals, { tripCount: 1, totalSpentPaise: 1_820_100, youOwePaise: 0, youAreOwedPaise: 689_900 });
  assert.equal(a.trips[0].expenseCount, 4);
  assert.deepEqual(a.trips[0].myTransfers.map((x) => [x.mine, x.fromName, x.toName]), [['receive', 'Kabir', 'Asha'], ['receive', 'Meera', 'Asha'], ['receive', 'Ravi', 'Asha']]);
  const r = (await as(ravi).get('/api/trips')).body;
  assert.equal(r.totals.youOwePaise, 70_000);
  assert.equal(r.totals.youAreOwedPaise, 0);
  assert.deepEqual(r.trips[0].myTransfers.map((x) => [x.mine, x.paise]), [['pay', 70_000]]);
});

test('7. settling up: part payment, full payment, undo', async () => {
  // Meera pays Asha ₹1,000 of the ₹2,800
  let t = (await as(meera).post(`/api/trips/${tripId}/settlements`).send({ fromMemberId: id.Meera, toMemberId: id.Asha, amountPaise: 100_000 })).body;
  assert.equal(balanceOf(t, 'Meera'), -180_000);
  assert.equal(balanceOf(t, 'Asha'), 589_900);
  assert.equal(t.transfers.find((x) => x.fromName === 'Meera').paise, 180_000);
  const partial = t.settlements[0];
  assert.equal(partial.amountPaise, 100_000);

  // Meera made a mistake: undo restores the old numbers
  t = (await as(meera).delete(`/api/trips/${tripId}/settlements/${partial.id}`)).body;
  assert.equal(balanceOf(t, 'Meera'), -280_000);
  assert.equal(t.settlements.length, 0);

  // Ravi settles in full
  t = (await as(ravi).post(`/api/trips/${tripId}/settlements`).send({ fromMemberId: id.Ravi, toMemberId: id.Asha, amountPaise: 70_000 })).body;
  assert.equal(balanceOf(t, 'Ravi'), 0);
  assert.deepEqual(t.transfers.map((x) => x.fromName), ['Kabir', 'Meera']);
  assert.equal(sum(t.balances.map((b) => b.paise)), 0, 'balances still net to zero');
});

test('8. editing an expense recalculates everything; deleting too', async () => {
  // Owner changes the cab from shares to an equal split and renames it
  const cab = (await trip()).expenses.find((e) => e.name === 'Cab');
  const everyone = ['Asha', 'Ravi', 'Meera', 'Kabir'].map((n) => ({ memberId: id[n] }));
  let t = (await as(asha).put(`/api/trips/${tripId}/expenses/${cab.id}`).send(body({ name: 'Airport cab', date: '2026-10-31', amountPaise: 180_000, payerMemberId: id.Meera, inputs: everyone }))).body;
  const edited = t.expenses.find((e) => e.id === cab.id);
  assert.equal(edited.name, 'Airport cab');
  assert.deepEqual(edited.shares.map((s) => s.paise), [45_000, 45_000, 45_000, 45_000]);
  assert.equal(t.expenses.length, 4, 'edited in place, not duplicated');
  assert.equal(sum(t.balances.map((b) => b.paise)), 0);
  // Meera paid ₹1,800; her shares are hotel 3,000 + dinner 700 + cab 450 + snacks 300 = ₹4,450
  assert.equal(balanceOf(t, 'Meera'), 180_000 - 445_000);
  assert.equal(t.totalPaise, 1_820_100, 'same total: only the split changed');

  // Delete the snacks (Ravi created it)
  t = (await as(ravi).delete(`/api/trips/${tripId}/expenses/${money.Snacks}`)).body;
  assert.equal(t.expenses.length, 3);
  assert.equal(t.totalPaise, 1_730_000);
  assert.equal(sum(t.balances.map((b) => b.paise)), 0);
});

test('9. a recorded payment can exceed what is owed (balances just flip sign)', async () => {
  // Overpaying is allowed: people round up, or pay ahead
  const t = (await as(asha).post(`/api/trips/${tripId}/settlements`).send({ fromMemberId: id.Kabir, toMemberId: id.Ravi, amountPaise: 1_000_000 })).body;
  assert.ok(balanceOf(t, 'Kabir') > 0, 'Kabir now has credit');
  assert.equal(sum(t.balances.map((b) => b.paise)), 0);
  const undo = t.settlements.find((s) => s.amountPaise === 1_000_000);
  const back = (await as(asha).delete(`/api/trips/${tripId}/settlements/${undo.id}`)).body;
  assert.equal(back.settlements.some((s) => s.amountPaise === 1_000_000), false);
});

test('10. who can be removed: only people with no history, and never the owner', async () => {
  let t = await trip();
  assert.equal(t.members.find((m) => m.name === 'Kabir').canRemove, false, 'Kabir has expenses');
  assert.equal(t.members.find((m) => m.name === 'Asha').canRemove, false, 'the owner stays');
  assert.equal((await as(asha).delete(`/api/trips/${tripId}/members/${id.Kabir}`)).status, 409);

  t = (await as(asha).post(`/api/trips/${tripId}/members`).send({ name: 'Zoya' })).body;
  const zoya = t.members.find((m) => m.name === 'Zoya');
  assert.equal(zoya.canRemove, true);
  assert.equal((await trip(ravi)).members.find((m) => m.name === 'Zoya').canRemove, false, 'only the owner sees remove');
  t = (await as(asha).delete(`/api/trips/${tripId}/members/${zoya.id}`)).body;
  assert.equal(t.members.some((m) => m.name === 'Zoya'), false);
});

test('11. a new friend can CLAIM Kabir\'s name and keeps his history', async () => {
  const preview = (await as(newbie).post('/api/trips/preview').send({ code })).body;
  assert.deepEqual(preview.unclaimed.map((m) => m.name), ['Kabir']);
  const kabirBefore = balanceOf(await trip(), 'Kabir');

  const res = await as(newbie).post('/api/trips/join').send({ code, claimMemberId: id.Kabir });
  assert.equal(res.status, 200);
  const t = await trip(newbie);
  assert.equal(t.members.length, 4, 'no extra person was added');
  assert.equal(t.trip.me, id.Kabir);
  assert.equal(t.members.find((m) => m.name === 'Kabir').isYou, true);
  assert.equal(balanceOf(t, 'Kabir'), kabirBefore, 'balance unchanged by claiming');
  assert.equal((await as(newbie).get('/api/trips')).body.totals.youOwePaise, -kabirBefore);

  // Nobody else can claim him now
  assert.equal((await as(await db.addUser('Late')).post('/api/trips/join').send({ code, claimMemberId: id.Kabir })).status, 400);
});

test('12. a joiner who shares a name with someone gets a unique one', async () => {
  const second = await db.addUser('Ravi', 'ravi.second@example.com');
  await as(second).post('/api/trips/join').send({ code });
  const names = (await trip()).members.map((m) => m.name);
  assert.ok(names.includes('Ravi (2)'), names.join(', '));
});

test('13. the CSV report matches the screen', async () => {
  const res = await as(meera).get(`/api/trips/${tripId}/export.csv`);
  assert.equal(res.status, 200);
  assert.match(res.headers['content-disposition'], /settlr-Goa-2026-report\.csv/);
  for (const needle of ['Hotel', 'Dinner', 'Airport cab', 'Asha', 'Meera', 'WHO PAYS WHOM']) assert.ok(res.text.includes(needle), needle);
  assert.ok(!res.text.includes('Snacks'), 'deleted expenses are gone');
});

test('14. deleting the trip removes everything that belonged to it', async () => {
  const other = (await as(asha).post('/api/trips').send({ name: 'Keep me' })).body.trip.id;
  await as(asha).post(`/api/trips/${other}/expenses`).send(body({ name: 'Survivor', amountPaise: 1000, payerMemberId: (await as(asha).get(`/api/trips/${other}`)).body.members[0].id, inputs: [{ memberId: (await as(asha).get(`/api/trips/${other}`)).body.members[0].id }] }));

  assert.ok(db.TripExpense._count() > 1);
  assert.equal((await as(ravi).delete(`/api/trips/${tripId}`)).status, 403);
  assert.equal((await as(asha).delete(`/api/trips/${tripId}`)).status, 200);

  assert.equal((await as(asha).get(`/api/trips/${tripId}`)).status, 404);
  assert.equal((await as(ravi).get(`/api/trips/${tripId}`)).status, 404, 'members lose access too');
  assert.equal((await as(meera).post('/api/trips/join').send({ code })).status, 404, 'the old invite code is dead');
  assert.deepEqual(db.TripExpense._all().map((e) => e.name), ['Survivor'], 'only the other trip\'s expense is left');
  assert.equal(db.TripSettlement._count(), 0);
  assert.deepEqual((await as(asha).get('/api/trips')).body.trips.map((t) => t.name), ['Keep me']);
});
