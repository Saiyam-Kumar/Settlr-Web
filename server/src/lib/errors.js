/**
 * FILE: server/src/lib/errors.js
 *
 * WHAT:  A tiny custom error type called AppError.
 *
 * WHY:   Some errors are "expected" and safe to show the user, like "Email already
 *        exists" (status 409) or "Please sign in" (status 401). Others are real
 *        bugs we must NOT leak. By throwing AppError for the expected ones, the
 *        error handler (next file) can tell the two kinds apart.
 *
 * HOW IT'S BUILT: a class that extends JavaScript's built-in Error and adds
 *        `status` (the HTTP code) and optional `fields` (per-field messages for forms).
 *
 * USAGE LATER:  throw new AppError(404, 'Expense not found.');
 *
 * CONNECTS TO: thrown in routes and middleware; caught by middleware/error.js.
 */
export class AppError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status; // HTTP status code, e.g. 400, 401, 404, 409
    this.fields = fields; // optional: { email: ['Enter a valid email'] }
  }
}