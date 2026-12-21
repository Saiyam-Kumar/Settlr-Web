/**
 * FILE: server/src/routes/goals.js
 *
 * WHAT:  Savings goals (mounted at /api/goals):
 *
 *   GET    /                  every goal with its progress, plus your holdings (for the "link" screen)
 *   POST   /                  new goal.        body { name, targetPaise, targetDate? }
 *   PUT    /:id               change a goal    (same body)
 *   DELETE /:id               delete a goal (its holdings are kept, just unlinked)
 *   PUT    /:id/holdings      choose which holdings count towards it.   body { holdingIds: [...] }
 *
 * SAVED = the current value of the linked holdings (lib/goals.js). A holding counts for ONE goal:
 * linking it here moves it away from any other goal it was on.
 * SECURITY: requireAuth; every query includes req.userId; holdingIds that are not yours are refused.
 */
import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { goalProgress } from '../lib/goals.js';
import { summarizePortfolio } from '../lib/investments.js';
import { makeSipCatchUp } from '../lib/recurringRun.js';
import { MAX_GOALS } from '../lib/wealthConstants.js';
import { goalHoldingsSchema, goalSchema } from '../lib/wealthSchemas.js';
import { requireAuth } from '../middleware/auth.js';
import { logCatchUpError } from '../middleware/catchUp.js';
import { validateBody } from '../middleware/validate.js';
import { Goal as RealGoal } from '../models/Goal.js';
import { Holding as RealHolding } from '../models/Holding.js';
import { InvestmentTransaction as RealTx } from '../models/InvestmentTransaction.js';
import { SipPlan as RealSip } from '../models/SipPlan.js';

const isId = (x) => /^[a-f\d]{24}$/i.test(String(x));
const sid = String;

export function createGoalsRouter({ Goal, Holding, InvestmentTransaction, SipPlan }) {
  const router = Router();
  router.use(requireAuth);
  const catchUp = makeSipCatchUp({ SipPlan, InvestmentTransaction }, logCatchUpError);

  async function picture(req) {
    const [goals, holdings, transactions] = await Promise.all([
      Goal.find({ userId: req.userId }),
      Holding.find({ userId: req.userId }),
      InvestmentTransaction.find({ userId: req.userId }),
    ]);
    const rows = summarizePortfolio({ holdings, transactions, today: req.today }).holdings;
    const progress = goals
      .map((g) => goalProgress(g, rows.filter((h) => h.goalId === sid(g._id)), req.today))
      .sort((a, b) => (a.targetDate ?? '9999') < (b.targetDate ?? '9999') ? -1 : (a.targetDate ?? '9999') > (b.targetDate ?? '9999') ? 1 : a.name.localeCompare(b.name));
    return { goals: progress, holdings: rows.map((h) => ({ id: h.id, name: h.name, type: h.type, valuePaise: h.valuePaise, goalId: h.goalId })) };
  }

  async function findGoal(req) {
    if (!isId(req.params.id)) throw new AppError(404, 'Goal not found.');
    const goal = await Goal.findOne({ _id: req.params.id, userId: req.userId });
    if (!goal) throw new AppError(404, 'Goal not found.');
    return goal;
  }

  router.get('/', async (req, res) => {
    await catchUp(req);
    res.json(await picture(req));
  });

  router.post('/', validateBody(goalSchema), async (req, res) => {
    await catchUp(req);
    if ((await Goal.countDocuments({ userId: req.userId })) >= MAX_GOALS) throw new AppError(409, `You can have at most ${MAX_GOALS} goals.`);
    await Goal.create({ userId: req.userId, name: req.body.name, targetPaise: req.body.targetPaise, targetDate: req.body.targetDate ?? undefined });
    res.status(201).json(await picture(req));
  });

  router.put('/:id', validateBody(goalSchema), async (req, res) => {
    const goal = await findGoal(req);
    await catchUp(req);
    goal.name = req.body.name;
    goal.targetPaise = req.body.targetPaise;
    goal.targetDate = req.body.targetDate ?? undefined;
    await goal.save();
    res.json(await picture(req));
  });

  router.delete('/:id', async (req, res) => {
    const goal = await findGoal(req);
    await catchUp(req);
    const linked = await Holding.find({ userId: req.userId, goalId: goal._id });
    for (const h of linked) {
      h.goalId = undefined;
      await h.save();
    }
    await goal.deleteOne();
    res.json(await picture(req));
  });

  router.put('/:id/holdings', validateBody(goalHoldingsSchema), async (req, res) => {
    const goal = await findGoal(req);
    await catchUp(req);
    const wanted = new Set(req.body.holdingIds.map(sid));
    const mine = await Holding.find({ userId: req.userId });
    const mineIds = new Set(mine.map((h) => sid(h._id)));
    if ([...wanted].some((hid) => !mineIds.has(hid))) {
      throw new AppError(400, 'Please check the highlighted fields.', { holdingIds: ['One of those holdings was not found.'] });
    }
    for (const h of mine) {
      const inGoal = h.goalId && sid(h.goalId) === sid(goal._id);
      if (wanted.has(sid(h._id)) && !inGoal) {
        h.goalId = goal._id; // a holding counts for one goal: this moves it here
        await h.save();
      } else if (!wanted.has(sid(h._id)) && inGoal) {
        h.goalId = undefined;
        await h.save();
      }
    }
    res.json(await picture(req));
  });

  return router;
}

export default createGoalsRouter({ Goal: RealGoal, Holding: RealHolding, InvestmentTransaction: RealTx, SipPlan: RealSip });
