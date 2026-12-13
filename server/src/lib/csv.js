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
function safeCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  // Wrap in quotes (and double any quotes inside) if the cell has a comma, quote or newline
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const row = (cells) => cells.map(safeCell).join(',') + '\r\n';

export function personalExpensesCsv(expenses) {
  let out = '\uFEFF' + row(['Date', 'Name', 'Category', 'Amount (INR)']);
  for (const e of expenses) {
    out += row([e.date, e.name, e.category, (e.amountPaise / 100).toFixed(2)]);
  }
  return out;
}
