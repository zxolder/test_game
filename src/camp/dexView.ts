// 圖鑑 (L; spec 新物種、稀有度與相剋 v1): every chapter-1 species as a small card, by rarity then element, in three
// states (not seen · seen · contracted). Counts per rarity on top, filters by element and by zone, a detail page
// per species and a page with the element chart. Pauses the day; can't be opened during a raid.
import { ELEMENT_INFO, RARITY, SPECIES, type Element, type Species } from '../creatures/species';
import { BASE, KIND, mult } from '../battle/battle';
import { TABLE } from '../world/wildlife';
import { BIOMES, type BiomeId } from '../world/zones';
import { INGREDIENT, likeHTML } from '../cooking';
import { dexGotCount, dexKoN, dexShinyHas, dexState, dexTamedN } from '../dex';
import { drawSprite, SKILL_TEXT } from './beastCard';
import { LORE } from './dexLore';
import { iconURL } from './icons';

const ELS: Element[] = ['fire', 'plant', 'thunder', 'water', 'wind', 'rock', 'light', 'dark'];
const nm = (e: Element) => `<b style="color:${ELEMENT_INFO[e].color}">${ELEMENT_INFO[e].name}</b>`;
/** the full 8×8 chart (F1 「相剋」 and the 圖鑑 page) */
export function elTableHTML() {
  const cell = (a: Element, d: Element) => { const k = mult(a, d); return `<td class="${k > 1 ? 'up' : k < 1 ? 'dn' : ''}">${k > 1 ? '×1.5' : k < 1 ? '×0.7' : ''}</td>`; };
  return `<table class="eltable"><tr><th>攻＼守</th>${ELS.map(e => `<th>${nm(e)}</th>`).join('')}</tr>${ELS.map(a => `<tr><th>${nm(a)}</th>${ELS.map(d => cell(a, d)).join('')}</tr>`).join('')}</table>
    <div class="sub">${ELS.filter(e => e !== 'light' && e !== 'dark').map(a => `${nm(a)} 剋 ${ELS.filter(d => mult(a, d) > 1).map(nm).join('、')}`).join('　')}</div>`;
}
/** one-line hints for a species not seen yet */
const HINT: Record<string, string> = {
  emberfox: '草坡和丘陵上常見的火色小狐', mossshell: '營地附近最常見的慢吞吞身影', voltrhino: '東邊乾燥的荒原，雷雨天特別多', mushkin: '陰暗的森林裡',
  dawnwing: '清晨的草坡上，或起風的丘陵', bubblefrog: '水邊；下雨時到處都是', windweasel: '北邊起風的丘陵', shardcrab: '島的邊緣、岩地',
  glowmoth: '夜裡或起霧時，發光的菇林', shadecat: '只在荒夜出現', mossdeer: '森林深處，古門亮起之後', stonehound: '守著沉睡的晶塔',
  fluffbun: '草坡和丘陵上蹦蹦跳', rippleduck: '湖邊的溪谷', staticmouse: '雷石荒原的石縫裡', tideshell: '出沒在雨天的湖邊',
  seraph: '傳說中，黎明的雲瀑會出現火翼的身影',
};
/** extra conditions shown once contracted */
const COND: Record<string, string> = {
  dawnwing: '營地草坡只在 06–09 時', mossdeer: '苔語古門點亮後', glowmoth: '夜裡或起霧時', tideshell: '雨天機率加倍',
  stonehound: '晶塔固定 1 隻守護者（被打倒或締約後 3 天再出現），周圍 22 m 偶爾也有', shadecat: '只在荒夜',
  seraph: '5 座遺跡點亮 → 完成「天光之羽」→ 圖鑑締約 10 種 → 晴天黎明 05–07 時帶著天光羽到雲瀑',
  voltrhino: '雷雨天加倍', bubblefrog: '下雨時各區都多',
};
const zonesOf = (id: string) => (Object.keys(TABLE) as BiomeId[]).filter(b => TABLE[b].some(s => s[0] === id));
const WILD = SPECIES.filter(s => !s.partner);

/** 傳說 conditions as stars: 5 ruins lit · feathers brought to Ola · 天光羽 in hand · 10 species contracted */
function skyStars() {
  const rd = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
  const st = rd('bf.ch1q')?.sky?.st ?? 0;
  return [(rd('bf.ruins') ?? []).length >= 5, st >= 3, st >= 4, dexGotCount() >= 10];
}

let view: DexView | null = null;
export const dexOpen = () => !!view?.el.isConnected;
/** open the 圖鑑 (optionally on one species' page) */
export function openDex(sp?: string) { (view ??= new DexView()).show(sp); }
export const closeDex = () => view?.close();

class DexView {
  el = document.createElement('div');
  private page: string | 'chart' | null = null;
  private fEl: Element | '' = ''; private fZone: BiomeId | '' = '';
  constructor() {
    this.el.className = 'dex';
    this.el.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-close]')) return this.close();
      if (t.closest('[data-back]')) { this.page = null; return this.render(); }
      if (t.closest('[data-chart]')) { this.page = 'chart'; return this.render(); }
      const f = t.closest('[data-fel]') as HTMLElement | null; if (f) { this.fEl = f.dataset.fel as Element | ''; this.sel = 0; return this.render(); }
      const z = t.closest('[data-fz]') as HTMLElement | null; if (z) { this.fZone = z.dataset.fz as BiomeId | ''; this.sel = 0; return this.render(); }
      const g = t.closest('.dc') as HTMLElement | null; if (g && !g.classList.contains('sel')) return this.pick(+g.dataset.i!);
      const c = t.closest('[data-sp]') as HTMLElement | null; if (c) { this.page = c.dataset.sp!; this.render(); }
    });
    addEventListener('keydown', e => {
      if (!this.el.isConnected) return;
      if (!this.page && /^(Arrow(Up|Down|Left|Right)|KeyW|KeyS|KeyA|KeyD|KeyF|KeyT|Enter)$/.test(e.code)) {
        e.stopImmediatePropagation(); e.preventDefault();
        if (e.code === 'KeyT') { this.page = 'chart'; return this.render(); }
        if (e.code === 'KeyF' || e.code === 'Enter') { const s = this.list[this.sel]; if (s) { this.page = s.id; this.render(); } return; }
        const d = /Left|KeyA/.test(e.code) ? -1 : /Right|KeyD/.test(e.code) ? 1 : /Up|KeyW/.test(e.code) ? -5 : 5;
        return this.pick(this.sel + d);
      }
      if (e.code === 'Escape' || e.code === 'KeyL') { e.stopImmediatePropagation(); e.preventDefault(); if (this.page && e.code === 'Escape') { this.page = null; this.render(); } else this.close(); }
    }, { capture: true });
  }
  show(sp?: string) { this.page = sp ?? null; document.body.appendChild(this.el); this.render(); }
  close() { this.el.remove(); }
  private sprite(sp: Species, st: number) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; cv.className = st ? '' : 'shadow';
    if (drawSprite(cv, sp.id, false, 2)) setTimeout(() => drawSprite(cv, sp.id, false, 2, false, -260), 0); // again once on the page: it keeps redrawing (up to ~36 s) while the sheets paint one cell at a time
    else { // stand-in look until its sprite exists: a token in its colour
      const g = cv.getContext('2d')!; g.fillStyle = `#${sp.palette.base.toString(16).padStart(6, '0')}`; g.beginPath(); g.arc(32, 36, 20, 0, 7); g.fill();
      g.fillStyle = `#${sp.palette.dark.toString(16).padStart(6, '0')}`; g.fillRect(24, 32, 4, 4); g.fillRect(36, 32, 4, 4);
    }
    return cv;
  }
  private render() {
    if (this.page === 'chart') {
      this.el.innerHTML = `<header><h3>屬性相剋</h3><button data-back>← 圖鑑</button><button class="x" data-close>✕</button></header><div class="sub">左邊是攻擊方、上面是被打的一方。剋的打 ×1.5，被剋的打 ×0.7；光和暗互剋，都打 ×1.5</div>${elTableHTML()}`;
      return;
    }
    if (this.page) return this.detail(SPECIES.find(s => s.id === this.page)!);
    const by = (s: Species) => s.rarity ?? 0;
    const cnt = [0, 1, 2, 3].map(r => { const all = WILD.filter(s => by(s) === r); return `<span style="color:${RARITY[r].color}">${RARITY[r].name} <b>${all.filter(s => dexState(s.id) === 2).length}/${all.length}</b></span>`; }).join('');
    const shy = WILD.filter(s => dexShinyHas(s.id)).length, seen = WILD.filter(s => dexState(s.id) >= 1).length, got = WILD.filter(s => dexState(s.id) === 2).length;
    this.list = WILD.filter(s => (!this.fEl || s.element === this.fEl) && (!this.fZone || zonesOf(s.id).includes(this.fZone)))
      .sort((a, b) => by(a) - by(b) || ELS.indexOf(a.element) - ELS.indexOf(b.element));
    this.sel = Math.max(0, Math.min(this.sel, this.list.length - 1));
    const n = (f: (s: Species) => boolean) => WILD.filter(f).length;
    this.el.innerHTML = `<header><h3>圖鑑</h3><button class="x" data-close>✕</button></header><div class="pg2 dpg">
      <div class="sub"><h4>屬性</h4><span data-fel="" class="${this.fEl ? '' : 'on'}">全部<b>${WILD.length}</b></span>${ELS.map(e => `<span data-fel="${e}" class="${this.fEl === e ? 'on' : ''}"><em style="color:${ELEMENT_INFO[e].color};font-style:normal">${ELEMENT_INFO[e].name}</em><b>${n(s => s.element === e)}</b></span>`).join('')}
        <h4 style="margin-top:8px">地區</h4><span data-fz="" class="${this.fZone ? '' : 'on'}">全部地區</span>${(Object.keys(BIOMES) as BiomeId[]).map(z => `<span data-fz="${z}" class="${this.fZone === z ? 'on' : ''}">${BIOMES[z].name}<b>${n(s => zonesOf(s.id).includes(z))}</b></span>`).join('')}</div>
      <div class="dmid"><div class="res dcnt">${cnt}<span style="margin-left:auto">見過 <b>${seen}</b>・締約 <b>${got}</b> / ${WILD.length}</span><span class="dshy" title="締約過的異色物種">${shy === WILD.length ? '<em>虹影收藏家</em>' : ''}✦ 異色 <b>${shy}/${WILD.length}</b></span></div><div class="dgrid"></div></div>
      <div class="panel2 detail"></div></div>`;
    const grid = this.el.querySelector('.dgrid')!;
    this.list.forEach((s, i) => {
      const st = dexState(s.id), c = document.createElement('div');
      c.className = `dc s${st}`; c.dataset.sp = s.id; c.dataset.i = String(i); c.style.setProperty('--rc', RARITY[by(s)].color);
      c.append(this.sprite(s, st));
      c.insertAdjacentHTML('beforeend', `<b>${st ? s.name : '？？？'}</b>${st === 2 ? '<i class="got">契</i>' : ''}${st ? `<i class="shy${dexShinyHas(s.id) ? ' on' : ''}" title="${dexShinyHas(s.id) ? '異色締約過' : '異色：還沒締約過'}">✦</i>` : ''}`);
      grid.append(c);
    });
    this.pick(this.sel);
  }
  private list: Species[] = []; private sel = 0;
  /** move the cursor without redrawing the cards (each card canvas repaints its sheet) */
  private pick(i: number) {
    this.sel = Math.max(0, Math.min(i, this.list.length - 1));
    this.el.querySelectorAll('.dc').forEach((c, k) => c.classList.toggle('sel', k === this.sel));
    this.el.querySelector('.dc.sel')?.scrollIntoView({ block: 'nearest' });
    const s = this.list[this.sel], box = this.el.querySelector('.pg2 > .detail'); if (!box) return;
    if (!s) { box.innerHTML = '<p>這個條件下沒有契獸。</p>'; return; }
    const st = dexState(s.id), r = s.rarity ?? 0, b = BASE[s.id], ing = INGREDIENT[s.id], tasks = this.tasks(s), lv = tasks.filter(t => t[1]).length;
    const beats = ELS.filter(d => mult(s.element, d) > 1).map(nm).join('、') || '—', weak = ELS.filter(a => mult(a, s.element) > 1).map(nm).join('、') || '—';
    const known = dexKoN(s.id) >= 1 || st === 2, next = tasks.find(t => !t[1]);
    box.innerHTML = `<div class="big"><span class="bigc"></span><div><div class="nm">${st ? s.name : '？？？'}</div>${st ? `<span class="chip ${s.element}">${ELEMENT_INFO[s.element].name}</span>` : ''}<span class="chip" style="background:${RARITY[r].color};color:#1b140e">${RARITY[r].name}</span>${known && b ? `<span class="chip">${b.range > 2 ? '遠程' : '近戰'}</span>` : ''}</div></div>
      <p>${st ? LORE[s.id]?.entry ?? '' : HINT[s.id] ?? s.habitat ?? ''}</p>
      ${st ? `<div class="dshycell${dexShinyHas(s.id) ? ' on' : ''}">${dexShinyHas(s.id) ? '<canvas width="64" height="64"></canvas>' : '<span class="q">?</span>'}<span><b>✦ 異色</b><small>${dexShinyHas(s.id) ? '締約過' : '締約異色個體後亮起'}</small></span></div>` : ''}
      ${st ? `<div class="stat"><span>出沒</span><b>${zonesOf(s.id).map(z => BIOMES[z].name).join('、') || s.habitat || '—'}</b>${known ? `<span>剋</span><b>${beats}</b><span>被剋</span><b>${weak}</b>` : ''}${st === 2 ? `<span>喜好</span><b>${likeHTML(s.id)}</b>` : ''}${ing && known ? `<span>掉落</span><b>${ing.name}</b>` : ''}</div>` : ''}
      <div class="rlv"><span>研究 <b>${lv} / ${tasks.length}</b></span><div class="pips">${tasks.map(t => `<i class="${t[1] ? 'on' : ''}"></i>`).join('')}</div><small>${next ? `下一步：${next[0]}` : '研究完成'}</small></div>
      <div class="btns"><span class="wb main" data-sp="${s.id}"><span class="k">F</span> 完整頁</span><span class="wb" data-chart><span class="k">T</span> 相剋表</span></div>`;
    box.querySelector('.bigc')!.append(this.sprite(s, st));
    { const cv = box.querySelector<HTMLCanvasElement>('.dshycell canvas'); if (cv) drawSprite(cv, s.id, true, 2); }
  }
  private tasks(s: Species): [string, boolean][] {
    const st = dexState(s.id), ko = dexKoN(s.id);
    return [['目擊', st >= 1], ['擊倒 1 隻', ko >= 1], ['擊倒 10 隻', ko >= 10], ['締約 1 隻', st === 2], ['締約 3 隻', dexTamedN(s.id) >= 3]];
  }
  private detail(s: Species) {
    const st = dexState(s.id), r = s.rarity ?? 0, b = BASE[s.id], ing = INGREDIENT[s.id], lore = LORE[s.id];
    const ko = dexKoN(s.id);
    // research: each task done adds one level; the page fills in as the levels go up
    const tasks = this.tasks(s);
    const lv = tasks.filter(t => t[1]).length, done = lv >= tasks.length;
    const beats = ELS.filter(d => mult(s.element, d) > 1).map(nm).join('、') || '—', weak = ELS.filter(a => mult(a, s.element) > 1).map(nm).join('、') || '—';
    const zones = zonesOf(s.id).map(z => BIOMES[z].name).join('、');
    const lock = (need: string) => `<span class="dlock">🔒 ${need}後解鎖</span>`;
    const sec = (title: string, body: string) => `<section><h4>${title}</h4>${body}</section>`;
    const role = !b ? '' : b.range > 2 ? '<span class="roletag r">➶遠程</span> 站在遠處攻擊，適合遠程高台' : b.def >= 7 ? '<span class="roletag m">⚔近戰</span> 皮厚耐打，適合擋在前面' : '<span class="roletag m">⚔近戰</span> 衝上前近身攻擊';
    // tendencies as 1–5 marks against the other species (no raw numbers: this is a field guide)
    const rank = (k: 'hp' | 'atk' | 'def' | 'rate') => { const all = Object.values(BASE).map(x => x[k]).sort((p, q) => p - q); const i = all.filter(v => v < b[k]).length; return 1 + Math.min(4, Math.floor(i / all.length * 5)); };
    const bar = (name: string, n: number) => `<span class="tbar"><em>${name}</em>${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
    let body = '';
    if (!st) body = sec('線索', `<p>${HINT[s.id] ?? s.habitat ?? ''}</p>`) + (r >= 3 ? '' : sec('還沒見過', '<p class="dim">在野外遇見牠，這一頁就會開始記錄。</p>'));
    else {
      body += sec('圖鑑記載', `<p class="entry">${lore?.entry ?? ''}</p><p class="dim">${nm(s.element)}屬性 · <span style="color:${RARITY[r].color}">${RARITY[r].name}</span>${lore ? ` · 體長 ${lore.size}` : ''}</p>`);
      body += sec('出沒地點', `<p>${zones || s.habitat || ''}</p>${st === 2 && COND[s.id] ? `<p class="dim">${COND[s.id]}</p>` : st === 2 ? '' : COND[s.id] ? lock('締約') : ''}`);
      body += sec('戰鬥', ko >= 1 || st === 2 ? `<p>${role}</p><p>剋 ${beats}　被剋 ${weak}</p>` : lock('擊倒 1 隻'));
      body += sec('技能與傾向', lv >= 3 ? `<p><b>${b?.skill ?? ''}</b>：${SKILL_TEXT[KIND[s.id]] ?? ''}</p><div class="tbars">${bar('體力', rank('hp'))}${bar('攻擊', rank('atk'))}${bar('防禦', rank('def'))}${bar('速度', rank('rate'))}</div>` : lock('研究等級 3（擊倒 10 隻或締約）'));
      body += sec('食材與喜好', ing ? (ko >= 1 || st === 2 ? `<p>掉落「${ing.name}」${st === 2 ? ` · 喜好 ${likeHTML(s.id)}` : ''}</p>${st === 2 ? '' : lock('締約')}` : lock('擊倒 1 隻')) : '<p class="dim">—</p>');
      body += sec('進化', st === 2 ? `<p>${s.name} → <b>${s.evoName}</b></p>` : lock('締約'));
      body += sec('研究筆記', done ? `<p class="entry">${lore?.note ?? ''}</p>` : lock('研究完成'));
    }
    const prog = `<div class="rsch"><b>研究等級 ${lv} / ${tasks.length}</b>${done ? '<span class="stamp">研究完成</span>' : ''}<div class="rtasks">${tasks.map(([t, ok]) => `<span class="${ok ? 'ok' : ''}">${ok ? '✓' : '○'} ${t}</span>`).join('')}</div><small>擊倒 ${ko} · 締約 ${dexTamedN(s.id)}</small></div>`;
    const stars = r >= 3 && st < 2 ? `<div class="sky${skyStars().every(Boolean) ? ' all' : ''}">${skyStars().map(on => `<span class="${on ? 'on' : ''}"><img src="${iconURL(on ? 'star_on' : 'star_off', 2)}" alt="★"></span>`).join('')}<small>每達成一個條件亮一顆，4 顆都亮了就可以去了</small></div>` : '';
    this.el.innerHTML = `<header><button data-back>← 圖鑑</button><h3>${st ? s.name : '？？？'}</h3><button class="x" data-close>✕</button></header>
      <div class="dpage" style="--rc:${RARITY[r].color}"><div class="dside"><div class="pic"></div>${prog}${st ? `<div class="dshycell${dexShinyHas(s.id) ? ' on' : ''}">${dexShinyHas(s.id) ? '<canvas width="64" height="64"></canvas>' : '<span class="q">?</span>'}<span><b>✦ 異色</b><small>${dexShinyHas(s.id) ? '締約過' : '締約異色個體後亮起'}</small></span></div>` : ''}</div><div class="dbody">${body}${stars}</div></div>`;
    this.el.querySelector('.pic')!.append(this.sprite(s, st));
    { const cv = this.el.querySelector<HTMLCanvasElement>('.dshycell canvas'); if (cv) drawSprite(cv, s.id, true, 2); }
  }
}
