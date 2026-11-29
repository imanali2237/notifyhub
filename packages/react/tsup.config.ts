import { defineConfig } from 'tsup';

// ESM (dist/index.js) + CommonJS (dist/index.cjs), each with its own types.
// React and socket.io-client stay external: the app provides them.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2020',
  platform: 'browser',
  external: ['react', 'react-dom', 'socket.io-client'],
  // Next.js App Router: the components use hooks, so mark the bundle as client code.
  banner: { js: "'use client';" },
});
