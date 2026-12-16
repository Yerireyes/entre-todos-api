import { defineConfig } from 'vitest/config';

/**
 * Tests de punta a punta: levantan la app completa contra Postgres y Redis reales.
 *   pnpm infra:up && pnpm db:migrate && pnpm test:e2e
 */
export default defineConfig({
  test: {
    include: ['test/e2e/**/*.e2e-spec.ts'],
    setupFiles: ['./test/e2e/setup.ts'],
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
