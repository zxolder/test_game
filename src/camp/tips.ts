// First-time hint cards (build guidance spec, item 6): each shows once; seen ones can be read again under F1 → 提示.
export const TIPS: Record<string, { t: string; d: string[] }> = {
  place: { t: '選位置蓋建築', d: ['半透明預覽跟著滑鼠：綠色＝可以放', '紅色時游標旁會寫原因（離營火太近／太遠、壓到建築…）', '左鍵放下就蓋好；<kbd>Esc</kbd> 取消，不花材料'] },
  build: { t: '蓋好了第一棟建築', d: ['靠近建築按 <kbd>F</kbd> 開建築卡：看現在和下一級', '<kbd>U</kbd> 升級，<kbd>M</kbd> 移動（免費）', '頭上有金色箭頭＝現在就能升級'] },
  upgrade: { t: '建築升級', d: ['升級後卡片會標出變好的數值', '第 1 章每棟有等級上限，之後章節的素材才能再升'] },
  post: { t: '擺防守點', d: ['左鍵點一個防守點拿起來，再點地面放下', '近戰點離營火 8–16 m，遠程高台 6–14 m', '站在點旁按 <kbd>G</kbd> 派留守契獸'] },
  fence: { t: '擺柵欄', d: ['左鍵放一段，右鍵或 <kbd>X</kbd> 拆掉（退木材）', '滾輪或 <kbd>R</kbd> 轉方向', '能擺幾段由圍牆工坊決定'] },
  battle: { t: '第一場戰鬥', d: ['契獸會自動攻擊，你只要站在旁邊看準時機', '敵人頭上出現「！」＝在蓄力：按 <kbd>Z</kbd> 丟石頭打斷', '<kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 下指令（紋章盤點亮大格後開放）；點了焰劍斬，2 m 內的 <kbd>Z</kbd> 改成揮劍', '敵人血量 40% 以下按 <kbd>C</kbd> 締約，<kbd>X</kbd> 逃跑', '契獸倒下會退場，回營火旁休息才會回復'] },
  move: { t: '移動建築', d: ['點地面放下，移動免費', '入夜後建築鎖住，天亮再移'] },
};
const KEY = 'bf.tips';
export function seenTips(): string[] { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } }
export function tipHTML(k: string) { const t = TIPS[k]; return `<b>${t.t}</b>${t.d.map(x => `<div>${x}</div>`).join('')}`; }
/** show the card the first time only */
export function tipOnce(k: string) {
  const seen = seenTips(); if (seen.includes(k) || !TIPS[k]) return;
  seen.push(k); try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* ignore */ }
  document.querySelectorAll('.tipcard.once').forEach(e => e.remove());
  const el = Object.assign(document.createElement('div'), { className: 'tipcard once' });
  el.innerHTML = `${tipHTML(k)}<button class="wbtn">知道了</button><small class="again">之後可以在 F1 →「提示」再看</small>`;
  const done = () => el.remove();
  el.querySelector('button')!.addEventListener('click', done);
  setTimeout(done, 15000);
  document.body.appendChild(el);
}

/** a card that stops game time until read (first battle): the world loop checks tipHeld() */
let held = false;
export const tipHeld = () => held;
export function tipHold(k: string) {
  const seen = seenTips(); if (seen.includes(k) || !TIPS[k]) return;
  seen.push(k); try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* ignore */ }
  document.querySelectorAll('.tipcard.once').forEach(e => e.remove());
  const el = Object.assign(document.createElement('div'), { className: 'tipcard once hold' });
  el.innerHTML = `<i class="paused">戰鬥暫停中</i>${tipHTML(k)}<button class="wbtn">開打！<kbd>Enter</kbd></button><small class="again">之後可以在 F1 →「提示」再看</small>`;
  const keys = (e: KeyboardEvent) => {
    if (e.code === 'F1' || e.code === 'Escape') return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (!e.repeat && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyF')) done();
  };
  const done = () => { held = false; el.remove(); window.removeEventListener('keydown', keys, true); };
  el.querySelector('button')!.addEventListener('click', done);
  window.addEventListener('keydown', keys, true);
  held = true; document.body.appendChild(el);
}
