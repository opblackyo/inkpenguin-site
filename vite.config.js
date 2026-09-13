import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { portfolioPlugin } from './site/portfolio.js';

export default defineConfig({
  base: './',
  appType: 'mpa',
  build: { assetsInlineLimit: 0 },
  server: { port: 5173, strictPort: true },
  plugins: [portfolioPlugin(), {
    name: 'font-attributions',
    generateBundle() {
      for (const name of ['FONT-SOURCES.md', 'LICENSE-WangHanzong-GPL-2.0.txt']) {
        this.emitFile({ type: 'asset', fileName: `assets/fonts/${name}`,
          source: readFileSync(new URL(`./assets/fonts/${name}`, import.meta.url), 'utf8') });
      }
    },
  }],
});
