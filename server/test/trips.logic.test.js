/**
 * FILE: server/test/trips.logic.test.js
 *
 * WHAT:  Checks the PURE building blocks of the trips feature (no HTTP, no database):
 *          invite codes, request schemas, split maths, balances, "who pays whom", the CSV
 *          report and the Mongoose models' own rules.
 * HOW:   Besides hand-picked examples, some tests are PROPERTY tests: they generate hundreds of
 *        random trips (with a seeded random generator, so a failure is repeatable) and check
 *        rules that must ALWAYS be true, for example "all balances add up to exactly zero".
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeDb, setTestEnv, newId } from '../test-utils/fakeDb.js';

setTestEnv();
const { generateInviteCode, normalizeInviteCode } = await import('../src/lib/inviteCode.js');
const { createTripSchema, memberSchema, previewSchema, joinSchema, tripExpenseSchema, settlementSchema } = await import('../src/lib/tripSchemas.js');
const { buildExpenseShares } = await import('../src/lib/tripExpense.js');
const { computeSplit, SPLIT_MODES } = await import('../src/lib/split.js');
const { summarizeTrip } = await import('../src/lib/tripBalances.js');
const { suggestTransfers } = await import('../src/lib/settlement.js');
const { tripReportCsv } = await import('../src/lib/csv.js');
const { AppError } = await import('../src/lib/errors.js');

/** A small seeded random generator (mulberry32): same seed, same numbers, every run. */
function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (rand, min, max) => min + Math.floor(rand() * (max - min + 1));
const sum = (xs) => xs.reduce((s, x) => s + x, 0);

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const C = 'c'.repeat(24);
const D = 'd'.repeat(24);
const validExpense = { name: 'Hotel', amountPaise: 120000, category: 'Travel', date: '2026-10-29', payerMemberId: A, splitMode: 'EQUAL', inputs: [{ memberId: A }, { memberId: B }] };

// =================================================================== invite codes
test('invite codes: 8 characters from the safe alphabet (no 0, O, 1, I)', () => {
  for (let i = 0; i < 500; i++) {
    const code = generateInviteCode();
    assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
  }
});

test('invite codes: 2,000 fresh codes never collide', () => {
  assert.equal(new Set(Array.from({ length: 2000 }, () => generateInviteCode())).size, 2000);
});

test('invite codes: typed text is normalised (case, spaces, dashes)', () => {
  assert.equal(normalizeInviteCode(' k7mp-x2qa '), 'K7MPX2QA');
  assert.equal(normalizeInviteCode('k7 mp x2 qa'), 'K7MPX2QA');
  assert.equal(normalizeInviteCode(null), '');
  assert.equal(normalizeInviteCode(undefined), '');
});

// =================================================================== request schemas
test('schemas: trip and member names are trimmed and limited to 60 characters', () => {
  assert.equal(createTripSchema.parse({ name: '  Goa 2026  ' }).name, 'Goa 2026');
  assert.equal(memberSchema.parse({ name: ' Kabir ' }).name, 'Kabir');
  for (const bad of ['', '   ', 'x'.repeat(61)]) {
    assert.equal(createTripSchema.safeParse({ name: bad }).success, false, JSON.stringify(bad));
    assert.equal(memberSchema.safeParse({ name: bad }).success, false);
  }
  assert.equal(createTripSchema.safeParse({}).success, false);
});

test('schemas: invite code input is cleaned, then must be exactly 8 characters', () => {
  assert.equal(previewSchema.parse({ code: 'k7mp-x2qa' }).code, 'K7MPX2QA');
  assert.equal(previewSchema.safeParse({ code: 'ABC' }).success, false);
  assert.equal(previewSchema.safeParse({ code: 'ABCDEFGHIJ' }).success, false);
  assert.equal(previewSchema.safeParse({ code: { $ne: null } }).success, false, 'objects (NoSQL injection) are refused');
  assert.equal(previewSchema.safeParse({ code: 12345678 }).success, false, 'numbers are refused');
});

test('schemas: join accepts an optional member id to claim, and only a real-looking id', () => {
  assert.equal(joinSchema.safeParse({ code: 'K7MPX2QA' }).success, true);
  assert.equal(joinSchema.safeParse({ code: 'K7MPX2QA', claimMemberId: A }).success, true);
  assert.equal(joinSchema.safeParse({ code: 'K7MPX2QA', claimMemberId: 'nope' }).success, false);
  assert.equal(joinSchema.safeParse({ code: 'K7MPX2QA', claimMemberId: { $gt: '' } }).success, false);
});

test('schemas: a valid trip expense passes and unknown fields are stripped', () => {
  const parsed = tripExpenseSchema.parse({ ...validExpense, shares: [{ memberId: A, paise: 1 }], createdBy: 'me', _id: 'x' });
  assert.deepEqual(Object.keys(parsed).sort(), ['amountPaise', 'category', 'date', 'inputs', 'name', 'payerMemberId', 'splitMode']);
});

test('schemas: trip expense rejects every kind of bad value', () => {
  const bad = {
    name: ['', '   ', 'x'.repeat(101)],
    amountPaise: [0, -5, 10.5, '1000', null, 10_000_000_001, NaN],
    category: ['Gambling', '', undefined],
    date: ['2026-02-30', '29-10-2026', '', undefined],
    payerMemberId: ['abc', '', undefined, 123],
    splitMode: ['HALF', 'equal', '', undefined],
    inputs: [[], undefined, 'A', [{ memberId: 'bad' }], [{ memberId: A, value: 'ten' }]],
  };
  for (const [field, values] of Object.entries(bad)) {
    for (const value of values) {
      const result = tripExpenseSchema.safeParse({ ...validExpense, [field]: value });
      assert.equal(result.success, false, `${field} = ${JSON.stringify(value)} should be rejected`);
    }
  }
});

test('schemas: trip expense accepts all four split modes', () => {
  for (const splitMode of SPLIT_MODES) assert.equal(tripExpenseSchema.safeParse({ ...validExpense, splitMode }).success, true, splitMode);
});

test('schemas: a settlement needs two different people and a whole, positive amount', () => {
  assert.equal(settlementSchema.safeParse({ fromMemberId: A, toMemberId: B, amountPaise: 5000 }).success, true);
  const same = settlementSchema.safeParse({ fromMemberId: A, toMemberId: A, amountPaise: 5000 });
  assert.equal(same.success, false);
  assert.equal(same.error.issues[0].path[0], 'toMemberId');
  for (const amountPaise of [0, -1, 1.5, '100']) {
    assert.equal(settlementSchema.safeParse({ fromMemberId: A, toMemberId: B, amountPaise }).success, false, String(amountPaise));
  }
});

// =================================================================== buildExpenseShares (server-side checks)
test('buildExpenseShares: computes shares for real members', () => {
  const shares = buildExpenseShares(new Set([A, B]), validExpense);
  assert.deepEqual(shares, [{ memberId: A, paise: 60000 }, { memberId: B, paise: 60000 }]);
});

test('buildExpenseShares: the payer must belong to the trip', () => {
  assert.throws(
    () => buildExpenseShares(new Set([B]), validExpense),
    (e) => e instanceof AppError && e.status === 400 && Boolean(e.fields.payerMemberId),
  );
});

test('buildExpenseShares: nobody outside the trip may be in the split', () => {
  assert.throws(
    () => buildExpenseShares(new Set([A]), validExpense),
    (e) => e instanceof AppError && e.status === 400 && Boolean(e.fields.inputs),
  );
});

test('buildExpenseShares: a bad split becomes a friendly 400, not a crash', () => {
  const body = { ...validExpense, splitMode: 'PERCENT', inputs: [{ memberId: A, value: 60 }, { memberId: B, value: 30 }] };
  assert.throws(
    () => buildExpenseShares(new Set([A, B]), body),
    (e) => e instanceof AppError && e.status === 400 && /100%/.test(e.message),
  );
});

// =================================================================== split maths
test('split: PROPERTY - shares always add up to the total, in every mode', () => {
  const rand = rng(20261029);
  for (let trial = 0; trial < 400; trial++) {
    const people = int(rand, 1, 12);
    const total = int(rand, 1, 5_000_000);
    const ids = Array.from({ length: people }, (_, i) => `m${i}`);

    const equal = computeSplit('EQUAL', total, ids.map((memberId) => ({ memberId })));
    assert.equal(sum(equal.map((s) => s.paise)), total, `EQUAL ${total}/${people}`);

    const weights = ids.map(() => int(rand, 1, 9));
    const shares = computeSplit('SHARES', total, ids.map((memberId, i) => ({ memberId, value: weights[i] })));
    assert.equal(sum(shares.map((s) => s.paise)), total, `SHARES ${total}`);

    // PERCENT: cut 100% into random whole-number pieces at random cut points
    const cuts = [0, ...Array.from({ length: people - 1 }, () => int(rand, 0, 100)).sort((a, b) => a - b), 100];
    const percents = cuts.slice(1).map((c, i) => c - cuts[i]);
    assert.equal(sum(percents), 100);
    const byPercent = computeSplit('PERCENT', total, ids.map((memberId, i) => ({ memberId, value: percents[i] })));
    assert.equal(sum(byPercent.map((s) => s.paise)), total, `PERCENT ${percents}`);
  }
});

test('split: PROPERTY - nobody is more than 1 paisa away from their exact share', () => {
  const rand = rng(7);
  for (let trial = 0; trial < 300; trial++) {
    const weights = Array.from({ length: int(rand, 2, 10) }, () => int(rand, 1, 20));
    const total = int(rand, 1, 1_000_000);
    const shares = computeSplit('SHARES', total, weights.map((value, i) => ({ memberId: `m${i}`, value })));
    const w = sum(weights);
    shares.forEach((s, i) => assert.ok(Math.abs(s.paise - (total * weights[i]) / w) < 1, `member ${i}: ${s.paise} vs ${(total * weights[i]) / w}`));
  }
});

test('split: the Goa example numbers (equal, 40/20/20/20, shares 1/1/2/2, exact)', () => {
  const ids = [A, B, C, D];
  const at = (vals) => ids.map((memberId, i) => ({ memberId, value: vals[i] }));
  assert.deepEqual(computeSplit('EQUAL', 1_200_000, at([])).map((s) => s.paise), [300000, 300000, 300000, 300000]);
  assert.deepEqual(computeSplit('PERCENT', 350_000, at([40, 20, 20, 20])).map((s) => s.paise), [140000, 70000, 70000, 70000]);
  assert.deepEqual(computeSplit('SHARES', 180_000, at([1, 1, 2, 2])).map((s) => s.paise), [30000, 30000, 60000, 60000]);
  assert.deepEqual(computeSplit('EXACT', 90_100, [{ memberId: A, value: 40100 }, { memberId: B, value: 20000 }, { memberId: C, value: 30000 }]).map((s) => s.paise), [40100, 20000, 30000]);
});

test('split: rejects duplicates, empty lists, negative and zero-only weights', () => {
  assert.throws(() => computeSplit('EQUAL', 1000, [{ memberId: A }, { memberId: A }]), /twice/);
  assert.throws(() => computeSplit('EQUAL', 1000, []), /at least one/);
  assert.throws(() => computeSplit('SHARES', 1000, [{ memberId: A, value: -1 }, { memberId: B, value: 3 }]));
  assert.throws(() => computeSplit('SHARES', 1000, [{ memberId: A, value: 0 }, { memberId: B, value: 0 }]));
  assert.throws(() => computeSplit('EXACT', 1000, [{ memberId: A, value: 10.5 }, { memberId: B, value: 989.5 }]));
  assert.throws(() => computeSplit('MYSTERY', 1000, [{ memberId: A }]), /Unknown split mode/);
});

// =================================================================== balances
const members = [{ id: A, name: 'Asha' }, { id: B, name: 'Ravi' }, { id: C, name: 'Meera' }, { id: D, name: 'Kabir' }];
const expenseOf = (payer, amountPaise, shares) => ({ payerMemberId: payer, amountPaise, shares: shares.map(([memberId, paise]) => ({ memberId, paise })) });

test('balances: the Goa trip from the project plan', () => {
  const expenses = [
    expenseOf(A, 1_200_000, [[A, 300000], [B, 300000], [C, 300000], [D, 300000]]),
    expenseOf(B, 350_000, [[A, 140000], [B, 70000], [C, 70000], [D, 70000]]),
    expenseOf(C, 180_000, [[A, 30000], [B, 30000], [C, 60000], [D, 60000]]),
    expenseOf(D, 90_100, [[A, 40100], [B, 20000], [C, 30000]]),
  ];
  const { balances, transfers, totalPaise } = summarizeTrip({ members, expenses, settlements: [] });
  assert.equal(totalPaise, 1_820_100);
  assert.deepEqual(Object.fromEntries(balances.map((b) => [b.name, b.paise])), { Asha: 689_900, Ravi: -70_000, Meera: -280_000, Kabir: -339_900 });
  assert.equal(sum(balances.map((b) => b.paise)), 0);
  assert.deepEqual(transfers.map((t) => [t.fromName, t.toName, t.paise]), [['Kabir', 'Asha', 339_900], ['Meera', 'Asha', 280_000], ['Ravi', 'Asha', 70_000]]);
});

test('balances: a recorded payment moves both people towards zero', () => {
  const expenses = [expenseOf(A, 100_000, [[A, 50000], [B, 50000]])];
  const before = summarizeTrip({ members, expenses, settlements: [] });
  assert.equal(before.balances.find((b) => b.name === 'Ravi').paise, -50_000);
  const after = summarizeTrip({ members, expenses, settlements: [{ fromMemberId: B, toMemberId: A, amountPaise: 20_000 }] });
  assert.equal(after.balances.find((b) => b.name === 'Ravi').paise, -30_000);
  assert.equal(after.balances.find((b) => b.name === 'Asha').paise, 30_000);
  const done = summarizeTrip({ members, expenses, settlements: [{ fromMemberId: B, toMemberId: A, amountPaise: 50_000 }] });
  assert.deepEqual(done.transfers, []);
  assert.ok(done.balances.every((b) => b.paise === 0));
});

test('balances: an empty trip is all zeros with nothing to pay', () => {
  const { balances, transfers, totalPaise } = summarizeTrip({ members, expenses: [], settlements: [] });
  assert.equal(totalPaise, 0);
  assert.deepEqual(transfers, []);
  assert.equal(balances.length, 4);
});

test('balances: ids may be strings or objects (ObjectId-like) and still match', () => {
  const objId = { toString: () => A };
  const out = summarizeTrip({ members, expenses: [expenseOf(objId, 1000, [[objId, 500], [B, 500]])], settlements: [] });
  assert.equal(out.balances.find((b) => b.name === 'Asha').paise, 500);
});

test('balances: PROPERTY - any mix of expenses and payments always nets to exactly zero', () => {
  const rand = rng(424242);
  for (let trial = 0; trial < 300; trial++) {
    const n = int(rand, 2, 9);
    const ms = Array.from({ length: n }, (_, i) => ({ id: `m${i}`, name: `P${i}` }));
    const expenses = Array.from({ length: int(rand, 0, 12) }, () => {
      const payer = ms[int(rand, 0, n - 1)].id;
      const who = ms.filter(() => rand() < 0.6);
      const participants = (who.length ? who : [ms[0]]).map((m) => ({ memberId: m.id, value: int(rand, 1, 5) }));
      const amountPaise = int(rand, 1, 900_000);
      const mode = SPLIT_MODES[int(rand, 0, 1) === 0 ? 0 : 3]; // EQUAL or SHARES
      return { payerMemberId: payer, amountPaise, shares: computeSplit(mode, amountPaise, participants) };
    });
    const settlements = Array.from({ length: int(rand, 0, 5) }, () => {
      const from = int(rand, 0, n - 1);
      let to = int(rand, 0, n - 1);
      if (to === from) to = (to + 1) % n;
      return { fromMemberId: ms[from].id, toMemberId: ms[to].id, amountPaise: int(rand, 1, 50_000) };
    });
    const { balances, transfers } = summarizeTrip({ members: ms, expenses, settlements });
    assert.equal(sum(balances.map((b) => b.paise)), 0, `trial ${trial}`);

    // Doing all suggested payments must leave everybody at exactly zero
    const net = Object.fromEntries(balances.map((b) => [b.memberId, b.paise]));
    for (const t of transfers) { net[t.fromId] += t.paise; net[t.toId] -= t.paise; }
    assert.ok(Object.values(net).every((v) => v === 0), `trial ${trial}: ${JSON.stringify(net)}`);
  }
});

// =================================================================== suggested payments
test('transfers: PROPERTY - never more than n-1 payments, all positive, debtors only pay', () => {
  const rand = rng(99);
  for (let trial = 0; trial < 300; trial++) {
    const n = int(rand, 2, 14);
    const raw = Array.from({ length: n - 1 }, () => int(rand, -500_000, 500_000));
    const balances = [...raw, -sum(raw)].map((balance, i) => ({ memberId: `m${i}`, name: `P${i}`, balance }));
    const transfers = suggestTransfers(balances);
    assert.ok(transfers.length <= n - 1, `${transfers.length} payments for ${n} people`);
    assert.ok(transfers.every((t) => t.paise > 0));
    const owes = new Set(balances.filter((b) => b.balance < 0).map((b) => b.memberId));
    const owed = new Set(balances.filter((b) => b.balance > 0).map((b) => b.memberId));
    assert.ok(transfers.every((t) => owes.has(t.fromId) && owed.has(t.toId)), 'money only flows from debtors to creditors');
  }
});

test('transfers: the biggest debt is settled first', () => {
  const out = suggestTransfers([
    { memberId: 1, name: 'A', balance: 1000 },
    { memberId: 2, name: 'B', balance: 200 },
    { memberId: 3, name: 'C', balance: -200 },
    { memberId: 4, name: 'D', balance: -1000 },
  ]);
  assert.deepEqual(out.map((t) => [t.fromName, t.toName, t.paise]), [['D', 'A', 1000], ['C', 'B', 200]]);
});

// =================================================================== CSV report
test('csv: the trip report has all four sections and readable names', () => {
  const names = new Map([[A, 'Asha'], [B, 'Ravi']]);
  const csv = tripReportCsv({
    tripName: 'Goa, 2026',
    expenses: [{ date: '2026-10-29', name: 'Hotel', category: 'Travel', amountPaise: 120000, payerMemberId: A, splitMode: 'EQUAL', shares: [{}, {}] }],
    balances: [{ name: 'Asha', paid: 120000, share: 60000, paise: 60000 }, { name: 'Ravi', paid: 0, share: 60000, paise: -60000 }],
    transfers: [{ fromName: 'Ravi', toName: 'Asha', paise: 60000 }],
    names,
  });
  assert.ok(csv.startsWith('\uFEFF'));
  for (const heading of ['EXPENSES', 'BALANCES', 'WHO PAYS WHOM']) assert.ok(csv.includes(heading), heading);
  assert.ok(csv.includes('"Goa, 2026"'), 'commas inside a cell are quoted');
  assert.ok(csv.includes('2026-10-29,Hotel,Travel,1200.00,Asha,EQUAL,2'));
  assert.ok(csv.includes('Ravi,Asha,600.00'));
});

test('csv: a member named like a spreadsheet formula is neutralised', () => {
  const csv = tripReportCsv({
    tripName: '=1+1',
    expenses: [],
    balances: [{ name: '@SUM(A1)', paid: 0, share: 0, paise: 0 }],
    transfers: [],
    names: new Map(),
  });
  assert.ok(csv.includes("'=1+1"));
  assert.ok(csv.includes("'@SUM(A1)"));
  assert.ok(!/(^|,|\r\n)[=@]/.test(csv.replace('\uFEFF', '')), 'no cell may start with = or @');
});

// =================================================================== models
let Trip, TripExpense, TripSettlement;
before(async () => {
  ({ Trip } = await import('../src/models/Trip.js'));
  ({ TripExpense } = await import('../src/models/TripExpense.js'));
  ({ TripSettlement } = await import('../src/models/TripSettlement.js'));
});

test('model Trip: needs a name, an owner and an invite code; invite codes are unique', () => {
  const ok = new Trip({ name: 'Goa', ownerId: A, inviteCode: 'K7MPX2QA', members: [{ name: 'Asha', userId: A }] });
  assert.equal(ok.validateSync(), undefined);
  const errors = new Trip({ members: [{ name: '' }] }).validateSync().errors;
  assert.ok(errors.name && errors.ownerId && errors.inviteCode && errors['members.0.name']);
  assert.equal(Trip.schema.path('inviteCode').options.unique, true);
  assert.equal(new Trip({ name: 'x'.repeat(61), ownerId: A, inviteCode: 'K7MPX2QA' }).validateSync().errors.name.kind, 'maxlength');
});

test('model TripExpense: rejects fractional paise, unknown categories, bad dates, unknown modes', () => {
  const base = { tripId: A, name: 'Hotel', amountPaise: 1000, category: 'Travel', date: '2026-10-29', payerMemberId: A, splitMode: 'EQUAL', createdBy: A, shares: [{ memberId: A, paise: 1000 }] };
  assert.equal(new TripExpense(base).validateSync(), undefined);
  const bad = new TripExpense({ ...base, amountPaise: 10.5, category: 'Nope', date: '29/10/2026', splitMode: 'HALF', shares: [{ memberId: A, paise: 0.5 }] }).validateSync().errors;
  for (const field of ['amountPaise', 'category', 'date', 'splitMode', 'shares.0.paise']) assert.ok(bad[field], `${field} should be rejected`);
  assert.ok(new TripExpense({ ...base, amountPaise: 0 }).validateSync().errors.amountPaise, 'zero is not an amount');
});

test('model TripSettlement: whole, positive paise only', () => {
  const base = { tripId: A, fromMemberId: A, toMemberId: B, amountPaise: 5000, createdBy: A };
  assert.equal(new TripSettlement(base).validateSync(), undefined);
  assert.ok(new TripSettlement({ ...base, amountPaise: 0 }).validateSync().errors.amountPaise);
  assert.ok(new TripSettlement({ ...base, amountPaise: 12.5 }).validateSync().errors.amountPaise);
  assert.ok(new TripSettlement({ ...base, fromMemberId: undefined }).validateSync().errors.fromMemberId);
});

// =================================================================== the fake database itself
test('fakeDb: behaves like the real one where the router depends on it', async () => {
  const db = createFakeDb();
  const u = await db.addUser('Asha');
  const t = await db.Trip.create({ name: 'Goa', ownerId: u._id, inviteCode: 'AAAAAAAA', members: [{ name: 'Asha', userId: u._id }] });

  // sub-documents get ids, and lookups by dotted path work
  assert.match(String(t.members[0]._id), /^[a-f0-9]{24}$/);
  assert.equal((await db.Trip.findOne({ _id: t._id, 'members.userId': u._id })).name, 'Goa');
  assert.equal(await db.Trip.findOne({ _id: t._id, 'members.userId': newId() }), null);

  // changes need save(), and a copy is returned each time
  const copy = await db.Trip.findOne({ inviteCode: 'AAAAAAAA' });
  copy.name = 'Changed';
  assert.equal((await db.Trip.findOne({ inviteCode: 'AAAAAAAA' })).name, 'Goa', 'not saved yet');
  await copy.save();
  assert.equal((await db.Trip.findOne({ inviteCode: 'AAAAAAAA' })).name, 'Changed');

  // unique index, like MongoDB
  await assert.rejects(db.Trip.create({ name: 'Dup', ownerId: u._id, inviteCode: 'AAAAAAAA' }), (e) => e.code === 11000);

  // members.push / pull / id
  copy.members.push({ name: 'Kabir' });
  assert.equal(copy.members.length, 2);
  assert.equal(copy.members.id(copy.members[1]._id).name, 'Kabir');
  copy.members.pull(copy.members[1]._id);
  assert.equal(copy.members.length, 1);
});

test('fakeDb: find supports $in and sort', async () => {
  const db = createFakeDb();
  const t1 = newId(); const t2 = newId(); const t3 = newId();
  await db.TripExpense.create({ tripId: t1, date: '2026-01-02' });
  await db.TripExpense.create({ tripId: t2, date: '2026-01-05' });
  await db.TripExpense.create({ tripId: t3, date: '2026-01-09' });
  const found = await db.TripExpense.find({ tripId: { $in: [t1, t2] } }).sort({ date: -1, _id: -1 });
  assert.deepEqual(found.map((e) => e.date), ['2026-01-05', '2026-01-02']);
  await db.TripExpense.deleteMany({ tripId: t1 });
  assert.equal(await db.TripExpense.countDocuments({}), 2);
});
