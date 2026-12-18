import { env } from '../../config/env.js';
import { VoyageEmbeddings } from './voyageEmbeddings.js';

/** The one shared embeddings client (the only place that picks the provider). */
let embeddings: VoyageEmbeddings | undefined;

export function getEmbeddings() {
  embeddings ??= new VoyageEmbeddings({
    apiKey: env.VOYAGE_API_KEY,
    model: env.EMBEDDING_MODEL,
    dimensions: env.EMBEDDING_DIMENSIONS,
    queryRateLimitRetries: env.VOYAGE_QUERY_RATE_LIMIT_RETRIES,
  });
  return embeddings;
}
