import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: [
      {
        // Tests run the package sources directly; the built dist/ of
        // @dachart/shared exists for the Node runtime, not for tests.
        find: /^@dachart\/shared\/(.+)\.js$/,
        replacement: fileURLToPath(new URL('./packages/shared/src/$1.ts', import.meta.url)),
      },
    ],
  },
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    environment: 'node',
    // The VM reports 4 CPUs but its quota is 1.5, so the default worker
    // count oversubscribes the box ~2.7x and stretches CPU-bound tests
    // past their timeout whenever suites run in parallel. Two workers
    // roughly match the real quota.
    maxWorkers: 2,
    // Engine tests run the real Pine interpreter over 2,000 bars; the
    // heaviest test without its own budget measures 3.3s solo, which
    // contention can stretch several-fold. 30s covers the stretched case
    // with headroom while still catching a genuinely hung test. Suites
    // with slower tests (pine-baseline, paper-engine, pine-free-pack)
    // keep their larger per-test budgets, which override this default.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
