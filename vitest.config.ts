import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  test: {
    alias: {
      '@fsd/parser': fileURLToPath(new URL('./packages/parser/src/index.ts', import.meta.url)),
    },
    environment: 'node',
    include: ['packages/*/tests/**/*.test.ts'],
  },
});
