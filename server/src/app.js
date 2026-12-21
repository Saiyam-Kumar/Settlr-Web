/**
 * FILE: server/src/app.js
 *
 * WHAT:  Builds the Express application: the middleware chain and the routes.
 *        It exports a function createApp() that RETURNS the app (it does not start it).
 *
 * WHY:   Keeping "build the app" separate from "start the server" (server.js) means
 *        our tests can create the app and send fake requests to it without opening
 *        a port or connecting to the database.
 *
 * HOW IT'S BUILT: every request flows through the middleware IN THE ORDER we
 *        register them, like an assembly line:
 *          helmet  -> adds security headers
 *          cors    -> allows our React app's address to call us, with cookies
 *          json    -> turns the request body into a JavaScript object (max 100kb)
 *          cookies -> lets us read cookies (the login session)
 *          routes  -> the actual API endpoints
 *          notFound / errorHandler -> must be LAST
 *
 * CONNECTS TO: server.js calls createApp(). Each feature adds one line in the routes block.
 */
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import authRoutes from './routes/auth.js';
import personalRoutes from './routes/personal.js'; // personal expenses
import tripRoutes from './routes/trips.js'; // shared trips
import accountRoutes from './routes/account.js'; // NEW (Drop 3): profile, password, backup
import analyticsRoutes from './routes/analytics.js'; // NEW (Drop 3)
import budgetRoutes from './routes/budgets.js'; // NEW (Drop 3)
import goalRoutes from './routes/goals.js'; // NEW (Drop 4)
import incomeRoutes from './routes/income.js'; // NEW (Drop 4)
import investmentRoutes from './routes/investments.js'; // NEW (Drop 4)
import netWorthRoutes from './routes/networth.js'; // NEW (Drop 4)
import recurringRoutes from './routes/recurring.js'; // NEW (Drop 3)
import { errorHandler, notFound } from './middleware/error.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by'); // don't advertise that we use Express
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true })); // credentials: true = allow cookies
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // A simple "is the server alive?" endpoint. Hosting platforms use this too.
  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'settlr-api' }));

  // ---- Route files plug in here: one line per feature ----
  app.use('/api/auth', authRoutes); // everything in routes/auth.js starts with /api/auth
  app.use('/api/personal-expenses', personalRoutes); // everything in routes/personal.js starts with /api/personal-expenses
  app.use('/api/trips', tripRoutes); // everything in routes/trips.js starts with /api/trips
  app.use('/api/budgets', budgetRoutes);
  app.use('/api/recurring', recurringRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/account', accountRoutes);
  app.use('/api/income', incomeRoutes);
  app.use('/api/investments', investmentRoutes);
  app.use('/api/goals', goalRoutes);
  app.use('/api/networth', netWorthRoutes);

  app.use(notFound); // no route matched: 404
  app.use(errorHandler); // catches every error: must be the very last
  return app;
}
