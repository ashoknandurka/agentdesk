import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * Two kinds of tests:
 *  - unit:        pure logic, no database, no network (milliseconds)
 *  - integration: real Express + real MongoDB (a SEPARATE test database), fake LLM
 *
 * These variables override server/.env (process.loadEnvFile never overwrites a
 * variable that is already set). The fake API keys guarantee no test can reach the
 * real Gemini or Voyage APIs: an accidental real call fails instead of spending quota.
 */
const testEnv = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  MONGODB_DB_NAME: 'agentdesk_test',
  GEMINI_API_KEY: 'test-key-never-used',
  VOYAGE_API_KEY: 'test-key-never-used',
  JWT_SECRET: 'test-only-jwt-secret-with-at-least-32-chars',
  SEED_DEMO_PASSWORD: 'test-demo-password',
  UPLOAD_DIR: path.join(tmpdir(), 'agentdesk-test-uploads'), // never the real uploads/
  // Tests send many requests quickly. (The login limit is NOT raised: it is tested.)
  RATE_LIMIT_API_PER_15MIN: '100000',
  RATE_LIMIT_CHAT_PER_MIN: '100000',
};

export default defineConfig({
  test: {
    env: testEnv,
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['test/unit/**/*.test.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.test.ts'],
          setupFiles: ['test/integration/setup.ts'],
          // One shared database: run test files one after another, not in parallel.
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 90_000, // creating the vector index can take a while the first time
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/scripts/**', 'src/server.ts'],
    },
  },
});
