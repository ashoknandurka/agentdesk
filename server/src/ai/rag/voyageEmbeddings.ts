import { Embeddings, type EmbeddingsParams } from '@langchain/core/embeddings';

/**
 * Voyage AI embeddings, implemented on LangChain's `Embeddings` base class.
 *
 * Extending the base class gives us LangChain's standard interface
 * (embedDocuments / embedQuery) and its retry logic (`this.caller`), without pulling in
 * the large @langchain/community package. Swapping to another embedding provider later
 * means writing another small class like this one.
 *
 * Voyage distinguishes two kinds of input, and using the right one improves retrieval:
 *   - "document": text we store (chunks)          → embedDocuments()
 *   - "query":    text we search with (questions) → embedQuery()
 */
interface VoyageEmbeddingsParams extends EmbeddingsParams {
  apiKey: string;
  model: string;
  dimensions: number;
  /** Texts per request. Voyage allows up to 1000 inputs, but smaller batches fail less. */
  batchSize?: number;
  /**
   * How often a QUESTION embedding waits and retries after a rate limit (429).
   * 0 for live chat (a customer is waiting: fail fast); higher for batch jobs like evals.
   */
  queryRateLimitRetries?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * How long to wait after a 429 (rate limit) before retrying.
 * Without a payment method on the Voyage account, the limit is 3 requests per minute,
 * so a wait of ~21 seconds always frees up a slot.
 */
const RATE_LIMIT_WAIT_MS = 21_000;

interface VoyageResponse {
  data: { embedding: number[]; index: number }[];
  usage: { total_tokens: number };
}

/** An HTTP error with `status`, so LangChain's retry logic can decide whether to retry. */
class VoyageApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'VoyageApiError';
  }
}

export class VoyageEmbeddings extends Embeddings {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly dimensions: number;
  private readonly batchSize: number;
  private readonly queryRateLimitRetries: number;

  constructor(params: VoyageEmbeddingsParams) {
    // onFailedAttempt: let 429s through to our own wait-and-retry logic (see embed()).
    super({
      maxRetries: 2,
      onFailedAttempt: (error) => {
        if (error instanceof VoyageApiError && error.status < 500) throw error;
      },
      ...params,
    });
    this.apiKey = params.apiKey;
    this.model = params.model;
    this.dimensions = params.dimensions;
    this.batchSize = params.batchSize ?? 64;
    this.queryRateLimitRetries = params.queryRateLimitRetries ?? 0;
  }

  /**
   * Embeds chunks for storage. Ingestion is not time-critical, so on a rate limit (429)
   * we wait and retry patiently instead of failing the upload.
   */
  async embedDocuments(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += this.batchSize) {
      const batch = texts.slice(i, i + this.batchSize);
      vectors.push(...(await this.embed(batch, 'document', 3)));
    }
    return vectors;
  }

  /**
   * Embeds a search question. A customer is waiting, so we do NOT wait on rate limits:
   * we fail fast and the agent tells the customer it can't search right now.
   */
  async embedQuery(text: string): Promise<number[]> {
    const [vector] = await this.embed([text], 'query', this.queryRateLimitRetries);
    if (!vector) throw new Error('Voyage returned no embedding');
    return vector;
  }

  /** Several search questions in ONE request (one rate-limit slot instead of many). */
  async embedQueries(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += this.batchSize) {
      const batch = texts.slice(i, i + this.batchSize);
      vectors.push(...(await this.embed(batch, 'query', Math.max(this.queryRateLimitRetries, 3))));
    }
    return vectors;
  }

  private async embed(
    input: string[],
    inputType: 'document' | 'query',
    rateLimitRetries: number,
  ): Promise<number[][]> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.request(input, inputType);
      } catch (error) {
        const rateLimited = error instanceof VoyageApiError && error.status === 429;
        if (!rateLimited || attempt >= rateLimitRetries) throw error;
        await sleep(RATE_LIMIT_WAIT_MS);
      }
    }
  }

  /** One HTTP call. LangChain's caller retries network errors and 5xx responses. */
  private request(input: string[], inputType: 'document' | 'query'): Promise<number[][]> {
    return this.caller.call(async () => {
      const response = await fetch('https://api.voyageai.com/v1/embeddings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input,
          model: this.model,
          input_type: inputType,
          output_dimension: this.dimensions,
        }),
        signal: AbortSignal.timeout(30_000),
      });

      if (!response.ok) {
        const detail = (await response.text()).slice(0, 300);
        throw new VoyageApiError(response.status, `Voyage API ${response.status}: ${detail}`);
      }

      const body = (await response.json()) as VoyageResponse;
      // Results carry their input index; sort to be safe so vector i matches text i.
      return body.data.sort((a, b) => a.index - b.index).map((item) => item.embedding);
    });
  }
}
