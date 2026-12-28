import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Real-database tests: `pnpm test:db`. They run against the Neon "test" branch only
// (TEST_DATABASE_URL in .env.test.local) and refuse to start on the production endpoint.
export default defineConfig({
  // Same '@/' paths as tsconfig.json.
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]$/, '') } },
  test: {
    environment: 'node',
    include: ['tests/db/**/*.test.ts', 'services/__tests__/**/*.db.test.ts'],
    setupFiles: ['tests/db/setup.ts'],
    fileParallelism: false,
    testTimeout: 60_000, // each order step also writes its notifications over the remote database
    hookTimeout: 30_000,
  },
});
