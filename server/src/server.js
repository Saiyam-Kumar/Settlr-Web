/**
 * FILE: server/src/server.js
 *
 * WHAT:  The ENTRY POINT. This is the file you run (`npm run dev` runs it).
 *        It connects to MongoDB first, then starts listening for requests.
 *
 * WHY:   We connect to the database BEFORE accepting requests, so the API is never
 *        online while the database is unreachable.
 *
 * HOW IT'S BUILT:
 *   - "top-level await" lets us write `await connectDb()` directly, because we use
 *     ES modules ("type": "module" in package.json).
 *   - If the connection fails we print a helpful hint and exit with code 1.
 *   - Then createApp() builds the Express app and .listen() opens the port.
 *
 * THE WHOLE CHAIN:
 *   server.js -> env.js (settings) -> db.js (MongoDB) -> app.js (Express) -> routes
 */
import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';

try {
  await connectDb();
} catch (err) {
  console.error('❌ Could not connect to MongoDB:', err.message);
  console.error('   Check MONGODB_URI in server/.env and Atlas > Network Access.');
  process.exit(1);
}

createApp().listen(env.PORT, () => {
  console.log(`🚀 Settlr API running on http://localhost:${env.PORT}`);
});