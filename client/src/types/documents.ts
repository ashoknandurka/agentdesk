/** Mirrors server/src/modules/documents/document.types.ts. */
export const DOCUMENT_CATEGORIES = [
  'refunds',
  'returns',
  'shipping',
  'cancellation',
  'payments',
  'products',
  'other',
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export type DocumentStatus = 'processing' | 'ready' | 'failed';

export interface KnowledgeDocument {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category: DocumentCategory;
  status: DocumentStatus;
  error?: string;
  pageCount?: number;
  chunkCount: number;
  createdAt: string;
}
