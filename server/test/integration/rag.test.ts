import { beforeAll, describe, expect, it } from 'vitest';
import { searchKnowledgeBase } from '../../src/ai/rag/retriever.js';
import { ensureVectorSearchIndex } from '../../src/ai/rag/vectorIndex.js';
import { documentService, ingestDocument } from '../../src/modules/documents/document.service.js';
import type { DocumentCategory } from '../../src/modules/documents/document.types.js';
import { DocumentChunkModel } from '../../src/modules/documents/documentChunk.model.js';
import { DEMO_ADMIN_ID } from '../../src/scripts/demoAccounts.js';
import { loginAs } from '../helpers/api.js';
import { newConversation, sendChat } from '../helpers/chat.js';
import { fakeEmbeddings } from '../helpers/fakeEmbeddings.js';
import { fakeLlm } from '../helpers/fakeLlm.js';

/**
 * RAG retrieval against the REAL Atlas vector index (in the test database), with
 * deterministic topic-based fake embeddings: we test the pipeline (ingest → index →
 * search → filter → answer with sources), not the embedding model's quality.
 */
const POLICIES: { title: string; category: DocumentCategory; text: string }[] = [
  {
    title: 'Refund Policy',
    category: 'refunds',
    text: 'Refunds go back to the original payment method. A refund to a card takes 5 to 7 business days. You get your money back once the return is checked.',
  },
  {
    title: 'Shipping Policy',
    category: 'shipping',
    text: 'We ship across India. Standard delivery takes 3 to 5 days. Shipping is free on orders above Rs 499; the courier shares tracking by SMS.',
  },
  {
    title: 'Footwear Guide',
    category: 'products',
    text: 'Our shoes and sneakers come in UK sizes. Footwear can be exchanged for another size within 10 days.',
  },
];

let refundDocumentId = '';

/** Atlas indexes new documents asynchronously (usually < 1 s): wait until searchable. */
async function waitUntilSearchable(query: string, expectedTitle: string) {
  for (let i = 0; i < 40; i++) {
    const results = await searchKnowledgeBase(`${query} ${i}`); // vary text: skip the query cache
    if (results.some((r) => r.metadata.title === expectedTitle)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`"${expectedTitle}" never became searchable`);
}

beforeAll(async () => {
  await DocumentChunkModel.deleteMany({}); // leftovers of earlier runs
  await ensureVectorSearchIndex();
  for (const policy of POLICIES) {
    const document = await ingestDocument({
      data: Buffer.from(policy.text),
      fileName: `${policy.title}.txt`,
      mimeType: 'text/plain',
      category: policy.category,
      title: policy.title,
      uploadedBy: DEMO_ADMIN_ID,
    });
    if (policy.category === 'refunds') refundDocumentId = document.id;
  }
  for (const policy of POLICIES) await waitUntilSearchable(policy.text, policy.title);
});

describe('ingestion', () => {
  it('stores each document as chunks with 1024-dimension embeddings', async () => {
    const chunks = await DocumentChunkModel.find({ title: 'Shipping Policy' })
      .select('+embedding') // hidden by default: vectors are large
      .lean();
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0]!.embedding).toHaveLength(1024);
  });
});

describe('semantic search', () => {
  it('finds the right document by meaning, not exact words', async () => {
    const [best] = await searchKnowledgeBase('How do I get my money back?');
    expect(best?.metadata.title).toBe('Refund Policy');
    expect(best?.metadata.score).toBeGreaterThan(0.9);
  });

  it('can be restricted to one category (metadata pre-filter)', async () => {
    const results = await searchKnowledgeBase('refund delivery shoes', { category: 'shipping' });
    expect(results.map((r) => r.metadata.title)).toEqual(['Shipping Policy']);
  });

  it('embeds a repeated question only once (query cache)', async () => {
    await searchKnowledgeBase('When will my parcel be delivered?');
    const calls = fakeEmbeddings.calls;
    await searchKnowledgeBase('  when will my parcel be delivered?  ');
    expect(fakeEmbeddings.calls).toBe(calls);
  });
});

describe('FAQ answers (retrieve → answer with sources)', () => {
  it('answers from the retrieved passage and cites it', async () => {
    const priya = await loginAs('priya');
    const id = await newConversation(priya);
    let prompt = '';
    fakeLlm.classifyAs({ intent: 'FAQ', searchQuery: 'refund timeline for card payments' });
    fakeLlm.reply((messages) => {
      prompt = messages[0]!.text;
      return 'Card refunds take 5 to 7 business days.';
    });

    const res = await sendChat(priya, id, 'How long does a refund take?');

    expect(prompt).toContain('A refund to a card takes 5 to 7 business days'); // grounded
    expect(res.assistantMessage).toMatchObject({
      content: 'Card refunds take 5 to 7 business days.',
      sources: [expect.objectContaining({ title: 'Refund Policy' })],
    });
  });

  it('says it does not know, WITHOUT calling the LLM, when nothing relevant is found', async () => {
    const priya = await loginAs('priya');
    const id = await newConversation(priya);
    fakeLlm.classifyAs({ intent: 'FAQ', searchQuery: 'opening hours of the head office' });

    const res = await sendChat(priya, id, 'When is your head office open?');

    expect(res.assistantMessage?.content).toContain("couldn't find information about that");
    expect(fakeLlm.calls.map((c) => c.kind)).toEqual(['classify']); // no answer generated
  });
});

describe('deleting a document', () => {
  it('removes its chunks, so it can no longer be retrieved', async () => {
    await documentService.remove(refundDocumentId);
    expect(await DocumentChunkModel.countDocuments({ title: 'Refund Policy' })).toBe(0);
  });
});
