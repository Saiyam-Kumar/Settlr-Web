/**
 * FILE: server/test/trips.http.test.js
 *
 * WHAT:  Sends real HTTP requests to the trips API (with the in-memory database) and checks the
 *        RULES: who may call what, what gets rejected, and what can never be tricked.
 *          - every route needs a valid login
 *          - strangers cannot even tell that a trip exists (404, not 403)
 *          - owner-only actions, "creator or owner" actions
 *          - bad bodies, bad ids, injection attempts, forged fields
 *          - the browser can never decide the shares, the creator or the invite code
 * HOW:   as(user) gives a client that is signed in as that user. Each test starts from a fresh
 *        database, so tests never affect each other.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { agentFor, createFakeDb, createTestApp, newId, setTestEnv, TEST_SECRET } from '../test-utils/fakeDb.js';

setTestEnv();

let db, app, asha, ravi, meera, stranger, as;
let tripId, ashaId, raviId; // ids of the trip and of two members

/** Trip "Goa" owned by Asha, Ravi has joined, Kabir was added by name. */
beforeEach(async () => {
  db = createFakeDb();
  app = await createTestApp(db);
  [asha, ravi, meera, stranger] = await Promise.all(['Asha', 'Ravi', 'Meera', 'Stranger'].map((n) => db.addUser(n)));
  as = (user) => agentFor(app, user);

  const created = await as(asha).post('/api/trips').send({ name: 'Goa' });
  tripId = created.body.trip.id;
  const code = (await as(asha).get(`/api/trips/${tripId}`)).body.trip.inviteCode;
  await as(ravi).post('/api/trips/join').send({ code });
  await as(asha).post(`/api/trips/${tripId}/members`).send({ name: 'Kabir' });
  const members = (await as(asha).get(`/api/trips/${tripId}`)).body.members;
  ashaId = members.find((m) => m.name === 'Asha').id;
  raviId = members.find((m) => m.name === 'Ravi').id;
});

const expenseBody = (over = {}) => ({
  name: 'Hotel', amountPaise: 100000, category: 'Travel', date: '2026-10-29',
  payerMemberId: ashaId, splitMode: 'EQUAL', inputs: [{ memberId: ashaId }, { memberId: raviId }], ...over,
});

// =================================================================== sign-in
test('every trips route refuses requests that are not signed in', async () => {
  const id = newId();
  const routes = [
    ['get', ''], ['post', ''], ['post', '/preview'], ['post', '/join'],
    ['get', `/${id}`], ['patch', `/${id}`], ['delete', `/${id}`], ['post', `/${id}/invite`],
    ['post', `/${id}/members`], ['delete', `/${id}/members/${id}`],
    ['post', `/${id}/expenses`], ['put', `/${id}/expenses/${id}`], ['delete', `/${id}/expenses/${id}`],
    ['post', `/${id}/settlements`], ['delete', `/${id}/settlements/${id}`], ['get', `/${id}/export.csv`],
  ];
  assert.equal(routes.length, 16);
  for (const [method, path] of routes) {
    const res = await request(app)[method](`/api/trips${path}`);
    assert.equal(res.status, 401, `${method.toUpperCase()} ${path || '/'} should be 401`);
  }
});

test('a forged or expired login token is refused', async () => {
  const forged = jwt.sign({ sub: asha._id }, 'not-the-real-secret-not-the-real-secret!');
  assert.equal((await request(app).get('/api/trips').set('Cookie', `token=${forged}`)).status, 401);
  const expired = jwt.sign({ sub: asha._id }, TEST_SECRET, { expiresIn: -10 });
  assert.equal((await request(app).get('/api/trips').set('Cookie', `token=${expired}`)).status, 401);
  assert.equal((await request(app).get('/api/trips').set('Cookie', 'token=garbage')).status, 401);
});

test('the real app (not just the test app) has /api/trips mounted behind login', async () => {
  const { createApp } = await import('../src/app.js');
  const real = createApp();
  assert.equal((await request(real).get('/api/trips')).status, 401);
  assert.equal((await request(real).post('/api/trips/join').send({ code: 'K7MPX2QA' })).status, 401);
});

// =================================================================== creating and listing
test('create: the creator becomes the owner AND the first member', async () => {
  const res = await as(meera).post('/api/trips').send({ name: '  Manali  ' });
  assert.equal(res.status, 201);
  assert.equal(res.body.trip.name, 'Manali');
  const full = (await as(meera).get(`/api/trips/${res.body.trip.id}`)).body;
  assert.equal(full.trip.isOwner, true);
  assert.equal(full.members.length, 1);
  assert.equal(full.members[0].name, 'Meera');
  assert.equal(full.members[0].isYou, true);
  assert.match(full.trip.inviteCode, /^[A-HJ-NP-Z2-9]{8}$/);
});

test('create: rejects empty and over-long names with field errors', async () => {
  for (const name of ['', '   ', 'x'.repeat(61)]) {
    const res = await as(asha).post('/api/trips').send({ name });
    assert.equal(res.status, 400, JSON.stringify(name));
    assert.ok(res.body.fields.name);
  }
  assert.equal((await as(asha).post('/api/trips').send({})).status, 400);
});

test('create: one person can own at most 50 trips', async () => {
  for (let i = 0; i < 49; i++) await as(meera).post('/api/trips').send({ name: `Trip ${i}` }); // 49 + none yet
  assert.equal((await as(meera).post('/api/trips').send({ name: 'Trip 49' })).status, 201); // the 50th
  const res = await as(meera).post('/api/trips').send({ name: 'One too many' });
  assert.equal(res.status, 409);
  assert.match(res.body.message, /50/);
});

test('list: shows only MY trips, with my balance', async () => {
  await as(stranger).post('/api/trips').send({ name: 'Secret trip' });
  const mine = (await as(asha).get('/api/trips')).body;
  assert.deepEqual(mine.trips.map((t) => t.name), ['Goa']);
  assert.equal(mine.trips[0].memberCount, 3);
  assert.equal(mine.totals.tripCount, 1);
  assert.deepEqual((await as(meera).get('/api/trips')).body.trips, [], 'someone who joined nothing sees nothing');
});

test('a user id that no longer exists cannot create a trip', async () => {
  const res = await request(app).post('/api/trips').set('Cookie', `token=${jwt.sign({ sub: newId() }, TEST_SECRET)}`).send({ name: 'Ghost' });
  assert.equal(res.status, 401);
});

// =================================================================== strangers see nothing
test('a non-member gets "not found" for every trip route, as if it did not exist', async () => {
  const eid = newId();
  // each route gets a body that is VALID for it, so only the "not a member" rule can say no
  const settle = { fromMemberId: raviId, toMemberId: ashaId, amountPaise: 1000 };
  const attempts = [
    ['get', '', null], ['patch', '', { name: 'Hijack' }], ['delete', '', null], ['post', '/invite', null],
    ['post', '/members', { name: 'Intruder' }], ['delete', `/members/${raviId}`, null],
    ['post', '/expenses', expenseBody()], ['put', `/expenses/${eid}`, expenseBody()], ['delete', `/expenses/${eid}`, null],
    ['post', '/settlements', settle], ['delete', `/settlements/${eid}`, null], ['get', '/export.csv', null],
  ];
  for (const [method, path, body] of attempts) {
    const req = as(stranger)[method](`/api/trips/${tripId}${path}`);
    const res = await (body ? req.send(body) : req);
    assert.equal(res.status, 404, `${method.toUpperCase()} ${path || '/'} leaked something (${res.status})`);
  }
  // ... and the trip is untouched
  assert.equal((await as(asha).get(`/api/trips/${tripId}`)).body.expenses.length, 0);
});

test('a trip id that is not an id is a clean 404, not a crash', async () => {
  for (const bad of ['not-an-id', '123', '%7B%24ne%3Anull%7D', 'z'.repeat(24)]) {
    assert.equal((await as(asha).get(`/api/trips/${bad}`)).status, 404, bad);
  }
});

// =================================================================== invite codes
test('preview: a valid code shows the trip name and the names nobody has claimed', async () => {
  const code = (await as(asha).get(`/api/trips/${tripId}`)).body.trip.inviteCode;
  const res = await as(meera).post('/api/trips/preview').send({ code: code.toLowerCase() });
  assert.equal(res.status, 200);
  assert.equal(res.body.name, 'Goa');
  assert.equal(res.body.memberCount, 3);
  assert.equal(res.body.alreadyMember, false);
  assert.deepEqual(res.body.unclaimed.map((m) => m.name), ['Kabir']);
  assert.equal((await as(asha).post('/api/trips/preview').send({ code })).body.alreadyMember, true);
});

test('preview and join: wrong, malformed and injected codes are rejected', async () => {
  assert.equal((await as(meera).post('/api/trips/preview').send({ code: 'AAAAAAAA' })).status, 404);
  assert.equal((await as(meera).post('/api/trips/join').send({ code: 'AAAAAAAA' })).status, 404);
  for (const code of ['', 'ABC', 'TOOLONGCODE', { $ne: null }, ['AAAAAAAA'], 12345678, null]) {
    assert.equal((await as(meera).post('/api/trips/preview').send({ code })).status, 400, JSON.stringify(code));
    assert.equal((await as(meera).post('/api/trips/join').send({ code })).status, 400, JSON.stringify(code));
  }
});

test('join: claiming an unclaimed name or a bad id', async () => {
  const code = (await as(asha).get(`/api/trips/${tripId}`)).body.trip.inviteCode;
  assert.equal((await as(meera).post('/api/trips/join').send({ code, claimMemberId: 'nope' })).status, 400);
  assert.equal((await as(meera).post('/api/trips/join').send({ code, claimMemberId: newId() })).status, 400, 'an id that is not in this trip');
  assert.equal((await as(meera).post('/api/trips/join').send({ code, claimMemberId: raviId })).status, 400, 'a member who already has an account');
});

test('join: joining twice is harmless', async () => {
  const code = (await as(asha).get(`/api/trips/${tripId}`)).body.trip.inviteCode;
  const res = await as(ravi).post('/api/trips/join').send({ code });
  assert.equal(res.status, 200);
  assert.equal(res.body.alreadyMember, true);
  assert.equal((await as(asha).get(`/api/trips/${tripId}`)).body.members.length, 3);
});

// =================================================================== owner-only actions
test('only the owner can rename, delete, renew the code or remove members', async () => {
  assert.equal((await as(ravi).patch(`/api/trips/${tripId}`).send({ name: 'Mine now' })).status, 403);
  assert.equal((await as(ravi).post(`/api/trips/${tripId}/invite`)).status, 403);
  const kabirId = (await as(asha).get(`/api/trips/${tripId}`)).body.members.find((m) => m.name === 'Kabir').id;
  assert.equal((await as(ravi).delete(`/api/trips/${tripId}/members/${kabirId}`)).status, 403);
  assert.equal((await as(ravi).delete(`/api/trips/${tripId}`)).status, 403);
  // still all there
  const t = (await as(asha).get(`/api/trips/${tripId}`)).body;
  assert.equal(t.trip.name, 'Goa');
  assert.equal(t.members.length, 3);
});

test('rename: the owner can, and the browser cannot change anything else', async () => {
  const before = (await as(asha).get(`/api/trips/${tripId}`)).body.trip;
  const res = await as(asha).patch(`/api/trips/${tripId}`).send({ name: 'Goa 2026', inviteCode: 'HACKED22', ownerId: ravi._id });
  assert.equal(res.status, 200);
  assert.equal(res.body.trip.name, 'Goa 2026');
  assert.equal(res.body.trip.inviteCode, before.inviteCode, 'invite code cannot be set from outside');
  assert.equal(res.body.trip.isOwner, true, 'ownership cannot be handed over by a request body');
  assert.equal((await as(asha).patch(`/api/trips/${tripId}`).send({ name: '' })).status, 400);
});

test('renewing the invite code kills the old one at once', async () => {
  const oldCode = (await as(asha).get(`/api/trips/${tripId}`)).body.trip.inviteCode;
  const renewed = await as(asha).post(`/api/trips/${tripId}/invite`);
  assert.equal(renewed.status, 200);
  assert.notEqual(renewed.body.trip.inviteCode, oldCode);
  assert.equal((await as(meera).post('/api/trips/join').send({ code: oldCode })).status, 404);
  assert.equal((await as(meera).post('/api/trips/join').send({ code: renewed.body.trip.inviteCode })).status, 200);
});

// =================================================================== members
test('members: names must be unique in a trip, ignoring upper/lower case', async () => {
  for (const name of ['kabir', 'KABIR', 'Asha', 'ravi']) {
    const res = await as(ravi).post(`/api/trips/${tripId}/members`).send({ name });
    assert.equal(res.status, 409, name);
    assert.ok(res.body.fields.name);
  }
  assert.equal((await as(ravi).post(`/api/trips/${tripId}/members`).send({ name: '  ' })).status, 400);
});

test('members: a trip holds at most 30 people', async () => {
  for (let i = 0; i < 27; i++) assert.equal((await as(asha).post(`/api/trips/${tripId}/members`).send({ name: `Friend ${i}` })).status, 201);
  const res = await as(asha).post(`/api/trips/${tripId}/members`).send({ name: 'One too many' });
  assert.equal(res.status, 409);
  assert.match(res.body.message, /full/);
});

test('members: removing the owner, a stranger id or a bad id fails cleanly', async () => {
  assert.equal((await as(asha).delete(`/api/trips/${tripId}/members/${ashaId}`)).status, 400);
  assert.equal((await as(asha).delete(`/api/trips/${tripId}/members/${newId()}`)).status, 404);
  assert.equal((await as(asha).delete(`/api/trips/${tripId}/members/not-an-id`)).status, 404);
});

// =================================================================== expenses: validation
test('expense: bad bodies are rejected with a message per field', async () => {
  const res = await as(ravi).post(`/api/trips/${tripId}/expenses`).send({ name: '', amountPaise: 12.5, category: 'Gambling', date: '2026-02-30', payerMemberId: 'x', splitMode: 'HALF', inputs: [] });
  assert.equal(res.status, 400);
  for (const f of ['name', 'amountPaise', 'category', 'date', 'payerMemberId', 'splitMode', 'inputs']) assert.ok(res.body.fields[f], `${f} should have an error`);
});

test('expense: the payer and everyone in the split must belong to THIS trip', async () => {
  const otherTrip = (await as(stranger).post('/api/trips').send({ name: 'Other' })).body.trip.id;
  const outsiderId = (await as(stranger).get(`/api/trips/${otherTrip}`)).body.members[0].id;

  const badPayer = await as(ravi).post(`/api/trips/${tripId}/expenses`).send(expenseBody({ payerMemberId: outsiderId }));
  assert.equal(badPayer.status, 400);
  assert.ok(badPayer.body.fields.payerMemberId);

  const badSplit = await as(ravi).post(`/api/trips/${tripId}/expenses`).send(expenseBody({ inputs: [{ memberId: ashaId }, { memberId: outsiderId }] }));
  assert.equal(badSplit.status, 400);
  assert.ok(badSplit.body.fields.inputs);
});

test('expense: splits that do not add up are refused with a friendly message', async () => {
  const exact = await as(ravi).post(`/api/trips/${tripId}/expenses`).send(expenseBody({ splitMode: 'EXACT', inputs: [{ memberId: ashaId, value: 40000 }, { memberId: raviId, value: 50000 }] }));
  assert.equal(exact.status, 400);
  assert.match(exact.body.message, /add up/);
  const percent = await as(ravi).post(`/api/trips/${tripId}/expenses`).send(expenseBody({ splitMode: 'PERCENT', inputs: [{ memberId: ashaId, value: 60 }, { memberId: raviId, value: 60 }] }));
  assert.equal(percent.status, 400);
  assert.match(percent.body.message, /100%/);
  const dupes = await as(ravi).post(`/api/trips/${tripId}/expenses`).send(expenseBody({ inputs: [{ memberId: ashaId }, { memberId: ashaId }] }));
  assert.equal(dupes.status, 400);
  assert.equal(db.TripExpense._count(), 0, 'nothing was saved by any of these');
});

test('expense: the browser can never decide the shares or who created it', async () => {
  const res = await as(ravi).post(`/api/trips/${tripId}/expenses`).send({
    ...expenseBody(), shares: [{ memberId: ashaId, paise: 99999 }, { memberId: raviId, paise: 1 }], createdBy: asha._id, tripId: newId(),
  });
  assert.equal(res.status, 201);
  const e = res.body.expenses[0];
  assert.deepEqual(e.shares.map((s) => s.paise), [50000, 50000], 'shares are recomputed on the server');
  const stored = db.TripExpense._all()[0];
  assert.equal(stored.createdBy, String(ravi._id), 'the creator is whoever is signed in');
  assert.equal(stored.tripId, tripId, 'the trip comes from the URL');
});

// =================================================================== expenses and payments: permissions
test('expense: only its creator or the owner can edit or delete it', async () => {
  const eid = (await as(ravi).post(`/api/trips/${tripId}/expenses`).send(expenseBody({ payerMemberId: raviId }))).body.expenses[0].id;
  const join = (await as(asha).get(`/api/trips/${tripId}`)).body.trip.inviteCode;
  await as(meera).post('/api/trips/join').send({ code: join });

  assert.equal((await as(meera).put(`/api/trips/${tripId}/expenses/${eid}`).send(expenseBody({ name: 'Edited by Meera' }))).status, 403);
  assert.equal((await as(meera).delete(`/api/trips/${tripId}/expenses/${eid}`)).status, 403);
  assert.equal((await as(ravi).put(`/api/trips/${tripId}/expenses/${eid}`).send(expenseBody({ name: 'Edited by Ravi' }))).status, 200);
  assert.equal((await as(asha).put(`/api/trips/${tripId}/expenses/${eid}`).send(expenseBody({ name: 'Edited by owner' }))).status, 200);
  assert.equal((await as(asha).delete(`/api/trips/${tripId}/expenses/${eid}`)).status, 200);
});

test('expense: an id from another trip, or a malformed id, is not found', async () => {
  const mine = (await as(asha).post(`/api/trips/${tripId}/expenses`).send(expenseBody())).body.expenses[0].id;
  const otherTrip = (await as(asha).post('/api/trips').send({ name: 'Other' })).body.trip.id;
  assert.equal((await as(asha).delete(`/api/trips/${otherTrip}/expenses/${mine}`)).status, 404, 'cannot reach it through another trip');
  assert.equal((await as(asha).put(`/api/trips/${otherTrip}/expenses/${mine}`).send(expenseBody())).status, 404);
  assert.equal((await as(asha).delete(`/api/trips/${tripId}/expenses/not-an-id`)).status, 404);
  assert.equal((await as(asha).put(`/api/trips/${tripId}/expenses/${newId()}`).send(expenseBody())).status, 404);
});

test('payment: both people must be members, and different, and the amount whole', async () => {
  const url = `/api/trips/${tripId}/settlements`;
  assert.equal((await as(ravi).post(url).send({ fromMemberId: raviId, toMemberId: raviId, amountPaise: 1000 })).status, 400);
  assert.equal((await as(ravi).post(url).send({ fromMemberId: raviId, toMemberId: newId(), amountPaise: 1000 })).status, 400);
  assert.equal((await as(ravi).post(url).send({ fromMemberId: raviId, toMemberId: ashaId, amountPaise: 10.5 })).status, 400);
  assert.equal((await as(ravi).post(url).send({ fromMemberId: raviId, toMemberId: ashaId, amountPaise: 0 })).status, 400);
  assert.equal(db.TripSettlement._count(), 0);
});

test('payment: only the person who recorded it, or the owner, can undo it', async () => {
  const code = (await as(asha).get(`/api/trips/${tripId}`)).body.trip.inviteCode;
  await as(meera).post('/api/trips/join').send({ code });
  const res = await as(ravi).post(`/api/trips/${tripId}/settlements`).send({ fromMemberId: raviId, toMemberId: ashaId, amountPaise: 1000 });
  assert.equal(res.status, 201);
  const sid = res.body.settlements[0].id;
  assert.equal((await as(meera).delete(`/api/trips/${tripId}/settlements/${sid}`)).status, 403);
  assert.equal((await as(meera).delete(`/api/trips/${tripId}/settlements/not-an-id`)).status, 404);
  assert.equal((await as(ravi).delete(`/api/trips/${tripId}/settlements/${sid}`)).status, 200);
});

// =================================================================== CSV
test('csv: downloads as an attachment with a safe file name', async () => {
  await as(asha).patch(`/api/trips/${tripId}`).send({ name: '../Goa "2026"/<x>' });
  await as(asha).post(`/api/trips/${tripId}/expenses`).send(expenseBody());
  const res = await as(ravi).get(`/api/trips/${tripId}/export.csv`);
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/csv/);
  assert.match(res.headers['content-disposition'], /^attachment; filename="settlr-[A-Za-z0-9-]+-report\.csv"$/);
  assert.ok(res.text.includes('Hotel'));
  assert.ok(res.text.includes('1000.00'));
});

// =================================================================== bad JSON and unknown URLs
test('broken JSON and unknown URLs get clean errors', async () => {
  const broken = await request(app).post('/api/trips').set('Cookie', `token=${jwt.sign({ sub: asha._id }, TEST_SECRET)}`).set('Content-Type', 'application/json').send('{"name": ');
  assert.equal(broken.status, 400);
  assert.equal(broken.body.message, 'Invalid JSON.');
  assert.equal((await as(asha).get('/api/trips/nothing/here/at/all')).status, 404);
});
