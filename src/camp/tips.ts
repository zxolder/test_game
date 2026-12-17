// First-time hint cards (build guidance spec, item 6): each shows once; seen ones can be read again under F1 → 提示.
// 介面文字精簡 #6 (12/16): the pop-up shows only `s` (one line); F1 → 提示 keeps the full `d`.
export const TIPS: Record<string, { t: string; d: string[]; s?: string }> = {
  place: { t: '選位置蓋建築', s: '綠色可以放，左鍵蓋下，<kbd>Esc</kbd> 取消。', d: ['半透明預覽跟著滑鼠：綠色＝可以放', '紅色時游標旁會寫原因（離營火太近／太遠、壓到建築…）', '左鍵放下就蓋好；<kbd>Esc</kbd> 取消，不花材料'] },
  build: { t: '蓋好第一棟建築', s: '靠近建築按 <kbd>F</kbd>；金色箭頭＝可以升級。', d: ['靠近建築按 <kbd>F</kbd> 開建築卡：看現在和下一級', '<kbd>U</kbd> 升級，<kbd>M</kbd> 移動（免費）', '頭上有金色箭頭＝現在就能升級'] },
  post: { t: '擺防守點', s: '點防守點拿起來，再點地面放下。', d: ['左鍵點一個防守點拿起來，再點地面放下', '近戰點離營火 8–16 m，遠程高台 6–14 m', '站在點旁按 <kbd>G</kbd> 派留守契獸'] },
  fence: { t: '擺柵欄', s: '左鍵放、右鍵拆（全退），<kbd>R</kbd> 轉向。', d: ['左鍵放一段（木材 1、石材 1），右鍵或 <kbd>X</kbd> 拆掉（全退）', '被打垮的柵欄會整段消失，白天要重蓋', '滾輪或 <kbd>R</kbd> 轉方向', '能擺幾段由圍牆工坊決定'] },
  battle: { t: '戰鬥開始', d: ['<span class="ic">⚔</span><span>契獸會<em>自動攻擊</em></span>', '<span class="ic bang">！</span><span>敵人頭上出現「！」時<br>按 <kbd>Z</kbd> 丟石頭打斷</span>'] },
  hunter: { t: '獵契者', s: '頭上有紅標的敵人會繞過防守點撲向你，看到地上紅圈就按 <kbd>Q</kbd> 閃開。', d: ['<span class="ic">▼</span><span>第 3 晚起每波有 1 隻<em>獵契者</em>（最後一波 2 隻），會繞過防守點直接撲向契約師</span>', '<span class="ic">⭘</span><span>敵人蓄力時地上會出現<em>紅圈</em>，巢主每 10 秒會在你腳下放一次</span>', '<span class="ic">✦</span><span>攻擊打中前一瞬間按 <kbd>Q</kbd>＝<em>完美閃躲</em>：慢動作 1 秒、全隊能量 +10</span>'] },
  dark: { t: '夜裡看不清', s: '光照外的敵人只看得到眼睛，營火旁按 <kbd>F</kbd> 加柴照得更遠。', d: ['<span class="ic">👁</span><span>夜裡光照外的敵人只看得到<em>發光的眼睛</em>，打不到也不會出現在小地圖</span>', '<span class="ic">🔥</span><span>黃昏起在營火旁按 <kbd>F</kbd> 加 1 木：光照 +3 公尺（最多 17），會慢慢燒完</span>', '<span class="ic">✚</span><span>光照裡的契獸夜裡會慢慢回血</span>'] },
  raid: { t: '霧蝕獸來了！', s: '敵人從小地圖紅箭頭來，守住營火！', d: ['<span class="ic">➜</span><span>牠們從小地圖<em>紅色箭頭</em>的方向來，靠近就會開打</span>', '<span class="ic">🔥</span><span>闖進營火 6 公尺內：只會<em>偷走資源、弄壞一棟建築</em>，損失還補得回來</span>', '<span class="ic bang">！</span><span>但首領夜不一樣：營火被打到 0，<em>森冠會退回霧裡，營地被闖一次，隔天晚上又會再來</em></span>'] },
  rare: { t: '稀有契獸', s: '稀有以上的契獸要吃蜜漿果或料理。', d: ['稀有以上的契獸每天早上要吃蜜漿果或料理，只吃普通漿果算半飽（−15%）', '漿果田 Lv2 起會長蜜漿果'] },
  b_tame: { t: '可以締約了', d: ['敵人血量低於 40%：按 <kbd>C</kbd> 締約（要 1 個漿果）'] },
  b_ko: { t: '契獸倒下了', s: '倒下的契獸回營火旁就會恢復。', d: ['倒下的契獸會退場，回營火旁休息就會恢復', '全隊都倒下會被送回營地'] },
  b_cmd: { t: '指令', s: '戰鬥中按 <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd>', d: ['紋章盤點亮的指令，戰鬥中按 <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 使用（右下角看冷卻）'] },
  b_slash: { t: '焰劍斬', s: '離敵人近時按 <kbd>Z</kbd>', d: ['離敵人 2 m 內按 <kbd>Z</kbd>，改成揮劍'] },
  feed: { t: '契獸每天早上吃漿果', s: '不夠的話當天會變弱。明早要幾顆，看時鐘下面。', d: ['<span class="ic">🫐</span><span>從第 2 天起，每天早上 06:00 契獸要吃漿果：<em>每隻 1 份，Lv5、Lv10 各 +1，少見以上 +1</em></span>', '<span class="ic">🍯</span><span><em>稀有以上</em>要吃蜜漿果或料理，只吃普通漿果算半飽（−15%，夥伴前 3 天例外）</span>', '<span class="ic">🥣</span><span>沒吃到的契獸當天<em>攻擊、最大生命 −15%</em>，連續兩天 −30%；隔天吃到就恢復</span>', '<span class="ic">★</span><span>漿果不夠時：出營隊伍先吃，再來是防守點、其他契獸。按 <kbd>Tab</kbd> 可以設「優先餵食」或改吃料理</span>'] },
  hunger: { t: '有契獸餓肚子了', s: '空碗＝今天沒吃飽，會變弱。多採漿果或蓋漿果田。', d: ['<span class="ic">🥣</span><span>頭上或名字旁有<em>空碗</em>的契獸今天沒吃到：攻擊、最大生命 −15%（連續兩天 −30%）</span>', '<span class="ic">🫐</span><span>多採漿果、蓋漿果田，或少帶幾隻契獸；黃昏時鐘下方會寫明早需要幾顆</span>', '<span class="ic">★</span><span><kbd>Tab</kbd> 總覽可以設「優先餵食」，或讓牠改吃料理（全能力 +5%，喜歡的 +10%）</span>'] },
  subs: { t: '替補要事先指定', s: '每個防守點可以排 2 隻替補：站在點旁按 <kbd>F</kbd>。', d: ['<span class="ic">⚔</span><span>每個防守點有<em>站點＋替補 1、替補 2</em>；站點的契獸倒下時先上替補 1，不行再上替補 2</span>', '<span class="ic">★</span><span>走到防守點按 <kbd>F</kbd>，或在 <kbd>Tab</kbd> 總覽的「防守配置」一次排完。出營隊伍也有自己的替補 1、2</span>', '<span class="ic">☾</span><span>每隻替補每晚只上一次，<em>沒被指派的留守契獸不會上場</em>；名單用完那個位置就空著</span>'] },
};
const KEY = 'bf.tips';
export function seenTips(): string[] { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } }
export function tipHTML(k: string) { const t = TIPS[k]; return `<b>${t.t}</b>${t.d.map(x => `<div>${x}</div>`).join('')}`; }
/** the pop-up: the one-line version when there is one */
const popHTML = (k: string) => { const t = TIPS[k]; return t.s ? `<b>${t.t}</b><div>${t.s}</div>` : tipHTML(k); };
/** show the card the first time only */
export function tipOnce(k: string, cls = '') {
  const seen = seenTips(); if (seen.includes(k) || !TIPS[k]) return;
  seen.push(k); try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* ignore */ }
  document.querySelectorAll('.tipcard.once').forEach(e => e.remove());
  const el = Object.assign(document.createElement('div'), { className: `tipcard once ${cls}` });
  el.innerHTML = `${popHTML(k)}<button class="wbtn">知道了</button>`;
  const done = () => el.remove();
  el.querySelector('button')!.addEventListener('click', done);
  setTimeout(done, 15000);
  document.body.appendChild(el);
}

/** a card that stops game time until read (first battle): the world loop checks tipHeld() */
let held = false;
export const tipHeld = () => held;
export function tipHold(k: string, go = '開打！') {
  const seen = seenTips(); if (seen.includes(k) || !TIPS[k]) return;
  seen.push(k); try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* ignore */ }
  document.querySelectorAll('.tipcard.once').forEach(e => e.remove());
  const el = Object.assign(document.createElement('div'), { className: 'tipcard once hold' });
  el.innerHTML = `<i class="paused">暫停中</i>${popHTML(k)}<button class="wbtn">${go}<kbd>Enter</kbd></button>`;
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
