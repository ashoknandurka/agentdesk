import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { setupCheckpointer } from '../../src/ai/graph/checkpointer.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { CHUNKS_COLLECTION } from '../../src/modules/documents/documentChunk.model.js';
import { seedDemoData } from '../../src/scripts/demoData.js';
import { fakeEmbeddings } from '../helpers/fakeEmbeddings.js';
import { fakeLlm } from '../helpers/fakeLlm.js';

/**
 * Runs before EVERY integration test file.
 *  - No test may reach a real AI provider: the LLM and embeddings are replaced by fakes.
 *  - Every file starts from the same clean, known data (the demo accounts and orders).
 */
vi.mock('../../src/ai/llm/chatModel.js', async () => {
  const { fakeChatModelModule } = await import('../helpers/fakeLlm.js');
  return fakeChatModelModule;
});
vi.mock('../../src/ai/rag/embeddings.js', async () => {
  const { fakeEmbeddingsModule } = await import('../helpers/fakeEmbeddings.js');
  return fakeEmbeddingsModule;
});

/** Wipes the data of every collection, except the knowledge-base chunks (keeps the vector index). */
async function cleanDatabase() {
  const db = mongoose.connection.db!;
  for (const { name } of await db.listCollections().toArray()) {
    if (name !== CHUNKS_COLLECTION && !name.startsWith('system.')) {
      await db.collection(name).deleteMany({});
    }
  }
}

beforeAll(async () => {
  // SAFETY: never run destructive tests against a real database.
  if (!env.MONGODB_DB_NAME.endsWith('_test')) {
    throw new Error(`Refusing to run tests on database "${env.MONGODB_DB_NAME}"`);
  }
  await connectDB();
  await cleanDatabase();
  await setupCheckpointer();
  await seedDemoData(env.SEED_DEMO_PASSWORD!);
});

afterEach(() => {
  fakeLlm.reset();
  fakeEmbeddings.reset();
});

afterAll(async () => {
  await disconnectDB();
});
