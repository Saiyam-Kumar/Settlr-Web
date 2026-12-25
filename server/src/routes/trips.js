/**
 * FILE: server/src/routes/trips.js
 *
 * WHAT:  The trips API: shared expenses with friends. Mounted at /api/trips in app.js.
 *
 *   GET    /                          my trips, each with totals and MY balance
 *   POST   /                          create a trip (I become its owner and first member)
 *   POST   /preview                   look up an invite code before joining (name + unclaimed names)
 *   POST   /join                      join with a code (optionally claiming a name someone added)
 *   GET    /:id                       the whole trip: members, expenses, settlements, balances, transfers
 *   PATCH  /:id                       rename (owner)
 *   DELETE /:id                       delete the trip and everything in it (owner)
 *   POST   /:id/invite                make a new invite code (owner)
 *   POST   /:id/members               add a friend by name (any member)
 *   DELETE /:id/members/:memberId     remove a member who has no activity (owner)
 *   POST   /:id/expenses              add a shared expense (any member)
 *   PUT    /:id/expenses/:expenseId   edit it (creator or owner)
 *   DELETE /:id/expenses/:expenseId   delete it (creator or owner)
 *   POST   /:id/settlements           record "X paid Y" (any member)
 *   DELETE /:id/settlements/:sid      undo it (creator or owner)
 *   GET    /:id/export.csv            the whole trip as a CSV report (any member)
 *
 * THE ACCESS RULES (the heart of this file):
 *   1. requireAuth: you must be signed in.
 *   2. loadTrip(): the trip is looked up by its id AND "you are a member". If you are not in the
 *      trip it answers "not found", exactly as if it did not exist, so nobody can even tell that
 *      a trip id is real.
 *   3. Owner-only: delete trip, renew code, remove members, rename. Expenses and settlements can
 *      be changed by the person who created them or the owner.
 *   4. Every body is validated by zod, shares are recomputed on the server, and every member id in
 *      an expense must belong to THIS trip.
 *
 * ABOUT THE FACTORY: createTripsRouter({ Trip, ... }) receives the database models as arguments.
 *   The app passes the real ones; our tests pass a small in-memory stand-in, so the whole flow
 *   (invites, permissions, balances) is tested without a database.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { tripReportCsv } from '../lib/csv.js';
import { includeMemberInExpenses } from '../lib/includeMember.js';
import { generateInviteCode } from '../lib/inviteCode.js';
import { summarizeTrip } from '../lib/tripBalances.js';
import { buildExpenseShares } from '../lib/tripExpense.js';
import { createTripSchema, joinSchema, memberSchema, previewSchema, settlementSchema, tripExpenseSchema } from '../lib/tripSchemas.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Trip } from '../models/Trip.js';
import { TripExpense } from '../models/TripExpense.js';
import { TripSettlement } from '../models/TripSettlement.js';
import { User } from '../models/User.js';

const MAX_MEMBERS = 30;
const MAX_TRIPS_OWNED = 50;

const sid = (x) => String(x); // ids can be ObjectIds or strings: compare them as strings
const isId = (x) => /^[a-f\d]{24}$/i.test(String(x));
const memberOf = (trip, userId) => trip.members.find((m) => m.userId && sid(m.userId) === sid(userId));
const isOwner = (trip, userId) => sid(trip.ownerId) === sid(userId);
const nameTaken = (trip, name) => trip.members.some((m) => m.name.toLowerCase() === name.toLowerCase());

function uniqueName(trip, base) {
  let name = base;
  for (let i = 2; nameTaken(trip, name); i++) name = `${base.slice(0, 50)} (${i})`;
  return name;
}

export function createTripsRouter({ Trip, TripExpense, TripSettlement, User }) {
  const router = Router();
  router.use(requireAuth); // everything below needs a signed-in user

  // Slows down invite-code guessing
  const codeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 1000 : 40,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message: 'Too many attempts. Please try again in a few minutes.' },
  });

  // ------------------------------------------------------------------ helpers
  /** The trip, but ONLY if the signed-in user is a member. Otherwise "not found". */
  async function loadTrip(req) {
    if (!isId(req.params.id)) throw new AppError(404, 'Trip not found.');
    const trip = await Trip.findOne({ _id: req.params.id, 'members.userId': req.userId });
    if (!trip) throw new AppError(404, 'Trip not found.');
    return trip;
  }

  function requireOwner(trip, userId) {
    if (!isOwner(trip, userId)) throw new AppError(403, 'Only the trip owner can do that.');
  }

  async function loadActivity(trip) {
    const [expenses, settlements] = await Promise.all([
      TripExpense.find({ tripId: trip._id }).sort({ date: -1, _id: -1 }),
      TripSettlement.find({ tripId: trip._id }).sort({ createdAt: -1, _id: -1 }),
    ]);
    return { expenses, settlements };
  }

  const memberList = (trip) => trip.members.map((m) => ({ id: sid(m._id), name: m.name }));

  /** The full picture of one trip, as the browser receives it. */
  async function tripPayload(trip, userId) {
    const { expenses, settlements } = await loadActivity(trip);
    const summary = summarizeTrip({ members: memberList(trip), expenses, settlements });

    const owner = isOwner(trip, userId);
    const mine = memberOf(trip, userId);
    return {
      trip: { id: sid(trip._id), name: trip.name, inviteCode: trip.inviteCode, isOwner: owner, me: mine ? sid(mine._id) : null, settled: summary.balances.every((b) => b.paise === 0) },
      members: trip.members.map((m) => {
        const isTheOwner = Boolean(m.userId) && sid(m.userId) === sid(trip.ownerId);
        return {
          id: sid(m._id),
          name: m.name,
          linked: Boolean(m.userId),
          isYou: Boolean(m.userId) && sid(m.userId) === sid(userId),
          isOwner: isTheOwner,
          left: Boolean(m.left),
          canRemove: owner && !isTheOwner && !m.left,
        };
      }),
      expenses: expenses.map((e) => ({
        id: sid(e._id),
        name: e.name,
        amountPaise: e.amountPaise,
        category: e.category,
        date: e.date,
        payerMemberId: sid(e.payerMemberId),
        splitMode: e.splitMode,
        shares: e.shares.map((s) => ({ memberId: sid(s.memberId), paise: s.paise })),
        inputs: (e.inputs ?? []).map((i) => ({ memberId: sid(i.memberId), value: i.value })),
        canEdit: owner || sid(e.createdBy) === sid(userId),
      })),
      settlements: settlements.map((s) => ({
        id: sid(s._id),
        fromMemberId: sid(s.fromMemberId),
        toMemberId: sid(s.toMemberId),
        amountPaise: s.amountPaise,
        settledAt: s.createdAt,
        canDelete: owner || sid(s.createdBy) === sid(userId),
      })),
      balances: summary.balances,
      transfers: summary.transfers,
      totalPaise: summary.totalPaise,
    };
  }

  async function createWithUniqueCode(data) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await Trip.create({ ...data, inviteCode: generateInviteCode() });
      } catch (e) {
        if (e?.code !== 11000) throw e; // 11000 = that code already exists: try another
      }
    }
    throw new AppError(500, 'Could not create an invite code. Please try again.');
  }

  // ------------------------------------------------------------------ list + create
  router.get('/', async (req, res) => {
    const trips = await Trip.find({ 'members.userId': req.userId }).sort({ updatedAt: -1 });
    const ids = trips.map((t) => t._id);
    const [expenses, settlements] = ids.length
      ? await Promise.all([TripExpense.find({ tripId: { $in: ids } }), TripSettlement.find({ tripId: { $in: ids } })])
      : [[], []];

    const group = (list) =>
      list.reduce((map, item) => {
        const key = sid(item.tripId);
        (map.get(key) ?? map.set(key, []).get(key)).push(item);
        return map;
      }, new Map());
    const expensesBy = group(expenses);
    const settlementsBy = group(settlements);

    let youOwePaise = 0;
    let youAreOwedPaise = 0;
    let totalSpentPaise = 0;

    const list = trips.map((trip) => {
      const tripExpenses = expensesBy.get(sid(trip._id)) ?? [];
      const summary = summarizeTrip({ members: memberList(trip), expenses: tripExpenses, settlements: settlementsBy.get(sid(trip._id)) ?? [] });
      const mine = memberOf(trip, req.userId);
      const myBalance = summary.balances.find((b) => b.memberId === sid(mine._id))?.paise ?? 0;
      if (myBalance < 0) youOwePaise += -myBalance;
      else youAreOwedPaise += myBalance;
      totalSpentPaise += summary.totalPaise;
      return {
        id: sid(trip._id),
        name: trip.name,
        isOwner: isOwner(trip, req.userId),
        memberCount: trip.members.filter((m) => !m.left).length,
        members: memberList(trip).slice(0, 8),
        expenseCount: tripExpenses.length,
        totalPaise: summary.totalPaise,
        myBalancePaise: myBalance,
        myTransfers: summary.transfers
          .filter((t) => t.fromId === sid(mine._id) || t.toId === sid(mine._id))
          .map((t) => ({ ...t, mine: t.fromId === sid(mine._id) ? 'pay' : 'receive' })),
      };
    });

    res.json({ trips: list, totals: { tripCount: list.length, totalSpentPaise, youOwePaise, youAreOwedPaise } });
  });

  router.post('/', validateBody(createTripSchema), async (req, res) => {
    if ((await Trip.countDocuments({ ownerId: req.userId })) >= MAX_TRIPS_OWNED) {
      throw new AppError(409, `You can own up to ${MAX_TRIPS_OWNED} trips.`);
    }
    const user = await User.findById(req.userId);
    if (!user) throw new AppError(401, 'Please sign in.');
    // The creator is the owner AND the first member
    const trip = await createWithUniqueCode({ name: req.body.name, ownerId: req.userId, members: [{ name: user.name, userId: req.userId }] });
    res.status(201).json({ trip: { id: sid(trip._id), name: trip.name } });
  });

  // ------------------------------------------------------------------ invite codes
  // (declared BEFORE "/:id" routes so "preview" and "join" are not mistaken for ids)
  router.post('/preview', codeLimiter, validateBody(previewSchema), async (req, res) => {
    const trip = await Trip.findOne({ inviteCode: req.body.code });
    if (!trip) throw new AppError(404, 'That invite code was not found.');
    res.json({
      name: trip.name,
      memberCount: trip.members.length,
      alreadyMember: Boolean(memberOf(trip, req.userId)),
      // names a friend added for people without accounts: the joiner may "claim" one of them
      unclaimed: trip.members.filter((m) => !m.userId && !m.left).map((m) => ({ id: sid(m._id), name: m.name })),
    });
  });

  router.post('/join', codeLimiter, validateBody(joinSchema), async (req, res) => {
    const trip = await Trip.findOne({ inviteCode: req.body.code });
    if (!trip) throw new AppError(404, 'That invite code was not found.');
    if (memberOf(trip, req.userId)) return res.json({ trip: { id: sid(trip._id), name: trip.name }, alreadyMember: true });
    if (trip.members.length >= MAX_MEMBERS && !req.body.claimMemberId) throw new AppError(409, 'This trip is full.');

    const former = trip.members.find((m) => m.left && m.formerUserId && sid(m.formerUserId) === sid(req.userId));
    if (former) {
      former.userId = req.userId; // coming back: same member, same history
      former.left = false;
    } else if (req.body.claimMemberId) {
      const target = trip.members.id(req.body.claimMemberId);
      if (!target || target.userId || target.left) throw new AppError(400, 'That person has already joined.');
      target.userId = req.userId; // this account now IS that member, keeping all their past expenses
    } else {
      const user = await User.findById(req.userId);
      trip.members.push({ name: uniqueName(trip, user.name), userId: req.userId });
    }
    await trip.save();
    // A brand new member joins the earlier expenses too (a claimed name is already in them)
    if (!former && !req.body.claimMemberId) await includeMemberInExpenses(TripExpense, trip._id, sid(trip.members.at(-1)._id));
    res.json({ trip: { id: sid(trip._id), name: trip.name } });
  });

  // ------------------------------------------------------------------ one trip
  router.get('/:id', async (req, res) => {
    res.json(await tripPayload(await loadTrip(req), req.userId));
  });

  router.patch('/:id', validateBody(createTripSchema), async (req, res) => {
    const trip = await loadTrip(req);
    requireOwner(trip, req.userId);
    trip.name = req.body.name;
    await trip.save();
    res.json(await tripPayload(trip, req.userId));
  });

  router.delete('/:id', async (req, res) => {
    const trip = await loadTrip(req);
    requireOwner(trip, req.userId);
    // Remove everything that belongs to the trip, then the trip itself
    await Promise.all([TripExpense.deleteMany({ tripId: trip._id }), TripSettlement.deleteMany({ tripId: trip._id })]);
    await trip.deleteOne();
    res.json({ ok: true });
  });

  router.post('/:id/invite', async (req, res) => {
    const trip = await loadTrip(req);
    requireOwner(trip, req.userId);
    trip.inviteCode = generateInviteCode(); // the old code stops working at once
    await trip.save();
    res.json(await tripPayload(trip, req.userId));
  });

  // ------------------------------------------------------------------ members
  router.post('/:id/members', validateBody(memberSchema), async (req, res) => {
    const trip = await loadTrip(req);
    if (trip.members.length >= MAX_MEMBERS) throw new AppError(409, 'This trip is full.');
    const gone = trip.members.find((m) => m.left && !m.formerUserId && m.name.toLowerCase() === req.body.name.toLowerCase());
    if (gone) {
      gone.left = false; // a removed friend added again
      await trip.save();
      return res.status(201).json(await tripPayload(trip, req.userId));
    }
    if (nameTaken(trip, req.body.name)) throw new AppError(409, 'Someone with that name is already in this trip.', { name: ['Name already used'] });
    trip.members.push({ name: req.body.name }); // no userId: a friend without an account (yet)
    await trip.save();
    await includeMemberInExpenses(TripExpense, trip._id, sid(trip.members.at(-1)._id));
    res.status(201).json(await tripPayload(trip, req.userId));
  });

  /** Takes a member out. With no history they are deleted; otherwise marked as "left". */
  async function dropMember(trip, member) {
    const { expenses, settlements } = await loadActivity(trip);
    const id = sid(member._id);
    const used =
      expenses.some((e) => sid(e.payerMemberId) === id || e.shares.some((s) => sid(s.memberId) === id)) ||
      settlements.some((s) => sid(s.fromMemberId) === id || sid(s.toMemberId) === id);
    if (used) {
      member.formerUserId = member.userId;
      member.userId = undefined; // no more access to this trip
      member.left = true;
    } else {
      trip.members.pull(member._id);
    }
    await trip.save();
  }

  router.delete('/:id/members/:memberId', async (req, res) => {
    const trip = await loadTrip(req);
    requireOwner(trip, req.userId);
    const member = isId(req.params.memberId) ? trip.members.id(req.params.memberId) : null;
    if (!member || member.left) throw new AppError(404, 'Member not found.');
    if (member.userId && sid(member.userId) === sid(trip.ownerId)) throw new AppError(400, 'The owner cannot be removed. Delete the trip instead.');
    await dropMember(trip, member);
    res.json(await tripPayload(trip, req.userId));
  });

  // Leave the trip (it disappears from MY list only). The owner may do this once all is settled.
  router.post('/:id/leave', async (req, res) => {
    const trip = await loadTrip(req);
    if (isOwner(trip, req.userId)) {
      const { expenses, settlements } = await loadActivity(trip);
      const { balances } = summarizeTrip({ members: memberList(trip), expenses, settlements });
      if (balances.some((b) => b.paise !== 0)) throw new AppError(409, 'Settle everything before the owner leaves.');
      const next = trip.members.find((m) => m.userId && sid(m.userId) !== sid(req.userId));
      if (!next) {
        // nobody else has an account: the trip itself can go
        await Promise.all([TripExpense.deleteMany({ tripId: trip._id }), TripSettlement.deleteMany({ tripId: trip._id })]);
        await trip.deleteOne();
        return res.json({ ok: true });
      }
      trip.ownerId = next.userId;
    }
    await dropMember(trip, memberOf(trip, req.userId));
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------ expenses
  router.post('/:id/expenses', validateBody(tripExpenseSchema), async (req, res) => {
    const trip = await loadTrip(req);
    const b = req.body;
    const shares = buildExpenseShares(new Set(trip.members.map((m) => sid(m._id))), b); // computed HERE, never trusted from the browser
    await TripExpense.create({
      tripId: trip._id, name: b.name, amountPaise: b.amountPaise, category: b.category, date: b.date,
      payerMemberId: b.payerMemberId, splitMode: b.splitMode, shares, inputs: b.inputs, createdBy: req.userId,
    });
    res.status(201).json(await tripPayload(trip, req.userId));
  });

  router.put('/:id/expenses/:expenseId', validateBody(tripExpenseSchema), async (req, res) => {
    const trip = await loadTrip(req);
    if (!isId(req.params.expenseId)) throw new AppError(404, 'Expense not found.');
    const expense = await TripExpense.findOne({ _id: req.params.expenseId, tripId: trip._id });
    if (!expense) throw new AppError(404, 'Expense not found.');
    if (!isOwner(trip, req.userId) && sid(expense.createdBy) !== sid(req.userId)) {
      throw new AppError(403, 'Only the person who added this expense, or the trip owner, can change it.');
    }
    const b = req.body;
    const shares = buildExpenseShares(new Set(trip.members.map((m) => sid(m._id))), b);
    Object.assign(expense, { name: b.name, amountPaise: b.amountPaise, category: b.category, date: b.date, payerMemberId: b.payerMemberId, splitMode: b.splitMode, shares, inputs: b.inputs });
    await expense.save();
    res.json(await tripPayload(trip, req.userId));
  });

  router.delete('/:id/expenses/:expenseId', async (req, res) => {
    const trip = await loadTrip(req);
    if (!isId(req.params.expenseId)) throw new AppError(404, 'Expense not found.');
    const expense = await TripExpense.findOne({ _id: req.params.expenseId, tripId: trip._id });
    if (!expense) throw new AppError(404, 'Expense not found.');
    if (!isOwner(trip, req.userId) && sid(expense.createdBy) !== sid(req.userId)) {
      throw new AppError(403, 'Only the person who added this expense, or the trip owner, can delete it.');
    }
    await expense.deleteOne();
    res.json(await tripPayload(trip, req.userId));
  });

  // ------------------------------------------------------------------ settlements
  router.post('/:id/settlements', validateBody(settlementSchema), async (req, res) => {
    const trip = await loadTrip(req);
    const ids = new Set(trip.members.map((m) => sid(m._id)));
    const { fromMemberId, toMemberId, amountPaise } = req.body;
    if (!ids.has(fromMemberId) || !ids.has(toMemberId)) throw new AppError(400, 'Both people must be members of this trip.');
    await TripSettlement.create({ tripId: trip._id, fromMemberId, toMemberId, amountPaise, createdBy: req.userId });
    res.status(201).json(await tripPayload(trip, req.userId));
  });

  router.delete('/:id/settlements/:settlementId', async (req, res) => {
    const trip = await loadTrip(req);
    if (!isId(req.params.settlementId)) throw new AppError(404, 'Payment not found.');
    const settlement = await TripSettlement.findOne({ _id: req.params.settlementId, tripId: trip._id });
    if (!settlement) throw new AppError(404, 'Payment not found.');
    if (!isOwner(trip, req.userId) && sid(settlement.createdBy) !== sid(req.userId)) {
      throw new AppError(403, 'Only the person who recorded this payment, or the trip owner, can undo it.');
    }
    await settlement.deleteOne();
    res.json(await tripPayload(trip, req.userId));
  });

  // ------------------------------------------------------------------ CSV report
  router.get('/:id/export.csv', async (req, res) => {
    const trip = await loadTrip(req);
    const { expenses, settlements } = await loadActivity(trip);
    const summary = summarizeTrip({ members: memberList(trip), expenses, settlements });
    const names = new Map(trip.members.map((m) => [sid(m._id), m.name]));
    const slug = trip.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'trip';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="settlr-${slug}-report.csv"`);
    res.send(tripReportCsv({ tripName: trip.name, expenses, balances: summary.balances, transfers: summary.transfers, names }));
  });

  return router;
}

export default createTripsRouter({ Trip, TripExpense, TripSettlement, User });
