import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chunkPages, textToEmbed } from '../../ai/rag/chunker.js';
import { getEmbeddings } from '../../ai/rag/embeddings.js';
import { loadDocument, type SupportedMimeType } from '../../ai/rag/loadDocument.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/AppError.js';
import { DocumentModel, type DocumentDoc } from './document.model.js';
import type { DocumentCategory, KnowledgeDocument } from './document.types.js';
import { DocumentChunkModel } from './documentChunk.model.js';

const uploadDir = () => path.resolve(env.UPLOAD_DIR);

const EXTENSIONS: Record<SupportedMimeType, string> = {
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/markdown': '.md',
};

function toPublic(doc: DocumentDoc): KnowledgeDocument {
  return {
    id: doc._id.toString(),
    title: doc.title,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    category: doc.category,
    status: doc.status,
    ...(doc.error ? { error: doc.error } : {}),
    ...(doc.pageCount ? { pageCount: doc.pageCount } : {}),
    chunkCount: doc.chunkCount,
    createdAt: doc.createdAt.toISOString(),
  };
}

const ACRONYMS = new Set(['faq', 'faqs', 'emi', 'cod', 'upi', 'gst']);

/** "payments-faq_v2.pdf" → "Payments FAQ V2" (used when no title is given). */
function titleFromFileName(fileName: string): string {
  return path
    .parse(fileName)
    .name.split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) =>
      ACRONYMS.has(word.toLowerCase())
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
}

export interface IngestInput {
  data: Buffer;
  fileName: string;
  mimeType: SupportedMimeType;
  category: DocumentCategory;
  title?: string;
  uploadedBy: string;
}

/**
 * The INGESTION PIPELINE: file → text → chunks → embeddings → MongoDB.
 *
 * Runs synchronously (the request waits): fine for policy documents of a few pages.
 * Very large files would move to a background job queue in a production system.
 * If any step fails, the chunks are removed and the document is marked "failed" with
 * the reason, so a half-indexed document is never searched.
 */
export async function ingestDocument(input: IngestInput): Promise<KnowledgeDocument> {
  if (input.mimeType === 'application/pdf' && input.data.subarray(0, 5).toString() !== '%PDF-') {
    // The browser-supplied MIME type is just a claim; check the real file signature.
    throw new AppError(400, 'INVALID_FILE', 'The file is not a valid PDF');
  }

  const contentHash = createHash('sha256').update(input.data).digest('hex');
  const duplicate = await DocumentModel.findOne({ contentHash }).lean<DocumentDoc>();
  if (duplicate?.status === 'failed') {
    // A previous attempt failed (e.g. rate limit): replace it instead of blocking the retry.
    await documentService.remove(duplicate._id.toString());
  } else if (duplicate) {
    throw new AppError(
      409,
      'DUPLICATE_DOCUMENT',
      `This file was already uploaded as "${duplicate.title}"`,
    );
  }

  const document = new DocumentModel({
    title: input.title?.trim() || titleFromFileName(input.fileName),
    fileName: path.basename(input.fileName),
    mimeType: input.mimeType,
    sizeBytes: input.data.length,
    contentHash,
    category: input.category,
    uploadedBy: input.uploadedBy,
  });
  // The stored name is our own id: user-supplied names are never used as file paths.
  document.storedFileName = `${document.id}${EXTENSIONS[input.mimeType]}`;
  await document.save();
  const filePath = path.join(uploadDir(), document.storedFileName);
  const log = logger.child({ documentId: document.id, fileName: document.fileName });

  try {
    // Keep the original file (to re-process later or let admins download it).
    await mkdir(uploadDir(), { recursive: true });
    await writeFile(filePath, input.data);

    // 1. Extract text
    const pages = await loadDocument(input.data, input.mimeType);
    if (pages.length === 0) {
      throw new AppError(
        422,
        'NO_TEXT',
        'No text found in the file (scanned PDFs are not supported)',
      );
    }

    // 2. Chunk
    const chunks = await chunkPages(pages);

    // 3. Embed (title + chunk, see textToEmbed)
    const vectors = await getEmbeddings().embedDocuments(
      chunks.map((chunk) => textToEmbed(document.title, chunk)),
    );

    // 4. Store chunks with their vectors and metadata
    await DocumentChunkModel.insertMany(
      chunks.map((chunk, i) => ({
        documentId: document._id,
        text: chunk.text,
        embedding: vectors[i],
        title: document.title,
        fileName: document.fileName,
        category: document.category,
        page: chunk.page,
        chunkIndex: chunk.chunkIndex,
      })),
    );

    document.set({
      status: 'ready',
      chunkCount: chunks.length,
      pageCount: pages.some((p) => p.pageNumber) ? pages.length : undefined,
    });
    await document.save();
    log.info({ pages: pages.length, chunks: chunks.length }, 'Document ingested');
    return toPublic(document.toObject());
  } catch (error) {
    log.error({ err: error }, 'Document ingestion failed');
    // Clean up everything except the record itself, which keeps the error for the admin.
    await DocumentChunkModel.deleteMany({ documentId: document._id });
    await rm(filePath, { force: true });
    document.set({
      status: 'failed',
      error: error instanceof AppError ? error.message : 'Processing failed. Please try again.',
    });
    await document.save();
    throw error instanceof AppError
      ? error
      : AppError.serviceUnavailable('INGESTION_FAILED', 'Could not process the document', error);
  }
}

export const documentService = {
  async list(): Promise<KnowledgeDocument[]> {
    const docs = await DocumentModel.find().sort({ createdAt: -1 }).lean<DocumentDoc[]>();
    return docs.map(toPublic);
  },

  /** Removes the document, all its chunks (so it can no longer be retrieved), and the file. */
  async remove(id: string): Promise<void> {
    const document = await DocumentModel.findByIdAndDelete(id).lean<DocumentDoc>();
    if (!document) throw AppError.notFound('Document not found');
    await DocumentChunkModel.deleteMany({ documentId: document._id });
    await rm(path.join(uploadDir(), document.storedFileName), { force: true });
  },
};
