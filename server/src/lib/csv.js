/**
 * FILE: server/src/lib/csv.js
 *
 * WHAT:  personalExpensesCsv(expenses) builds the text of a CSV file (opens in Excel
 *        or Google Sheets).
 *
 * TWO DETAILS THAT MATTER:
 *   1. "\uFEFF" at the start is a byte-order mark. It tells Excel the file is UTF-8, so
 *      names and the ₹ sign display correctly.
 *   2. FORMULA INJECTION: if a cell starts with = + - or @, Excel treats it as a formula.
 *      An attacker could name an expense =HYPERLINK("http://evil") and it would run when
 *      someone opens the export. We put a ' in front of such cells to make them plain text.
 *
 * CONNECTS TO: routes/personal.js (GET /api/personal-expenses/export.csv).
 */
export function safeCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  // Wrap in quotes (and double any quotes inside) if the cell has a comma, quote or newline
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const csvRow = (cells) => cells.map(safeCell).join(',') + '\r\n';

export function personalExpensesCsv(expenses) {
  let out = '\uFEFF' + csvRow(['Date', 'Name', 'Category', 'Amount (INR)']);
  for (const e of expenses) {
    out += csvRow([e.date, e.name, e.category, (e.amountPaise / 100).toFixed(2)]);
  }
  return out;
}

/** tripReportCsv: a whole trip as one CSV: every expense, each member's balance, who pays whom. `names` maps member id -> name. */
export function tripReportCsv({ tripName, expenses, balances, transfers, names }) {
  const rupees = (paise) => (paise / 100).toFixed(2);
  let out = '\uFEFF' + csvRow(['Settlr trip report', tripName]) + csvRow([]);

  out += csvRow(['EXPENSES']);
  out += csvRow(['Date', 'Name', 'Category', 'Amount (INR)', 'Paid by', 'Split', 'Split between']);
  for (const e of expenses) {
    out += csvRow([e.date, e.name, e.category, rupees(e.amountPaise), names.get(String(e.payerMemberId)) ?? '', e.splitMode, e.shares.length]);
  }
  out += csvRow([]);

  out += csvRow(['BALANCES (positive = should receive)']);
  out += csvRow(['Member', 'Paid', 'Share', 'Net balance']);
  for (const b of balances) out += csvRow([b.name, rupees(b.paid), rupees(b.share), rupees(b.paise)]);
  out += csvRow([]);

  out += csvRow(['WHO PAYS WHOM']);
  out += csvRow(['From', 'To', 'Amount (INR)']);
  for (const t of transfers) out += csvRow([t.fromName, t.toName, rupees(t.paise)]);
  return out;
}
