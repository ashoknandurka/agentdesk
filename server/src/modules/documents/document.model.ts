import { model, Schema, type Types } from 'mongoose';
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type DocumentStatus,
} from './document.types.js';

/**
 * MongoDB collection: `documents`. One record per uploaded file (the "catalogue").
 * The searchable text lives in `documentChunks`, linked by documentId.
 */
export interface DocumentDoc {
  _id: Types.ObjectId;
  title: string;
  fileName: string; // original name, shown to users and in sources
  storedFileName: string; // name on disk (never trust a user-supplied file name as a path)
  mimeType: string;
  sizeBytes: number;
  contentHash: string; // SHA-256 of the file: prevents uploading the same file twice
  category: DocumentCategory;
  status: DocumentStatus;
  error?: string;
  pageCount?: number;
  chunkCount: number;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<DocumentDoc>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    fileName: { type: String, required: true, maxlength: 255 },
    storedFileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    contentHash: { type: String, required: true, unique: true },
    category: { type: String, enum: DOCUMENT_CATEGORIES, default: 'other' },
    status: { type: String, enum: ['processing', 'ready', 'failed'], default: 'processing' },
    error: String,
    pageCount: Number,
    chunkCount: { type: Number, default: 0 },
    uploadedBy: { type: Schema.Types.ObjectId, required: true }, // ref: users (Phase 10)
  },
  { timestamps: true, versionKey: false },
);

documentSchema.index({ createdAt: -1 });

export const DocumentModel = model<DocumentDoc>('Document', documentSchema);
