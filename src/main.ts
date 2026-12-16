import './core/playtest';
import './style.css';
import './core/clickKeys';
import { createStage } from './core/stage';
import { startWorld } from './world/worldView';
import { startBestiary } from './bestiary/bestiaryView';
import { startGallery } from './camp/galleryView';
import { startSpriteLab } from './creatures/seraph';
import { DEV } from './core/playtest';

// Three views share one page: #world (explore), #bestiary (圖鑑) and #camp (建築). Switching reloads the page.
// testers only get the game; the other pages (and the tabs) are dev tools: ?dev or Ctrl+Shift+D
const view = !DEV ? 'world' : location.hash === '#world' ? 'world' : location.hash === '#camp' ? 'camp' : location.hash === '#sprite' ? 'sprite' : 'bestiary';
const nav = document.getElementById('nav')!;
if (!DEV) nav.remove();
nav.querySelectorAll('a').forEach(a => {
  if (a.getAttribute('href') === `#${view}`) a.classList.add('on');
  a.addEventListener('click', e => { e.preventDefault(); location.hash = a.getAttribute('href')!; location.reload(); });
});
const stage = createStage(document.getElementById('app')!);
const hud = document.getElementById('hud')!;
if (view === 'world') startWorld(stage, hud); else if (view === 'camp') startGallery(stage, hud); else if (view === 'sprite') { startBestiary(stage, hud); const lab = document.createElement('div'); document.body.appendChild(lab); startSpriteLab(lab); } else startBestiary(stage, hud);
document.getElementById('loading')?.remove();
