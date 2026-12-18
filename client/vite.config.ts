import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In development, the browser calls /api/... on the Vite server (5173), and Vite forwards
    // the request to Express (4000). The browser sees one origin: no CORS issues, and
    // cookies just work. In production we will point the client at the real API URL instead.
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
