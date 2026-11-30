/**
 * FILE: server/src/config/env.js
 *
 * WHAT:  Reads the settings from .env, checks they are valid, and exports them as
 *        one object called `env` that the rest of the app imports.
 *
 * WHY:   If a setting is missing (for example the database address), we want the
 *        server to stop immediately with a clear message, not crash later with a
 *        confusing error. It also means no other file ever touches process.env.
 *
 * HOW IT'S BUILT:
 *   1. dotenv copies the lines in .env into process.env.
 *   2. zod describes what each setting must look like (a "schema").
 *   3. We check process.env against the schema. If it fails we print what is
 *      wrong and exit. If it passes we export the clean, converted values
 *      (for example PORT becomes a real number).
 *
 * CONNECTS TO: imported by db.js, app.js, server.js, and later by the auth code.
 */
import dotenv from 'dotenv';
import { z } from 'zod';

// Load the .env file (quiet = don't print a message every time)
dotenv.config({ quiet: true });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000), // "coerce" turns the text "4000" into the number 4000
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  GOOGLE_CLIENT_ID: z.string().optional(), // optional: we only need it for Google sign-in
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  // Stop right away and show exactly which settings are wrong
  console.error('❌ Invalid environment configuration:', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';