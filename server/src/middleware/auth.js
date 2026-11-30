/**
 * FILE: server/src/middleware/auth.js
 *
 * WHAT:  Everything about the login SESSION:
 *          startSession(res, userId)  after a successful login, give the browser a "pass"
 *          endSession(res)            logout, take the pass away
 *          requireAuth                a gate placed in front of private routes
 *
 * HOW A SESSION WORKS (the important idea):
 *   1. After login we create a TOKEN (a JWT): a small piece of text containing the
 *      user's id, SIGNED with our secret JWT_SECRET. Nobody can change it without
 *      us noticing, because they don't know the secret.
 *   2. We put the token in a COOKIE marked httpOnly. That means JavaScript in the page
 *      cannot read it, so even if an attacker injects a script (XSS) they cannot steal
 *      the login. The browser automatically sends the cookie with every request.
 *   3. requireAuth reads the cookie, verifies the signature, and sets req.userId.
 *      Private routes then know WHO is asking.
 *
 * COOKIE SETTINGS:
 *   httpOnly  JavaScript cannot read it
 *   sameSite  'lax': the cookie is not sent on requests started by other websites
 *   secure    only over HTTPS (switched on in production)
 *   maxAge    7 days
 *
 * CONNECTS TO: routes/auth.js calls startSession and endSession. From Stage 6 onward,
 *              every private route starts with router.use(requireAuth).
 */
import jwt from 'jsonwebtoken';
import { env, isProd } from '../config/env.js';
import { AppError } from '../lib/errors.js';

const COOKIE = 'token';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function startSession(res, userId) {
  // sub ("subject") is the standard JWT field for "who this token is about"
  const token = jwt.sign({ sub: String(userId) }, env.JWT_SECRET, { expiresIn: '7d' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: WEEK_MS });
}

export function endSession(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: isProd });
}

// The gate: put it in front of any route that needs a signed-in user
export function requireAuth(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next(new AppError(401, 'Please sign in.'));
  try {
    req.userId = jwt.verify(token, env.JWT_SECRET).sub; // throws if fake or expired
    next();
  } catch {
    next(new AppError(401, 'Your session has expired. Please sign in again.'));
  }
}