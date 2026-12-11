# Offering-menu + 喜好 mockup using the real style.css; render with playwright.
import sys, io, base64, re
sys.path.insert(0, 'tools/food'); from maps import M, NEWPAL
from PIL import Image
src = open('src/camp/icons.ts', encoding='utf8').read()
pal = dict(re.findall(r"'?([A-Za-z0-9])'?:\s*'(#[0-9a-fA-F]{6})'", src.split('const MAPS')[0]))
maps = dict(M)
for k in ('berry', 'skewer'):
    mm = re.search(k + r": \[\s*((?:'[^']*',?\s*)+)\]", src); maps[k] = re.findall(r"'([^']*)'", mm.group(1))
def url(k, s=4):
    im = Image.new('RGBA', (12*s, 12*s), (0,0,0,0)); px = im.load()
    for y, r in enumerate(maps[k]):
        for x, c in enumerate(r):
            if c in pal:
                h = pal[c]; col = tuple(int(h[i:i+2], 16) for i in (1,3,5)) + (255,)
                for dy in range(s):
                    for dx in range(s): px[x*s+dx, y*s+dy] = col
    b = io.BytesIO(); im.save(b, 'PNG'); return 'data:image/png;base64,' + base64.b64encode(b.getvalue()).decode()
def card(k, n, cnt, tier, rate, cls='', why='', unk=False, fav=False, sel=False):
    rc = 'hi' if rate >= 60 else 'mid' if rate >= 30 else 'lo'
    r = '—' if cls == 'off' else f'{rate}%<q>＋?</q>' if unk else f'{rate}%'
    c = ' '.join(x for x in [cls, 'fav' if fav else '', 'sel' if sel else ''] if x)
    return (f'<button class="ocard {c}"><img class="oi" src="{url(k)}"><i class="ocount">×{cnt}</i><b class="on">{n}</b><span class="otier">{tier}</span>'
            f'<span class="orate {rc}">{r}</span><span class="owhy">{why}</span>' + (f'<img class="oheart" src="{url("fav",2)}">' if fav else '') + '</button>')
def menu(unk):
    like = ('<span class="like unk"><small>喜好</small><b>???</b></span>' if unk else
            f'<span class="like"><small>喜好</small><img src="{url("dish_chilistew")}"><b>焰椒燉鍋</b><img class="h" src="{url("fav",2)}"></span>')
    cards = [card('berry','漿果',6,'漿果',0,'off','稀有需營火料理'),
             card('dish_salad','苔芽沙拉',2,'營火料理',44,unk=unk, sel=unk),
             card('dish_saltshroom','岩鹽烤菇',1,'營火料理',44,unk=unk),
             card('dish_chilistew','焰椒燉鍋',1,'營火料理',44 if unk else 69,unk=unk,fav=not unk,sel=not unk),
             card('skewer','烤肉串',3,'營火料理',44,unk=unk),
             card('dish_glowcandy','螢光蜜糖',1,'食譜料理',54,unk=unk)]
    return (f'<div class="offer"><div class="ohd"><b>選擇供品</b><span class="otgt">焰尾狐 Lv6 · 稀有</span>{like}<em class="opause">遊戲暫停</em></div>'
            f'<div class="ocards">{"".join(cards)}</div><div class="oft"><span><kbd>←→</kbd>選擇</span><span><kbd>Enter</kbd>送出</span><span><kbd>Esc</kbd>不送</span></div></div>')
html = f'''<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="../../src/style.css">
<style>body{{margin:0;background:#3b4a32;font-family:"WenQuanYi Zen Hei",sans-serif;--ui:1}} .col{{display:flex;flex-direction:column;gap:22px;padding:22px;align-items:flex-start}}
.lbl{{color:#f0dcc0;font-size:14px;margin-bottom:-14px}} .offer{{animation:none}}</style>
<div class="col"><div class="lbl">① 還不知道喜好：「基本值＋?」，漿果對稀有灰掉並寫原因</div>{menu(True)}
<div class="lbl">② 喜好已揭曉：最愛料理有愛心、粉框，數字完整</div>{menu(False)}
<div class="lbl">③ 圖鑑／資料卡「喜好」欄</div><div style="display:flex;gap:14px;background:#2a1f17;padding:12px 16px;border-radius:6px">
<span class="like unk"><small>喜好</small><b>???</b></span>
<span class="like"><small>喜好</small><img src="{url("dish_chilistew")}"><b>焰椒燉鍋</b><img class="h" src="{url("fav",2)}"></span>
<span class="like"><small>喜好</small><img src="{url("berry")}"><b>漿果</b></span></div></div>'''
open(sys.argv[1], 'w', encoding='utf8').write(html)
