import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@rulecheck/core': path.resolve(import.meta.dirname, 'packages/core/src/index.ts'),
      '@rulecheck/rules': path.resolve(import.meta.dirname, 'packages/rules/src/index.ts'),
      'rulecheck-cli': path.resolve(import.meta.dirname, 'packages/cli/src/index.ts'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'packages/*/src/**/*.test.ts'],
    testTimeout: 30000,
  },
});
