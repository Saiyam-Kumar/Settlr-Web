/**
 * FILE: server/src/routes/auth.js
 *
 * WHAT:  The authentication endpoints (all start with /api/auth once mounted in app.js):
 *          POST /register   create an account with email + password
 *          POST /login      sign in with email + password
 *          POST /google     sign in with a Google ID token
 *          POST /logout     sign out
 *          GET  /me         "who am I?" (used by React on page load)
 *
 * SECURITY CHOICES (and why):
 *   - Passwords are HASHED with bcrypt (cost 12). A hash is one-way: we can check a
 *     password against it but never recover the password, so a leaked database does
 *     not leak passwords. The cost makes guessing slow.
 *   - Login says "Invalid email or password" for EVERY failure, so attackers cannot
 *     find out which emails have accounts.
 *   - authLimiter allows 20 attempts per 15 minutes per IP, to slow password guessing.
 *   - Google tokens are verified ON THE SERVER (signature, audience, verified email).
 *     We never trust "I am this Google user" sent by the browser.
 *   - If a Google user's verified email matches an existing account, we link them.
 *
 * HOW A ROUTE IS BUILT:  router.post(path, middleware..., handler)
 *   Express 5 sends any error thrown inside an async handler to our error handler,
 *   so no try/catch is needed here.
 *
 * CONNECTS TO: mounted in app.js. Uses User model, auth.js (sessions), validate.js.
 */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../lib/errors.js';
import { endSession, requireAuth, startSession } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

// null when GOOGLE_CLIENT_ID is not set, then /google answers "not configured"
const googleClient = env.GOOGLE_CLIENT_ID ? new OAuth2Client(env.GOOGLE_CLIENT_ID) : null;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 1000 : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please try again in a few minutes.' },
});

// ---- What a valid request body looks like (zod schemas) ----
const registerSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(80),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email')),
  password: z.string().min(8, 'Use at least 8 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email')),
  password: z.string().min(1, 'Enter your password'),
});

const googleSchema = z.object({ credential: z.string().min(1) });

// ---- POST /api/auth/register ----
router.post('/register', authLimiter, validateBody(registerSchema), async (req, res) => {
  const { name, email, password } = req.body;

  if (await User.exists({ email })) throw new AppError(409, 'An account with this email already exists.');

  const passwordHash = await bcrypt.hash(password, 12); // never store the real password
  const user = await User.create({ name, email, passwordHash });

  startSession(res, user._id); // sign them in straight away
  res.status(201).json({ user: user.toPublic() });
});

// ---- POST /api/auth/login ----
router.post('/login', authLimiter, validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body;
  // passwordHash is hidden by default, so we ask for it explicitly here
  const user = await User.findOne({ email }).select('+passwordHash');

  const invalid = new AppError(401, 'Invalid email or password.'); // same message for every failure
  if (!user?.passwordHash) throw invalid; // no such user, or a Google-only account
  if (!(await bcrypt.compare(password, user.passwordHash))) throw invalid;

  startSession(res, user._id);
  res.json({ user: user.toPublic() });
});

// ---- POST /api/auth/google ----
router.post('/google', authLimiter, validateBody(googleSchema), async (req, res) => {
  if (!googleClient) throw new AppError(501, 'Google sign-in is not configured on this server.');

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: req.body.credential, audience: env.GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch {
    throw new AppError(401, 'Google sign-in failed. Please try again.');
  }
  if (!payload?.email || !payload.email_verified) throw new AppError(401, 'Your Google email is not verified.');

  const email = payload.email.toLowerCase();
  let user = await User.findOne({ $or: [{ googleId: payload.sub }, { email }] });

  if (!user) {
    user = await User.create({ name: payload.name || email.split('@')[0], email, googleId: payload.sub, avatar: payload.picture });
  } else if (!user.googleId) {
    // Same verified email as an existing account: link Google to it
    user.googleId = payload.sub;
    user.avatar ||= payload.picture;
    await user.save();
  }

  startSession(res, user._id);
  res.json({ user: user.toPublic() });
});

// ---- POST /api/auth/logout ----
router.post('/logout', (_req, res) => {
  endSession(res);
  res.json({ ok: true });
});

// ---- GET /api/auth/me ----  (React calls this on page load to see if we are signed in)
router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) throw new AppError(401, 'Please sign in.');
  res.json({ user: user.toPublic() });
});

export default router;