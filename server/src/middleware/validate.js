/**
 * FILE: server/src/middleware/validate.js
 *
 * WHAT:  validateBody(schema) returns a middleware that checks req.body against a
 *        zod schema BEFORE the route runs.
 *
 * WHY:   Never trust data from the browser. If a field is missing or invalid we stop
 *        right here with a 400 error that lists the problem per field, which the React
 *        form can show next to the input. The route itself only ever sees clean data.
 *
 * HOW IT'S BUILT:
 *   - schema.safeParse(body) returns { success, data } or { success: false, error }.
 *   - On failure: next(new AppError(400, ..., fieldErrors)) -> error handler -> JSON.
 *   - On success: we REPLACE req.body with the cleaned data. zod has trimmed
 *     spaces, lowercased emails, and dropped any extra fields the user tried to add.
 *
 * USAGE:  router.post('/register', validateBody(registerSchema), handler)
 *
 * CONNECTS TO: used by routes/auth.js now, and by every route that accepts data later.
 */
import { z } from 'zod';
import { AppError } from '../lib/errors.js';

export const validateBody = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const fields = z.flattenError(result.error).fieldErrors; // { email: ['Enter a valid email'] }
    return next(new AppError(400, 'Please check the highlighted fields.', fields));
  }
  req.body = result.data; // cleaned data
  next();
};