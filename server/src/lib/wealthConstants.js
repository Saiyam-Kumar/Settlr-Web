/**
 * FILE: server/src/lib/wealthConstants.js
 *
 * WHAT:  The fixed lists used by income, investments, goals and net worth. Kept in ONE place so the
 *        models, the request checks and the tests can never disagree about what is allowed.
 *        (The browser has its own copy of the labels in client/src/lib/wealth.js.)
 */
export const INCOME_CATEGORIES = ['Salary', 'Business', 'Interest', 'Gift', 'Other'];

// What kind of holding it is. Only used for grouping and the allocation chart; it never changes the maths.
export const HOLDING_TYPES = ['MUTUAL_FUND', 'STOCK', 'FD', 'ETF', 'GOLD', 'PROVIDENT', 'CRYPTO', 'CASH', 'OTHER'];

export const LIABILITY_TYPES = ['Home loan', 'Car loan', 'Education loan', 'Personal loan', 'Credit card', 'Other'];

export const TX_KINDS = ['BUY', 'SELL']; // BUY = money you put in, SELL = money you took out

export const MAX_HOLDINGS = 100;
export const MAX_SIPS = 20;
export const MAX_GOALS = 20;
export const MAX_LIABILITIES = 20;
export const EARLIEST_DATE = '1990-01-01'; // older than this is almost certainly a typo
