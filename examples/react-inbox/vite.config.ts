import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // notifyhub-react is linked from ../../packages/react: use one copy of React.
  resolve: { dedupe: ['react', 'react-dom'] },
  // The example backend (server.mjs) answers /api/*.
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:4000' } },
});
