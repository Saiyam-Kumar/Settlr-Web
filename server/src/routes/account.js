/**
 * FILE: server/src/routes/account.js
 *
 * WHAT:  Your account settings (mounted at /api/account in app.js):
 *
 *   GET   /           your profile, and whether you sign in with a password / Google
 *   PATCH /profile    change your name.                  body { name }
 *   POST  /password   change your password.             body { currentPassword, newPassword }
 *   GET   /export     download ALL your data as one JSON file (a backup: expenses, budgets, trips,
 *                     income, investments, goals and liabilities)
 *
 * SECURITY NOTES:
 *   - Your email cannot be changed here, and the body is rebuilt from the schema, so nothing
 *     else (like passwordHash or googleId) can be sneaked in.
 *   - Changing a password needs the CURRENT password, so someone who borrows your open browser
 *     cannot lock you out. The wrong-password answer is a 400 (a form error), not a 401.
 *   - Accounts that only use Google have no password, so there is nothing to change; we say so.
 *   - The password routes are rate limited like login, and the export is rate limited because it
 *     reads a lot of data.
 *   - The backup contains ONLY your own data. Other people appear in it just by the names that
 *     are already visible to you inside your trips; no emails, no invite codes.
 *
 * KNOWN LIMIT: logins are stateless 7-day tokens, so changing a password does not sign out a
 *   device that is already signed in. (Signing out everywhere would need a token version stored
 *   on the user; a good later improvement.)
 */
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { utcToday } from '../lib/calendar.js';
import { passwordSchema, profileSchema } from '../lib/budgetSchemas.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Budget as RealBudget } from '../models/Budget.js';
import { Goal as RealGoal } from '../models/Goal.js';
import { Holding as RealHolding } from '../models/Holding.js';
import { Income as RealIncome } from '../models/Income.js';
import { InvestmentTransaction as RealInvestmentTransaction } from '../models/InvestmentTransaction.js';
import { Liability as RealLiability } from '../models/Liability.js';
import { SipPlan as RealSipPlan } from '../models/SipPlan.js';
import { PersonalExpense as RealPersonal } from '../models/PersonalExpense.js';
import { RecurringExpense as RealRecurring } from '../models/RecurringExpense.js';
import { Trip as RealTrip } from '../models/Trip.js';
import { TripExpense as RealTripExpense } from '../models/TripExpense.js';
import { TripSettlement as RealTripSettlement } from '../models/TripSettlement.js';
import { User as RealUser } from '../models/User.js';

const EXPORT_LIMIT = 50_000;
const MAX_TRIPS_EXPORTED = 200;
const sid = (x) => String(x);
const day = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? '').slice(0, 10));

const publicUser = (u) => ({ id: sid(u._id), name: u.name, email: u.email, avatar: u.avatar ?? null, theme: u.theme ?? 'light' });

export function createAccountRouter({ User, PersonalExpense, Budget, RecurringExpense, Trip, TripExpense, TripSettlement, Income, Holding, InvestmentTransaction, SipPlan, Goal, Liability }) {
  const router = Router();
  router.use(requireAuth);

  const limiter = (limit, windowMs, message) =>
    rateLimit({ windowMs, limit: env.NODE_ENV === 'test' ? 1000 : limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { message } });
  const passwordLimiter = limiter(10, 15 * 60 * 1000, 'Too many attempts. Please try again in a few minutes.');
  const exportLimiter = limiter(10, 60 * 60 * 1000, 'You downloaded your data a lot just now. Please try again later.');

  const me = async (req) => {
    const user = await User.findById(req.userId);
    if (!user) throw new AppError(401, 'Please sign in.');
    return user;
  };

  router.get('/', async (req, res) => {
    const user = await User.findById(req.userId).select('+passwordHash');
    if (!user) throw new AppError(401, 'Please sign in.');
    res.json({ user: publicUser(user), hasPassword: Boolean(user.passwordHash), hasGoogle: Boolean(user.googleId), createdAt: user.createdAt });
  });

  router.patch('/profile', validateBody(profileSchema), async (req, res) => {
    const user = await me(req);
    user.name = req.body.name;
    await user.save();
    res.json({ user: publicUser(user) });
  });

  router.post('/password', passwordLimiter, validateBody(passwordSchema), async (req, res) => {
    const user = await User.findById(req.userId).select('+passwordHash');
    if (!user) throw new AppError(401, 'Please sign in.');
    if (!user.passwordHash) throw new AppError(400, 'Your account signs in with Google, so there is no password to change.');

    const { currentPassword, newPassword } = req.body;
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new AppError(400, 'Please check the highlighted fields.', { currentPassword: ['That is not your current password.'] });
    }
    if (currentPassword === newPassword) {
      throw new AppError(400, 'Please check the highlighted fields.', { newPassword: ['Choose a password that is different from your current one.'] });
    }
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();
    res.json({ ok: true });
  });

  router.get('/export', exportLimiter, async (req, res) => {
    const user = await me(req);
    const userId = req.userId;

    const [personal, budgets, rules, trips, incomeRows, holdings, investTxs, sips, goals, liabilities] = await Promise.all([
      PersonalExpense.find({ userId }).sort({ date: -1, _id: -1 }).limit(EXPORT_LIMIT),
      Budget.find({ userId }),
      RecurringExpense.find({ userId }),
      Trip.find({ 'members.userId': userId }).limit(MAX_TRIPS_EXPORTED),
      Income.find({ userId }).sort({ date: -1, _id: -1 }).limit(EXPORT_LIMIT),
      Holding.find({ userId }),
      InvestmentTransaction.find({ userId }).sort({ date: -1, _id: -1 }),
      SipPlan.find({ userId }),
      Goal.find({ userId }),
      Liability.find({ userId }),
    ]);

    const tripIds = trips.map((t) => sid(t._id));
    const [tripExpenses, tripSettlements] = tripIds.length
      ? await Promise.all([TripExpense.find({ tripId: { $in: tripIds } }).sort({ date: -1, _id: -1 }), TripSettlement.find({ tripId: { $in: tripIds } }).sort({ createdAt: -1, _id: -1 })])
      : [[], []];

    const tripsOut = trips.map((t) => {
      const names = new Map(t.members.map((m) => [sid(m._id), m.name]));
      const name = (id) => names.get(sid(id)) ?? 'Unknown';
      const mine = t.members.find((m) => m.userId && sid(m.userId) === sid(userId));
      return {
        name: t.name,
        youAre: mine ? mine.name : null,
        members: t.members.map((m) => m.name),
        expenses: tripExpenses
          .filter((e) => sid(e.tripId) === sid(t._id))
          .map((e) => ({ date: e.date, name: e.name, amountPaise: e.amountPaise, category: e.category, paidBy: name(e.payerMemberId), splitMode: e.splitMode, shares: e.shares.map((s) => ({ member: name(s.memberId), paise: s.paise })) })),
        payments: tripSettlements
          .filter((s) => sid(s.tripId) === sid(t._id))
          .map((s) => ({ date: day(s.settledAt ?? s.createdAt), from: name(s.fromMemberId), to: name(s.toMemberId), amountPaise: s.amountPaise })),
      };
    });

    const today = utcToday();
    const backup = {
      format: 'settlr-backup-v1',
      exportedAt: new Date().toISOString(),
      note: 'All amounts are in paise (100 paise = 1 rupee).',
      profile: { name: user.name, email: user.email },
      personalExpenses: personal.map((e) => ({ date: e.date, name: e.name, amountPaise: e.amountPaise, category: e.category, recurring: Boolean(e.recurringId) })),
      budgets: budgets.map((b) => ({ key: b.key, limitPaise: b.limitPaise })),
      recurringExpenses: rules.map((r) => ({ name: r.name, amountPaise: r.amountPaise, category: r.category, frequency: r.frequency, startDate: r.startDate, endDate: r.endDate ?? null, nextDate: r.nextDate, active: r.active })),
      trips: tripsOut,
      income: incomeRows.map((i) => ({ date: i.date, source: i.source, amountPaise: i.amountPaise, category: i.category })),
      investments: holdings.map((h) => ({
        name: h.name,
        type: h.type,
        valuePaise: h.valuePaise,
        valueDate: h.valueDate,
        goal: h.goalId ? goals.find((g) => sid(g._id) === sid(h.goalId))?.name ?? null : null,
        transactions: investTxs.filter((t) => sid(t.holdingId) === sid(h._id)).map((t) => ({ date: t.date, kind: t.kind, amountPaise: t.amountPaise, note: t.note ?? null, fromSip: Boolean(t.sipId) })),
        sipPlans: sips.filter((p) => sid(p.holdingId) === sid(h._id)).map((p) => ({ amountPaise: p.amountPaise, frequency: p.frequency, startDate: p.startDate, endDate: p.endDate ?? null, nextDate: p.nextDate, active: p.active })),
      })),
      goals: goals.map((g) => ({ name: g.name, targetPaise: g.targetPaise, targetDate: g.targetDate ?? null })),
      liabilities: liabilities.map((l) => ({ name: l.name, type: l.type, outstandingPaise: l.outstandingPaise })),
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="settlr-backup-${today}.json"`);
    res.send(JSON.stringify(backup, null, 2));
  });

  return router;
}

export default createAccountRouter({
  User: RealUser,
  PersonalExpense: RealPersonal,
  Budget: RealBudget,
  RecurringExpense: RealRecurring,
  Trip: RealTrip,
  TripExpense: RealTripExpense,
  TripSettlement: RealTripSettlement,
  Income: RealIncome,
  Holding: RealHolding,
  InvestmentTransaction: RealInvestmentTransaction,
  SipPlan: RealSipPlan,
  Goal: RealGoal,
  Liability: RealLiability,
});
