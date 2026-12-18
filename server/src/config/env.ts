import { z } from 'zod';

/**
 * Loads and validates environment variables ONCE at startup.
 * The rest of the app imports `env` (typed) and never reads process.env directly.
 * If a variable is missing or invalid, the server refuses to start with a clear message.
 */

// Fail fast with a clear message on an old Node version (e.g. a terminal opened before
// `nvm use`), instead of a confusing "loadEnvFile is not a function" error.
const MIN_NODE_MAJOR = 24;
const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < MIN_NODE_MAJOR) {
  console.error(
    `Node.js ${MIN_NODE_MAJOR}+ is required, but this terminal is using ${process.version}.\n` +
      'Run `nvm use` in the project folder (or open a new terminal), then try again.',
  );
  process.exit(1);
}

// Load server/.env if it exists. In production (Render etc.) variables come from the
// host's dashboard and there is no .env file, so a missing file is not an error.
try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']).default('info'),

  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  MONGODB_DB_NAME: z.string().min(1).default('agentdesk'),

  // ---------- Auth ----------
  // Signs login tokens. Anyone who knows it can forge a login, so: long, random, secret.
  // Generate one with: openssl rand -base64 48
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters (openssl rand -base64 48)'),
  AUTH_SESSION_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  // Password for the demo accounts created by `npm run seed:demo` (development only).
  SEED_DEMO_PASSWORD: z.string().min(8).optional(),

  // ---------- LLM ----------
  COMPANY_NAME: z.string().min(1).default('AgentDesk Store'),
  GEMINI_API_KEY: z
    .string()
    .min(1, 'is required: create a free key at https://aistudio.google.com/apikey'),
  LLM_MODEL: z.string().min(1).default('gemini-3.1-flash-lite'),
  // Comma-separated, tried in order when the main model fails (rate limit, overload, timeout).
  LLM_FALLBACK_MODELS: z
    .string()
    .default('gemini-3.5-flash-lite')
    .transform((value) =>
      value
        .split(',')
        .map((model) => model.trim())
        .filter(Boolean),
    ),
  // Upper bound for one reply (on Gemini this also includes the model's internal "thinking").
  LLM_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(8192).default(2048),
  // How much the model "thinks" before answering: more = smarter but slower and more tokens.
  // 'minimal' is right for short support replies. (gemini-3.8-flash does not accept 'minimal'.)
  LLM_REASONING_EFFORT: z.enum(['minimal', 'low', 'medium', 'high']).default('minimal'),
  // Per model attempt: if exceeded, the next fallback model is tried.
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
  // How many previous messages we send to the model on each turn (short-term memory).
  CHAT_HISTORY_LIMIT: z.coerce.number().int().min(2).max(100).default(20),
  // Per-user limits on the expensive endpoints. The tests raise them (many messages).
  RATE_LIMIT_API_PER_15MIN: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_CHAT_PER_MIN: z.coerce.number().int().positive().default(10),
  // LangGraph checkpoints (saved agent state per conversation) expire after this much inactivity.
  CHECKPOINT_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),

  // ---------- RAG: embeddings + knowledge base ----------
  VOYAGE_API_KEY: z.string().min(1, 'is required: create a key at https://dashboard.voyageai.com'),
  EMBEDDING_MODEL: z.string().min(1).default('voyage-4'),
  // Must match the vector index. Changing model or dimensions = re-index all documents.
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1024),
  // Live chat fails fast on a rate limit (0). Batch jobs such as `npm run eval` wait (3).
  VOYAGE_QUERY_RATE_LIMIT_RETRIES: z.coerce.number().int().min(0).max(10).default(0),
  // Chunking: size and overlap in characters.
  CHUNK_SIZE: z.coerce.number().int().min(200).max(4000).default(800),
  CHUNK_OVERLAP: z.coerce.number().int().min(0).max(1000).default(150),
  // Retrieval: how many chunks to fetch, and the minimum similarity score (0..1) to use one.
  RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(4),
  RAG_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.7),
  // Uploads
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(50).default(10),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:\n' + z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
