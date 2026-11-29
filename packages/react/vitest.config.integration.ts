import { defineConfig } from 'vitest/config';

// Runs against a real NotifyHub server: set NOTIFYHUB_URL and NOTIFYHUB_API_KEY.
export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.integration.tsx'],
    testTimeout: 30_000,
  },
});
