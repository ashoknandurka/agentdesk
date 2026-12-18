import type { DocumentCategory, KnowledgeDocument } from '../types/documents';
import { api } from './client';

export async function listDocuments(): Promise<KnowledgeDocument[]> {
  const { data } = await api.get<{ documents: KnowledgeDocument[] }>('/documents');
  return data.documents;
}

export interface UploadInput {
  file: File;
  category: DocumentCategory;
  title?: string;
}

/**
 * Uploads a file as multipart/form-data. The server extracts, chunks and embeds it
 * before answering, which can take a while on the free embedding tier, hence the long timeout.
 */
export async function uploadDocument({ file, category, title }: UploadInput) {
  const form = new FormData();
  form.append('file', file);
  form.append('category', category);
  if (title) form.append('title', title);
  const { data } = await api.post<{ document: KnowledgeDocument }>('/documents/upload', form, {
    timeout: 180_000,
  });
  return data.document;
}

export async function deleteDocument(id: string): Promise<void> {
  await api.delete(`/documents/${id}`);
}
