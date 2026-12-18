import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { env } from '../../config/env.js';
import type { LoadedPage } from './loadDocument.js';

export interface TextChunk {
  text: string;
  page?: number;
  chunkIndex: number;
}

/**
 * STEP 2 of ingestion: split each page into overlapping chunks.
 *
 * RecursiveCharacterTextSplitter tries to cut at natural boundaries, in this order:
 * paragraphs ("\n\n"), lines ("\n"), sentences (". "), words (" "), and only then
 * characters. We split page by page so every chunk keeps its page number.
 */
export async function chunkPages(pages: LoadedPage[]): Promise<TextChunk[]> {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: env.CHUNK_SIZE,
    chunkOverlap: env.CHUNK_OVERLAP,
    separators: ['\n\n', '\n', '. ', ' ', ''],
  });

  const chunks: TextChunk[] = [];
  for (const page of pages) {
    for (const text of await splitter.splitText(page.text)) {
      chunks.push({ text, page: page.pageNumber, chunkIndex: chunks.length });
    }
  }
  return chunks;
}

/**
 * The text we EMBED for a chunk: the document title + page, then the chunk.
 * A chunk like "Wallets: 1 to 2 business days" then still "knows" it is about refunds,
 * which noticeably improves retrieval. (We store and show the plain chunk text.)
 */
export function textToEmbed(title: string, chunk: TextChunk): string {
  const where = chunk.page ? ` (page ${chunk.page})` : '';
  return `${title}${where}\n\n${chunk.text}`;
}
