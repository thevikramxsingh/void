// Separate config so the real-model check never runs in `npm test` or CI.
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { environment: 'node', setupFiles: ['./src/test-setup.ts'], include: ['evals/**/*.eval.ts'], fileParallelism: false, sequence: { concurrent: false } },
});
