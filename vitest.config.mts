import { defineConfig } from 'vitest/config';

/** The least percent of each kind of coverage. It is a floor: coverage may fall as long as it stays above. */
const FLOOR = 90;

export default defineConfig({
  cacheDir: '.cache/vite',
  // The tests import the package by its published name; tsconfig.json points that name at the source.
  resolve: { tsconfigPaths: true },
  test: {
    include: ['test/{unit,contract}/**/*.test.ts', 'lint-rules/**/*.test.mjs', 'scripts/**/*.test.mjs'],
    environment: 'node',
    isolate: false,
    // The JSON report gives .github/scripts/metrics.mts the test time.
    reporters: ['default', 'json'],
    outputFile: { json: 'coverage/tests.json' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary'],
      include: ['src/**'],
      thresholds: { lines: FLOOR, branches: FLOOR, functions: FLOOR, statements: FLOOR },
    },
  },
});
