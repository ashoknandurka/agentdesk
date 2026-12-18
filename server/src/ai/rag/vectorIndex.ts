import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { CHUNKS_COLLECTION } from '../../modules/documents/documentChunk.model.js';

export const VECTOR_INDEX_NAME = 'documentChunks_vector';

/**
 * The Atlas Vector Search index definition.
 *  - "vector" field: where embeddings live, how many dimensions, and how to compare them
 *  - "filter" fields: metadata we can pre-filter on inside $vectorSearch
 */
function indexDefinition() {
  return {
    fields: [
      {
        type: 'vector',
        path: 'embedding',
        numDimensions: env.EMBEDDING_DIMENSIONS,
        similarity: 'cosine',
      },
      { type: 'filter', path: 'category' },
      { type: 'filter', path: 'documentId' },
    ],
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Fields Atlas returns for a search index (the driver's types only declare `name`). */
interface SearchIndexInfo {
  name: string;
  queryable?: boolean;
  latestDefinition?: { fields?: { type: string; numDimensions?: number }[] };
}

/**
 * Creates the vector search index if it doesn't exist yet, and waits until it can be
 * queried. Safe to call on every startup (it does nothing when the index is ready).
 *
 * Works on Atlas Local (Docker) and on Atlas clusters, including the free M0 tier.
 */
export async function ensureVectorSearchIndex(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB is not connected');

  // A search index needs the collection to exist first.
  const exists = await db.listCollections({ name: CHUNKS_COLLECTION }).hasNext();
  if (!exists) await db.createCollection(CHUNKS_COLLECTION);
  const collection = db.collection(CHUNKS_COLLECTION);

  const findIndex = async () =>
    ((await collection.listSearchIndexes(VECTOR_INDEX_NAME).toArray()) as SearchIndexInfo[])[0];

  const existing = await findIndex();
  if (existing) {
    const dims = existing.latestDefinition?.fields?.find(
      (field) => field.type === 'vector',
    )?.numDimensions;
    if (dims && dims !== env.EMBEDDING_DIMENSIONS) {
      logger.error(
        { indexDimensions: dims, configured: env.EMBEDDING_DIMENSIONS },
        'Vector index dimensions do not match EMBEDDING_DIMENSIONS: drop the index and re-ingest documents',
      );
    }
  } else {
    logger.info({ index: VECTOR_INDEX_NAME }, 'Creating vector search index');
    await collection.createSearchIndex({
      name: VECTOR_INDEX_NAME,
      type: 'vectorSearch',
      definition: indexDefinition(),
    });
  }

  // Index builds are asynchronous: poll until it is queryable (usually a few seconds).
  for (let attempt = 0; attempt < 60; attempt++) {
    if ((await findIndex())?.queryable) {
      if (!existing) logger.info({ index: VECTOR_INDEX_NAME }, 'Vector search index is ready');
      return;
    }
    await sleep(1_000);
  }
  throw new Error(`Vector search index "${VECTOR_INDEX_NAME}" did not become queryable in time`);
}
