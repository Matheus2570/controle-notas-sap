import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), {
    name: 'notaflow-openapi',
    generateBundle() {
      for (const [name, source] of [
        ['openapi.yaml', './docs/openapi.yaml'],
        ['copilot.txt', './PROMPT-INTEGRACAO-COPILOT.md'],
        ['integracao.txt', './docs/INTEGRACAO-HTML.md'],
      ]) {
        this.emitFile({
          type: 'asset', fileName: 'api/' + name,
          source: readFileSync(new URL(source, import.meta.url)),
        });
      }
    },
  }],
  server: { host: '0.0.0.0' },
});
