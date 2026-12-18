import { Router } from 'express';
import multer from 'multer';
import { env } from '../../config/env.js';
import { uploadRateLimit } from '../../middleware/rateLimit.js';
import { deleteDocument, listDocuments, uploadDocument } from './document.controller.js';

/**
 * multer parses multipart/form-data (file uploads).
 * memoryStorage keeps the file in a Buffer: we validate it before writing anything to disk.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
});

export const documentRouter = Router();

// TODO(Phase 10): restrict these routes to admin / support-agent roles.
documentRouter.get('/', listDocuments);
documentRouter.post('/upload', uploadRateLimit, upload.single('file'), uploadDocument);
documentRouter.delete('/:id', deleteDocument);
