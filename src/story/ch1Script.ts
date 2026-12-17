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
  // 菇林憶歌
  '歐拉（遠處傳音）': { npc: 'ola', color: '#8fa88a', mark: '歐' },
  蕈音: { color: '#a8c87a', mark: '♪' },
  菌林隱者: { color: '#7cd38a', mark: '隱' },
  薇拉: { color: '#a8f0c0', mark: '薇' },
  系統: { color: '#ffe7a0', mark: '✦' },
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
    ['歐拉', '營地那間舊屋，是上一個契約師住的地方，空了好多年。修一修，以後就是你的家。'],
  ], then: ['goal:點亮遺跡 {lit} / 5（找白色光柱）'] },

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
    ['旁白', '今天沉的是東半邊，明天就輪到西半邊。', 'day<8'],
    ['旁白', '東西兩邊的外圈都已經沉下去了。', 'day>=8'],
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

  { id: 'c1_ola_truth', npc: 'ola', trigger: "(ruins>=5 && day>=4 || day>=8) && boss && hour>=16.5 && hour<19.5 && seen('c1_ola_meet')", lines: [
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

  // ---------------------------------------------------------------- 菇林憶歌 (planning 「蘑菇少女任務線」; played by shino.ts)
  { id: 'c1_shino_meet', trigger: 'false', lines: [
    ['旁白', '大蘑菇樹的根旁，有一朵小蘑菇在晃。'],
    ['旁白', '牠沒有逃。牠在哼歌——一段沒有歌詞、繞來繞去的調子。'],
    ['旁白', '傘帽上綁著一條褪了色的布條，像是很久以前誰替牠綁上去的。'],
    ['蕈音', '♪……♪♪……'],
    ['旁白', '牠歪著傘看你，然後又看向大蘑菇樹，像在等什麼人。'],
  ], choices: [['你在等誰？', 0, 'c1_shino_meet_a'], ['（摸摸牠的傘帽）', 0, 'c1_shino_meet_b']] },
  { id: 'c1_shino_meet_a', trigger: 'false', lines: [['蕈音', '♪？（牠縮了一下，又繼續哼。）']], then: ['flag:shino_met', 'shino:met'] },
  { id: 'c1_shino_meet_b', trigger: 'false', lines: [['旁白', '布條上繡著一個字：「薇」。']], then: ['flag:shino_met', 'shino:met'] },

  { id: 'c1_shino_ola', npc: 'ola', trigger: "near_ola && flag('shino_met')", lines: [
    ['歐拉', '會哼歌的蘑菇？……你哼給我聽聽。'],
    ['旁白', '你努力學了兩句。歐拉的手停住了。'],
    ['歐拉', '……這是薇拉的歌。'],
    ['歐拉', '很久以前，我跟一個叫薇拉的女孩一起跟著老師學契約。'],
    ['歐拉', '她什麼都學得比我快，就是不肯締約。她說：「朋友不需要契約，需要的是有人記得。」'],
    ['歐拉', '後來她搬去螢菇林，一個人照顧那些菇。島心變暗的那年冬天，她走進霧裡，就再也沒回來了。'],
    ['歐拉', '那朵蘑菇……大概是她養大的孩子吧。牠在等她。'],
  ], choices: [['牠的記憶好像不完整。', 0, 'c1_shino_ola_a'], ['她還活著嗎？', 0, 'c1_shino_ola_b']] },
  { id: 'c1_shino_ola_a', trigger: 'false', npc: 'ola', lines: [
    ['歐拉', '菌絲會把記得的事封在孢子裡，散在林子各處。把它們找回來，牠也許就想起來了。'],
    ['歐拉', '去吧。替我……替她，把那孩子的記憶找回來。'],
  ], then: ['shino:spores'] },
  { id: 'c1_shino_ola_b', trigger: 'false', npc: 'ola', lines: [
    ['歐拉', '……我不知道。我老是覺得，她只是走得比較遠。'],
    ['歐拉', '去吧。替我……替她，把那孩子的記憶找回來。'],
  ], then: ['shino:spores'] },

  { id: 'c1_shino_mem1', trigger: 'false', lines: [['旁白', '記憶「初芽」'],
    ['薇拉', '哎呀，你長在石頭縫裡啦？這裡太乾了，搬家好不好？'],
    ['薇拉', '我叫薇拉。你呢……你沒有名字。那我替你取一個——你一直在哼歌，就叫「蕈音」吧。']], then: ['shino:mem'] },
  { id: 'c1_shino_mem2', trigger: 'false', lines: [['旁白', '記憶「布條」'],
    ['薇拉', '別動別動，綁個記號，這樣不管你長多大，我都找得到你。'],
    ['薇拉', '……歪了。算了，歪的比較可愛。']], then: ['shino:mem'] },
  { id: 'c1_shino_mem3', trigger: 'false', lines: [['旁白', '記憶「歐拉」'],
    ['薇拉', '歐拉今天又來勸我締約了。她說契約師一定要有契獸。'],
    ['薇拉', '可是你們本來就在這裡啊。我只要記得你們，你們也記得我，就夠了。']], then: ['shino:mem'] },
  { id: 'c1_shino_mem4', trigger: 'false', lines: [['旁白', '記憶「霧」'],
    ['薇拉', '島心的光越來越暗了。林子外面開始起霧。'],
    ['薇拉', '大蘑菇樹的老大哥不太對勁，牠一直在吃霧……我得想辦法。']], then: ['shino:mem'] },
  { id: 'c1_shino_mem5', trigger: 'false', lines: [['旁白', '記憶「約定」'],
    ['薇拉', '蕈音，聽好。我要去霧裡找讓光變亮的方法。'],
    ['薇拉', '我把我會的東西都留在樹裡了。如果我沒回來，你要替我記得這首歌。'],
    ['薇拉', '只要還有人記得，就不算真的離開。']], then: ['shino:mem'] },
  { id: 'c1_shino_mems', trigger: 'false', lines: [
    ['旁白', '蕈音不哼了。牠盯著遠方，傘帽上的布條微微發光。'],
    ['旁白', '牠往外圈跑了幾步，回頭看你，像是要你跟上。'],
  ], then: ['shino:hut'] },

  { id: 'c1_shino_hut', trigger: 'false', lines: [
    ['旁白', '屋頂塌了一半，牆上長滿發光的菇。書桌還在，上面壓著一本被菌絲包住的筆記。'],
    ['旁白', '蕈音跳上書桌，用傘帽輕輕推了推筆記。'],
  ], then: ['shino:desk'] },
  { id: 'c1_shino_note', trigger: 'false', lines: [
    ['旁白', '「第一年。菇長得很好。蕈音今天第一次自己爬上窗台，晒太陽晒到睡著。」'],
    ['旁白', '「霧進林子了。老大哥（大蘑菇樹的主）開始變得暴躁。我把我的歌分了一半給牠，希望牠能撐住。」'],
    ['旁白', '「明天出發。剩下一半的歌留給蕈音——等牠想起全部，它就會醒過來。到時候，請有人在石圈陪牠唱完。」'],
    ['旁白', '灶還能用。蕈音繞著灶轉，肚子咕嚕了一聲。'],
  ], then: ['shino:stove'] },
  { id: 'c1_shino_soup', trigger: 'false', lines: [
    ['蕈音', '♪♪♪！'],
    ['旁白', '蕈音喝得傘帽都在發光。牠跳到門口，朝石圈的方向哼起完整的一段。'],
  ], then: ['shino:circle'] },

  { id: 'c1_shino_circle', trigger: 'false', lines: [
    ['旁白', '蕈音站到石圈中央，開始唱。這一次，歌有了歌詞。'],
    ['蕈音', '♪「……記得光，記得林，記得把名字還給你……」'],
    ['旁白', '石圈亮了。遠處的大蘑菇樹也跟著亮起來——然後，變成了灰紫色。'],
    ['旁白', '地面震動。大蘑菇樹的傘帽裂開，有什麼東西從裡面爬了出來。'],
    ['旁白', '那是一隻巨大的菌傘仔，身上纏滿了霧。牠的傘帽底下，閃著跟蕈音一樣的綠光。'],
    ['歐拉（遠處傳音）', '那是……老大哥！牠吞了薇拉留下的另一半歌！'],
  ], then: ['shino:fight'] },
  { id: 'c1_shino_retry', trigger: 'false', lines: [
    ['旁白', '蕈音站回石圈中央，又唱起那首有歌詞的歌。大蘑菇樹再一次變成了灰紫色。'],
  ], then: ['shino:fight'] },

  { id: 'c1_shino_end', trigger: 'false', lines: [
    ['旁白', '腐傘之王身上的霧散了。牠縮小成普通的菌傘仔大小，傘帽底下吐出一團綠光。'],
    ['旁白', '綠光落到蕈音的布條上。蕈音閉上眼睛，安靜地哼完了整首歌。'],
    ['旁白', '大蘑菇樹重新亮起溫暖的光。地上留著一條舊髮繩，跟蕈音的布條是同一塊布。'],
    ['系統', '獲得：「薇拉的髮繩」、「腐傘之核」。蕈音還從大蘑菇樹根旁叼來一小盆分株，帶回營地後會放在舊屋（「薇拉的菌盆」）'],
    ['蕈音', '♪（牠跳到你腳邊，用傘帽頂了頂你的鞋。）'],
  ], choices: [['要跟我走嗎？', 0, 'c1_shino_end_a'], ['你想留在這裡也可以。', 0, 'c1_shino_end_b']] },
  { id: 'c1_shino_end_a', trigger: 'false', lines: [['蕈音', '♪！（牠用力點了三下傘。）'], ['系統', '蕈音加入了隊伍（稀有・3 星・不可放生）']], then: ['flag:shino_won', 'shino:join'] },
  { id: 'c1_shino_end_b', trigger: 'false', lines: [['蕈音', '♪……♪！（牠搖了搖傘，還是跳上了你的背包。）'], ['系統', '蕈音加入了隊伍（稀有・3 星・不可放生）']], then: ['flag:shino_won', 'shino:join'] },
  { id: 'c1_shino_ola_end', trigger: "inCamp && flag('shino_won')", lines: [
    ['歐拉', '……是那孩子啊。'],
    ['歐拉', '薇拉以前總說，朋友不需要契約。可是你看，牠自己選了跟你走。'],
    ['歐拉', '這大概就是她說的「記得」吧。'],
    ['歐拉', '那條髮繩你留著。等牠長大一點，也許有一天，牠能把她的樣子完整地想起來。'],
  ], then: ['shino:evogoal'] },
  { id: 'c1_shino_lastpage', trigger: 'false', lines: [
    ['旁白', '「給將來陪著蕈音的人：謝謝你。等牠想起全部，請在天黑之前，在大蘑菇樹的分株旁，把這條髮繩還給牠。剩下的，牠會自己記得。——薇拉」'],
  ], then: ['flag:shino_lastpage', 'shino:lastpage'] },
  { id: 'shino_evolve', trigger: 'false', lines: [
    ['旁白', '你把髮繩繫在蕈音的傘帽上，就綁在舊布條旁邊。'],
    ['蕈音', '♪「……記得光，記得林，記得把名字還給你。」'],
    ['旁白', '這一次，光沒有消退。'],
    ['菌林隱者', '……我回來了。這次，不會再忘記了。'],
    ['菌林隱者', '薇拉沒辦法陪你走的路，就讓我來陪吧。'],
    ['系統', '蕈音憶歸為「菌林隱者」（4 星），學會「隱士之歌」'],
  ], then: ['shino:evolved'] },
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
  bell: ['今天擺在這裡喔，明天就不一定啦。', '風鈴集比這裡熱鬧一百倍！', '晶石兩顆，歸巢羽一支，不虧吧？'],
};

/** 菇林憶歌: 蕈音's transform at the lord's half health (shown as captions while the fight is held 2 s, then runs on) */
export const SHINO_BLOOM: Line[] = [
  ['旁白', '腐傘之王發出刺耳的聲音，霧從牠的傘下噴出來。'],
  ['旁白', '蕈音衝到最前面。牠的傘帽上，那條布條燒成了綠色的光。'],
  ['蕈音', '♪——「只要還有人記得，就不算真的離開。」'],
  ['旁白', '光散開的時候，站在那裡的是一個戴著蘑菇帽的少女。'],
  ['菌林隱者', '……我想起來了。我是蕈音。我記得她。'],
  ['菌林隱者', '老大哥，把歌還給我們吧。'],
];
export const SHINO_FADE: Line[] = [
  ['菌林隱者', '……還不夠，我只借得到一點點。'],
  ['旁白', '光縮回布條裡，少女又變回小小的蘑菇。蕈音晃了兩下，坐在地上喘氣。'],
];
