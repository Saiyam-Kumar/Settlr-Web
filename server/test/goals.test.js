/**
 * FILE: server/test/goals.test.js
 *
 * WHAT:  Checks savings goals: creating and editing, progress from linked holdings, moving a holding
 *        between goals, deleting (holdings are kept), validation, the 20 goal limit and privacy.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { agentFor, createApiApp, createFakeDb, newId, setTestEnv } from '../test-utils/fakeDb.js';

setTestEnv();
const { addDays, utcToday } = await import('../src/lib/calendar.js');

const TODAY = utcToday();
let db, app, asha, ravi, as;
beforeEach(async () => {
  db = createFakeDb();
  app = await createApiApp(db);
  [asha, ravi] = await Promise.all([db.addUser('Asha'), db.addUser('Ravi')]);
  as = (u) => agentFor(app, u);
});

const goalBody = (over = {}) => ({ name: 'Emergency fund', targetPaise: 1_000_000, ...over });
const addGoal = (user, over) => as(user).post('/api/goals').send(goalBody(over));
const holding = (user, name, valuePaise) => db.Holding.create({ userId: user._id, name, type: 'MUTUAL_FUND', valuePaise, valueDate: TODAY, valueSetAt: new Date() });
const link = (user, goalId, ids) => as(user).put(`/api/goals/${goalId}/holdings`).send({ holdingIds: ids.map(String) });

test('every goals route needs a sign-in', async () => {
  const id = newId();
  for (const [method, path] of [['get', ''], ['post', ''], ['put', `/${id}`], ['delete', `/${id}`], ['put', `/${id}/holdings`]]) {
    assert.equal((await request(app)[method](`/api/goals${path}`)).status, 401, `${method} ${path}`);
  }
});

test('starts empty', async () => {
  const res = await as(asha).get('/api/goals');
  assert.deepEqual([res.status, res.body.goals, res.body.holdings], [200, [], []]);
});

test('create a goal: zero progress until holdings are linked', async () => {
  const res = await addGoal(asha, { targetDate: addDays(TODAY, 200) });
  assert.equal(res.status, 201);
  const g = res.body.goals[0];
  assert.deepEqual([g.name, g.targetPaise, g.savedPaise, g.percent, g.status, g.remainingPaise], ['Emergency fund', 1_000_000, 0, 0, 'ACTIVE', 1_000_000]);
  assert.ok(g.monthlyNeededPaise > 0 && g.monthsLeft >= 6);
});

test('linking holdings: saved is the sum of their current values', async () => {
  const goal = (await addGoal(asha)).body.goals[0];
  const a = await holding(asha, 'Liquid fund', 300_000);
  const b = await holding(asha, 'Savings', 250_000);
  await holding(asha, 'Not linked', 999_999);
  const res = await link(asha, goal.id, [a._id, b._id]);
  assert.equal(res.status, 200);
  const g = res.body.goals[0];
  assert.deepEqual([g.savedPaise, g.percent, g.remainingPaise, g.holdings.map((h) => h.name).sort()], [550_000, 55, 450_000, ['Liquid fund', 'Savings']]);
  assert.equal(res.body.holdings.find((h) => h.name === 'Not linked').goalId, null);
});

test('a goal is achieved once saved reaches the target, even when overshooting', async () => {
  const goal = (await addGoal(asha, { targetPaise: 500_000 })).body.goals[0];
  const h = await holding(asha, 'Fund', 625_000);
  const g = (await link(asha, goal.id, [h._id])).body.goals[0];
  assert.deepEqual([g.status, g.percent, g.remainingPaise, g.monthlyNeededPaise], ['ACHIEVED', 125, 0, null]);
});

test('a goal whose date has passed and is not reached is overdue', async () => {
  const g = (await addGoal(asha, { targetDate: addDays(TODAY, -3) })).body.goals[0];
  assert.deepEqual([g.status, g.monthsLeft, g.monthlyNeededPaise], ['OVERDUE', null, null]);
});

test('re-linking replaces the list; an empty list unlinks everything', async () => {
  const goal = (await addGoal(asha)).body.goals[0];
  const a = await holding(asha, 'A', 100_000);
  const b = await holding(asha, 'B', 200_000);
  await link(asha, goal.id, [a._id, b._id]);
  assert.equal((await link(asha, goal.id, [b._id])).body.goals[0].savedPaise, 200_000);
  assert.equal((await link(asha, goal.id, [])).body.goals[0].savedPaise, 0);
});

test('a holding counts for ONE goal: linking it elsewhere moves it', async () => {
  const one = (await addGoal(asha, { name: 'One' })).body.goals[0];
  const two = (await addGoal(asha, { name: 'Two' })).body.goals.find((g) => g.name === 'Two');
  const h = await holding(asha, 'Shared fund', 400_000);
  await link(asha, one.id, [h._id]);
  const res = await link(asha, two.id, [h._id]);
  const byName = Object.fromEntries(res.body.goals.map((g) => [g.name, g.savedPaise]));
  assert.deepEqual(byName, { One: 0, Two: 400_000 });
});

test('linking holdings that are not yours, or not real, is refused and changes nothing', async () => {
  const goal = (await addGoal(asha)).body.goals[0];
  const mine = await holding(asha, 'Mine', 100_000);
  const his = await holding(ravi, 'His', 100_000);
  for (const ids of [[his._id], [newId()], [mine._id, his._id]]) {
    const res = await link(asha, goal.id, ids);
    assert.equal(res.status, 400, JSON.stringify(ids));
    assert.ok(res.body.fields.holdingIds);
  }
  assert.equal(db.Holding._all().filter((h) => h.goalId).length, 0, 'nothing was linked');
  assert.equal((await as(asha).put(`/api/goals/${goal.id}/holdings`).send({ holdingIds: ['not-an-id'] })).status, 400);
  assert.equal((await as(asha).put(`/api/goals/${goal.id}/holdings`).send({})).status, 400);
});

test('edit a goal', async () => {
  const goal = (await addGoal(asha)).body.goals[0];
  const res = await as(asha).put(`/api/goals/${goal.id}`).send(goalBody({ name: 'Rainy day', targetPaise: 2_000_000, targetDate: addDays(TODAY, 365) }));
  assert.equal(res.status, 200);
  const g = res.body.goals[0];
  assert.deepEqual([g.name, g.targetPaise, g.targetDate], ['Rainy day', 2_000_000, addDays(TODAY, 365)]);
  const cleared = await as(asha).put(`/api/goals/${goal.id}`).send(goalBody({ targetDate: null }));
  assert.equal(cleared.body.goals[0].targetDate, null);
});

test('deleting a goal keeps the holdings and just unlinks them', async () => {
  const goal = (await addGoal(asha)).body.goals[0];
  const h = await holding(asha, 'Fund', 123_000);
  await link(asha, goal.id, [h._id]);
  const res = await as(asha).delete(`/api/goals/${goal.id}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.goals, []);
  assert.deepEqual(res.body.holdings.map((x) => [x.name, x.goalId]), [['Fund', null]]);
  assert.equal(db.Holding._count(), 1);
});

test('validation', async () => {
  const bad = await as(asha).post('/api/goals').send({ name: '', targetPaise: 0, targetDate: 'tomorrow' });
  assert.equal(bad.status, 400);
  for (const f of ['name', 'targetPaise', 'targetDate']) assert.ok(bad.body.fields[f], f);
  for (const targetPaise of [-5, 10.5, '100', null, 100_000_000_001]) assert.equal((await addGoal(asha, { targetPaise })).status, 400, String(targetPaise));
  assert.equal((await addGoal(asha, { name: 'x'.repeat(81) })).status, 400);
  assert.equal(db.Goal._count(), 0);
});

test('at most 20 goals per person', async () => {
  for (let i = 0; i < 20; i++) await db.Goal.create({ userId: asha._id, name: `G${i}`, targetPaise: 1 });
  const res = await addGoal(asha);
  assert.equal(res.status, 409);
  assert.equal((await addGoal(ravi)).status, 201);
});

test('goals are listed by target date, those without a date last', async () => {
  await addGoal(asha, { name: 'No date' });
  await addGoal(asha, { name: 'Later', targetDate: addDays(TODAY, 400) });
  await addGoal(asha, { name: 'Soon', targetDate: addDays(TODAY, 30) });
  assert.deepEqual((await as(asha).get('/api/goals')).body.goals.map((g) => g.name), ['Soon', 'Later', 'No date']);
});

test('privacy: goals and the holdings list are yours alone', async () => {
  const his = (await addGoal(ravi, { name: 'Ravi goal' })).body.goals[0];
  await holding(ravi, 'Ravi fund', 5);
  const mine = (await as(asha).get('/api/goals')).body;
  assert.deepEqual([mine.goals, mine.holdings], [[], []]);
  assert.equal((await as(asha).put(`/api/goals/${his.id}`).send(goalBody())).status, 404);
  assert.equal((await as(asha).delete(`/api/goals/${his.id}`)).status, 404);
  assert.equal((await link(asha, his.id, [])).status, 404);
  assert.equal((await as(asha).delete('/api/goals/not-an-id')).status, 404);
});
