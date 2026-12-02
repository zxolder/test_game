import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// sprite sheets cached in the browser are keyed by the hash of the pixel-art source
const pbHash = createHash('md5').update(readFileSync(new URL('./src/creatures/pixelBeast.ts', import.meta.url))).digest('hex').slice(0, 10);

// `vite build --mode single` inlines everything into one HTML file (used for the shareable preview page).
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __PB_HASH__: JSON.stringify(pbHash) },
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 2000 },
}));
