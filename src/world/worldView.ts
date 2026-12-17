import { gearInit, gearUpdate } from './heroGear';
import { isCls } from './heroClass';
import { BEAST_FLOOR } from './waterFx';
import { resultCam } from '../battle/result';
import { mountDock } from '../core/dock';
import { mountBook } from '../core/book';
import { weather, type Weather } from './weather';
import * as THREE from 'three';
import { Stage, U } from '../core/stage';
import { lightBudget } from '../core/lightBudget';
import { fpsFrame, onQuality } from '../core/quality';
import { Battle } from '../battle/battle';
import { Camp, diaryPages } from '../camp/camp';
import { tipHold, tipHeld, tipOnce, seenTips } from '../camp/tips';
import { Landmarks, spikeNear } from './landmarks';
import { learnRecipe } from '../cooking';
import { DIARY } from '../story/ch1Script';
import { Tutorial } from '../story/tutorial';
import { Explore } from './explore';
import { Ruins } from './ruins';
import { islandR } from './island';
import { addFlat, enableHills, heightAt } from './height';
import { Creature } from '../creatures/creature';
import { dustMotes } from './pixelFoliage';
import { buildHouse, inHouse } from './house';
import { Player } from './player';
import { Terrain } from './terrain';
import { Wildlife } from './wildlife';
import { Chapter } from '../story/chapter';
import { Story } from '../story/story';
import { Shino } from '../story/shino';
import { Emblem } from './emblem';
import { sunk, sunkEast, sunkWest } from './sink';
import { SinkChunks } from './sinkChunks';
import { GameMenu } from '../core/menu';
import { music } from '../core/music';
import { ambient } from '../core/ambient';
import { mouseSens } from '../core/settings';
import { inside } from './island';
import { CAMP } from './zones';
import { closeDex, dexOpen, openDex } from '../camp/dexView';
/** windows that stop game time while open (building card/menus, B panel, overview, bag, crest board, quests, log) */
const PAUSE_WIN = '.rcard-wrap, .bldcard, .menu, .bpanel, .roster, .bag, .crest, .qpanel, .logp, .bcard-wrap';
import { logClock, mountQuickbar, toggleLog } from '../core/battleLog';
import { SINK_R } from './sink';
import { toast } from '../core/toast';

const dotTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!;
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c);
})();

/** The explorable world: chunked meadow, the camp house, the swordswoman and wild creatures. */
export function startWorld(stage: Stage, hud: HTMLElement) {
  const { scene, camera, renderer } = stage;
  // first, so its key listener runs before every game window's (title, Esc pause, F1)
  const menu = new GameMenu();
  // only the keys you always need; everything else shows up as a prompt where it applies
  // the long key line became the bottom dock (12/14): icons that open each window; movement keys live in F1
  hud.innerHTML = ''; hud.style.display = 'none'; mountDock();

  const fresh = (() => { try { return !localStorage.getItem('bf.camp') && !localStorage.getItem('bf.story') && !localStorage.getItem('bf.party'); } catch { return false; } })();
  enableHills(); addFlat(6, 6, 24); Creature.ground = (x, z) => Math.max(heightAt(x, z), BEAST_FLOOR); // 淺水: beasts wade 0.2 m deep, not on the lake bed
  const terrain = new Terrain(scene);
  dustMotes(scene);
  const house = buildHouse(scene);
  const player = new Player(scene); gearInit(scene); player.waterWalk = isCls('mage');
  // 弓手 / 法師 placeholder look until their sheets are drawn: a tint over the 焰劍士 sprite
  if (!isCls('blade')) { const mt = player.sprite.material as THREE.MeshLambertMaterial; mt.color?.set(isCls('archer') ? 0xa8e8a0 : 0xa8d4ff); }
  const wild = new Wildlife(scene, terrain);
  const explore = new Explore(scene, terrain, wild);
  const battle = new Battle(scene, wild, explore, player); battle.cam = camera; battle.mfx.cam = camera; resultCam(camera);
  battle.onStart = () => tipHold('battle');
  const hinted = new Set(seenTips()); // first-time battle hints, checked every frame so kept in memory
  battle.onHint = k => { if (tipHeld() || hinted.has('b_' + k) || document.body.classList.contains('talking')) return; hinted.add('b_' + k); tipOnce('b_' + k, 'side'); }; // first fight: a short card that stops time until read
  const ruins = new Ruins(scene, terrain, explore, { toast: (t, c) => toast(t, c, 2200) });
  // 地標與發光物件 (AN): placed before the camp builds its plots; the lighthouse is 歐拉's (11 m beyond the first ruin, see story.ts)
  const landmarks = (() => { const r0 = ruins.sites[0], d = Math.hypot(r0.x - CAMP.x, r0.z - CAMP.z); return new Landmarks(scene, terrain, ruins.sites, { x: r0.x + (r0.x - CAMP.x) / d * 11, z: r0.z + (r0.z - CAMP.z) / d * 11 }); })();
  const camp = new Camp(stage, terrain, explore, battle, wild, player); // marks building plots clear of grass first
  landmarks.host = {
    day: () => camp.day, hour: () => camp.hour, toast: (t, c) => toast(t, c, 3200), banner: (t, s) => (camp as unknown as { banner(t: string, s: string): void }).banner(t, s),
    loot: id => camp.bag.loot[id] ?? 0, addLoot: (id, n) => camp.bag.addLoot(id, n) > 0, spendLoot: (id, n) => camp.bag.spendLoot(id, n),
    wood: () => explore.inv.wood, spendWood: n => explore.spend('wood', n),
    hasDish: () => Object.keys(camp.bag.loot).find(k => k.startsWith('dish_') && camp.bag.loot[k] > 0),
    lightOut: () => battle.party.some(m => !m.stay && !m.away && m.hp > 0 && m.c.species.element === 'light'),
    hintOk: id => id !== 'light' || (story.seen('c1_ola_meet') && !tutorial.on), learn: r => learnRecipe(r), revealAt: (x, z, r) => explore.revealAt(x, z, r), wild, busy: () => battle.active || document.body.classList.contains('talking'), tip: id => tipOnce(id),
  };
  battle.spikeNear = spikeNear; (window as unknown as { __lm: Landmarks }).__lm = landmarks;
  ruins.hook = { battle, wild, day: () => camp.day }; ruins.player = () => player.p; battle.onEnd = o => ruins.ended(o);
  wild.hour = () => camp.hour; wild.day = () => camp.day;
  explore.ruinSpots = () => ruins.sites;
  explore.day = () => camp.day;
  explore.busy = id => camp.beacons.list.some(b => b.node === id);
  // boss night: all five ruins lit from day 4 on, or day 8 whatever is lit (+15% boss health per dark ruin)
  camp.bossReady = () => (ruins.count >= ruins.sites.length && camp.day >= 4) || camp.day >= 8;
  camp.defense.bossMul = () => 1 + (camp.day >= 8 ? 0.15 * (ruins.sites.length - ruins.count) : 0);
  const story = new Story(scene, terrain, battle, camp, explore, ruins, player, fresh);
  const chapter = new Chapter(scene, battle, camp, explore, ruins, player, story.host()); story.chapter = chapter;
  // 菇林憶歌: 蕈音's story line (chains onto the fight's end after the ruin trials)
  const shino = new Shino(scene, terrain, battle, camp, explore, story, chapter, wild, camp.nests, landmarks, player);
  { const prev = battle.onEnd; battle.onEnd = o => { prev?.(o); shino.ended(o); }; }
  const sinkChunks = new SinkChunks(scene);
  const emblem = new Emblem(battle, wild, player, () => story.dialog.open);
  explore.markers = () => [...camp.nests.markers(), ...story.mapMarks(), ...chapter.mapMarks(), ...shino.mapMarks(),
    ...ruins.sites.map(s => ({ x: s.x, z: s.z, cat: 'ruin' as const, icon: s.lit ? 'ruin_on' as const : 'ruin_off' as const, name: `${s.name}${s.lit ? '（已點亮）' : '（未點亮）'}`, always: true }))];
  let slowT = 0;
  battle.onPerfect = () => { slowT = Math.max(slowT, 1); };
  const tutorial = new Tutorial({ camp, battle, explore, wild, player, story, ruins, slow: sec => { slowT = sec; }, open: (x, z) => terrain.isOpen(x, z) && !sunk(x, z) });
  story.hideGoal = () => tutorial.showing;
  // 開場順序 (12/15): no ruin trial before meeting 歐拉, nor while the tutorial is still on its earlier steps;
  // the maps ring 歐拉's lighthouse until then, and no other fight starts between a trial's waves
  const metOla = () => story.seen('c1_ola_meet') || ruins.count > 0;
  ruins.gate = () => !metOla() ? '先去燈塔找歐拉（金色光柱）問問這座島的事' : tutorial.ruinGate();
  explore.goal = () => !metOla() ? { x: story.olaAt.x, z: story.olaAt.z, cat: 'npc', icon: 'lighthouse', name: '燈塔小屋・歐拉' } : tutorial.mapGoal();
  battle.hold = () => ruins.trialOn;
  ruins.onLit = () => camp.replan();
  camp.ruinDaily = () => { const n = ruins.nearestUnlit(CAMP.x, CAMP.z); const today = ruins.litToday(); return n || today ? { name: n?.name ?? '', left: n ? ruins.todayLeft : 0, today } : null; };
  // 營火燒柴＋夜間視野 (12/17): one 'lit ground' test for night regen and seeing raiders
  camp.glowLit = (x, z) => landmarks.glows.some(g => Math.hypot(g.x - x, g.z - z) < 5);
  battle.nightLit = camp.litAt; camp.defense.seeAt = camp.litAt;
  battle.trialFinal = () => ruins.trialFinal; battle.safeAt = (x, z) => ruins.safeAt(x, z); battle.postNear = () => !!camp.defense.nearPost;
  camp.attachHouse(house);
  camp.onNote = t => story.dialog.play([['旁白', t]], [], () => {}, () => {});
  // old house desk: unread diary pages first, otherwise all of them again
  camp.onDiary = () => {
    if (shino.lastPage()) return;
    const n = diaryPages();
    if (!n) return camp.toast('書桌上空空的。點亮遺跡，也許能找到前代契約師留下的東西', '#ffd27a');
    let read = 0; try { read = +(localStorage.getItem('bf.diary') ?? 0); } catch { /* ignore */ }
    const from = read < n ? read : 0;
    story.dialog.play([['旁白', '書桌的抽屜裡，夾著前代契約師的日記。'], ...DIARY.slice(from, n).map((t, i) => ['旁白', `第 ${from + i + 1} 頁：「${t}」`] as [string, string])], [], () => {}, () => {
      try { localStorage.setItem('bf.diary', String(n)); } catch { /* ignore */ }
      if (n >= 5) story.setFlag('diary5');
    });
  };
  camp.defense.onChief = () => story.fire('chief'); camp.onClear = () => story.fire('boss_down');
  battle.isNight = () => camp.hour >= 19 || camp.hour < 6;
  const stam = Object.assign(document.createElement('div'), { className: 'stamina' }); stam.innerHTML = '<i></i>'; document.body.appendChild(stam);
  onQuality(Q => terrain.setGrass(Q.grass));
  terrain.prime(player.p.x, player.p.z);

  // pollen that drifts around the player
  const POLLEN = 420, pollenPos = new Float32Array(POLLEN * 3), seeds: number[][] = [];
  for (let i = 0; i < POLLEN; i++) seeds.push([Math.random() * 36 - 18, 0.2 + Math.random() * 3.8, Math.random() * 28 - 16, Math.random() * 6]);
  const pollenGeo = new THREE.BufferGeometry(); pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3));
  const pollen = new THREE.Points(pollenGeo, new THREE.PointsMaterial({ map: dotTex, size: 0.09, color: new THREE.Color(2.2, 1.9, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pollen.frustumCulled = false; scene.add(pollen);
  // sword embers
  const EMB = 90, embPos = new Float32Array(EMB * 3), embCol = new Float32Array(EMB * 3);
  const emb = Array.from({ length: EMB }, () => ({ life: 0, max: 1, v: new THREE.Vector3(), p: new THREE.Vector3() }));
  const embGeo = new THREE.BufferGeometry(); embGeo.setAttribute('position', new THREE.BufferAttribute(embPos, 3)); embGeo.setAttribute('color', new THREE.BufferAttribute(embCol, 3));
  const embers = new THREE.Points(embGeo, new THREE.PointsMaterial({ map: dotTex, size: 0.1, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  embers.frustumCulled = false; scene.add(embers);
  let embI = 0;

  const keys: Record<string, boolean> = {};
  addEventListener('keydown', e => { keys[e.code] = true; });
  addEventListener('keyup', e => { keys[e.code] = false; });
  // a key released while the window had no focus never sends keyup: forget everything on blur
  const clearKeys = () => { for (const k in keys) keys[k] = false; };
  addEventListener('blur', clearKeys);
  document.addEventListener('visibilitychange', clearKeys);
  addEventListener('contextmenu', clearKeys);
  let houseK = 0, wideK = 0; const campC = new THREE.Vector3();
  const cam = { yaw: 0, yawT: 0, pitch: 0.16, dist: 11, target: new THREE.Vector3(3, 1, 6) };
  let drag: { x: number; y: number } | null = null;
  renderer.domElement.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; });
  addEventListener('pointerup', () => { drag = null; });
  addEventListener('pointermove', e => {
    if (!drag) return;
    cam.yawT -= (e.clientX - drag.x) * mouseSens(); cam.pitch = Math.max(0.06, Math.min(0.75, cam.pitch + (e.clientY - drag.y) * 0.003));
    drag = { x: e.clientX, y: e.clientY };
  });
  mountQuickbar(); mountBook(); logClock(() => ({ day: camp.day, at: `${String(Math.floor(camp.hour)).padStart(2, '0')}:${String(Math.floor((camp.hour % 1) * 60)).padStart(2, '0')}` }));
  addEventListener('keydown', e => {
    if (e.code !== 'KeyO' || e.repeat || menu.paused || story.dialog.open) return;
    if (dexOpen()) closeDex(); toggleLog();
  });
  addEventListener('keydown', e => {
    if (e.code !== 'KeyL' || e.repeat || dexOpen() || menu.paused || story.dialog.open) return;
    if (camp.defense.active) { camp.toast('夜襲中不能開圖鑑', '#ffd27a'); return; }
    openDex();
  });
  addEventListener('wheel', e => { if (camp.placement?.wheelBusy) return; cam.dist = Math.max(6, Math.min(24, cam.dist * (1 + Math.sign(e.deltaY) * 0.08))); }, { passive: true });

  const clock = new THREE.Clock(), tmp = new THREE.Vector3();
  let orbit = 0.6;
  menu.deps = {
    anyWindow: () => story.dialog.open,
    day: () => camp.day, hour: () => camp.hour,
    quitBlock: () => battle.active ? '戰鬥中不能回標題' : camp.defense.active ? '夜襲中不能回標題（守完再存）' : '',
    save: () => { (camp as unknown as { save(): void }).save(); battle.save(); },
    info: () => `主角 (${player.p.x.toFixed(0)}, ${player.p.z.toFixed(0)})${battle.active ? '・戰鬥中' : ''}${camp.defense.active ? (camp.defense.chiefNight ? '・首領夜' : '・夜襲中') : ''}${story.dialog.open ? '・對話中' : ''}`,
  };
  // music follows what is going on: day / dusk fire / raid (low between waves) / boss night and nest lords;
  // field fights by day only add a drum layer. Ambience by distance: shore, fire.
  const DUSK_H = 17;
  let lastTrack = '';
  const tune = (dt: number) => {
    const d = camp.defense, h = camp.hour, p = player.p;
    if (!menu.title) {
      const tr = d.chiefNight ? 'boss' : battle.lordFight ? 'boss' : d.active ? 'raid' : (h >= DUSK_H || h < 6) ? 'camp' : 'day';
      music.play(tr, lastTrack === 'day' && tr === 'camp' ? 8 : 2); lastTrack = tr;
      const fireLow = d.chiefNight && d.fireHp <= d.fireMax * 0.3;
      music.set({ perc: tr === 'day' && battle.active, hi: tr === 'raid' && d.foes.some(f => f.alive), alarm: fireLow }, tr === 'boss' ? (fireLow ? 140 : 132) : undefined);
    }
    // distance to the shore: the island edge, or the 80 m cliff of a sunk half
    let shore = inside(p.x, p.z); const rc = Math.hypot(p.x - CAMP.x, p.z - CAMP.z);
    if ((p.x >= CAMP.x ? sunkEast() : sunkWest())) shore = Math.min(shore, SINK_R - rc);
    ambient(dt, { night: h >= 19.5 || h < 5.5, coast: Math.max(0, Math.min(1, 1 - shore / 45)), fire: Math.max(0, 1 - rc / 15) ** 1.5, fog: weather.now === 'fog', wet: weather.now === 'rain' || weather.now === 'storm', storm: weather.now === 'storm' });
  };
  let time = 0, chunkT = 0;
  function frame() {
    // paused (title or a menu page): all game time stops, only the camera keeps drawing
    const real = Math.min(0.05, clock.getDelta()), rdt = (menu.paused ? 0 : real) * (slowT > 0 ? 0.5 : 1), dt = story.dialog.open || tipHeld() || battle.paused || dexOpen() || !!document.querySelector(PAUSE_WIN) ? 0 : rdt; slowT -= real; time += dt; U.uTime.value = time;
    tune(real); fpsFrame(!menu.paused && !document.hidden);
    // keyboard camera turn: E one way, Shift+E the other (Q is the dodge)
    if (keys.KeyE) cam.yawT += dt * 1.6 * (keys.ShiftLeft || keys.ShiftRight ? 1 : -1);
    player.update(dt, time, keys, cam.yaw); gearUpdate(dt, time);
    const p = player.p;
    U.uPlayer.value.copy(p); U.uSink.value.set(sunkEast() ? 1 : 0, sunkWest() ? 1 : 0);
    chunkT -= dt; if (chunkT < 0) { chunkT = 0.25; terrain.update(p.x, p.z); }
    terrain.tick(3); // chunks and grass still being built: a few ms a frame, so walking never hitches
    wild.update(dt, time, p);
    house.update(dt, p);
    // knocked out at night: lie on the ground by the fire until the countdown ends
    // knocked out: the drawn 倒下 action, held until you wake up
    player.sprite.rotation.z = player.spin; if (battle.hero.down > 0) player.play('down'); else player.standUp();
    player.channel = battle.chanting;
    battle.heroAct ??= k => player.play(k);
    explore.update(dt, time, p, cam.yaw, camera);
    battle.update(dt, time, player.moving);
    camp.update(dt, time, camera);
    ruins.update(p, camera, time); landmarks.update(dt, p, camera, time);
    tutorial.update(rdt);
    story.update(rdt, camera); chapter.update(rdt, camera); shino.update(dt, rdt, time, camera); emblem.update(dt, camera); sinkChunks.update(time);
    stam.style.opacity = player.stamina < 0.99 ? '1' : '0'; stam.classList.toggle('winded', player.winded);
    (stam.firstChild as HTMLElement).style.width = `${player.stamina * 100}%`;
    cam.yaw += (cam.yawT - cam.yaw) * Math.min(1, rdt * 6);
    const fc = battle.focus; // during a fight, frame the whole ring instead of just the player
    cam.target.lerp(fc ? tmp.set(fc.x * 0.7 + p.x * 0.3, p.y + 1.1, fc.z * 0.7 + p.z * 0.3) : tmp.set(p.x, p.y + 1.1, p.z), Math.min(1, rdt * (fc ? 2.5 : 5)));
    // inside the old house: pull in close (the roof and upper floor fade out in house.ts)
    houseK += ((inHouse(p.x, p.z, -0.3) ? 1 : 0) - houseK) * Math.min(1, rdt * 4);
    // placing fences: rise over the camp so the whole 10–18 m ring is in view
    wideK += ((camp.placement?.wideView ? 1 : 0) - wideK) * Math.min(1, rdt * 3);
    const dist = cam.dist * (fc ? 1.25 : 1) * (1 - houseK * 0.4) * (1 - wideK) + 40 * wideK, pitch = cam.pitch + (0.8 - cam.pitch) * wideK;
    const tg = wideK > 0.001 ? campC.set(CAMP.x, heightAt(CAMP.x, CAMP.z) + 1, CAMP.z).lerp(cam.target, 1 - wideK) : cam.target;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    camera.position.set(tg.x + Math.sin(cam.yaw) * cp * dist, tg.y + sp * dist, tg.z + Math.cos(cam.yaw) * cp * dist);
    { const gy = heightAt(camera.position.x, camera.position.z) + 0.8; if (camera.position.y < gy) camera.position.y = gy; } // never dip under the ground
    camera.lookAt(tg);
    if (battle.shake > 0) { const s = battle.shake * battle.shake * 0.6, t = performance.now() / 1000; camera.position.add(tmp.set(Math.sin(t * 53) * s, Math.sin(t * 47 + 1) * s, Math.sin(t * 41 + 2) * s)); }
    if (battle.kick.lengthSq() > 1e-6) camera.position.add(battle.kick); // pushed along the last hit
    stage.sunFollow(p.x, p.z);
    // particles
    for (let i = 0; i < POLLEN; i++) {
      const [x, y, z, s] = seeds[i];
      const wx = x + Math.sin(time * 0.3 + s) * 1.5 + time * 0.25;
      pollenPos[i * 3] = p.x + (((wx - p.x) % 36) + 54) % 36 - 18;
      pollenPos[i * 3 + 1] = y + Math.sin(time * 0.7 + s * 2) * 0.3;
      pollenPos[i * 3 + 2] = p.z + ((((z + Math.cos(time * 0.25 + s) * 1.2) - p.z) % 28) + 42) % 28 - 14;
    }
    pollenGeo.attributes.position.needsUpdate = true;
    for (let k = 0; k < 3; k++) if (Math.random() < dt * 40) {
      const e = emb[embI++ % EMB]; e.life = e.max = 0.4 + Math.random() * 0.5;
      e.p.copy(player.tip).add(tmp.set(Math.random() * 0.5 - 0.25, Math.random() * 0.45 - 0.35, Math.random() * 0.1 - 0.05));
      e.v.set(Math.random() * 0.4 - 0.2, 0.5 + Math.random() * 0.7, Math.random() * 0.4 - 0.2);
    }
    emb.forEach((e, i) => {
      if (e.life > 0) { e.life -= dt; e.p.addScaledVector(e.v, dt); e.v.x += Math.sin(time * 6 + i) * dt; }
      const k = Math.max(0, e.life / e.max);
      embPos.set([e.p.x, e.p.y, e.p.z], i * 3); embCol.set([3 * k, 1.3 * k * k, 0.3 * k * k * k], i * 3);
    });
    embGeo.attributes.position.needsUpdate = embGeo.attributes.color.needsUpdate = true;

    // title: the camera circles slowly over the camp and the island
    if (menu.title) { orbit += real * 0.05; camera.position.set(CAMP.x + Math.sin(orbit) * 46, 30, CAMP.z + Math.cos(orbit) * 46); camera.lookAt(CAMP.x, 2, CAMP.z); }
    stage.focusOn(tmp.copy(p).setY(p.y + 0.9));
    lightBudget(stage.scene, p, rdt);
    stage.render();
    requestAnimationFrame(frame);
  }
  (window as any).__game = { stage, music, menu, player, house, cam, keys, terrain, explore, wild, battle, camp, ruins, islandR, story, chapter, emblem }; (window as any).__h = heightAt; (window as any).__setWx = (w: Weather) => { weather.now = w; };
  frame();
}
