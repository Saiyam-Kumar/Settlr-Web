/**
 * FILE: client/src/lib/wealth.js
 *
 * WHAT:  Labels, colours and small formatting helpers for income, investments, goals and net worth.
 *        (The server has its own list of allowed values in server/src/lib/wealthConstants.js; if you add a
 *        holding type there, add its label and colour here.)
 */
import { parseRupeesToPaise } from './money.js';

export const INCOME_CATEGORIES = ['Salary', 'Business', 'Interest', 'Gift', 'Other'];
export const LIABILITY_TYPES = ['Home loan', 'Car loan', 'Education loan', 'Personal loan', 'Credit card', 'Other'];

export const HOLDING_TYPES = {
  MUTUAL_FUND: { label: 'Mutual fund', color: '#6366f1' },
  STOCK: { label: 'Stock', color: '#0ea5e9' },
  FD: { label: 'Fixed deposit', color: '#10b981' },
  ETF: { label: 'ETF', color: '#84cc16' },
  GOLD: { label: 'Gold', color: '#f59e0b' },
  PROVIDENT: { label: 'PPF / EPF', color: '#8b5cf6' },
  CRYPTO: { label: 'Crypto', color: '#ec4899' },
  CASH: { label: 'Cash / bank', color: '#14b8a6' },
  OTHER: { label: 'Other', color: '#64748b' },
};
export const typeLabel = (type) => HOLDING_TYPES[type]?.label ?? type;
export const typeColor = (type) => HOLDING_TYPES[type]?.color ?? '#64748b';

/** "12.5" -> 1250 paise. Unlike parseRupeesToPaise, zero is accepted when allowZero is true (a holding can be worth nothing). */
export function rupeesToPaise(text, { allowZero = false } = {}) {
  const trimmed = String(text ?? '').trim().replace(/,/g, '');
  if (allowZero && /^0+(\.0{1,2})?$/.test(trimmed)) return 0;
  return parseRupeesToPaise(trimmed);
}

/** 1234500 -> "₹12,345", 1234500000 -> "₹1.23 Cr" (Indian lakh/crore units, for tight spaces like chart labels). */
export function formatCompactINR(paise) {
  const rupees = paise / 100;
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? '-' : '';
  const trim = (n) => String(Number(n.toFixed(2)));
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)} Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)} L`;
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

/** "+₹1,200.00", "-₹300.00" */
export const signedINR = (paise, format) => (paise > 0 ? `+${format(paise)}` : format(paise));

/** "+12.3%", "-4.5%", "0%" */
export const signedPercent = (p) => (p === null || p === undefined ? '' : `${p > 0 ? '+' : ''}${p}%`);

export const gainClass = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
