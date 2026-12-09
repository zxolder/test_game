"""Crest shards (2 shards = 1 crest point): half-emblem icon + 8-frame merge strip, all cut from emblem.png.
out: src/world/art/crest/emblem_half.png (24x24), emblem_merge.png (8 x 32x32, 75 ms/frame = 0.6 s)"""
import math
from PIL import Image
SRC = 'src/world/art/crest/'
em = Image.open(SRC + 'emblem.png').convert('RGBA'); W = em.width
px = em.load()
INK = (42, 20, 8, 255)
def cut(y):  # zigzag crack down the middle
    return 12 + (1 if (y // 3) % 2 else -1) * (0 if y < 2 or y > 21 else 1)
def piece(left):
    im = Image.new('RGBA', (W, W)); p = im.load()
    for y in range(W):
        for x in range(W):
            if px[x, y][3] and ((x < cut(y)) == left): p[x, y] = px[x, y]
    # dark rim along the crack
    for y in range(W):
        x = cut(y) - 1 if left else cut(y)
        if p[x, y][3]: p[x, y] = INK
    return im
L, R = piece(True), piece(False)
# half icon: the left shard bright, the missing half a faint ghost
half = Image.new('RGBA', (W, W))
ghost = R.copy(); gp = ghost.load()
for y in range(W):
    for x in range(W):
        r, g, b, a = gp[x, y]
        if a:
            edge = any(not (0 <= x + dx < W and 0 <= y + dy < W) or not R.getpixel((x + dx, y + dy))[3] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            gp[x, y] = (200, 160, 90, 200) if edge and (x + y) % 2 == 0 else (90, 68, 40, 110)
half.alpha_composite(ghost); half.alpha_composite(L)
half.save(SRC + 'emblem_half.png')

F, S = 8, 32
strip = Image.new('RGBA', (S * F, S))
def white(im, k):
    im = im.copy(); p = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = p[x, y]
            if a: p[x, y] = (int(r + (255 - r) * k), int(g + (255 - g) * k), int(b + (240 - b) * k), a)
    return im
def ring(im, rad, alpha, col=(255, 222, 120)):
    p = im.load(); c = S / 2 - .5
    for y in range(S):
        for x in range(S):
            if abs(math.hypot(x - c, y - c) - rad) < .6 and alpha > 0:
                p[x, y] = col + (alpha,)
def spark(im, pts, col=(255, 250, 220, 255)):
    p = im.load()
    for x, y in pts:
        for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            if 0 <= x + dx < S and 0 <= y + dy < S: p[x + dx, y + dy] = col if (dx, dy) == (0, 0) else col[:3] + (150,)
o = (S - W) // 2
for f, (d, wk, rr, ra, sp) in enumerate([(7, 0, 0, 0, []), (4, 0, 0, 0, []), (1, .2, 0, 0, []), (0, .85, 0, 0, []),
                                         (0, .45, 13, 230, [(4, 6), (27, 9)]), (0, .2, 15, 140, [(3, 24), (28, 22), (15, 1)]),
                                         (0, .08, 0, 0, [(26, 4)]), (0, 0, 0, 0, [])]):
    fr = Image.new('RGBA', (S, S))
    if d:
        fr.alpha_composite(white(L, wk), (o - d, o)); fr.alpha_composite(white(R, wk), (o + d, o))
    else:
        fr.alpha_composite(white(em, wk), (o, o))
    if rr: ring(fr, rr, ra)
    spark(fr, sp)
    strip.alpha_composite(fr, (f * S, 0))
strip.save(SRC + 'emblem_merge.png')
