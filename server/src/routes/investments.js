/**
 * FILE: server/src/routes/investments.js
 *
 * WHAT:  Your holdings, what you put in and took out, and your SIP plans (mounted at /api/investments):
 *
 *   GET    /portfolio                          every holding + totals + allocation by type
 *   POST   /holdings                           add a holding (optionally with what you first invested)
 *   PUT    /holdings/:id                       rename / change its type
 *   DELETE /holdings/:id                       delete it, with its transactions and SIP plans
 *   GET    /holdings/:id                       one holding: figures, transactions, SIP plans
 *   POST   /holdings/:id/value                 "it is worth ₹X today": your latest valuation
 *   POST   /holdings/:id/transactions          invest more (BUY) or take money out (SELL)
 *   DELETE /holdings/:id/transactions/:txId    remove a transaction
 *   POST   /holdings/:id/sips                  start a SIP plan
 *   PUT    /sips/:sipId                        change amount / end date / pause / resume
 *   DELETE /sips/:sipId                        delete a plan (purchases it already made stay)
 *
 * ANSWERS: portfolio-level calls return the portfolio; holding-level calls return that holding's detail.
 * RULES THAT KEEP NUMBERS HONEST:
 *   - a transaction cannot be dated in the future
 *   - you cannot withdraw more than the holding is worth right now ("update the value first")
 *   - SIP plans add their purchases by themselves whenever you open Settlr (lib/recurringRun.js)
 *   - the math lives in lib/investments.js; this file only loads, checks and saves
 *
 * Settlr records what you tell it. It does not fetch prices, place orders or give financial advice.
 * SECURITY: requireAuth; every query includes req.userId.
 */
import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { anchorsFor } from '../lib/recurrence.js';
import { currentValue, summarizePortfolio } from '../lib/investments.js';
import { applyRuleEdit, assertStartWindow, sipToJSON } from '../lib/ruleEdit.js';
import { makeSipCatchUp } from '../lib/recurringRun.js';
import { MAX_HOLDINGS, MAX_SIPS } from '../lib/wealthConstants.js';
import { holdingCreateSchema, holdingUpdateSchema, sipCreateSchema, sipUpdateSchema, transactionSchema, valueSchema } from '../lib/wealthSchemas.js';
import { formatINR } from '../lib/money.js';
import { requireAuth } from '../middleware/auth.js';
import { logCatchUpError } from '../middleware/catchUp.js';
import { validateBody } from '../middleware/validate.js';
import { Holding as RealHolding } from '../models/Holding.js';
import { InvestmentTransaction as RealTx } from '../models/InvestmentTransaction.js';
import { SipPlan as RealSip } from '../models/SipPlan.js';

const isId = (x) => /^[a-f\d]{24}$/i.test(String(x));
const CHECK = 'Please check the highlighted fields.';
const txJSON = (t) => ({ id: String(t._id), kind: t.kind, amountPaise: t.amountPaise, date: t.date, note: t.note ?? null, sip: Boolean(t.sipId) });
const newestFirst = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(b._id).localeCompare(String(a._id)));

export function createInvestmentsRouter({ Holding, InvestmentTransaction, SipPlan }) {
  const router = Router();
  router.use(requireAuth);
  const catchUp = makeSipCatchUp({ SipPlan, InvestmentTransaction }, logCatchUpError);

  async function portfolio(req) {
    const [holdings, transactions] = await Promise.all([Holding.find({ userId: req.userId }), InvestmentTransaction.find({ userId: req.userId })]);
    return summarizePortfolio({ holdings, transactions, today: req.today });
  }

  async function findHolding(req) {
    if (!isId(req.params.id)) throw new AppError(404, 'Holding not found.');
    const holding = await Holding.findOne({ _id: req.params.id, userId: req.userId });
    if (!holding) throw new AppError(404, 'Holding not found.');
    return holding;
  }

  async function detail(req, holding) {
    const [txs, sips] = await Promise.all([
      InvestmentTransaction.find({ holdingId: holding._id, userId: req.userId }),
      SipPlan.find({ holdingId: holding._id, userId: req.userId }),
    ]);
    const { holdings } = summarizePortfolio({ holdings: [holding], transactions: txs, today: req.today });
    return {
      holding: holdings[0],
      transactions: [...txs].sort(newestFirst).map(txJSON),
      sips: sips.map(sipToJSON).sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1)),
    };
  }

  // ------------------------------------------------------------------ portfolio and holdings
  router.get('/portfolio', async (req, res) => {
    await catchUp(req);
    res.json(await portfolio(req));
  });

  router.post('/holdings', validateBody(holdingCreateSchema), async (req, res) => {
    await catchUp(req); // sets req.today
    const { name, type, valuePaise, investedPaise, investedDate } = req.body;
    if (investedDate && investedDate > req.today) {
      throw new AppError(400, CHECK, { investedDate: ['The date you invested cannot be in the future.'] });
    }
    if (investedDate && !investedPaise) {
      throw new AppError(400, CHECK, { investedPaise: ['Enter how much you invested on that date, or leave the date out.'] });
    }
    if ((await Holding.countDocuments({ userId: req.userId })) >= MAX_HOLDINGS) {
      throw new AppError(409, `You can track at most ${MAX_HOLDINGS} holdings. Delete one you no longer need.`);
    }

    // valueSetAt starts at the very beginning of time and is moved to "now" only AFTER the opening purchase is saved,
    // so that purchase counts as already inside the value you typed (it was entered before the value was "set").
    const holding = await Holding.create({ userId: req.userId, name, type, valuePaise, valueDate: req.today, valueSetAt: new Date(0) });
    if (investedPaise) {
      await InvestmentTransaction.create({ userId: req.userId, holdingId: holding._id, kind: 'BUY', amountPaise: investedPaise, date: investedDate ?? req.today });
    }
    holding.valueSetAt = new Date();
    await holding.save();
    res.status(201).json({ id: String(holding._id), ...(await portfolio(req)) });
  });

  router.put('/holdings/:id', validateBody(holdingUpdateSchema), async (req, res) => {
    const holding = await findHolding(req);
    await catchUp(req);
    holding.name = req.body.name;
    holding.type = req.body.type;
    await holding.save();
    res.json(await portfolio(req));
  });

  router.delete('/holdings/:id', async (req, res) => {
    const holding = await findHolding(req);
    await Promise.all([InvestmentTransaction.deleteMany({ holdingId: holding._id }), SipPlan.deleteMany({ holdingId: holding._id })]);
    await holding.deleteOne();
    await catchUp(req);
    res.json(await portfolio(req));
  });

  router.get('/holdings/:id', async (req, res) => {
    const holding = await findHolding(req);
    await catchUp(req);
    res.json(await detail(req, await Holding.findOne({ _id: holding._id, userId: req.userId })));
  });

  router.post('/holdings/:id/value', validateBody(valueSchema), async (req, res) => {
    const holding = await findHolding(req);
    await catchUp(req); // SIP purchases up to today are in before the valuation date moves to today
    holding.valuePaise = req.body.valuePaise;
    holding.valueDate = req.today;
    holding.valueSetAt = new Date();
    await holding.save();
    res.json(await detail(req, holding));
  });

  // ------------------------------------------------------------------ transactions
  router.post('/holdings/:id/transactions', validateBody(transactionSchema), async (req, res) => {
    const holding = await findHolding(req);
    await catchUp(req);
    const { kind, amountPaise, date, note } = req.body;
    if (date > req.today) throw new AppError(400, CHECK, { date: ['The date cannot be in the future.'] });

    if (kind === 'SELL') {
      const txs = await InvestmentTransaction.find({ holdingId: holding._id, userId: req.userId });
      const worth = currentValue(holding, txs);
      if (amountPaise > worth) {
        throw new AppError(400, CHECK, { amountPaise: [`That is more than this holding is worth right now (${formatINR(worth)}). If it has grown, update its value first.`] });
      }
    }
    await InvestmentTransaction.create({ userId: req.userId, holdingId: holding._id, kind, amountPaise, date, ...(note ? { note } : {}) });
    res.status(201).json(await detail(req, holding));
  });

  router.delete('/holdings/:id/transactions/:txId', async (req, res) => {
    const holding = await findHolding(req);
    if (!isId(req.params.txId)) throw new AppError(404, 'Transaction not found.');
    const result = await InvestmentTransaction.deleteOne({ _id: req.params.txId, holdingId: holding._id, userId: req.userId });
    if (result.deletedCount === 0) throw new AppError(404, 'Transaction not found.');
    await catchUp(req);
    res.json(await detail(req, holding));
  });

  // ------------------------------------------------------------------ SIP plans
  router.post('/holdings/:id/sips', validateBody(sipCreateSchema), async (req, res) => {
    const holding = await findHolding(req);
    await catchUp(req);
    const { amountPaise, frequency, startDate, endDate } = req.body;
    assertStartWindow(startDate, req.today);
    if ((await SipPlan.countDocuments({ userId: req.userId })) >= MAX_SIPS) {
      throw new AppError(409, `You can have at most ${MAX_SIPS} SIP plans. Delete one you no longer need.`);
    }
    await SipPlan.create({ userId: req.userId, holdingId: holding._id, amountPaise, frequency, startDate, endDate: endDate ?? undefined, nextDate: startDate, ...anchorsFor(startDate), active: true });
    const createdNow = await catchUp(req); // a start date of today or earlier adds those purchases now
    res.status(201).json({ ...(await detail(req, holding)), createdNow });
  });

  async function findSip(req) {
    if (!isId(req.params.sipId)) throw new AppError(404, 'SIP plan not found.');
    const sip = await SipPlan.findOne({ _id: req.params.sipId, userId: req.userId });
    if (!sip) throw new AppError(404, 'SIP plan not found.');
    return sip;
  }

  router.put('/sips/:sipId', validateBody(sipUpdateSchema), async (req, res) => {
    const found = await findSip(req);
    await catchUp(req);
    const sip = await SipPlan.findOne({ _id: found._id, userId: req.userId }); // the catch-up may have moved it
    sip.amountPaise = req.body.amountPaise;
    applyRuleEdit(sip, { endDate: req.body.endDate, active: req.body.active }, req.today);
    await sip.save();
    await catchUp(req);
    res.json(await detail(req, await Holding.findOne({ _id: sip.holdingId, userId: req.userId })));
  });

  router.delete('/sips/:sipId', async (req, res) => {
    const sip = await findSip(req);
    const holdingId = sip.holdingId;
    await sip.deleteOne();
    await catchUp(req);
    res.json(await detail(req, await Holding.findOne({ _id: holdingId, userId: req.userId })));
  });

  return router;
}

export default createInvestmentsRouter({ Holding: RealHolding, InvestmentTransaction: RealTx, SipPlan: RealSip });
