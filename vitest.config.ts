import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  test: {
    alias: {
      '@fsd/api': fileURLToPath(new URL('./apps/api/src/index.ts', import.meta.url)),
      '@fsd/core': fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url)),
      '@fsd/parser': fileURLToPath(new URL('./packages/parser/src/index.ts', import.meta.url)),
    },
    environment: 'node',
    include: ['packages/*/tests/**/*.test.ts', 'apps/api/tests/**/*.test.ts'],
  },
});
