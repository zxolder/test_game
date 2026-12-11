import type { Element } from '../creatures/species';

// 留守工作: every camp building has one work spot for a beast staying at camp. The beast's element
// decides whether it can do the job. Working beasts still take a night post as usual.
export interface Job { id: string; name: string; els: Element[]; effect: string }
export const JOBS: Job[] = [
  { id: 'farm', name: '漿果田', els: ['plant'], effect: '每天早上多收 1 漿果' },
  { id: 'storage', name: '倉庫', els: ['rock'], effect: '每天早上多 1 石材' },
  { id: 'forge', name: '鍛造爐', els: ['fire'], effect: '打護符的石材 −25%' },
  { id: 'campfire', name: '營火', els: ['water'], effect: '睡覺回復 +25%' },
  { id: 'tower', name: '瞭望塔', els: ['wind', 'light'], effect: '黃昏預告多顯示頭目路線' },
  { id: 'wall', name: '圍牆工坊', els: ['thunder'], effect: '每天早上在原位免費重蓋 1 段昨晚被打垮的柵欄' },
];
