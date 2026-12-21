/**
 * FILE: server/test-utils/fakeDb.js
 *
 * WHAT:  A tiny IN-MEMORY stand-in for MongoDB, so the whole trips API can be tested
 *        (invites, permissions, splits, balances, settle up) without a database.
 *
 * WHY:   routes/trips.js is a "factory": createTripsRouter({ Trip, TripExpense, TripSettlement, User })
 *        receives its models as arguments. The app passes the real Mongoose models; the tests
 *        pass the fakes built here. Same router code, no network, runs in milliseconds.
 *
 * WHAT THE FAKE COPIES FROM MONGOOSE (only what the router really uses):
 *   Model.create(data)            new document (adds _id, createdAt, updatedAt; enforces unique fields)
 *   Model.find(q).sort({...})     list, newest-first sorting, also awaitable without .sort()
 *   Model.findOne(q) / findById   one document or null
 *   Model.countDocuments(q)       how many match
 *   Model.deleteMany(q)           remove all that match
 *   doc.save() / doc.deleteOne()  write back / remove
 *   doc.members.id(x) .pull(x)    the "sub-document array" helpers used for trip members
 *   Model.findOneAndUpdate(q, update, { upsert, new })   $set updates, optional insert-if-missing
 *   Model.exists(q)
 *   queries: plain equality, { $in, $gte, $lte, $gt, $lt, $ne }, and dotted paths like 'members.userId'
 *   chainable queries: .sort() .limit() .select() .lean() (select and lean do nothing here)
 *   unique indexes, including compound ones like ['userId', 'key'] (documents missing one of the
 *   fields are skipped, like a MongoDB partial index)
 *
 * IMPORTANT BEHAVIOUR: a document you get back is a COPY. Changing it does nothing until you
 *   call save(), exactly like the real database. That catches "forgot to save" bugs.
 *
 * ALSO HERE:  createTestApp(db)  builds an Express app with the real router + real middleware
 *             agentFor(app, userId) a supertest helper that is "signed in" as that user
 */
import jwt from 'jsonwebtoken';
import request from 'supertest';

export const TEST_SECRET = 'z'.repeat(40);

/** Must run BEFORE anything imports src/config/env.js (which exits if settings are missing). */
export function setTestEnv() {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://localhost:27017/settlr-test';
  process.env.JWT_SECRET = TEST_SECRET;
}

// ---------------------------------------------------------------- ids and clocks
let idCounter = 0;
/** A 24-character hex id that always increases, so sorting by _id means "newest last". */
export const newId = () => (++idCounter).toString(16).padStart(24, '0');

// Timestamps use the REAL clock, like MongoDB does. (An earlier version used a made-up clock that started in
// January; that broke code which compares a stored timestamp with new Date(), such as a holding's valueSetAt.)
const tick = () => new Date();

const sid = (x) => String(x);

/** Copy plain data (objects, arrays, dates). Functions and hidden helpers are left out. */
function plain(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  }
  return value;
}

// ---------------------------------------------------------------- query matching
/** All values found at a dotted path, looking inside arrays ('members.userId' -> every member's userId). */
function valuesAt(doc, path) {
  let current = [doc];
  for (const key of path.split('.')) {
    current = current.flatMap((c) => (c == null ? [] : Array.isArray(c[key]) ? c[key] : [c[key]]));
  }
  return current;
}

const comparable = (v) => (v instanceof Date ? v.getTime() : v);

function matches(doc, query = {}) {
  return Object.entries(query).every(([path, cond]) => {
    const values = valuesAt(doc, path).filter((v) => v !== undefined);
    if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
      return Object.entries(cond).every(([op, arg]) => {
        switch (op) {
          case '$in': {
            const wanted = new Set(arg.map(sid));
            return values.some((v) => wanted.has(sid(v)));
          }
          case '$ne':
            return values.every((v) => sid(v) !== sid(arg));
          case '$gte': return values.some((v) => comparable(v) >= comparable(arg));
          case '$lte': return values.some((v) => comparable(v) <= comparable(arg));
          case '$gt': return values.some((v) => comparable(v) > comparable(arg));
          case '$lt': return values.some((v) => comparable(v) < comparable(arg));
          default: throw new Error(`fakeDb does not support the ${op} operator`);
        }
      });
    }
    return values.some((v) => sid(v) === sid(cond));
  });
}

function sortRows(rows, spec = {}) {
  const keys = Object.entries(spec);
  const key = (v) => (v instanceof Date ? v.getTime() : v);
  return [...rows].sort((a, b) => {
    for (const [field, dir] of keys) {
      const x = key(a[field]);
      const y = key(b[field]);
      if (x < y) return -dir;
      if (x > y) return dir;
    }
    return 0;
  });
}

// ---------------------------------------------------------------- the model factory
/**
 * @param unique   field names that must be unique (like a MongoDB unique index)
 * @param subArrays names of fields that hold sub-documents with their own _id (e.g. 'members')
 */
function makeModel({ unique = [], subArrays = [] } = {}) {
  const store = new Map(); // _id -> plain data

  /** A list that can be awaited directly OR chained, like a Mongoose query. */
  class Query {
    constructor(rows) { this.rows = rows; }
    sort(spec) { this.rows = sortRows(this.rows, spec); return this; }
    limit(n) { this.rows = this.rows.slice(0, n); return this; }
    select() { return this; }
    lean() { return this; }
    then(resolve, reject) { return Promise.resolve(this.rows).then(resolve, reject); }
  }
  /** Same idea for a single document (findOne / findById): awaitable, and .select() does nothing. */
  class OneQuery {
    constructor(doc) { this.doc = doc; }
    select() { return this; }
    lean() { return this; }
    then(resolve, reject) { return Promise.resolve(this.doc).then(resolve, reject); }
  }

  /** Turn stored data into a "document": data fields plus save() and deleteOne(). */
  function wrap(data) {
    const doc = plain(data);
    for (const field of subArrays) {
      const list = doc[field] ?? (doc[field] = []);
      Object.defineProperty(list, 'id', { enumerable: false, value: (id) => list.find((x) => sid(x._id) === sid(id)) ?? null });
      Object.defineProperty(list, 'pull', {
        enumerable: false,
        value: (id) => {
          const i = list.findIndex((x) => sid(x._id) === sid(id));
          if (i >= 0) list.splice(i, 1);
        },
      });
      const push = list.push.bind(list);
      Object.defineProperty(list, 'push', { enumerable: false, value: (...items) => push(...items.map((x) => ({ _id: newId(), ...x }))) });
    }
    Object.defineProperty(doc, 'save', {
      enumerable: false,
      value: async () => {
        checkUnique(doc);
        doc.updatedAt = tick();
        store.set(sid(doc._id), plain(doc));
        return doc;
      },
    });
    Object.defineProperty(doc, 'deleteOne', { enumerable: false, value: async () => void store.delete(sid(doc._id)) });
    return doc;
  }

  function checkUnique(doc) {
    for (const spec of unique) {
      const fields = Array.isArray(spec) ? spec : [spec];
      if (fields.some((f) => doc[f] === undefined || doc[f] === null)) continue; // not in a partial index
      for (const other of store.values()) {
        if (sid(other._id) !== sid(doc._id) && fields.every((f) => sid(other[f]) === sid(doc[f]))) {
          throw Object.assign(new Error(`E11000 duplicate key error: ${fields.join('+')}`), { code: 11000 });
        }
      }
    }
  }


  const rowsMatching = (query) => [...store.values()].filter((d) => matches(d, query));

  async function create(data) {
    const data2 = plain(data);
    for (const field of subArrays) data2[field] = (data2[field] ?? []).map((x) => ({ _id: newId(), ...x }));
    const now = tick();
    const doc = wrap({ _id: newId(), ...data2, createdAt: now, updatedAt: now });
    checkUnique(doc);
    store.set(sid(doc._id), plain(doc));
    return doc;
  }

  return {
    create,
    find: (query) => new Query(rowsMatching(query).map(wrap)),
    findOne(query) {
      const found = rowsMatching(query)[0];
      return new OneQuery(found ? wrap(found) : null);
    },
    findById(id) {
      const found = store.get(sid(id));
      return new OneQuery(found ? wrap(found) : null);
    },
    async exists(query) {
      return rowsMatching(query).length ? { _id: rowsMatching(query)[0]._id } : null;
    },
    /** update is { $set: {...} } or a plain object of fields. options: { new, upsert } */
    async findOneAndUpdate(query, update, options = {}) {
      const set = update.$set ?? update;
      const found = rowsMatching(query)[0];
      if (!found) {
        if (!options.upsert) return null;
        // insert-if-missing: the equality parts of the query become fields of the new document
        const base = Object.fromEntries(Object.entries(query).filter(([, v]) => v === null || typeof v !== 'object'));
        return create({ ...base, ...set });
      }
      const before = wrap(found);
      const doc = wrap({ ...found, ...plain(set) });
      checkUnique(doc);
      await doc.save();
      return options.new ? doc : before;
    },
    async deleteOne(query) {
      const found = rowsMatching(query)[0];
      if (found) store.delete(sid(found._id));
      return { deletedCount: found ? 1 : 0 };
    },
    async countDocuments(query) {
      return rowsMatching(query).length;
    },
    async deleteMany(query) {
      for (const d of rowsMatching(query)) store.delete(sid(d._id));
    },
    // ---- test-only helpers (the real model does not have these)
    _all: () => [...store.values()].map(plain),
    _count: () => store.size,
  };
}

/** A fresh, empty database. Call once per test (or per file) so tests never share data. */
export function createFakeDb() {
  const db = {
    Trip: makeModel({ unique: ['inviteCode'], subArrays: ['members'] }),
    TripExpense: makeModel(),
    TripSettlement: makeModel(),
    User: makeModel({ unique: ['email'] }),
    // Drop 3
    PersonalExpense: makeModel({ unique: [['recurringId', 'date']] }), // one expense per rule per day, like the real partial index
    Budget: makeModel({ unique: [['userId', 'key']] }),
    RecurringExpense: makeModel(),
    // Drop 4
    Income: makeModel(),
    Holding: makeModel(),
    InvestmentTransaction: makeModel({ unique: [['sipId', 'date']] }), // one purchase per SIP per day, like the real partial index
    SipPlan: makeModel(),
    Goal: makeModel(),
    Liability: makeModel(),
    NetWorthSnapshot: makeModel({ unique: [['userId', 'month']] }),
  };
  /** Create a user and return it. Its id is what goes into the login token. `extra` adds fields such as passwordHash. */
  db.addUser = async (name, email = `${name.toLowerCase().replace(/\W+/g, '')}@example.com`, extra = {}) => db.User.create({ name, email, ...extra });
  return db;
}

// ---------------------------------------------------------------- HTTP helpers
/**
 * Express app = the REAL routers + the real JSON/cookie/error middleware, backed by `db`.
 *   createTestApp(db)   only the trips router (Drop 2 tests)
 *   createApiApp(db)    everything: trips, budgets, recurring, analytics, account, income, investments, goals, net worth
 */
async function buildApp(db, which) {
  setTestEnv();
  const [{ default: express }, { default: cookieParser }, { errorHandler, notFound }] = await Promise.all([
    import('express'),
    import('cookie-parser'),
    import('../src/middleware/error.js'),
  ]);
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  if (which.includes('trips')) {
    const { createTripsRouter } = await import('../src/routes/trips.js');
    app.use('/api/trips', createTripsRouter(db));
  }
  if (which.includes('drop3')) {
    const [{ createBudgetsRouter }, { createRecurringRouter }, { createAnalyticsRouter }, { createAccountRouter }] = await Promise.all([
      import('../src/routes/budgets.js'),
      import('../src/routes/recurring.js'),
      import('../src/routes/analytics.js'),
      import('../src/routes/account.js'),
    ]);
    app.use('/api/budgets', createBudgetsRouter(db));
    app.use('/api/recurring', createRecurringRouter(db));
    app.use('/api/analytics', createAnalyticsRouter(db));
    app.use('/api/account', createAccountRouter(db));
  }
  if (which.includes('drop4')) {
    const [{ createIncomeRouter }, { createInvestmentsRouter }, { createGoalsRouter }, { createNetWorthRouter }] = await Promise.all([
      import('../src/routes/income.js'),
      import('../src/routes/investments.js'),
      import('../src/routes/goals.js'),
      import('../src/routes/networth.js'),
    ]);
    app.use('/api/income', createIncomeRouter(db));
    app.use('/api/investments', createInvestmentsRouter(db));
    app.use('/api/goals', createGoalsRouter(db));
    app.use('/api/networth', createNetWorthRouter(db));
  }
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export const createTestApp = (db) => buildApp(db, ['trips']);
export const createApiApp = (db) => buildApp(db, ['trips', 'drop3', 'drop4']);

export const cookieFor = (userId) => `token=${jwt.sign({ sub: String(userId) }, TEST_SECRET)}`;

/** A supertest "client" that is signed in as `user`: as(user).post('/api/trips').send({...}) */
export function agentFor(app, user) {
  const cookie = cookieFor(user._id ?? user.id ?? user);
  const call = (method) => (path) => request(app)[method](path).set('Cookie', cookie);
  return { get: call('get'), post: call('post'), put: call('put'), patch: call('patch'), delete: call('delete') };
}
