import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'web/src/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    // Default stays `node` for the backend suites; component tests opt into
    // jsdom with a `// @vitest-environment jsdom` docblock (vitest 3 has no
    // environmentMatchGlobs).
    environment: 'node',
    // CLI integration tests spawn the built binary and poll an HTTP endpoint.
    testTimeout: 30000,
    hookTimeout: 30000,
    // Do not run CLI-spawn suites concurrently with each other to keep port
    // usage predictable (each test still binds port 0).
    pool: 'forks',
    poolOptions: {
      forks: { singleFork: false },
    },
    globals: false,
  },
});
