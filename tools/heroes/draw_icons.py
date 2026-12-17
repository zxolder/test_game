"""Hero class icons (12/17, 三位主角): 24x24 pixel icons in the skill-icons.png style.
Each class gets one 15-icon strip: Z, Q, 1, 2, 3, passive, then 9 crest-board big cells (3 per route).
out: src/world/art/crest/hero-{blade,archer,mage}.png (360x24) + hero-icons.json (names)"""
import json, math
from PIL import Image, ImageDraw
S = 24
INK = (28, 16, 20, 255)
def C(h, a=255): h = h.lstrip('#'); return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)
# palette
WOOD, WOODL, WOODD = C('a8743e'), C('d8a868'), C('6a4424')
LEAF, LEAFL, LEAFD = C('5ab040'), C('a8e070'), C('2e6a2a')
WATER, WATERL, WATERD, FOAM = C('3a8ad8'), C('8ad0ff'), C('1e4a9a'), C('e8f8ff')
RED, REDL, GOLD, GOLDL = C('d8384a'), C('ff8a8a'), C('e8b03a'), C('ffe08a')
FIRE, FIREL = C('ff7a2a'), C('ffd25a')
STEEL, STEELL, WHITE, GREY = C('8a96a8'), C('d8e0ea'), C('ffffff'), C('6e6a66')
PURP, PURPL = C('7a5ac8'), C('c8b0ff')

def outline(im):
    p = im.load(); out = im.copy(); q = out.load()
    for y in range(S):
        for x in range(S):
            if p[x, y][3]: continue
            if any(0 <= x + dx < S and 0 <= y + dy < S and p[x + dx, y + dy][3] and p[x + dx, y + dy] != INK for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                q[x, y] = INK
    return out

def icon(fn):
    im = Image.new('RGBA', (S, S)); d = ImageDraw.Draw(im); fn(d, im); return outline(im)

def disc(d, cx, cy, r, col): d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)
def ring(d, cx, cy, r, col, w=2): d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=col, width=w)
def line(d, pts, col, w=1): d.line(pts, fill=col, width=w)
def poly(d, pts, col): d.polygon(pts, fill=col)
def px(im, pts, col):
    for x, y in pts: im.putpixel((x, y), col)

def arrow(d, im, x0, y0, x1, y1, shaft=WOOD, head=STEELL, fl=LEAF):
    line(d, [(x0, y0), (x1, y1)], shaft, 1)
    a = math.atan2(y1 - y0, x1 - x0); ca, sa = math.cos(a), math.sin(a)
    poly(d, [(x1 + ca * 3, y1 + sa * 3), (x1 - sa * 2.4, y1 + ca * 2.4), (x1 + sa * 2.4, y1 - ca * 2.4)], head)
    for k in (0, 1.6):
        bx, by = x0 + ca * k, y0 + sa * k
        line(d, [(bx, by), (bx - ca * 2 - sa * 2, by - sa * 2 + ca * 2)], fl); line(d, [(bx, by), (bx - ca * 2 + sa * 2, by - sa * 2 - ca * 2)], fl)

def bow(d, im, cx=11, cy=12, r=9):
    d.arc([cx - r, cy - r, cx + r, cy + r], 100, 260, fill=WOOD, width=3)
    d.arc([cx - r + 1, cy - r + 1, cx + r - 1, cy + r - 1], 110, 250, fill=WOODL, width=1)
    t = (cx + r * math.cos(math.radians(100)), cy - r * math.sin(math.radians(100)) * -1)
    top = (cx + r * math.cos(math.radians(260)), cy + r * math.sin(math.radians(260)))
    bot = (cx + r * math.cos(math.radians(100)), cy + r * math.sin(math.radians(100)))
    line(d, [top, bot], WHITE)

def drop(d, cx, cy, r, col, hi=WATERL):
    disc(d, cx, cy + 1, r, col); poly(d, [(cx - r * 0.7, cy - r * 0.2), (cx, cy - r * 2.1), (cx + r * 0.7, cy - r * 0.2)], col)
    d.point([(cx - r // 2, cy), (cx - r // 2, cy - 1)], hi)

def leaf(d, cx, cy, s, ang, col=LEAF, vein=LEAFD):
    ca, sa = math.cos(ang), math.sin(ang)
    pts = []
    for t in range(0, 11):
        u = t / 10; w = math.sin(u * math.pi) * s * 0.45
        pts.append((cx + ca * (u - 0.5) * 2 * s - sa * w, cy + sa * (u - 0.5) * 2 * s + ca * w))
    for t in range(10, -1, -1):
        u = t / 10; w = math.sin(u * math.pi) * s * 0.45
        pts.append((cx + ca * (u - 0.5) * 2 * s + sa * w, cy + sa * (u - 0.5) * 2 * s - ca * w))
    poly(d, pts, col); line(d, [(cx - ca * s * 0.8, cy - sa * s * 0.8), (cx + ca * s * 0.8, cy + sa * s * 0.8)], vein)

def spiral(d, cx, cy, r, col, turns=2.2, w=2):
    pts = []
    for i in range(80):
        u = i / 79; a = u * turns * 2 * math.pi; rr = r * u
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    line(d, pts, col, w)

def star4(d, cx, cy, r, col):
    poly(d, [(cx, cy - r), (cx + 1, cy - 1), (cx + r, cy), (cx + 1, cy + 1), (cx, cy + r), (cx - 1, cy + 1), (cx - r, cy), (cx - 1, cy - 1)], col)

def heart(d, cx, cy, r, col):
    disc(d, cx - r * 0.5, cy - r * 0.2, r * 0.55, col); disc(d, cx + r * 0.5, cy - r * 0.2, r * 0.55, col)
    poly(d, [(cx - r * 1.05, cy), (cx + r * 1.05, cy), (cx, cy + r)], col)

def flame(d, cx, cy, s):
    poly(d, [(cx - s, cy + s * 0.6), (cx - s * 0.7, cy - s * 0.4), (cx - s * 0.2, cy - s * 0.1), (cx, cy - s * 1.5), (cx + s * 0.4, cy - s * 0.3), (cx + s * 0.8, cy - s * 0.7), (cx + s, cy + s * 0.6)], FIRE)
    poly(d, [(cx - s * 0.5, cy + s * 0.6), (cx, cy - s * 0.5), (cx + s * 0.5, cy + s * 0.6)], FIREL)

def target(d, cx, cy, r, col=RED):
    ring(d, cx, cy, r, col, 2); ring(d, cx, cy, r - 4, col, 1); disc(d, cx, cy, 1.5, col)
    for a in range(4):
        ca, sa = math.cos(a * math.pi / 2), math.sin(a * math.pi / 2)
        line(d, [(cx + ca * (r - 2), cy + sa * (r - 2)), (cx + ca * (r + 2), cy + sa * (r + 2))], col, 2)

# ------------------------------------------------------------------ 焰劍士 (現有圖示沿用＋被動)
def i_resonance(d, im):  # 契約共鳴: two linked rings with a flame between
    ring(d, 8, 13, 6, GOLD, 2); ring(d, 16, 13, 6, FIRE, 2)
    flame(d, 12, 9, 3)
    for a in range(8):
        x, y = 12 + math.cos(a * 0.785) * 11, 13 + math.sin(a * 0.785) * 10
        if 0 <= x < S and 0 <= y < S and a % 2 == 0: im.putpixel((int(x), int(y)), GOLDL)

# ------------------------------------------------------------------ 森林精靈弓手
def a_shot(d, im):  # Z 連射: two arrows flying
    arrow(d, im, 3, 18, 20, 5); arrow(d, im, 3, 22, 14, 13)
    for k in range(3): im.putpixel((2 + k, 15 - k), C('ffffff', 150))
def a_leap(d, im):  # Q 後躍: curved arrow leaping back, a spark for the ×1.5 shot
    d.arc([4, 5, 22, 23], 190, 350, fill=LEAFD, width=4); d.arc([5, 6, 21, 22], 195, 345, fill=LEAFL, width=2)
    poly(d, [(1, 13), (9, 13), (5, 19)], LEAFL)
    for y in (17, 20): line(d, [(16, y), (22, y)], C('c8f0b0'))
    star4(d, 20, 4, 4, GOLDL)
def a_mark(d, im):  # 1 獵印: red crosshair with arrowhead
    target(d, 12, 12, 9)
    poly(d, [(12, 4), (15, 9), (9, 9)], C('ffe0e0'))
def a_trap(d, im):  # 2 藤蔓陷阱: vine loop on ground with thorns
    d.ellipse([2, 12, 22, 22], outline=LEAFD, width=3); d.ellipse([3, 13, 21, 21], outline=LEAF, width=1)
    for a in range(0, 360, 45):
        r = math.radians(a); x, y = 12 + math.cos(r) * 10, 17 + math.sin(r) * 5
        line(d, [(x, y), (x + math.cos(r) * 2, y - 3)], LEAFL)
    leaf(d, 8, 7, 5, -0.6); leaf(d, 16, 7, 5, 0.6 + math.pi, LEAFL)
    line(d, [(12, 14), (12, 6)], LEAFD)
def a_sooth(d, im):  # 3 森語 (安撫): a leaf over calm waves
    leaf(d, 12, 9, 9, -0.5)
    for y in (16, 20): 
        for x in (2, 8, 14): d.arc([x, y - 2, x + 6, y + 2], 200, 340, fill=C('c8f0b0'), width=2)
def a_child(d, im):  # 被動 森之子: eye inside a leaf, night sight
    leaf(d, 12, 12, 11, 0, LEAFD, LEAFD)
    d.ellipse([5, 8, 19, 16], fill=C('f0f8e0')); disc(d, 12, 12, 3, LEAF); disc(d, 12, 12, 1, INK); im.putpixel((11, 11), WHITE)
# board: 射術
def a_pierce(d, im):  # 穿透箭
    disc(d, 12, 12, 5, C('c8c0b0')); disc(d, 12, 12, 2, C('6a6458'))
    arrow(d, im, 2, 21, 21, 3, head=WHITE)
def a_crit(d, im):  # 鷹眼 (暴擊): gold eye with a burst
    star4(d, 12, 12, 11, C('ffb040')); d.ellipse([3, 7, 21, 17], fill=GOLDL); disc(d, 12, 12, 4, RED); disc(d, 12, 12, 1.5, INK); im.putpixel((10, 10), WHITE)
def a_multi(d, im):  # 三連矢
    for k, (x, y) in enumerate([(19, 4), (21, 11), (19, 18)]): arrow(d, im, 3, 12 + (k - 1) * 2, x, y)
# board: 陷阱
def a_traps2(d, im):  # 雙陷阱
    for cx in (7, 17):
        d.ellipse([cx - 5, 14, cx + 5, 20], outline=LEAFD, width=2)
        line(d, [(cx, 16), (cx - 2, 11)], LEAF); line(d, [(cx, 16), (cx + 2, 11)], LEAFL)
    poly(d, [(10, 4), (14, 4), (14, 2), (18, 6), (14, 10), (14, 8), (10, 8)], GOLDL)
def a_thorn(d, im):  # 荊棘: thorny vine stabbing
    pts = [(3, 20), (7, 16), (10, 17), (13, 12), (16, 12), (19, 6), (21, 3)]
    line(d, pts, LEAFD, 3); line(d, pts, LEAF, 1)
    for x, y in [(7, 16), (13, 12), (19, 6)]: poly(d, [(x, y - 1), (x - 3, y - 4), (x + 1, y - 2)], REDL)
def a_hold(d, im):  # 久纏: hourglass wrapped in vine
    poly(d, [(6, 3), (18, 3), (12, 12), (18, 21), (6, 21), (12, 12)], C('f0e0b0'))
    poly(d, [(8, 17), (16, 17), (18, 21), (6, 21)], GOLD)
    line(d, [(5, 3), (19, 3)], WOOD, 2); line(d, [(5, 21), (19, 21)], WOOD, 2)
    d.arc([3, 6, 21, 18], 20, 340, fill=LEAF, width=2)
# board: 森語
def a_scout(d, im):  # 遠望: owl-eye / spyglass leaf
    leaf(d, 9, 9, 7, -0.8, LEAFL)
    ring(d, 15, 15, 6, GOLD, 2); disc(d, 15, 15, 4, C('bfe6ff')); im.putpixel((13, 13), WHITE); im.putpixel((14, 13), WHITE)
def a_gather(d, im):  # 採集手: basket with herbs
    poly(d, [(4, 12), (20, 12), (18, 21), (6, 21)], WOOD)
    for y in (14, 17, 20): line(d, [(5, y), (19, y)], WOODD)
    d.arc([6, 4, 18, 18], 180, 360, fill=WOODL, width=2)
    leaf(d, 9, 9, 4, -1.2); leaf(d, 15, 9, 4, 1.2 + math.pi, LEAFL); disc(d, 12, 10, 2, RED)
def a_friend(d, im):  # 林之友: heart sprouting a leaf
    heart(d, 12, 14, 8, C('ff8aa8')); d.point([(8, 12), (9, 11)], WHITE)
    line(d, [(12, 8), (12, 3)], LEAFD); leaf(d, 15, 4, 3, 0.3, LEAF)

# ------------------------------------------------------------------ 水系法師
def m_bolt(d, im):  # Z 水彈
    disc(d, 14, 10, 6, WATER); disc(d, 13, 9, 3, WATERL); im.putpixel((11, 7), WHITE); im.putpixel((12, 7), WHITE)
    for k, (x, y) in enumerate([(7, 15), (4, 18), (2, 21)]): disc(d, x, y, 2 - k * 0.6, WATERL)
def m_blink(d, im):  # Q 水遁: splash with afterimage
    d.ellipse([2, 16, 22, 22], fill=WATERD); d.ellipse([5, 17, 19, 21], fill=WATER)
    for x, h in [(6, 6), (10, 10), (14, 9), (18, 5)]: poly(d, [(x - 1, 18), (x, 18 - h), (x + 1, 18)], WATERL)
    for x, y in [(4, 6), (12, 3), (19, 8)]: disc(d, x, y, 1.2, FOAM)
def m_bless(d, im):  # 1 潮汐祈福: drop with a heart-cross
    drop(d, 12, 13, 8, WATER)
    poly(d, [(11, 9), (13, 9), (13, 12), (16, 12), (16, 14), (13, 14), (13, 17), (11, 17), (11, 14), (8, 14), (8, 12), (11, 12)], C('b8ffc8'))
def m_vortex(d, im):  # 2 漩渦
    disc(d, 12, 12, 10, WATERD); spiral(d, 12, 12, 10, WATERL, 2.4, 2); disc(d, 12, 12, 1.5, FOAM)
def m_mirror(d, im):  # 3 水鏡之約: oval mirror with contract ring reflection
    d.ellipse([5, 2, 19, 22], fill=C('cfe8f0')); d.ellipse([7, 4, 17, 20], fill=C('7ac0e8'))
    ring(d, 12, 12, 3, GOLDL, 1)
    for y in (8, 15): d.arc([8, y - 2, 16, y + 2], 0, 180, fill=FOAM)
    line(d, [(5, 22), (19, 22)], WOOD, 2)
def m_tide(d, im):  # 被動 潮識: waves under a shield
    poly(d, [(4, 3), (20, 3), (20, 12), (12, 21), (4, 12)], C('2a5aa8')); poly(d, [(6, 5), (18, 5), (18, 11), (12, 18), (6, 11)], WATER)
    for y in (9, 13): d.arc([6, y - 2, 12, y + 2], 180, 360, fill=FOAM); d.arc([12, y - 2, 18, y + 2], 180, 360, fill=FOAM)
# board: 治癒
def m_spring(d, im):  # 湧泉: fountain
    d.ellipse([3, 16, 21, 22], fill=GREY); d.ellipse([5, 17, 19, 20], fill=WATER)
    line(d, [(12, 18), (12, 5)], WATERL, 2)
    d.arc([5, 3, 12, 15], 180, 300, fill=WATERL); d.arc([12, 3, 19, 15], 240, 360, fill=WATERL)
    for x, y in [(5, 10), (19, 10), (12, 2)]: disc(d, x, y, 1, FOAM)
def m_bubble(d, im):  # 水護盾: bubble around a paw
    disc(d, 12, 12, 10, C('8ad0ff', 140)); ring(d, 12, 12, 10, WATERL, 1)
    disc(d, 12, 14, 3, C('c08850')); [disc(d, x, y, 1.3, C('c08850')) for x, y in [(8, 10), (11, 8), (14, 8), (16, 10)]]
    d.arc([5, 5, 14, 14], 200, 260, fill=WHITE)
def m_dew(d, im):  # 甘露: drops falling on a sprout
    leaf(d, 9, 17, 5, -0.6); leaf(d, 15, 17, 5, 0.6 + math.pi, LEAFL); line(d, [(12, 22), (12, 15)], LEAFD)
    for x, y in [(6, 6), (12, 4), (18, 7)]: drop(d, x, y + 2, 2, WATERL, FOAM)
# board: 控場
def m_chill(d, im):  # 寒流: snowflake slows
    for a in range(3):
        r = a * math.pi / 3; ca, sa = math.cos(r) * 10, math.sin(r) * 10
        line(d, [(12 - ca, 12 - sa), (12 + ca, 12 + sa)], C('bfe6ff'), 2)
    for a in range(6):
        r = a * math.pi / 3; x, y = 12 + math.cos(r) * 7, 12 + math.sin(r) * 7
        line(d, [(x, y), (x + math.cos(r + 0.8) * 3, y + math.sin(r + 0.8) * 3)], WHITE)
    disc(d, 12, 12, 2, WHITE)
def m_deep(d, im):  # 深渦: bigger vortex with arrows inward
    spiral(d, 12, 12, 7, WATER, 1.8, 2)
    for a in range(4):
        r = a * math.pi / 2 + 0.4; x, y = 12 + math.cos(r) * 11, 12 + math.sin(r) * 11
        poly(d, [(x - math.cos(r) * 4, y - math.sin(r) * 4), (x - math.sin(r) * 2, y + math.cos(r) * 2), (x + math.sin(r) * 2, y - math.cos(r) * 2)], WATERL)
def m_bind(d, im):  # 束水: water chains / stun stars
    for k in range(3):
        d.ellipse([2 + k * 7, 9, 10 + k * 7, 15], outline=WATERL if k % 2 else WATER, width=2)
    star4(d, 6, 4, 3, GOLDL); star4(d, 18, 4, 3, GOLDL); star4(d, 12, 20, 3, GOLDL)
# board: 潮流
def m_surge(d, im):  # 潮湧: wave with a fang (water beasts hit harder)
    poly(d, [(2, 22), (2, 14), (6, 8), (12, 5), (18, 6), (21, 10), (17, 10), (14, 13), (12, 18), (22, 22)], WATER)
    d.arc([6, 5, 20, 17], 200, 330, fill=FOAM, width=2)
    poly(d, [(15, 13), (19, 13), (17, 20)], WHITE)
def m_fireguard(d, im):  # 營火水幕: campfire inside a water ring
    ring(d, 12, 13, 10, WATERL, 2)
    flame(d, 12, 15, 4)
    line(d, [(7, 19), (17, 17)], WOOD, 2); line(d, [(7, 17), (17, 19)], WOODD, 2)
def m_flood(d, im):  # 滿潮: moon over rising tide (energy)
    disc(d, 12, 8, 6, C('fff0b0')); disc(d, 15, 6, 5, (0, 0, 0, 0))
    d.rectangle([2, 15, 21, 22], fill=WATERD)
    for x in range(2, 22, 6): d.arc([x, 13, x + 6, 17], 180, 360, fill=WATERL, width=2)
    poly(d, [(18, 10), (21, 6), (19, 6), (21, 2), (17, 7), (19, 7)], GOLDL)

SETS = {
    'archer': [('shot', '連射', a_shot), ('leap', '後躍', a_leap), ('mark', '獵印', a_mark), ('trap', '藤蔓陷阱', a_trap), ('soothe', '森語', a_sooth), ('child', '森之子', a_child),
               ('pierce', '穿透箭', a_pierce), ('crit', '鷹眼', a_crit), ('multi', '三連矢', a_multi),
               ('traps', '雙陷阱', a_traps2), ('thorn', '荊棘', a_thorn), ('hold', '久纏', a_hold),
               ('scout', '遠望', a_scout), ('gather', '採集手', a_gather), ('friend', '林之友', a_friend)],
    'mage': [('bolt', '水彈', m_bolt), ('blink', '水遁', m_blink), ('bless', '潮汐祈福', m_bless), ('vortex', '漩渦', m_vortex), ('mirror', '水鏡之約', m_mirror), ('tide', '潮識', m_tide),
             ('spring', '湧泉', m_spring), ('bubble', '水護盾', m_bubble), ('dew', '甘露', m_dew),
             ('chill', '寒流', m_chill), ('deep', '深渦', m_deep), ('bind', '束水', m_bind),
             ('surge', '潮湧', m_surge), ('fireguard', '營火水幕', m_fireguard), ('flood', '滿潮', m_flood)],
}
ROUTES = {'archer': ['射術', '陷阱', '森語'], 'mage': ['治癒', '控場', '潮流']}
OUT = 'src/world/art/crest/'
meta = {}
for cls, items in SETS.items():
    sheet = Image.new('RGBA', (S * len(items), S))
    for i, (k, name, fn) in enumerate(items): sheet.paste(icon(fn), (i * S, 0))
    sheet.save(OUT + f'hero-{cls}.png')
    meta[cls] = {k: {'i': i, 'name': n, 'slot': ['Z', 'Q', '1', '2', '3', 'P'][i] if i < 6 else ROUTES[cls][(i - 6) // 3]} for i, (k, n, _) in enumerate(items)}
# 焰劍士: the five it already has (skill-icons.png) + the new passive
sk = Image.open(OUT + 'skill-icons.png').convert('RGBA')
blade = Image.new('RGBA', (S * 6, S))
for j, i in enumerate([0, 2, 5, 7, 12]): blade.paste(sk.crop((i * S, 0, i * S + S, S)), (j * S, 0))
blade.paste(icon(i_resonance), (5 * S, 0)); blade.save(OUT + 'hero-blade.png')
meta['blade'] = {k: {'i': i, 'name': n, 'slot': s} for i, (k, n, s) in enumerate([('slash', '焰劍', 'Z'), ('dash', '疾閃', 'Q'), ('rally', '焰誓號令', '1'), ('guard', '守護之焰', '2'), ('light', '契約之光', '3'), ('resonance', '契約共鳴', 'P')])}
json.dump(meta, open(OUT + 'hero-icons.json', 'w'), ensure_ascii=False, indent=1)
print('ok')
