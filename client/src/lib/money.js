/**
 * FILE: client/src/lib/money.js
 *
 * WHAT:  Rupee helpers for the screen (same rules as the server's lib/money.js):
 *          formatINR(paise)           25050 -> "₹250.50", 123456750 -> "₹12,34,567.50"
 *          parseRupeesToPaise(text)   "1,200.50" -> 120050, or null if the text is invalid
 *
 * WHY:   All money is stored as whole PAISE (integers), so it never drifts. We only convert
 *        to rupees for display, and back to paise when the user types an amount.
 */
export function formatINR(paise) {
  const negative = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, '0');

  const digits = String(rupees);
  let grouped = digits;
  if (digits.length > 3) {
    const lastThree = digits.slice(-3);
    // Indian grouping: last 3 digits together, then groups of 2 (12,34,567)
    const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${head},${lastThree}`;
  }
  return `${negative ? '-' : ''}₹${grouped}.${rest}`;
}

export function parseRupeesToPaise(text) {
  if (typeof text !== 'string' && typeof text !== 'number') return null;
  const cleaned = String(text).trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null; // digits with at most 2 decimals
  const paise = Math.round(Number(cleaned) * 100);
  return paise > 0 ? paise : null;
}
