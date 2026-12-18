import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { searchKnowledgeBase } from '../../rag/retriever.js';
import type { RetrievedChunk, SupportStateType, SupportStateUpdate } from '../state.js';

/**
 * NODE: searches the knowledge base for the customer's question (the "R" in RAG).
 *
 * Uses the classifier's standalone searchQuery (so follow-ups like "and for COD?" work),
 * falling back to the latest customer message. Only chunks scoring at least RAG_MIN_SCORE
 * are kept: below that they are usually unrelated, and unrelated context invites the
 * model to "answer" from the wrong passage.
 */
export async function retrieveDocs(state: SupportStateType): Promise<SupportStateUpdate> {
  const lastCustomerMessage = state.messages.findLast((m) => m.type === 'human')?.text ?? '';
  const query = state.searchQuery ?? lastCustomerMessage;

  try {
    const results = await searchKnowledgeBase(query);
    const relevant: RetrievedChunk[] = results
      .filter((doc) => doc.metadata.score >= env.RAG_MIN_SCORE)
      .map(({ pageContent, metadata }) => ({
        text: pageContent,
        documentId: metadata.documentId,
        title: metadata.title,
        fileName: metadata.fileName,
        page: metadata.page,
        score: metadata.score,
      }));

    logger.debug(
      {
        query,
        found: results.length,
        relevant: relevant.length,
        scores: results.map((r) => Number(r.metadata.score.toFixed(3))),
      },
      'Knowledge base searched',
    );
    return { retrievedChunks: relevant, retrievalFailed: false };
  } catch (error) {
    // Don't fail the whole turn: the answer node will say it can't search right now.
    logger.warn({ err: error, query }, 'Knowledge base search failed');
    return { retrievedChunks: [], retrievalFailed: true };
  }
}
