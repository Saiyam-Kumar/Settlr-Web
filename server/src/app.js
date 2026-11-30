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
 * CONNECTS TO: server.js calls createApp(). Later stages plug route files in below.
 */
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import authRoutes from './routes/auth.js'; // NEW in Stage 3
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

  // ---- Route files plug in here ----
  app.use('/api/auth', authRoutes); // NEW in Stage 3: everything in routes/auth.js starts with /api/auth
  // Stage 6:  app.use('/api/personal-expenses', personalRoutes);

  app.use(notFound); // no route matched: 404
  app.use(errorHandler); // catches every error: must be the very last
  return app;
}