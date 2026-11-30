/**
 * FILE: server/src/config/db.js
 *
 * WHAT:  One function, connectDb(), that connects our app to MongoDB.
 *
 * WHY:   Every model we create later (User, PersonalExpense, Trip...) uses this
 *        single shared connection. We connect ONCE when the server starts.
 *
 * HOW IT'S BUILT:
 *   - mongoose.connect() opens the connection using MONGODB_URI from env.js.
 *   - serverSelectionTimeoutMS = 10000 means "give up after 10 seconds". Without
 *     it a wrong address would hang for 30 seconds before failing.
 *   - strictQuery = true means queries ignore fields that are not in our models,
 *     which stops typos or malicious input from slipping into a query.
 *
 * CONNECTS TO: called once by server.js. Uses env.js for the address.
 */
import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDb() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  console.log(`✅ MongoDB connected (database: ${mongoose.connection.name})`);
}