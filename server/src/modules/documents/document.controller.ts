import type { RequestHandler } from 'express';
import path from 'node:path';
import { SUPPORTED_MIME_TYPES, type SupportedMimeType } from '../../ai/rag/loadDocument.js';
import { AppError } from '../../utils/AppError.js';
import { getCurrentUserId } from '../../utils/currentUser.js';
import { objectIdSchema } from '../../utils/ids.js';
import { uploadDocumentSchema } from './document.schemas.js';
import { documentService, ingestDocument } from './document.service.js';

const MIME_BY_EXTENSION: Record<string, SupportedMimeType> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
};

/** Browsers report Markdown inconsistently, so the extension decides; the MIME type must agree. */
function detectMimeType(file: Express.Multer.File): SupportedMimeType {
  const byExtension = MIME_BY_EXTENSION[path.extname(file.originalname).toLowerCase()];
  const reported = file.mimetype;
  const plausible =
    byExtension &&
    (reported === byExtension ||
      reported === 'application/octet-stream' ||
      (byExtension !== 'application/pdf' && reported.startsWith('text/')));
  if (!byExtension || !plausible || !SUPPORTED_MIME_TYPES.includes(byExtension)) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE',
      'Only PDF, TXT and Markdown (.md) files are supported',
    );
  }
  return byExtension;
}

// POST /api/documents/upload   (multipart/form-data: file, category, title?)
export const uploadDocument: RequestHandler = async (req, res) => {
  if (!req.file) throw new AppError(400, 'NO_FILE', 'Attach a file in the "file" field');
  const { category, title } = uploadDocumentSchema.parse(req.body);

  const document = await ingestDocument({
    data: req.file.buffer,
    fileName: req.file.originalname,
    mimeType: detectMimeType(req.file),
    category,
    title,
    uploadedBy: getCurrentUserId(req),
  });
  res.status(201).json({ document });
};

// GET /api/documents
export const listDocuments: RequestHandler = async (_req, res) => {
  res.json({ documents: await documentService.list() });
};

// DELETE /api/documents/:id
export const deleteDocument: RequestHandler = async (req, res) => {
  await documentService.remove(objectIdSchema.parse(req.params.id));
  res.status(204).end();
};
