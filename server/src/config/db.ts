import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

// Reject query filters on fields that are not in the schema (safer, catches typos).
mongoose.set('strictQuery', true);

mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
mongoose.connection.on('error', (error) => logger.error({ err: error }, 'MongoDB error'));

export async function connectDB(): Promise<void> {
  await mongoose.connect(env.MONGODB_URI, {
    dbName: env.MONGODB_DB_NAME,
    // Fail in 5s instead of hanging for 30s when MongoDB is not running.
    serverSelectionTimeoutMS: 5_000,
  });
  logger.info({ db: env.MONGODB_DB_NAME }, 'MongoDB connected');
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}

/** Sends a real `ping` command, so we know the database answers (not just "a socket is open"). */
export async function pingDB(): Promise<boolean> {
  try {
    const db = mongoose.connection.db;
    if (!db) return false;
    await db.admin().ping();
    return true;
  } catch {
    return false;
  }
}
