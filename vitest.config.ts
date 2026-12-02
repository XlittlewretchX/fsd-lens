import webConfig from './apps/web/vite.config.js';
import { defineConfig, mergeConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default mergeConfig(
  webConfig,
  defineConfig({
    test: {
      alias: {
        '@fsd/api': fileURLToPath(new URL('./apps/api/src/index.ts', import.meta.url)),
        '@fsd/core/contracts': fileURLToPath(
          new URL('./packages/core/src/contracts.ts', import.meta.url),
        ),
        '@fsd/core': fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url)),
        '@fsd/parser': fileURLToPath(new URL('./packages/parser/src/index.ts', import.meta.url)),
      },
      environment: 'node',
      include: [
        'packages/*/tests/**/*.test.ts',
        'apps/api/tests/**/*.test.ts',
        'apps/web/tests/**/*.test.ts',
      ],
    },
  }),
);
