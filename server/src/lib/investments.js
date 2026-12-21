/**
 * FILE: server/src/lib/investments.js
 *
 * WHAT:  The maths for holdings and your portfolio. No database in here: give it holdings and
 *        transactions, it gives back numbers. That makes it easy to test thoroughly.
 *
 * THE IDEAS (all amounts are whole paise):
 *
 *   CURRENT VALUE   what you last told us it was worth (valuePaise on valueDate), plus money you put in
 *                   AFTER that valuation, minus money you took out AFTER it. Floor of zero.
 *                   "After" = dated later than valueDate, OR dated on valueDate itself but entered after the
 *                   moment you typed the value (valueSetAt). Anything dated earlier, or entered before the
 *                   value was typed, is assumed to be inside the value you typed.
 *
 *   INVESTED        everything you put in (BUY)            WITHDRAWN   everything you took out (SELL)
 *
 *   GAIN            current value + withdrawn - invested.   (If you put in 100, took out 30 and it is worth
 *                   90 now, you are up 20: 90 + 30 - 100.)  GAIN % = gain / invested.
 *
 *   ANNUAL RETURN   XIRR: the yearly rate that makes all your deposits and withdrawals, plus today's value,
 *                   balance to zero. It is what lets you compare a fund you bought last month with one you
 *                   have held for five years. Settlr shows it only when the money has been in for 30+
 *                   days; a one-week "annual return" is meaningless.
 *
 *   NO COST BASIS   if a holding has no recorded purchases (you only typed a value), there is no
 *                   "invested" figure, so gain and returns are left empty (null) rather than guessed.
 *                   Its value still counts in the portfolio total and in net worth.
 *
 * Settlr records what YOU enter. It does not fetch prices and it is not financial advice.
 */
import { daysBetween } from './calendar.js';

export const MIN_DAYS_FOR_ANNUAL_RETURN = 30;

/** Did this transaction happen AFTER the valuation, so that it changes the value? */
export function isAfterValuation(holding, t) {
  if (t.date > holding.valueDate) return true;
  if (t.date < holding.valueDate) return false;
  // same day: only the order they were ENTERED in can tell (a missing timestamp counts as "inside")
  return Boolean(t.createdAt && holding.valueSetAt && new Date(t.createdAt) > new Date(holding.valueSetAt));
}

export function currentValue(holding, transactions) {
  let value = holding.valuePaise;
  for (const t of transactions) {
    if (isAfterValuation(holding, t)) value += t.kind === 'BUY' ? t.amountPaise : -t.amountPaise;
  }
  return Math.max(0, value);
}

/**
 * XIRR. flows = [{ date: "YYYY-MM-DD", paise }]: money you PAID is negative, money you GOT (or the
 * current value) is positive. Returns the yearly rate as a fraction (0.12 = 12%), or null when it
 * cannot be worked out (needs both an outflow and an inflow, spanning at least 30 days).
 * Solved by bisection: slower than Newton's method but it cannot fail to converge or wander off.
 */
export function xirr(flows) {
  const usable = flows.filter((f) => f.paise !== 0);
  if (!usable.some((f) => f.paise < 0) || !usable.some((f) => f.paise > 0)) return null;
  const dates = usable.map((f) => f.date).sort();
  if (daysBetween(dates[0], dates[dates.length - 1]) < MIN_DAYS_FOR_ANNUAL_RETURN) return null;

  const start = dates[0];
  const years = usable.map((f) => daysBetween(start, f.date) / 365);
  const npv = (rate) => usable.reduce((sum, f, i) => sum + f.paise / (1 + rate) ** years[i], 0);

  let lo = -0.9999;
  let hi = 1000; // 100,000% a year: far beyond anything real
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid;
    else lo = mid;
    if (hi - lo < 1e-10) break;
  }
  return (lo + hi) / 2;
}

/** Round to one decimal, halves AWAY from zero, so +12.35 and -12.35 become 12.4 and -12.4 (Math.round alone would give -12.3). */
const roundTenth = (n) => Math.sign(n) * Math.round(Math.abs(n) * 10) / 10;
const toPercent = (fraction) => (fraction === null ? null : roundTenth(fraction * 100)); // 0.1234 -> 12.3

/** The flows for one holding, including today's value as the final inflow. */
function flowsFor(txs, value, today) {
  const flows = txs.map((t) => ({ date: t.date, paise: t.kind === 'BUY' ? -t.amountPaise : t.amountPaise }));
  if (value > 0) flows.push({ date: today, paise: value });
  return flows;
}

/** Everything the screen needs about ONE holding. */
export function holdingFigures(holding, transactions, today) {
  const investedPaise = transactions.filter((t) => t.kind === 'BUY').reduce((s, t) => s + t.amountPaise, 0);
  const withdrawnPaise = transactions.filter((t) => t.kind === 'SELL').reduce((s, t) => s + t.amountPaise, 0);
  const valuePaise = currentValue(holding, transactions);
  const hasBasis = investedPaise > 0;
  const gainPaise = hasBasis ? valuePaise + withdrawnPaise - investedPaise : null;
  const annual = hasBasis ? xirr(flowsFor(transactions, valuePaise, today)) : null;
  const firstDate = transactions.length ? transactions.map((t) => t.date).sort()[0] : null;

  return {
    valuePaise,
    investedPaise,
    withdrawnPaise,
    gainPaise,
    gainPercent: hasBasis ? roundTenth((gainPaise * 100) / investedPaise) : null,
    annualReturnPercent: toPercent(annual),
    firstDate,
  };
}

/** Holdings + transactions in, the portfolio out: each holding, the totals and the allocation by type. */
export function summarizePortfolio({ holdings, transactions, today }) {
  const byHolding = new Map(holdings.map((h) => [String(h._id ?? h.id), []]));
  for (const t of transactions) byHolding.get(String(t.holdingId))?.push(t);

  const rows = holdings.map((h) => {
    const id = String(h._id ?? h.id);
    const txs = byHolding.get(id);
    return {
      id,
      name: h.name,
      type: h.type,
      goalId: h.goalId ? String(h.goalId) : null,
      valueDate: h.valueDate,
      staleDays: Math.max(0, daysBetween(h.valueDate, today)),
      ...holdingFigures(h, txs, today),
    };
  });

  // Gain and return only use holdings where we know what was invested
  const known = rows.filter((r) => r.investedPaise > 0);
  const investedPaise = known.reduce((s, r) => s + r.investedPaise, 0);
  const withdrawnPaise = known.reduce((s, r) => s + r.withdrawnPaise, 0);
  const knownValue = known.reduce((s, r) => s + r.valuePaise, 0);
  const valuePaise = rows.reduce((s, r) => s + r.valuePaise, 0);
  const gainPaise = known.length ? knownValue + withdrawnPaise - investedPaise : null;

  const allFlows = known.flatMap((r) => {
    const h = holdings.find((x) => String(x._id ?? x.id) === r.id);
    return flowsFor(byHolding.get(r.id), currentValue(h, byHolding.get(r.id)), today);
  });

  const totals = {
    valuePaise,
    investedPaise,
    withdrawnPaise,
    gainPaise,
    gainPercent: investedPaise > 0 ? roundTenth((gainPaise * 100) / investedPaise) : null,
    annualReturnPercent: toPercent(known.length ? xirr(allFlows) : null),
  };

  const allocation = Object.entries(
    rows.reduce((acc, r) => ({ ...acc, [r.type]: (acc[r.type] ?? 0) + r.valuePaise }), {}),
  )
    .filter(([, paise]) => paise > 0)
    .map(([type, paise]) => ({ type, valuePaise: paise, percent: valuePaise ? Math.round((paise * 1000) / valuePaise) / 10 : 0 }))
    .sort((a, b) => b.valuePaise - a.valuePaise);

  return { holdings: rows, totals, allocation };
}
