import { model, Schema, type Types } from 'mongoose';
import type { DocumentCategory } from './document.types.js';

/**
 * MongoDB collection: `documentChunks`. One record per searchable piece of a document:
 * the text, its embedding (vector), and metadata used for sources and filtering.
 *
 * The vector search index on `embedding` is NOT a normal Mongoose index; it is an
 * Atlas Search index created by ai/rag/vectorIndex.ts.
 */
export interface DocumentChunkDoc {
  _id: Types.ObjectId;
  documentId: Types.ObjectId;
  text: string;
  embedding: number[];
  // Metadata copied from the document, so search results are self-contained
  // and can be filtered without a join.
  title: string;
  fileName: string;
  category: DocumentCategory;
  page?: number; // PDFs only
  chunkIndex: number;
}

export const CHUNKS_COLLECTION = 'documentChunks';

const documentChunkSchema = new Schema<DocumentChunkDoc>(
  {
    documentId: { type: Schema.Types.ObjectId, ref: 'Document', required: true },
    text: { type: String, required: true },
    // select: false → never loaded by accident (1024 numbers per chunk is a lot of data).
    embedding: { type: [Number], required: true, select: false },
    title: { type: String, required: true },
    fileName: { type: String, required: true },
    category: { type: String, required: true },
    page: Number,
    chunkIndex: { type: Number, required: true },
  },
  { versionKey: false, collection: CHUNKS_COLLECTION },
);

// Deleting a document removes its chunks: deleteMany({ documentId }).
documentChunkSchema.index({ documentId: 1 });

export const DocumentChunkModel = model<DocumentChunkDoc>('DocumentChunk', documentChunkSchema);
