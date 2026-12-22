import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const PDF_WORKER_SRC = path.resolve(
  import.meta.dirname,
  'node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
);

function pdfWorkerPlugin(): Plugin {
  return {
    name: 'folio-pdf-worker',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url ?? '').split('?')[0];
        if (cleanUrl === '/pdf.worker.min.mjs') {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          fs.createReadStream(PDF_WORKER_SRC).pipe(res);
          return;
        }
        next();
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'pdf.worker.min.mjs',
        source: fs.readFileSync(PDF_WORKER_SRC),
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), pdfWorkerPlugin()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
