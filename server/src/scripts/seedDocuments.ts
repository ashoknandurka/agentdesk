/**
 * Loads the sample policy PDFs (server/seed/policies) into the knowledge base.
 *   npm run seed:docs -w server
 * Uses the same ingestion pipeline as the upload API. Already-ingested files are skipped.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { ensureVectorSearchIndex } from '../ai/rag/vectorIndex.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { documentService, ingestDocument } from '../modules/documents/document.service.js';
import type { DocumentCategory } from '../modules/documents/document.types.js';
import { AppError } from '../utils/AppError.js';
import { DEMO_ADMIN_ID } from './demoAccounts.js';

const SEED_DIR = path.resolve('seed/policies');

const CATEGORY_BY_FILE: Record<string, DocumentCategory> = {
  'refund-policy.pdf': 'refunds',
  'returns-policy.pdf': 'returns',
  'shipping-policy.pdf': 'shipping',
  'cancellation-policy.pdf': 'cancellation',
  'payments-faq.pdf': 'payments',
  'product-faq.pdf': 'products',
};

await connectDB();
await ensureVectorSearchIndex();

for (const fileName of (await readdir(SEED_DIR)).filter((f) => f.endsWith('.pdf')).sort()) {
  try {
    const document = await ingestDocument({
      data: await readFile(path.join(SEED_DIR, fileName)),
      fileName,
      mimeType: 'application/pdf',
      category: CATEGORY_BY_FILE[fileName] ?? 'other',
      uploadedBy: DEMO_ADMIN_ID, // policies are managed by the store admin
    });
    console.log(`✅ ${fileName}: ${document.pageCount} pages → ${document.chunkCount} chunks`);
  } catch (error) {
    if (error instanceof AppError && error.code === 'DUPLICATE_DOCUMENT') {
      console.log(`⏭️  ${fileName}: already in the knowledge base`);
    } else {
      throw error;
    }
  }
}

const documents = await documentService.list();
console.log(
  `\nKnowledge base: ${documents.length} documents, ${documents.reduce((n, d) => n + d.chunkCount, 0)} chunks`,
);
await disconnectDB();
