/**
 * FILE: server/src/lib/money.js
 *
 * WHAT:  Two small helpers for rupees:
 *          formatINR(paise)           25050      ->  "₹250.50"
 *          parseRupeesToPaise(text)   "1,200.50" ->  120050   (or null if invalid)
 *
 * WHY:   Settlr stores ALL money as whole PAISE (integers). Decimals like 0.1 cannot
 *        be stored exactly by a computer, so paise would go missing. Integers are exact.
 *        1 rupee = 100 paise, so ₹250.50 is stored as 25050.
 *
 * HOW IT'S BUILT:
 *   formatINR:
 *     - split the paise into rupees and the two-digit remainder
 *     - Indian grouping: the LAST three digits stay together, everything before them
 *       is grouped in twos:  1234567 -> 12,34,567  (this is the "lakh" style)
 *   parseRupeesToPaise:
 *     - remove commas, then accept ONLY digits with at most 2 decimals (the regex)
 *     - "12.345" is rejected, "-5" is rejected, "0" is rejected (must be > 0)
 *     - Math.round fixes floating-point noise: 250.5 * 100 might be 25049.999...
 *
 * CONNECTS TO: later, the expense routes (Stage 6) use parseRupeesToPaise to check
 *              amounts, and the React app (Stage 7) uses a copy of formatINR to show them.
 */

export function formatINR(paise) {
  const negative = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100); // whole rupees
  const rest = String(abs % 100).padStart(2, '0'); // paise part, always 2 digits ("05")

  const digits = String(rupees);
  let grouped = digits;
  if (digits.length > 3) {
    const lastThree = digits.slice(-3);
    // Put a comma before every group of two digits, counting from the right
    const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${head},${lastThree}`;
  }
  return `${negative ? '-' : ''}₹${grouped}.${rest}`;
}

/** "1,200.50" -> 120050. Returns null unless it is a positive amount with at most two decimals. */
export function parseRupeesToPaise(text) {
  if (typeof text !== 'string' && typeof text !== 'number') return null;
  const cleaned = String(text).trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null; // digits, optional .1 or .12
  const paise = Math.round(Number(cleaned) * 100);
  return paise > 0 ? paise : null;
}