/**
 * Shows what the retriever finds for a question, with similarity scores.
 *   npm run rag:search -w server -- "How long do UPI refunds take?"
 * Use it to understand retrieval and to tune RAG_MIN_SCORE / CHUNK_SIZE.
 */
import { searchKnowledgeBase } from '../ai/rag/retriever.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';

const query = process.argv[2] ?? 'How long do refunds take?';

await connectDB();
const results = await searchKnowledgeBase(query, { k: 5 });

console.log(`\nQuery: "${query}"   (answers use chunks with score ≥ ${env.RAG_MIN_SCORE})\n`);
for (const { pageContent, metadata } of results) {
  const used = metadata.score >= env.RAG_MIN_SCORE ? '✅' : '  ';
  const where = metadata.page ? `p.${metadata.page}` : '';
  console.log(`${used} ${metadata.score.toFixed(3)}  ${metadata.fileName} ${where}`);
  console.log(`         ${pageContent.slice(0, 140).replace(/\n/g, ' ')}…\n`);
}
await disconnectDB();
