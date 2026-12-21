/**
 * FILE: server/src/routes/networth.js
 *
 * WHAT:  Net worth = what you OWN minus what you OWE (mounted at /api/networth):
 *
 *   GET    /                     net worth now, what you own by type, what you owe, and the history
 *   POST   /liabilities          add something you owe.  body { name, type, outstandingPaise }
 *   PUT    /liabilities/:id      update it (usually the amount still owed)
 *   DELETE /liabilities/:id      remove it (for example, the loan is paid off)
 *
 * WHAT YOU OWN is the total current value of your holdings (including any "Cash / bank" holdings).
 * Every time this is loaded, this month's figure is saved as a snapshot (one per month, the latest
 * wins), which is how the history line builds up. Months you never open are gaps; Settlr cannot know
 * what you were worth before you started using it.
 *
 * SECURITY: requireAuth; every query includes req.userId.
 */
import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { monthOf } from '../lib/calendar.js';
import { summarizePortfolio } from '../lib/investments.js';
import { makeSipCatchUp } from '../lib/recurringRun.js';
import { MAX_LIABILITIES } from '../lib/wealthConstants.js';
import { liabilitySchema } from '../lib/wealthSchemas.js';
import { requireAuth } from '../middleware/auth.js';
import { logCatchUpError } from '../middleware/catchUp.js';
import { validateBody } from '../middleware/validate.js';
import { Holding as RealHolding } from '../models/Holding.js';
import { InvestmentTransaction as RealTx } from '../models/InvestmentTransaction.js';
import { Liability as RealLiability } from '../models/Liability.js';
import { NetWorthSnapshot as RealSnapshot } from '../models/NetWorthSnapshot.js';
import { SipPlan as RealSip } from '../models/SipPlan.js';

const isId = (x) => /^[a-f\d]{24}$/i.test(String(x));
const liabilityJSON = (l) => ({ id: String(l._id), name: l.name, type: l.type, outstandingPaise: l.outstandingPaise });
const HISTORY_MONTHS = 36;

export function createNetWorthRouter({ Holding, InvestmentTransaction, SipPlan, Liability, NetWorthSnapshot }) {
  const router = Router();
  router.use(requireAuth);
  const catchUp = makeSipCatchUp({ SipPlan, InvestmentTransaction }, logCatchUpError);

  async function picture(req) {
    const [holdings, transactions, liabilities] = await Promise.all([
      Holding.find({ userId: req.userId }),
      InvestmentTransaction.find({ userId: req.userId }),
      Liability.find({ userId: req.userId }),
    ]);
    const { totals, allocation } = summarizePortfolio({ holdings, transactions, today: req.today });
    const assetsPaise = totals.valuePaise;
    const liabilitiesPaise = liabilities.reduce((s, l) => s + l.outstandingPaise, 0);

    // remember this month's figure (one row per month; the latest look wins)
    await NetWorthSnapshot.findOneAndUpdate(
      { userId: req.userId, month: monthOf(req.today) },
      { $set: { assetsPaise, liabilitiesPaise } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    const snaps = await NetWorthSnapshot.find({ userId: req.userId });
    const history = snaps
      .sort((a, b) => (a.month < b.month ? -1 : 1))
      .slice(-HISTORY_MONTHS)
      .map((s) => ({ month: s.month, assetsPaise: s.assetsPaise, liabilitiesPaise: s.liabilitiesPaise, netWorthPaise: s.assetsPaise - s.liabilitiesPaise }));

    return {
      assetsPaise,
      liabilitiesPaise,
      netWorthPaise: assetsPaise - liabilitiesPaise,
      assets: allocation,
      liabilities: liabilities.map(liabilityJSON).sort((a, b) => b.outstandingPaise - a.outstandingPaise),
      history,
    };
  }

  router.get('/', async (req, res) => {
    await catchUp(req);
    res.json(await picture(req));
  });

  router.post('/liabilities', validateBody(liabilitySchema), async (req, res) => {
    await catchUp(req);
    if ((await Liability.countDocuments({ userId: req.userId })) >= MAX_LIABILITIES) throw new AppError(409, `You can track at most ${MAX_LIABILITIES} liabilities.`);
    await Liability.create({ userId: req.userId, ...req.body });
    res.status(201).json(await picture(req));
  });

  async function findLiability(req) {
    if (!isId(req.params.id)) throw new AppError(404, 'Liability not found.');
    const l = await Liability.findOne({ _id: req.params.id, userId: req.userId });
    if (!l) throw new AppError(404, 'Liability not found.');
    return l;
  }

  router.put('/liabilities/:id', validateBody(liabilitySchema), async (req, res) => {
    const l = await findLiability(req);
    await catchUp(req);
    Object.assign(l, req.body);
    await l.save();
    res.json(await picture(req));
  });

  router.delete('/liabilities/:id', async (req, res) => {
    const l = await findLiability(req);
    await catchUp(req);
    await l.deleteOne();
    res.json(await picture(req));
  });

  return router;
}

export default createNetWorthRouter({
  Holding: RealHolding,
  InvestmentTransaction: RealTx,
  SipPlan: RealSip,
  Liability: RealLiability,
  NetWorthSnapshot: RealSnapshot,
});
