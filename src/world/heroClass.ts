import bladeUrl from './art/crest/hero-blade.png';
import archerUrl from './art/crest/hero-archer.png';
import mageUrl from './art/crest/hero-mage.png';

/**
 * 三位契約師 (planning 「三位主角設計」 v2 + numbers line, 12/17). Everyone is a 契約師; the class only changes
 * how the hero fights: Z, Q, commands 1–3 and the passive. The commands unlock from the same emblem cells as
 * before (the board's 號令/守護/契約之光 cells give that class's 1/2/3). Old saves are 焰劍士.
 */
export type ClassId = 'blade' | 'archer' | 'mage';
export type CmdId = 'rally' | 'guard' | 'light' | 'hmark' | 'trap' | 'calm' | 'bless' | 'vortex' | 'mirror';
export interface Cmd { id: CmdId; name: string; desc: string; cd: number; icon: number }
export interface ClassDef {
  id: ClassId; name: string; line: string; el: 'fire' | 'wind' | 'water'; icons: string;
  /** health ×; Z: range m, seconds between, damage × stoneAtk */
  hp: number; z: { name: string; desc: string; range: number; cd: number; mul: number };
  q: { name: string; desc: string };
  cmds: [Cmd, Cmd, Cmd];
  passive: { name: string; desc: string };
}
export const CLASSES: Record<ClassId, ClassDef> = {
  blade: {
    id: 'blade', name: '焰劍士', line: '拿焰劍衝在最前面，帶著契獸一起打。', el: 'fire', icons: bladeUrl, hp: 1,
    z: { name: '焰劍', desc: '投石；點了焰劍斬後 2 公尺內改成揮劍', range: 6, cd: 1.2, mul: 1 },
    q: { name: '疾閃', desc: '殘影高速位移，期間無敵' },
    cmds: [
      { id: 'rally', name: '焰誓號令', desc: '全隊攻速 +30%，8 秒', cd: 20, icon: 2 },
      { id: 'guard', name: '守護之焰', desc: '生命最低的契獸得到護盾＝主角生命 30%', cd: 30, icon: 3 },
      { id: 'light', name: '契約之光', desc: '生命最低的敵人暈眩 3 秒，期間締約門檻放寬', cd: 40, icon: 4 },
    ],
    passive: { name: '契約共鳴', desc: '主角 6 公尺內的契獸攻擊 +5%，締約率 +10%' },
  },
  archer: {
    id: 'archer', name: '精靈弓手', line: '站在後面射，先標記目標，再讓契獸集火。', el: 'wind', icons: archerUrl, hp: 0.7,
    z: { name: '連射', desc: '遠程 12 公尺，每 0.8 秒一箭', range: 12, cd: 0.8, mul: 1.7 },
    q: { name: '後躍', desc: '往後跳 4 公尺，落地後下一箭傷害 ×1.5' },
    cmds: [
      { id: 'hmark', name: '獵印', desc: '標記最近的敵人 8 秒，全隊打牠傷害 +20%', cd: 20, icon: 2 },
      { id: 'trap', name: '藤蔓陷阱', desc: '腳邊放陷阱，敵人踩到暈眩 2 秒（巢主、首領 1 秒），最多 2 個', cd: 15, icon: 3 },
      { id: 'calm', name: '森語', desc: '安撫 12 公尺內的野生契獸 8 秒：攻擊 −30%、締約率 +15%，期間第 1 次締約失敗不會讓牠變難', cd: 40, icon: 4 },
    ],
    passive: { name: '森之子', desc: '在苔林和螢菇林移動 +15%；夜裡自己看得見的範圍 +50%' },
  },
  mage: {
    id: 'mage', name: '水系法師', line: '補血和控場，讓契獸打得更久，守營最穩。', el: 'water', icons: mageUrl, hp: 0.85,
    z: { name: '水彈', desc: '中程 8 公尺，每 1 秒一發，命中減速 10%（2 秒）', range: 8, cd: 1, mul: 1.3 },
    q: { name: '水遁', desc: '化成水往前瞬移 4 公尺，原地留下水窪，踩到的敵人減速' },
    cmds: [
      { id: 'bless', name: '潮汐祈福', desc: '5 公尺內的契獸回復 20% 生命', cd: 35, icon: 2 },
      { id: 'vortex', name: '漩渦', desc: '在敵人最多的地方產生 5 公尺漩渦，往中心拉並減速 30%，3 秒（巢主、首領只減速）', cd: 30, icon: 3 },
      { id: 'mirror', name: '水鏡之約', desc: '生命最低的敵人困在水鏡裡暈眩 3 秒；期間締約成功，入隊就有 1 顆羈絆心', cd: 40, icon: 4 },
    ],
    passive: { name: '潮識', desc: '全隊防禦 +5%、水屬性契獸攻擊 +10%；淺水不減速，站在水裡時技能冷卻 −20%' },
  },
};
/** the board cell that unlocks command k (all classes) */
export const UNLOCK = ['rally', 'guard', 'light'] as const;
const KEY = 'bf.class';
const read = (): ClassId => { try { const v = localStorage.getItem(KEY); return v === 'archer' || v === 'mage' ? v : 'blade'; } catch { return 'blade'; } };
let cur: ClassId = read();
export const heroCls = () => cur;
export const CLS = () => CLASSES[cur];
export const isCls = (id: ClassId) => cur === id;
/** the new-game screen picks one; written once the old save is cleared */
export function pickClass(id: ClassId) { try { sessionStorage.setItem('bf.newclass', id); } catch { /* ignore */ } }
export function commitClass() { try { const v = sessionStorage.getItem('bf.newclass'); if (v) { localStorage.setItem(KEY, v); sessionStorage.removeItem('bf.newclass'); } } catch { /* ignore */ } }

/** 紋章盤職業格 (planning, after v216): 弓手 / 法師 swap 9 big cells of the shared board (焰劍士 keeps its own).
 *  Keyed by the 焰劍士 cell's perk key; `k` is the perk the class gets instead, `icon` its cell in the class sheet. */
export interface ClassCell { k: string; name: string; desc: string; icon: number }
export const CLASS_CELLS: Partial<Record<ClassId, Record<string, ClassCell>>> = {
  archer: {
    slash: { k: 'a_pierce', name: '穿透箭', desc: '箭穿過第一個目標，後面 4 公尺內的第二個敵人受 60%', icon: 6 },
    drain: { k: 'a_crit', name: '鷹眼', desc: '主角攻擊暴擊率 +25%（暴擊 ×1.6）', icon: 7 },
    whirl: { k: 'a_multi', name: '三連矢', desc: '每第 3 箭變成扇形 3 箭，各 ×0.8（射向最近的 3 個敵人）', icon: 8 },
    banner: { k: 'a_traps', name: '雙陷阱', desc: '藤蔓陷阱上限 2 → 3 個', icon: 9 },
    command: { k: 'a_thorn', name: '荊棘', desc: '陷阱觸發時，3 公尺內的敵人受到全隊傷害 +15%，持續 5 秒', icon: 10 },
    energy: { k: 'a_hold', name: '久纏', desc: '陷阱暈眩 +1 秒，陷阱一直留到天亮或天黑', icon: 11 },
    bond: { k: 'a_friend', name: '林之友', desc: '締約成功率 +15%，森語安撫多 4 秒', icon: 14 },
    eye: { k: 'a_scout', name: '遠望', desc: '慧眼的效果（A/S 資質星號、巢主巢穴不受迷霧遮蔽），夜裡自己的視野再 +3 公尺', icon: 12 },
    home: { k: 'a_gather', name: '林間採集', desc: '採集時 25% 多拿 1 個', icon: 13 },
  },
  mage: {
    slash: { k: 'm_spring', name: '湧泉', desc: '潮汐祈福回復 20% → 30%', icon: 6 },
    drain: { k: 'm_bubble', name: '水護盾', desc: '潮汐祈福同時給護盾＝法師生命 15%', icon: 7 },
    whirl: { k: 'm_dew', name: '甘露', desc: '水彈命中時，周圍 4 公尺的契獸回復 2% 生命（每 3 秒最多一次）', icon: 8 },
    banner: { k: 'm_chill', name: '寒流', desc: '水彈減速 10% → 25%', icon: 9 },
    command: { k: 'm_deep', name: '深渦', desc: '漩渦範圍 5 → 7 公尺，多持續 1 秒', icon: 10 },
    energy: { k: 'm_bind', name: '束水', desc: '被水鏡暈過的敵人，之後 3 秒受傷 +20%', icon: 11 },
    bond: { k: 'm_surge', name: '潮湧', desc: '水屬性契獸能量回復 +20%', icon: 12 },
    eye: { k: 'm_fireguard', name: '營火水幕', desc: '夜裡營火受到的傷害 −25%', icon: 13 },
    home: { k: 'm_flood', name: '滿潮', desc: '下雨或濃霧天視為站在水裡（技能冷卻 −20%），全隊攻擊 +8%', icon: 14 },
  },
};
/** the class's own cell for a 焰劍士 big-cell key, if it swaps it */
export const classCell = (k: string) => CLASS_CELLS[cur]?.[k];
