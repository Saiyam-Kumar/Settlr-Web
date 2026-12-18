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
 *   queries: plain equality, { $in: [...] }, and dotted paths like 'members.userId'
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

let clock = Date.UTC(2026, 0, 1);
const tick = () => new Date((clock += 1000)); // every write happens one second after the last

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

function matches(doc, query = {}) {
  return Object.entries(query).every(([path, cond]) => {
    const values = valuesAt(doc, path).filter((v) => v !== undefined);
    if (cond && typeof cond === 'object' && '$in' in cond) {
      const wanted = new Set(cond.$in.map(sid));
      return values.some((v) => wanted.has(sid(v)));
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
    for (const field of unique) {
      for (const other of store.values()) {
        if (sid(other._id) !== sid(doc._id) && other[field] === doc[field]) {
          throw Object.assign(new Error(`E11000 duplicate key error: ${field}`), { code: 11000 });
        }
      }
    }
  }

  const rowsMatching = (query) => [...store.values()].filter((d) => matches(d, query));

  return {
    async create(data) {
      const data2 = plain(data);
      for (const field of subArrays) data2[field] = (data2[field] ?? []).map((x) => ({ _id: newId(), ...x }));
      const now = tick();
      const doc = wrap({ _id: newId(), ...data2, createdAt: now, updatedAt: now });
      checkUnique(doc);
      store.set(sid(doc._id), plain(doc));
      return doc;
    },
    /** Awaitable list that also supports .sort(), like a Mongoose query. */
    find(query) {
      const rows = rowsMatching(query).map(wrap);
      const result = Promise.resolve(rows);
      result.sort = (spec) => Promise.resolve(sortRows(rows, spec));
      return result;
    },
    async findOne(query) {
      const found = rowsMatching(query)[0];
      return found ? wrap(found) : null;
    },
    async findById(id) {
      const found = store.get(sid(id));
      return found ? wrap(found) : null;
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
  };
  /** Create a user and return it. Its id is what goes into the login token. */
  db.addUser = async (name, email = `${name.toLowerCase().replace(/\W+/g, '')}@example.com`) => db.User.create({ name, email });
  return db;
}

// ---------------------------------------------------------------- HTTP helpers
/** Express app = real trips router + the real JSON/cookie/error middleware, backed by `db`. */
export async function createTestApp(db) {
  setTestEnv();
  const [{ default: express }, { default: cookieParser }, { createTripsRouter }, { errorHandler, notFound }] = await Promise.all([
    import('express'),
    import('cookie-parser'),
    import('../src/routes/trips.js'),
    import('../src/middleware/error.js'),
  ]);
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api/trips', createTripsRouter(db));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export const cookieFor = (userId) => `token=${jwt.sign({ sub: String(userId) }, TEST_SECRET)}`;

/** A supertest "client" that is signed in as `user`: as(user).post('/api/trips').send({...}) */
export function agentFor(app, user) {
  const cookie = cookieFor(user._id ?? user.id ?? user);
  const call = (method) => (path) => request(app)[method](path).set('Cookie', cookie);
  return { get: call('get'), post: call('post'), put: call('put'), patch: call('patch'), delete: call('delete') };
}
