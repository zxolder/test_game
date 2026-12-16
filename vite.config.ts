import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

// sprite sheets cached in the browser are keyed by the hash of the pixel-art source
const pbHash = createHash('md5').update(readFileSync(new URL('./src/creatures/pixelBeast.ts', import.meta.url))).digest('hex').slice(0, 10);

// build label shown in game and in 回報問題: last "vNNN" commit title, short hash, build date
const git = (c: string) => { try { return execSync(`git ${c}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const vTag = git('log -n 300 --format=%s').split('\n').map(s => s.match(/^v(\d+)\b/)?.[0]).find(Boolean) ?? '';
const now = new Date(Date.now() + 8 * 3600e3); // Taiwan date
const build = [vTag, git('rev-parse --short HEAD'), `${now.getUTCMonth() + 1}/${now.getUTCDate()}`].filter(Boolean).join(' · ');

// `vite build --mode single` inlines everything into one HTML file (used for the shareable preview page).
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __PB_HASH__: JSON.stringify(pbHash), __BUILD__: JSON.stringify(build) },
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 2000 },
}));
