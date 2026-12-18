import { MongoDBSaver } from '@langchain/langgraph-checkpoint-mongodb';
import mongoose from 'mongoose';
import { env } from '../../config/env.js';

/**
 * CHECKPOINTER: saves the graph's state per conversation in MongoDB
 * (collections `checkpoints` and `checkpoint_writes`).
 *
 * Each conversation is a "thread" (thread_id = conversationId). When a run ends or
 * PAUSES at an interrupt, the state is saved. The next request for that thread, even
 * hours later or on another server, continues from there.
 *
 * It reuses Mongoose's connection (same MongoDB driver), so there is no second pool.
 * Checkpoints of inactive conversations expire after CHECKPOINT_TTL_DAYS (TTL index);
 * our own `messages` collection keeps the full history, and the agent's memory is
 * rebuilt from it when a checkpoint is gone.
 */
let checkpointer: MongoDBSaver | undefined;

export function getCheckpointer(): MongoDBSaver {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Connect to MongoDB before using the checkpointer');
  }
  checkpointer ??= new MongoDBSaver({
    client: mongoose.connection.getClient(),
    dbName: env.MONGODB_DB_NAME,
    ttl: env.CHECKPOINT_TTL_DAYS * 24 * 60 * 60,
  });
  return checkpointer;
}

/** Creates the checkpointer's indexes (idempotent; called at startup). */
export async function setupCheckpointer(): Promise<void> {
  const errors = await getCheckpointer().setup();
  if (errors.length > 0) throw new AggregateError(errors, 'Checkpointer setup failed');
}
