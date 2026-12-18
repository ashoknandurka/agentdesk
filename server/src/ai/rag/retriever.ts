import { Document } from '@langchain/core/documents';
import { env } from '../../config/env.js';
import type { DocumentCategory } from '../../modules/documents/document.types.js';
import { DocumentChunkModel } from '../../modules/documents/documentChunk.model.js';
import { getEmbeddings } from './embeddings.js';
import { VECTOR_INDEX_NAME } from './vectorIndex.js';

/** Metadata on every retrieved chunk (used for prompts, sources, and debugging). */
export interface ChunkMetadata {
  documentId: string;
  title: string;
  fileName: string;
  category: DocumentCategory;
  page?: number;
  /** Similarity 0..1 from Atlas (cosine, rescaled). Higher = more similar. */
  score: number;
}

export interface SearchOptions {
  k?: number;
  /** Only search one category, e.g. 'shipping' (a metadata pre-filter). */
  category?: DocumentCategory;
}

/**
 * Small in-memory cache of question embeddings. Customers ask the same questions often
 * ("refund policy?"), and each embedding call costs time and rate-limit budget.
 * A Map keeps insertion order, so deleting the first key evicts the oldest entry.
 */
const QUERY_CACHE_SIZE = 500;
const queryVectorCache = new Map<string, number[]>();

async function embedQueryCached(query: string): Promise<number[]> {
  const key = query.trim().toLowerCase();
  const cached = queryVectorCache.get(key);
  if (cached) return cached;

  const vector = await getEmbeddings().embedQuery(query);
  queryVectorCache.set(key, vector);
  if (queryVectorCache.size > QUERY_CACHE_SIZE) {
    queryVectorCache.delete(queryVectorCache.keys().next().value!);
  }
  return vector;
}

/**
 * Embeds many questions in ONE request and caches them, so the following searches don't
 * call the embeddings API at all (used by the evals; also handy to pre-warm common FAQs).
 */
export async function warmQueryCache(queries: string[]): Promise<void> {
  const missing = [...new Set(queries.map((q) => q.trim().toLowerCase()))].filter(
    (key) => !queryVectorCache.has(key),
  );
  if (missing.length === 0) return;
  const vectors = await getEmbeddings().embedQueries(missing);
  missing.forEach((key, i) => queryVectorCache.set(key, vectors[i]!));
}

/**
 * Semantic search over the knowledge base:
 *   1. embed the question (input_type "query")
 *   2. $vectorSearch finds the chunks with the closest vectors
 * Returns LangChain Documents (pageContent + metadata), the standard format for RAG.
 *
 * This is the whole "vector store": one aggregation stage on our own collection.
 */
export async function searchKnowledgeBase(
  query: string,
  { k = env.RAG_TOP_K, category }: SearchOptions = {},
): Promise<Document<ChunkMetadata>[]> {
  const queryVector = await embedQueryCached(query);

  const results = await DocumentChunkModel.aggregate<{
    text: string;
    documentId: { toString(): string };
    title: string;
    fileName: string;
    category: DocumentCategory;
    page?: number;
    score: number;
  }>([
    {
      $vectorSearch: {
        index: VECTOR_INDEX_NAME,
        path: 'embedding',
        queryVector,
        // Approximate search: look at numCandidates neighbours, return the best `limit`.
        // More candidates = more accurate but slower. ~20x the limit is a common choice.
        numCandidates: k * 20,
        limit: k,
        ...(category ? { filter: { category } } : {}),
      },
    },
    {
      $project: {
        _id: 0,
        text: 1,
        documentId: 1,
        title: 1,
        fileName: 1,
        category: 1,
        page: 1,
        score: { $meta: 'vectorSearchScore' },
      },
    },
  ]);

  return results.map(
    (r) =>
      new Document<ChunkMetadata>({
        pageContent: r.text,
        metadata: {
          documentId: r.documentId.toString(),
          title: r.title,
          fileName: r.fileName,
          category: r.category,
          page: r.page,
          score: r.score,
        },
      }),
  );
}
