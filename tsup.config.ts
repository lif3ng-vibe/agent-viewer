import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/cli.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  sourcemap: true,
  dts: true,
  clean: true,
  splitting: false,
  // public/ is NOT bundled: it is resolved at runtime relative to the package
  // root (works both for `node dist/cli.js` and source runs).
  external: ['node:*'],
});
