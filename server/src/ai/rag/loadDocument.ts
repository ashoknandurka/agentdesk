import { PDFParse } from 'pdf-parse';

/** One page of extracted text. Text files have a single "page" without a number. */
export interface LoadedPage {
  pageNumber?: number;
  text: string;
}

export const SUPPORTED_MIME_TYPES = ['application/pdf', 'text/plain', 'text/markdown'] as const;
export type SupportedMimeType = (typeof SUPPORTED_MIME_TYPES)[number];

/** Collapses the messy whitespace PDFs often produce, keeping paragraph breaks. */
function cleanText(text: string): string {
  return text
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** STEP 1 of ingestion: get plain text out of the file, page by page. */
export async function loadDocument(
  data: Buffer,
  mimeType: SupportedMimeType,
): Promise<LoadedPage[]> {
  if (mimeType === 'application/pdf') {
    const parser = new PDFParse({ data: new Uint8Array(data) });
    try {
      const result = await parser.getText();
      return result.pages
        .map((page) => ({ pageNumber: page.num, text: cleanText(page.text) }))
        .filter((page) => page.text.length > 0);
    } finally {
      await parser.destroy(); // frees the PDF engine's memory
    }
  }

  const text = cleanText(data.toString('utf8'));
  return text ? [{ text }] : [];
}
