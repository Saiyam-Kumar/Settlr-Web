/**
 * FILE: server/src/middleware/error.js
 *
 * WHAT:  Two "middleware" functions that run at the END of every request:
 *          - notFound:     handles URLs that do not exist (404)
 *          - errorHandler: catches every error and turns it into a clean JSON reply
 *
 * WHY:   Without this, errors would show ugly HTML pages or leak internal details
 *        (file paths, database messages) to the browser. Now every failure has the
 *        same shape:  { "message": "..." }  which our React app can display.
 *
 * HOW IT'S BUILT:
 *   - Express knows a function is an ERROR handler because it takes four
 *     arguments (err, req, res, next). All four must be listed even if unused.
 *   - In Express 5, if an async route throws, Express automatically passes the
 *     error here. We never need try/catch in every route.
 *   - Order matters: app.js registers these LAST, after all the routes.
 *
 * CONNECTS TO: registered in app.js. Uses AppError from lib/errors.js.
 */
import { AppError } from '../lib/errors.js';
import { isProd } from '../config/env.js';

// Runs when no route matched the URL
export function notFound(_req, _res, next) {
  next(new AppError(404, 'Not found.'));
}

// Runs whenever anything calls next(error) or throws
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  // 1. Expected errors we threw ourselves: safe to show
  if (err instanceof AppError) {
    return res.status(err.status).json({ message: err.message, fields: err.fields });
  }
  // 2. The browser sent broken JSON
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid JSON.' });
  }
  // 3. MongoDB "duplicate key" (for example registering the same email twice)
  if (err?.code === 11000) {
    return res.status(409).json({ message: 'That already exists.' });
  }
  // 4. A real bug. Log it for us; in production hide the details from the user
  console.error(err);
  res.status(500).json({ message: isProd ? 'Something went wrong.' : err.message });
}