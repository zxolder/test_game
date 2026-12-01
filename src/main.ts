import './style.css';
import { createStage } from './core/stage';
import { startWorld } from './world/worldView';
import { startBestiary } from './bestiary/bestiaryView';

// Two views share one page: #world (explore) and #bestiary (圖鑑). Switching reloads the page.
const view = location.hash === '#world' ? 'world' : 'bestiary';
const nav = document.getElementById('nav')!;
nav.querySelectorAll('a').forEach(a => {
  if (a.getAttribute('href') === `#${view}`) a.classList.add('on');
  a.addEventListener('click', e => { e.preventDefault(); location.hash = a.getAttribute('href')!; location.reload(); });
});
const stage = createStage(document.getElementById('app')!);
const hud = document.getElementById('hud')!;
if (view === 'world') startWorld(stage, hud); else startBestiary(stage, hud);
document.getElementById('loading')?.remove();
