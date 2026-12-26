import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // Modern mobile and desktop browsers support this target. It also avoids
    // an esbuild 0.28 regression when lowering destructuring syntax.
    target: 'esnext'
  },
  server: {
    host: '0.0.0.0',
    port: 5173
  },
  preview: {
    host: '0.0.0.0',
    port: 4173
  }
});
