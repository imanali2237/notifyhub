import { defineConfig } from 'tsup';

// ESM (dist/index.js) + CommonJS (dist/index.cjs), each with its own types.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'node20',
  platform: 'node',
});
