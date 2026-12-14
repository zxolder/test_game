// Chapter 1 script (planning line, 「第1章 對話稿與NPC規格」 2026-12-03). Data only: edit lines here, no code changes.
//
// Each scene: id, trigger (an expression over: day, hour, ruins, inCamp, event, near_ola / near_kuri / near_bell,
// seen('id'), flag('x'), aff('ola')), lines [speaker, text, condition?], optional choices [text, affection, next scene id]
// (two at most), optional then (effects run when the scene ends, see story.ts EFFECTS).
// Speaker '旁白' is narration (italic, no portrait). The hero never speaks.

export type Line = [speaker: string, text: string, cond?: string];
export interface Scene { id: string; trigger: string; npc?: NpcId; lines: Line[]; choices?: [text: string, aff: number, next: string][]; then?: string[] }
export type NpcId = 'ola' | 'kuri' | 'bell';

export const SPEAKERS: Record<string, { npc?: NpcId; color: string; mark: string }> = {
  旁白: { color: '#c9bfae', mark: '' },
  歐拉: { npc: 'ola', color: '#8fa88a', mark: '歐' },
  小栗: { npc: 'kuri', color: '#a8643a', mark: '栗' },
  鈴姐: { npc: 'bell', color: '#d86a8a', mark: '鈴' },
};

/** The previous contract master's diary (old house spec v1): one page per lit ruin, read at the old house desk. */
export const DIARY = [
  '今天和森冠簽了約。牠慢吞吞的，背上長了一小朵草。我想牠會長得很大。',
  '島心的光一年比一年暗。森冠已經大到背得動我，牠說牠可以替我守住這座島。',
  '霧來了。五座遺跡一座一座暗下去，森冠把自己埋進島心，用身體擋住裂縫。',
  '牠醒不來了。我把契約的紋章留在這間屋子，搬去燈塔。如果有一天牠被霧吃掉，就讓下一個契約師來叫醒牠。',
  '給下一個住進來的人：五座燈都亮的那一晚，牠會從霧裡爬上來。不要殺牠，叫牠的名字。——歐拉',
];
export const SCENES: Scene[] = [
  { id: 'c1_prologue', trigger: "event=='newgame'", lines: [
    ['旁白', '天空裂開的那一夜，你從崩塌的浮島上掉了下來。'],
    ['旁白', '藤蔓接住了你。四周是雲海，和一座正在變暗的島。'],
    ['旁白', '三隻小小的契獸圍了過來，好奇地看著你手上發光的劍。'],
  ], then: ['starter'] }, // the 4th line 「選一隻，和牠締結第一份契約吧。」 comes with the three-way pick (story.ts)

  { id: 'c1_ola_meet', npc: 'ola', trigger: 'near_ola', lines: [
    ['歐拉', '……有人從天上掉下來，這可是幾十年來頭一回。'],
    ['歐拉', '我叫歐拉，守這盞燈的。你是契約師吧？那把劍我認得。'],
    ['歐拉', '島心在變暗。你看那邊的光柱，那是古時候的遺跡。'],
    ['歐拉', '把遺跡一座座點亮，島就能沉得慢一點。'],
    ['歐拉', '天黑前回營火邊。雲海裡的東西怕光，也怕吵。'],
    ['歐拉', '那是上一個契約師住的地方，空了好多年。修一修，以後就是你的家。'],
  ], then: ['goal:點亮遺跡 {lit} / 5（找紫色光柱）'] },

  { id: 'c1_ola_ruin1', npc: 'ola', trigger: "ruins>=1 && seen('c1_ola_meet')", lines: [
    ['歐拉', '亮了啊。……壁畫也露出來了，你看。'],
    ['旁白', '壁畫上，一位契約師和一隻巨大的龜，一起撐著整座島。'],
    ['歐拉', '剩下四座，交給你了。'],
  ] },

  { id: 'c1_kuri_meet', npc: 'kuri', trigger: 'day>=2 && hour>=18 && inCamp', lines: [
    ['旁白', '營火邊有人影。一個背著大背包的孩子，正往口袋裡塞漿果。'],
    ['小栗', '哇！我、我只拿了三顆！……好啦，五顆。'],
    ['小栗', '我叫小栗。我住的島……前天沉下去了。'],
  ], choices: [['留下來幫忙吧', 1, 'c1_kuri_meet_a'], ['漿果要還喔', 0, 'c1_kuri_meet_b']] },
  { id: 'c1_kuri_meet_a', npc: 'kuri', trigger: 'false', lines: [['小栗', '真的？那、那我會很有用的！我很會找東西！'], ['小栗', '要蓋東西就按 B，我幫你搬木頭！']], then: ['kuri_join', 'quest:kuri1'] },
  { id: 'c1_kuri_meet_b', npc: 'kuri', trigger: 'false', lines: [['小栗', '知道啦……我會還的。那我可以先睡這裡嗎？'], ['小栗', '要蓋東西就按 B，我幫你搬木頭！']], then: ['kuri_join', 'quest:kuri1'] },

  { id: 'c1_ola_ruin3', npc: 'ola', trigger: "ruins>=3 && seen('c1_ola_ruin1')", lines: [
    ['旁白', '新的壁畫：巨龜睡著了，背上長出了發光的晶石。'],
    ['歐拉', '……原來是這樣。'],
  ], choices: [['妳認識牠？', 0, 'c1_ola_ruin3_end'], ['（沉默）', 0, 'c1_ola_ruin3_end']] },
  { id: 'c1_ola_ruin3_end', npc: 'ola', trigger: 'false', lines: [['歐拉', '沒什麼。老人家想起舊事罷了。']] },

  { id: 'c1_turtle_seen', trigger: 'day>=4 && hour>=7 && hour<17 && inCamp', lines: [
    ['旁白', '島心的霧裡，有一座會呼吸的小山。'],
    ['旁白', '那是一隻龜。背甲上長滿紫色的晶石，每一次呼吸，晶石就閃一下。'],
    ['旁白', '牠睜開一隻眼睛看了你一眼，又閉上了。'],
  ], then: ['goal:首領：始源守護者 森冠巨龜（5 座遺跡全亮後的夜晚出現）', 'flag:boss_known'] },

  // 島心衰退 (days 6–7): the first time the hero walks up to a sunk edge (user 12/14: 「第一次看到時，跳個劇情對話說明一下」)
  { id: 'c1_sink_edge', trigger: 'edge && hour>=6 && hour<19', lines: [
    ['旁白', '腳下的草地到這裡就斷了。斷口外面只剩雲海，幾塊碎土還浮在半空中。'],
    ['旁白', '島心的光越來越暗，撐不住外圈的土地了，邊緣開始一塊一塊往下沉。'],
    ['旁白', '今天沉的是東半邊，明天就輪到西半邊。', 'day<7'],
    ['旁白', '東西兩邊的外圈都已經沉下去了。', 'day>=7'],
    // planning 12/14: the last two lines are 小栗's (narrator fallback when 小栗 has not joined yet)
    ['小栗', '沉下去的地方什麼都撿不到了，連契獸跟巢穴都沒了……晚上闖營的霧蝕獸也會變多。', "flag('kuri')"],
    ['小栗', '快點把五座遺跡點亮吧，在首領夜叫醒島心的守護者，島才會穩下來。', "flag('kuri') && !seen('c1_boss_end')"],
    ['旁白', '沉下去的地方採不到東西，野生契獸和巢穴也跟著消失；夜裡來闖營的霧蝕獸還會變多。', "!flag('kuri')"],
    ['旁白', '想讓島穩下來，就得點亮五座遺跡，在首領夜叫醒島心的守護者。', "!flag('kuri') && !seen('c1_boss_end')"],
  ] },
  { id: 'c1_bell_meet', npc: 'bell', trigger: 'near_bell', lines: [
    ['鈴姐', '哎呀，客人！這座島居然還有活人喔？'],
    ['鈴姐', '我是鈴，從風鈴集來的。這座島上可沒有錢這種東西喔。'],
    ['鈴姐', '拿你背包裡亮晶晶的來換啦，童叟無欺～'],
    ['鈴姐', '……你那把劍，跟傳說裡第一位契約師的很像呢。'],
  ], then: ['flag:trade'] },

  { id: 'c1_ola_truth', npc: 'ola', trigger: "(ruins>=5 && day>=4 || day>=8) && hour>=16.5 && hour<19.5 && seen('c1_ola_meet')", lines: [
    ['歐拉', '你都知道了啊……', "flag('diary5')"],
    ['歐拉', '牠叫森冠。……是我年輕時的契獸。'],
    ['歐拉', '碎空那天，契約斷了。我放手了，牠就一個人守著島心，一直到被晶石吞掉。'],
    ['歐拉', '今晚牠會來。不是因為恨，是因為痛。'],
    ['歐拉', '拜託你，不要殺牠。把牠叫醒。'],
  ], choices: [['我會把牠帶回來', 1, 'c1_ola_truth_end'], ['我盡力', 0, 'c1_ola_truth_end']] },
  { id: 'c1_ola_truth_end', npc: 'ola', trigger: 'false', lines: [['歐拉', '我那時候放手了。這次換你替我抓住牠。']] },

  { id: 'c1_boss_start', trigger: "event=='chief'", lines: [
    ['旁白', '大地在震動。霧裡的小山站起來了。'],
    ['小栗', '那、那是什麼啊！營火要守住喔！', "flag('kuri')"],
  ] },

  { id: 'c1_boss_end', trigger: "event=='boss_down'", lines: [
    ['旁白', '晶石一片片碎裂、飛散。紫色從背甲上退去，露出底下柔軟的苔綠。'],
    ['旁白', '巨龜慢慢低下頭，把額頭貼在歐拉的手心。'],
    ['歐拉', '……好久不見，森冠。'],
    ['旁白', '島心亮了起來。一道光橋從島的邊緣，伸向遠方的雲裡。'],
    ['歐拉', '謝謝你，契約師。', "aff('ola')>=3"],
  ], then: ['clear', 'later:c1_epilogue:9'] },

  { id: 'c1_epilogue', trigger: 'false', lines: [
    ['旁白', '光橋下方露出最後一幅壁畫。'],
    ['旁白', '一位契約師舉起劍，斬斷了一條連著整片天空的光索。'],
    ['旁白', '天空裂開了。'],
    ['鈴姐', '那就是碎空喔。去風鈴集吧，那裡的人知道更多。'],
  ], then: ['goal:第 1 章完 · 第 2 章「雷鳴高原」敬請期待', 'rating'] },
];

/** Commissions: lines when taken and when done (only 小栗之一 is wired in this batch). */
export const QUESTS: Record<string, { npc: NpcId; name: string; take: string; done: string; need?: { berry: number }; then?: string[] }> = {
  kuri1: { npc: 'kuri', name: '小栗之一：還漿果', take: '我會還的啦！……你先幫我摘 5 顆，我教你種。', done: '看，種在營地邊就會自己長！', need: { berry: 5 }, then: ['unlock:farm'] },
  kuri2: { npc: 'kuri', name: '小栗之二：家鄉的蛋', take: '逃出來那天，我把一顆蛋掉在外面斷崖邊了……', done: '還是溫的！放營火邊，兩天就會孵出來！' },
  kuri3: { npc: 'kuri', name: '小栗之三：守住倉庫', take: '今晚我要守倉庫！……你也幫一下好不好。', done: '從今天起，倉庫歸我管！' },
  ola1: { npc: 'ola', name: '守燈人的護符', take: '幫我帶一隻岩屬性的孩子來，我想看看。', done: '穩的孩子。這個拿去，是我以前用的。' },
};

/** Talking again: one hint picked at random ({left} = ruins still dark). */
export const HINTS: Record<NpcId, string[]> = {
  ola: ['還有 {left} 座遺跡沒亮。', '雨天火把燒得快，小心。', '外圈的崖邊有晶石，但別待太晚。'],
  kuri: ['巢主頭上有冠冕，超好認！', '我聽說濃霧天會遇到很強的契獸。', '蛋什麼時候孵化啊……'],
  bell: ['今天擺在這裡喔，明天就不一定啦。', '風鈴集比這裡熱鬧一百倍！', '晶石三顆，歸巢羽一支，不虧吧？'],
};
