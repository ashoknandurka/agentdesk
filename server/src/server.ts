import { setupCheckpointer } from './ai/graph/checkpointer.js';
import { ensureVectorSearchIndex } from './ai/rag/vectorIndex.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createApp } from './app.js';

/** Entry point: connect to MongoDB, then start listening. */
async function main() {
  await connectDB();

  // The knowledge base needs its vector index. If this fails, chat still works,
  // but FAQ answers can't search documents until it is fixed.
  await ensureVectorSearchIndex().catch((error: unknown) =>
    logger.error({ err: error }, 'Vector search index is not available'),
  );

  // Indexes for the agent's saved state (LangGraph checkpoints). Required for chat.
  await setupCheckpointer();

  const server = createApp().listen(env.PORT, () => {
    logger.info(`API listening on http://localhost:${env.PORT}`);
  });

  // Graceful shutdown: finish in-flight requests, close DB, then exit.
  // Ctrl+C sends SIGINT; hosting platforms send SIGTERM on redeploy.
  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start server');
  process.exit(1);
});
