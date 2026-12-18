import { z } from 'zod';
import { DOCUMENT_CATEGORIES } from './document.types.js';

/** Text fields sent along with the file in the multipart upload form. */
export const uploadDocumentSchema = z.object({
  category: z.enum(DOCUMENT_CATEGORIES).default('other'),
  title: z.string().trim().max(200).optional(),
});
