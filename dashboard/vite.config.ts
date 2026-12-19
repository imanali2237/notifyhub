import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Connect, Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * The app's home is /dashboard (no slash) once the router has run, but Vite
 * only serves its base with the slash. The API serves both; do the same here.
 */
function redirectBaseWithoutSlash(): Plugin {
  const redirect: Connect.NextHandleFunction = (req, res, next) => {
    if (req.url === '/dashboard' || req.url?.startsWith('/dashboard?')) {
      res.statusCode = 302;
      res.setHeader('Location', req.url.replace('/dashboard', '/dashboard/'));
      res.end();
      return;
    }
    next();
  };
  return {
    name: 'redirect-base-without-slash',
    configureServer: (server) => void server.middlewares.use(redirect),
    configurePreviewServer: (server) => void server.middlewares.use(redirect),
  };
}

// Production: the API serves dist/ at /dashboard (src/dashboard/ in the server).
// Development: `npm run dev` serves the dashboard on :5175 and forwards API
// calls to the server on :3000, so both share one origin as in production
// (the session cookie works the same way).
export default defineConfig({
  base: '/dashboard/',
  plugins: [react(), tailwindcss(), redirectBaseWithoutSlash()],
  server: {
    port: 5175,
    proxy: { '/v1': 'http://127.0.0.1:3000' },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.spec.{ts,tsx}'],
  },
});
