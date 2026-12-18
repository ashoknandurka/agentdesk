/**
 * DETERMINISTIC fake embeddings for tests (replaces src/ai/rag/embeddings.ts).
 *
 * Each vector dimension stands for one support TOPIC. A text's vector counts the topic
 * words it contains, so texts about the same topic point the same way (high cosine
 * similarity) and unrelated texts are nearly orthogonal (low similarity), just like
 * real embeddings, but predictable, offline, and free.
 */
const TOPICS: string[][] = [
  ['refund', 'refunds', 'refunded', 'money back'],
  ['return', 'returns', 'returned', 'exchange'],
  ['ship', 'shipping', 'delivery', 'deliver', 'courier', 'dispatch'],
  ['cancel', 'cancellation', 'cancelled'],
  ['payment', 'pay', 'upi', 'card', 'cod', 'cash on delivery'],
  ['shoe', 'shoes', 'footwear', 'sneakers'],
  ['warranty', 'repair', 'defect', 'damaged'],
];
const DIMENSIONS = 1024;

let calls = 0;

function embed(text: string): number[] {
  calls++;
  const lower = text.toLowerCase();
  const vector = new Array<number>(DIMENSIONS).fill(0);
  TOPICS.forEach((words, topic) => {
    vector[topic] = words.reduce((count, word) => count + lower.split(word).length - 1, 0);
  });
  vector[DIMENSIONS - 1] = 0.05; // never an all-zero vector (cosine needs a direction)
  const norm = Math.hypot(...vector);
  return vector.map((v) => v / norm);
}

export const fakeEmbeddings = {
  get calls() {
    return calls;
  },
  reset() {
    calls = 0;
  },
};

export const fakeEmbeddingsModule = {
  getEmbeddings: () => ({
    embedQuery: async (text: string) => embed(text),
    embedDocuments: async (texts: string[]) => texts.map(embed),
    embedQueries: async (texts: string[]) => texts.map(embed),
  }),
};
