// Title screen, Esc pause menu, settings and the F1 key help (music & menu spec v1).
// One capture listener sees every key first: while the title or a menu page is up it takes all keys, so the game
// never moves behind it; otherwise Esc opens the pause menu only when no game window is open.
import { LEVEL_NAME, level, setGfx } from './quality';
import logoUrl from '../world/art/title-logo.png';
import { ac } from './sfx';
import { music } from './music';
import { settings, saveSettings } from './settings';
import { safeGfx } from './safeGfx';
import { TIPS, seenTips, tipHTML } from '../camp/tips';
import { drawSprite } from '../camp/beastCard';
import { CLASSES, pickClass, commitClass, heroCls, type ClassId } from '../world/heroClass';
import { elTableHTML } from '../camp/dexView';
import { BUILD, reportText, exportSave, importSave, applySave, saveSummary, copyText, downloadText } from './playtest';

export interface MenuDeps {
  /** a game window (dialogue, building menu, bag, map...) is open: Esc belongs to it */
  anyWindow(): boolean;
  day(): number; hour(): number;
  /** why 存檔並回標題 is not allowed right now ('' = allowed) */
  quitBlock(): string;
  save(): void;
  /** one line of live state for 回報問題 (where the hero is, fight / raid) */
  info?(): string;
}
type Page = 'pause' | 'settings' | 'help' | 'confirm' | 'tutq' | 'report' | 'backup' | 'import' | 'testinfo' | 'cls';
/** saves outside the game data: a new game keeps them */
const KEEP = ['bf.settings', 'bf.safegfx'];
const WIN = '.dlg, .menu, .qpanel, .crest, .bigmap, .bag, .roster, .bcard-wrap, .rating, .placebar, .bldcard, .bpanel, .ncheck, .offer-wrap, .dex, .logp, .pcard';
const clock = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const k = (s: string, cls = '') => `<kbd class="key${cls}">${s}</kbd>`;
const W = (s: string) => k(s, ' wide'), MOUSE = k('🖱', ' mouse');
/** [caps, what, day it opens] — taken from the key handlers in the code */
const HELP: [string, [string, string, number?][]][] = [
  ['移動與視角', [
    [k('W') + k('A') + k('S') + k('D'), '移動'], [W('Shift'), '跑步（耗體力）'], [W('Space'), '跳躍'],
    [MOUSE + k('E'), '拖曳滑鼠或 E／Shift+E 轉視角，滾輪縮放'], [k('F'), '互動：採集、對話、建築、點亮遺跡'], [k('Q'), '閃躲（攻擊打中前一瞬間閃開＝完美閃躲：慢動作、全隊能量 +10）'],
  ]],
  ['戰鬥', [
    [k('Z'), CLASSES[heroCls()].id === 'blade' ? '投石（點了焰劍斬：2 公尺內改揮劍）' : `${CLASSES[heroCls()].z.name}：${CLASSES[heroCls()].z.desc}`], [k('C'), '締約（戰鬥外是收養）'], [k('X'), '逃跑'],
    [k('1') + k('2') + k('3'), '紋章指令（點亮紋章盤大格才有）'], [k('G'), '戰鬥外：向附近野生契獸挑戰（防守點旁是派駐）'],
  ]],
  ['探索', [
    [k('M'), '大地圖'], [W('Tab'), '契獸總覽'], [k('I'), '背包'], [k('J'), '委託'], [k('L'), '圖鑑'], [k('O'), '戰鬥紀錄（每場得到什麼、每隻的經驗）'], [k('K'), '紋章盤'], [k('V'), '派駐信標', 3],
  ]],
  ['營地與夜晚', [
    [k('F'), '建築旁：建築卡（現在→下一級、升級、修理、料理／護符／總覽）', 2], [k('U'), '建築卡或營地建設裡：升級／修理', 2],
    [k('B'), '營地任何地方：營地建設（建築／防守點／柵欄）', 2], [k('M'), '建築卡／營地建設：移動建築（離營火 3.8–16 m，瞭望塔 6–24 m）', 2], [k('Q') + k('E') + k('W') + k('S'), '營地建設：Q E 換分頁、W S 選建築、F 開建築卡', 2],
    [W('Enter'), '營地建設的防守點／柵欄分頁：進入擺放', 3], [MOUSE + k('R'), '擺放：左鍵放、右鍵或 X 拆、滾輪或 R 轉', 3], [k('G'), '派留守契獸守防守點', 3], [k('N'), '營火旁、18:00 後：提早入夜（會先確認）'],
    [k('R'), '營火旁睡覺'], [k('Z'), '夜襲時丟石頭'], [k('T') + k('H'), '野外過夜：T 插火把、H 用歸巢羽毛'],
  ]],
  ['系統', [[W('Esc'), '暫停（有視窗開著時先關視窗）'], [W('F1'), '按鍵說明'], [W('F9'), '相容畫面']]],
];

export class GameMenu {
  title = false;
  private stack: Page[] = [];
  private veil = Object.assign(document.createElement('div'), { className: 'pveil' });
  private ts = Object.assign(document.createElement('div'), { className: 'title-screen' });
  private pressed = false;
  private helpTab: 'keys' | 'tips' | 'els' = 'keys';
  private focus = 0;
  deps?: MenuDeps;
  /** the game is frozen: title or any menu page */
  get paused() { return this.title || this.stack.length > 0; }

  constructor() {
    let skip = false; try { skip = sessionStorage.getItem('bf.notitle') === '1'; sessionStorage.removeItem('bf.notitle'); } catch { /* ignore */ }
    if (!skip) this.showTitle(); else setTimeout(() => this.enterGame(), 0);
    // any key or click unlocks the sound (browser rule)
    const unlock = () => { ac(); if (!this.pressed && document.body.classList.contains('titling')) setTimeout(() => { if (!this.pressed) this.press(); }, 0); };
    addEventListener('pointerdown', unlock, { capture: true });
    addEventListener('keydown', e => this.key(e), { capture: true });
    this.veil.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null; if (b && !(b as HTMLButtonElement).disabled) this.act(b.dataset.act!);
    });
    this.ts.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!this.pressed) return this.press();
      if (b) this.act(b.dataset.act!);
    });
  }

  // ------------------------------------------------------------------ keys
  private key(e: KeyboardEvent) {
    ac();
    if (e.code === 'F1') e.preventDefault();
    if (this.title && !this.stack.length) {
      e.stopImmediatePropagation(); e.preventDefault();
      if (!this.pressed) { if (!e.repeat) this.press(); return; }
      this.nav(e, this.ts); return;
    }
    if (this.stack.length) {
      e.stopImmediatePropagation();
      // typing / pasting in a text box (回報問題, 匯入存檔): the keys stay in the box
      if ((e.target as HTMLElement)?.matches?.('textarea, input[type=text]') && e.code !== 'Escape') return;
      if (e.code === 'Escape' || (e.code === 'F1' && this.top === 'help')) { if (!e.repeat) this.back(); e.preventDefault(); return; }
      if (e.code === 'F1') { this.go('help'); return; }
      this.nav(e, this.veil); return;
    }
    if (e.code === 'F1') { e.stopImmediatePropagation(); this.open('help'); return; }
    if (e.code !== 'Escape' || e.repeat) return;
    // Esc: the open window closes first (each window handles its own Esc); the commission list has none, close it here
    const q = document.querySelector('.qpanel'); if (q) { q.remove(); e.stopImmediatePropagation(); return; }
    if (this.deps?.anyWindow() || document.querySelector(WIN)) return;
    e.stopImmediatePropagation(); this.open('pause');
  }
  /** arrows move the gold focus, Enter/Space/F press it, left/right move a slider */
  private nav(e: KeyboardEvent, root: HTMLElement) {
    const items = [...root.querySelectorAll<HTMLElement>('.pbtn:not(:disabled), .pslider, .ptoggle')];
    if (!items.length) return;
    const up = e.code === 'ArrowUp' || e.code === 'KeyW', down = e.code === 'ArrowDown' || e.code === 'KeyS';
    if (up || down) { e.preventDefault(); this.focus = (this.focus + (down ? 1 : -1) + items.length) % items.length; return this.paintFocus(root); }
    const it = items[Math.min(this.focus, items.length - 1)];
    if (it.classList.contains('pslider') && /^(ArrowLeft|ArrowRight|KeyA|KeyD)$/.test(e.code)) {
      e.preventDefault(); const s = it as HTMLInputElement; s.value = String(Math.max(0, Math.min(100, +s.value + (/Right|KeyD/.test(e.code) ? 5 : -5)))); s.dispatchEvent(new Event('input')); return;
    }
    if (/^(Enter|Space|KeyF|NumpadEnter)$/.test(e.code) && !e.repeat) {
      e.preventDefault();
      if (it.classList.contains('ptoggle')) { const c = it.querySelector('input')!; c.checked = !c.checked; c.dispatchEvent(new Event('change')); }
      else it.click();
    }
  }
  private paintFocus(root: HTMLElement) {
    const items = [...root.querySelectorAll<HTMLElement>('.pbtn:not(:disabled), .pslider, .ptoggle')];
    items.forEach((el, i) => el.classList.toggle('focus', i === this.focus));
    const f = items[this.focus]; if (f?.matches('.pslider')) f.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur?.();
  }

  // ------------------------------------------------------------------ pages
  private get top() { return this.stack[this.stack.length - 1]; }
  private open(p: Page) { this.stack = [p]; music.duck(true); this.render(); }
  private go(p: Page) { this.stack.push(p); this.focus = 0; this.render(); }
  private back() {
    const was = this.stack.pop(); this.focus = 0;
    if (!this.stack.length) { this.veil.remove(); if (!this.title) music.duck(false); if (this.title) { const i = ['new', 'settings', 'help', 'testinfo', 'backup'].indexOf(was === 'import' ? 'backup' : was ?? ''); this.focus = i > 0 ? i + (this.hasSave() ? 1 : 0) : 0; this.paintTitle(); } return; }
    this.render();
  }
  private close() { this.stack = []; this.veil.remove(); music.duck(false); }
  private act(a: string) {
    switch (a) {
      case 'resume': return this.close();
      case 'settings': case 'help': case 'confirm': case 'report': case 'backup': case 'import': case 'testinfo': this.imp = null; return this.go(a);
      case 'copyrep': case 'copysave': {
        const ta = this.veil.querySelector<HTMLTextAreaElement>(a === 'copyrep' ? '.ptext.rep' : '.ptext.save');
        if (a === 'copysave' && ta) { ta.value = exportSave(); ta.hidden = false; }
        if (ta) void copyText(ta.value, ta).then(ok => this.note(ok ? '已複製，可以貼上了' : '請手動全選（Ctrl+A）後複製（Ctrl+C）'));
        return;
      }
      case 'dlsave': { const d = new Date(); downloadText(`契獸邊境存檔-${d.getMonth() + 1}月${d.getDate()}日.txt`, exportSave()); return this.note('已下載（沒看到檔案的話，改用「複製存檔文字」）'); }
      case 'readimp': {
        const r = importSave(this.veil.querySelector<HTMLTextAreaElement>('.ptext.imp')?.value ?? '');
        if (r.err) return this.note(r.err);
        this.imp = r.keys!; this.impDay = r.day; return this.render();
      }
      case 'doimp': { if (!this.imp) return; try { applySave(this.imp); } catch { return this.note('寫入失敗（瀏覽器空間不足或被封鎖）'); } location.reload(); return; }
      case 'back': return this.back();
      case 'ui:100': case 'ui:125': case 'ui:150': settings.ui = +a.slice(3); saveSettings(); return this.render();
      case 'res:0.75': case 'res:1': case 'res:1.25': settings.res = +a.slice(4); saveSettings(); return this.render();
      case 'aa:1': case 'aa:0': settings.aa = a === 'aa:1'; saveSettings(); return this.render();
      case 'gfx:auto': case 'gfx:high': case 'gfx:mid': case 'gfx:low': setGfx(a.slice(4) as 'auto'); return this.render();
      case 'fps:1': case 'fps:0': settings.showFps = a === 'fps:1'; saveSettings(); return this.render();
      case 'hkeys': case 'htips': case 'hels': this.helpTab = a === 'htips' ? 'tips' : a === 'hels' ? 'els' : 'keys'; this.focus = a === 'htips' ? 1 : a === 'hels' ? 2 : 0; return this.render();
      case 'quit': { const why = this.deps?.quitBlock() ?? ''; if (why) return; this.deps?.save(); location.reload(); return; }
      case 'continue': return this.enterGame();
      case 'new': return this.hasSave() ? this.go('confirm') : this.go('cls');
      case 'wipe': return this.go('cls');
      case 'cls:blade': case 'cls:archer': case 'cls:mage': pickClass(a.slice(4) as ClassId); return this.go('tutq');
      case 'newtut': return this.newGame(false);
      case 'newskip': return this.newGame(true);
    }
  }
  private imp: Record<string, string> | null = null; private impDay?: number;
  /** a short line under the buttons of the current page */
  private note(t: string) { const n = this.veil.querySelector('.pnote'); if (n) n.textContent = t; }
  private render() {
    const p = this.top, d = this.deps;
    let h = '';
    if (p === 'pause') {
      const why = d?.quitBlock() ?? '';
      h = `<div class="pmenu"><h2>暫停</h2><div class="sub">第 ${d?.day() ?? 1} 天 · ${clock(d?.hour() ?? 7)}　遊戲時間已停止</div>
        <button class="pbtn" data-act="resume">繼續</button><button class="pbtn" data-act="help">按鍵說明</button><button class="pbtn" data-act="settings">設定</button>
        <button class="pbtn" data-act="report">回報問題</button><button class="pbtn" data-act="backup">存檔備份</button>
        <button class="pbtn danger" data-act="quit" ${why ? 'disabled' : ''}>存檔並回標題</button>${why ? `<div class="sub" style="margin:6px 0 0">${why}</div>` : ''}
        <div class="foot">Esc 繼續<span class="pver">${BUILD}</span></div></div>`;
    } else if (p === 'report') {
      if (d && !this.title && !d.quitBlock()) d.save();
      const txt = reportText(this.title ? undefined : { day: d?.day() ?? 1, hour: d?.hour() ?? 7, info: d?.info?.() });
      h = `<div class="pmenu wide"><h2>回報問題</h2><div class="sub">先在最上面寫發生什麼事，再按「複製」，整段貼給邀你測試的人。<br>卡關或怪怪的存檔也可以到「存檔備份」複製存檔一起給。</div>
        <textarea class="ptext rep" rows="13" spellcheck="false">${esc(txt)}</textarea>
        <button class="pbtn" data-act="copyrep">複製</button><button class="pbtn small" data-act="back">返回</button><div class="pnote"></div><div class="foot">Esc 返回</div></div>`;
    } else if (p === 'backup') {
      if (d && !this.title && !d.quitBlock()) d.save();
      h = `<div class="pmenu"><h2>存檔備份</h2><div class="sub">存檔只放在這個瀏覽器裡。換電腦、換瀏覽器或清除瀏覽資料前，先備份。<br>目前：${saveSummary()}</div>
        <button class="pbtn" data-act="copysave">複製存檔文字</button><button class="pbtn" data-act="dlsave">下載存檔檔案</button>
        <textarea class="ptext save" rows="4" readonly hidden></textarea>
        <hr><button class="pbtn" data-act="import">匯入存檔</button><button class="pbtn small" data-act="back">返回</button><div class="pnote"></div><div class="foot">Esc 返回</div></div>`;
    } else if (p === 'import') {
      h = this.imp ? `<div class="pmenu"><h2>匯入存檔</h2><div class="sub">讀到存檔：第 ${this.impDay ?? '?'} 天。<br>匯入會<b>覆蓋這個瀏覽器目前的存檔</b>，之後回到標題畫面。</div>
        <button class="pbtn" data-act="back">取消</button><button class="pbtn danger" data-act="doimp">覆蓋並載入</button><div class="pnote"></div><div class="foot">Esc 取消</div></div>`
      : `<div class="pmenu"><h2>匯入存檔</h2><div class="sub">把「BFSAVE1:」開頭的存檔文字整段貼在下面，或選存檔檔案。</div>
        <textarea class="ptext imp" rows="6" spellcheck="false" placeholder="BFSAVE1:..."></textarea>
        <label class="pbtn small pfile">選存檔檔案…<input type="file" accept=".txt,text/plain" hidden></label>
        <button class="pbtn" data-act="readimp">讀取</button><button class="pbtn small" data-act="back">返回</button><div class="pnote"></div><div class="foot">Esc 返回</div></div>`;
    } else if (p === 'testinfo') {
      h = `<div class="pmenu wide"><h2>測試說明</h2><div class="sub">謝謝幫忙試玩！這是開發中的版本（${BUILD}）</div><div class="keyhelp testinfo">
        <section><h3>內容範圍</h3><div>目前只有<b>第 1 章</b>：探索小島、和契獸締約、蓋營地、守夜襲，點亮五座遺跡後守住首領夜就完成。之後的章節還沒做。</div></section>
        <section><h3>操作</h3><div>${k('W')}${k('A')}${k('S')}${k('D')} 移動、拖曳滑鼠轉視角、${k('F')} 互動、${k('G')} 挑戰、${k('Z')} 攻擊、${k('C')} 締約。畫面上方的目標框會一步步帶你玩前 3 天。<br>其他按鍵隨時按 ${k('F1', ' wide')} 看。</div></section>
        <section><h3>卡卡的或畫面怪怪的</h3><div>${k('Esc', ' wide')} → 設定 → <b>算圖比例</b> 改 0.75，最順。<br>或把 <b>畫質</b> 改「低」。<br>畫面破圖或全黑：按 ${k('F9', ' wide')} 開相容畫面。</div></section>
        <section><h3>遇到問題</h3><div>${k('Esc', ' wide')} → <b>回報問題</b>，寫一下發生什麼事，按複製後整段傳給邀你的人。會附上版本、進度和錯誤訊息。</div></section>
        <section><h3>存檔</h3><div>自動存在這個瀏覽器裡。換電腦前到 ${k('Esc', ' wide')} → <b>存檔備份</b> 複製存檔文字，到新電腦的標題畫面「存檔備份 → 匯入存檔」貼上。</div></section>
        <section><h3>想告訴我們的</h3><div>哪裡不知道要做什麼、哪裡太難或太無聊、哪隻契獸最喜歡，都很有幫助。</div></section>
        </div><hr><button class="pbtn small" data-act="back">知道了</button><div class="foot">Esc 返回</div></div>`;
    } else if (p === 'settings') {
      const sl = (id: keyof typeof settings, name: string) => `<div class="prow"><label for="s_${id}">${name}</label><input id="s_${id}" class="pslider" type="range" min="0" max="100" step="1" value="${settings[id]}" data-k="${id}" style="--v:${settings[id]}"><output>${settings[id]}</output></div>`;
      h = `<div class="pmenu"><h2>設定</h2><div class="sub">存在這台電腦上，開新遊戲也會保留</div>
        ${sl('master', '主音量')}${sl('music', '音樂')}${sl('amb', '環境音')}${sl('sfx', '音效')}
        <hr>${sl('sens', '視角靈敏度')}
        <div class="prow"><label>介面大小</label><span class="pseg">${[100, 125, 150].map(v => `<button class="pbtn small${settings.ui === v ? ' on' : ''}" data-act="ui:${v}">${v}%</button>`).join('')}</span><output></output></div>
        <div class="prow"><label>畫質</label><span class="pseg">${([['auto', '自動'], ['high', '高'], ['mid', '中'], ['low', '低']] as const).map(([v, n]) => `<button class="pbtn small${(settings.gfx ?? 'auto') === v ? ' on' : ''}" data-act="gfx:${v}">${n}</button>`).join('')}</span><output></output><small>${(settings.gfx ?? 'auto') === 'auto' ? `目前「${LEVEL_NAME[level()]}」，太卡會自動降一級` : '低：草少一半、無景深與光暈，最順'}</small></div>
        <div class="prow"><label>顯示 FPS</label><span class="pseg"><button class="pbtn small${settings.showFps !== false ? ' on' : ''}" data-act="fps:1">開</button><button class="pbtn small${settings.showFps === false ? ' on' : ''}" data-act="fps:0">關</button></span><output></output></div>
        <div class="prow"><label>算圖比例</label><span class="pseg">${(devicePixelRatio >= 1.2 ? [0.75, 1, 1.25] : [0.75, 1]).map(v => `<button class="pbtn small${(settings.res ?? 1) === v ? ' on' : ''}" data-act="res:${v}">${v}</button>`).join('')}</span><output></output><small>0.75 最順，畫面稍糊</small></div>
        <div class="prow"><label>邊緣平滑</label><span class="pseg"><button class="pbtn small${settings.aa !== false ? ' on' : ''}" data-act="aa:1">開</button><button class="pbtn small${settings.aa === false ? ' on' : ''}" data-act="aa:0">關</button></span><output></output></div>
        <div class="prow"><label>相容畫面</label><label class="ptoggle"><input type="checkbox" ${safeGfx.on ? 'checked' : ''}><span></span></label><output></output><small>同 F9。畫面破圖或全黑時打開；關掉會重新載入。</small></div>
        <hr><button class="pbtn" data-act="back">返回</button><div class="foot">↑↓ 選擇 · ←→ 調整 · Esc 返回</div></div>`;
    } else if (p === 'help') {
      const day = d?.day() ?? 1;
      const tabs = `<div class="helptabs"><button class="pbtn small${this.helpTab === 'keys' ? ' on' : ''}" data-act="hkeys">按鍵</button><button class="pbtn small${this.helpTab === 'tips' ? ' on' : ''}" data-act="htips">提示</button><button class="pbtn small${this.helpTab === 'els' ? ' on' : ''}" data-act="hels">相剋</button></div>`;
      const seen = seenTips();
      if (this.helpTab === 'els') {
        h = `<div class="pmenu wide"><h2>屬性相剋</h2>${tabs}<div class="sub">左邊是攻擊方、上面是被打的一方。剋的打 ×1.5，被剋的打 ×0.7；光和暗互剋，都打 ×1.5</div>
          <div class="keyhelp eltab">${elTableHTML()}</div>
          <hr><button class="pbtn small" data-act="back">返回</button><div class="foot">Esc 返回 · F1 關閉</div></div>`;
      } else if (this.helpTab === 'tips') h = `<div class="pmenu wide"><h2>提示</h2>${tabs}<div class="sub">第一次做某件事時跳出的小卡，看過的都收在這裡</div><div class="keyhelp">${seen.length ? seen.filter(k => TIPS[k]).map(k => `<section class="tipsec">${tipHTML(k).replace('<b>', '<h3>').replace('</b>', '</h3>')}</section>`).join('') : '<section><div>還沒有看過的提示</div></section>'}</div><hr><button class="pbtn small" data-act="back">返回</button><div class="foot">Esc 返回 · F1 關閉</div></div>`;
      else h = `<div class="pmenu wide"><h2>按鍵說明</h2>${tabs}<div class="sub">走到東西旁邊時，畫面下方也會提示能按什麼</div><div class="keyhelp">${HELP.map(([g, rows]) => `<section><h3>${g}</h3>${rows.map(([caps, what, open]) => {
        const off = open !== undefined && day < open && !this.title;
        return `<div class="k${off ? ' off' : ''}"><span class="caps">${off ? caps.replace(/class="key/g, 'class="key off') : caps}</span><span>${what}</span>${open !== undefined && (off || this.title) ? `<span class="when">第 ${open} 天開放</span>` : ''}</div>`;
      }).join('')}</section>`).join('')}</div><hr><button class="pbtn small" data-act="back">返回</button><div class="foot">Esc 返回 · F1 關閉</div></div>`;
    } else if (p === 'tutq') {
      h = `<div class="pmenu"><h2>新手教學</h2><div class="sub">教學會寫在畫面上方的目標框，一步一步帶你玩<span style="white-space:nowrap">前 3 天</span>。<br>跳過的話，只有第一次做某件事時會跳小卡。</div>
        <button class="pbtn" data-act="newtut">跟著教學開始</button><button class="pbtn" data-act="newskip">跳過教學</button><button class="pbtn small" data-act="back">返回</button><div class="foot">Esc 返回</div></div>`;
    } else if (p === 'cls') {
      const card = (c: typeof CLASSES.blade) => `<button class="pbtn clscard" data-act="cls:${c.id}"><b>${c.name}</b><small>${c.line}</small><span class="clsic">${[0, 1, 2, 3, 4, 5].map(i => `<i style="background:url(${c.icons}) -${i * 36}px 0/${c.id === 'blade' ? 216 : 540}px 36px" title="${['Z ' + c.z.name, 'Q ' + c.q.name, ...c.cmds.map((m, k) => `${k + 1} ${m.name}`), '被動 ' + c.passive.name][i]}"></i>`).join('')}</span></button>`;
      h = `<div class="pmenu wide"><h2>選擇契約師</h2><div class="sub">三位都是契約師，只有戰鬥方式和技能不同</div>
        ${card(CLASSES.blade)}${card(CLASSES.archer)}${card(CLASSES.mage)}<button class="pbtn small" data-act="back">返回</button><div class="foot">Esc 返回</div></div>`;
    } else if (p === 'confirm') {
      h = `<div class="pmenu"><h2>新遊戲</h2><div class="sub">會覆蓋現有存檔（設定會保留）</div>
        <button class="pbtn" data-act="back">取消</button><button class="pbtn danger" data-act="wipe">覆蓋並開始</button><div class="foot">Esc 取消</div></div>`;
    }
    this.veil.innerHTML = h;
    if (!this.veil.isConnected) document.body.appendChild(this.veil);
    this.veil.querySelectorAll<HTMLInputElement>('.pslider').forEach(s => s.addEventListener('input', () => {
      const v = +s.value; (settings as unknown as Record<string, number>)[s.dataset.k!] = v; s.style.setProperty('--v', String(v)); s.nextElementSibling!.textContent = String(v); saveSettings();
    }));
    this.veil.querySelector<HTMLInputElement>('.ptoggle input')?.addEventListener('change', () => safeGfx.toggle());
    this.veil.querySelector<HTMLInputElement>('.pfile input')?.addEventListener('change', async ev => {
      const f = (ev.target as HTMLInputElement).files?.[0]; if (!f) return;
      const ta = this.veil.querySelector<HTMLTextAreaElement>('.ptext.imp'); if (ta) ta.value = await f.text();
      this.act('readimp');
    });
    this.paintFocus(this.veil);
  }

  // ------------------------------------------------------------------ title
  private hasSave() { try { return !!(localStorage.getItem('bf.camp') || localStorage.getItem('bf.party')); } catch { return false; } }
  private showTitle() {
    this.title = true; document.body.classList.add('titling');
    const s = Math.max(2, Math.min(4, Math.floor(Math.min(innerWidth / 260, innerHeight / 220))));
    this.ts.style.setProperty('--s', String(s));
    this.ts.innerHTML = `<div><img class="logo" src="${logoUrl}" alt="契獸邊境 碎空群島"><div class="press">按任意鍵或點一下開始</div></div>`;
    document.body.appendChild(this.ts);
  }
  private press() {
    this.pressed = true; ac(); music.play('title', 1.5); this.focus = 0; this.paintTitle();
    // the very first visit: the tester notes come up once
    if (!settings.seenTest) { settings.seenTest = true; saveSettings(); this.go('testinfo'); }
  }
  private paintTitle() {
    const save = this.hasSave(); let info = '';
    if (save) try {
      const c = JSON.parse(localStorage.getItem('bf.camp') ?? '{}'), party = (JSON.parse(localStorage.getItem('bf.party') ?? '[]') as { sp: string; shiny: boolean; stay?: boolean }[]).filter(m => !m.stay).slice(0, 3);
      info = `<div class="save">第 ${c.day ?? 1} 天 · ${clock(c.hour ?? 7)}${party.map((m, i) => `<canvas width="64" height="64" data-i="${i}" data-sp="${m.sp}" data-sh="${m.shiny ? 1 : 0}"></canvas>`).join('')}</div>`;
    } catch { /* no info */ }
    this.ts.innerHTML = `<div><img class="logo" src="${logoUrl}" alt="契獸邊境 碎空群島"><div class="opts">
      ${save ? `<button class="pbtn" data-act="continue">繼續</button>${info}` : ''}
      <button class="pbtn" data-act="new">新遊戲</button><button class="pbtn" data-act="settings">設定</button><button class="pbtn" data-act="help">按鍵說明</button>
      <button class="pbtn small" data-act="testinfo">測試說明</button><button class="pbtn small" data-act="backup">存檔備份</button></div></div><div class="tver">${BUILD}</div>`;
    // the logo already dropped in once
    (this.ts.querySelector('.logo') as HTMLElement).style.animation = 'none';
    this.ts.querySelectorAll<HTMLCanvasElement>('.save canvas').forEach(cv => { try { drawSprite(cv, cv.dataset.sp!, cv.dataset.sh === '1', 0); } catch { /* no sprite */ } });
    this.paintFocus(this.ts);
  }
  private enterGame() {
    this.title = false; this.ts.remove(); document.body.classList.remove('titling'); this.close();
    if (!settings.seenHelp) {
      settings.seenHelp = true; saveSettings();
      const t = Object.assign(document.createElement('div'), { className: 'f1tip' }); t.innerHTML = `<kbd class="key wide">F1</kbd> 按鍵說明`;
      document.body.appendChild(t); setTimeout(() => t.remove(), 10000);
    }
  }
  private newGame(skipTut = false) {
    try { for (const key of Object.keys(localStorage)) if (key.startsWith('bf.') && !KEEP.includes(key)) localStorage.removeItem(key); sessionStorage.setItem('bf.notitle', '1'); localStorage.setItem('bf.tut', JSON.stringify({ on: !skipTut, done: [] })); } catch { /* ignore */ }
    commitClass();
    location.reload();
  }
}
