"""菌林隱者 (蕈音's girl form): the user's AI-drawn sheets (3 rows x 6 frames on green) ->
src/creatures/art/shinoAtlas.png / shinoGlow.png (8 dirs x 8 frames, 128 px cells, frames 0-3 idle, 4-7 move)
and shinoAction.png / shinoActionGlow.png (side view facing left; rows attack, skill, hurt, down).
Same pipeline as tools/seraph. Directions (pixelBeast): 0 side-right, 1 front-3/4 right, 2 front, 3 front-3/4 left,
4 side-left, 5 back-3/4 left, 6 back, 7 back-3/4 right. Right-facing rows mirror the left ones.
Only the side view has an idle row; the other views idle on their first walk frame with a 1 px breath.
The skill row's spores are drawn purple; 蕈音 is a plant beast, so they are turned pale green (and glow)."""
import numpy as np
from PIL import Image
from scipy import ndimage
import colorsys, os
H = os.path.dirname(__file__)
SRC = {k: np.array(Image.open(os.path.join(H, 'src', f)).convert('RGB')).astype(np.float32) for k, f in
       [('s1', 'sheet1_walk_side_f34_front.png'), ('s2', 'sheet2_walk_b34_back_idle.png'), ('s3', 'sheet3_attack_skill_hurt_down.png')]}
CELL, BOTTOM, TH = 128, 108, 84          # cell size, ground line, tallest walking frame (px)

def key(img):
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    green = (g - np.maximum(r, b))
    a = np.clip(1 - (green - 40) / 60, 0, 1)
    out = img.copy(); out[..., 1] = np.minimum(g, np.maximum(r, b) + 10)
    return out, a

KEYED = {k: key(v) for k, v in SRC.items()}
def frames(sheet, row):
    img, a = KEYED[sheet]; h, w = a.shape; ch, cw = h / 3, w / 6
    lab, n = ndimage.label(a > 0.5)
    cms = ndimage.center_of_mass(a > 0.5, lab, range(1, n + 1)); sizes = ndimage.sum(a > 0.5, lab, range(1, n + 1))
    res = []
    for c in range(6):
        keep = np.zeros(n + 1, bool)
        for i, ((y, x), s) in enumerate(zip(cms, sizes), 1):
            if s >= 6 and int(y // ch) == row and int(x // cw) == c: keep[i] = True
        m = keep[lab] & (a > 0); al = a * m
        ys, xs = np.nonzero(al > 0.5); oy, ox = int(row * ch), int(c * cw)
        res.append((img, al, ys.min() - oy, ys.max() - oy, xs.min() - ox, xs.max() - ox, oy, ox))
    return res

def sl(a, y0, y1, x0, x1):
    """a[y0:y1+1, x0:x1+1], zero outside the sheet (a row's shared box can poke past the sheet edge)"""
    o = np.zeros((y1 - y0 + 1, x1 - x0 + 1) + a.shape[2:], a.dtype)
    Y0, X0 = max(0, y0), max(0, x0); Y1, X1 = min(a.shape[0] - 1, y1), min(a.shape[1] - 1, x1)
    o[Y0 - y0:Y1 - y0 + 1, X0 - x0:X1 - x0 + 1] = a[Y0:Y1 + 1, X0:X1 + 1]; return o

def place(fr, scale, flip, bottom=BOTTOM, anchor=None):
    """box-downscale each frame by one scale; the row shares one offset so bobs and hops stay."""
    y0 = min(f[2] for f in fr); y1 = max(f[3] for f in fr); x0 = min(f[4] for f in fr); x1 = max(f[5] for f in fr)
    out = []
    for img, al, _a, _b, _c, _d, oy, ox in fr:
        Y0, Y1, X0, X1 = y0 + oy, y1 + oy, x0 + ox, x1 + ox
        ca = sl(al, Y0, Y1, X0, X1); crop = sl(img, Y0, Y1, X0, X1) * ca[..., None]
        W = max(1, round(crop.shape[1] * scale)); Hh = max(1, round(crop.shape[0] * scale))
        pa = np.array(Image.fromarray(ca.astype(np.float32)).resize((W, Hh), Image.BOX))
        pc = np.stack([np.array(Image.fromarray(crop[..., k].astype(np.float32)).resize((W, Hh), Image.BOX)) for k in range(3)], -1)
        rgb = np.where(pa[..., None] > 1e-3, pc / np.maximum(pa[..., None], 1e-3), 0)
        cell = np.zeros((CELL, CELL, 4), np.float32)
        top = bottom - Hh + 1; left = (CELL - W) // 2 if anchor is None else anchor
        sy0, sx0 = max(0, -top), max(0, -left); ty0, tx0 = max(0, top), max(0, left)
        hh, ww = min(Hh - sy0, CELL - ty0), min(W - sx0, CELL - tx0)
        cell[ty0:ty0 + hh, tx0:tx0 + ww, :3] = rgb[sy0:sy0 + hh, sx0:sx0 + ww]
        cell[ty0:ty0 + hh, tx0:tx0 + ww, 3] = (pa[sy0:sy0 + hh, sx0:sx0 + ww] > 0.5) * 255
        if flip: cell = cell[:, ::-1]
        out.append(cell)
    return out

rows = {'side': ('s1', 0), 'f34': ('s1', 1), 'front': ('s1', 2), 'b34': ('s2', 0), 'back': ('s2', 1), 'idle': ('s2', 2)}
F = {k: frames(*v) for k, v in rows.items()}
tall = max(max(f[3] for f in F[k]) - min(f[2] for f in F[k]) for k in F)
scale = TH / tall
def breathe(c, k):  # squash the top 1 px down (k=1) for a breath
    if not k: return c
    o = np.zeros_like(c); o[1:] = c[:-1]; o[BOTTOM - 6:] = c[BOTTOM - 6:]; return o
DIRS = [('side', True), ('f34', True), ('front', False), ('f34', False), ('side', False), ('b34', False), ('back', False), ('b34', True)]
MOVE = [0, 2, 3, 5]
atlas = np.zeros((CELL * 8, CELL * 8, 4), np.float32)
idleSide = place(F['idle'], scale, False)
for d, (k, flip) in enumerate(DIRS):
    cells = place(F[k], scale, flip)
    if k == 'side': idle = [c[:, ::-1] if flip else c for c in (idleSide[0], idleSide[2], idleSide[3], idleSide[5])]
    else: idle = [breathe(cells[0], b) for b in (0, 0, 1, 1)]
    for f, c in enumerate(idle + [cells[s] for s in MOVE]): atlas[d * CELL:(d + 1) * CELL, f * CELL:(f + 1) * CELL] = c

# action strip: the walking scale, every row on the ground line
def actrow(row, pick, fix=None):
    fr = frames('s3', row); cells = place(fr, scale, False)
    return [cells[i] for i in pick]
act = [actrow(0, range(6)), actrow(1, range(6)), actrow(2, [0, 1, 1, 0, 0, 1]), actrow(2, [1, 2, 3, 4, 5, 5])]
# the down row: frames 2-5 come from the same sheet row as hurt; re-place 2-5 on their own so the slump keeps its box
fr = frames('s3', 2); act[3] = [place(fr[1:2], scale, False)[0]] + place(fr[2:], scale, False)[0:4] + [place(fr[2:], scale, False)[3]]
strip = np.zeros((CELL * 4, CELL * 6, 4), np.float32)
for r, cells in enumerate(act):
    for f, c in enumerate(cells): strip[r * CELL:(r + 1) * CELL, f * CELL:(f + 1) * CELL] = c

# skill spores: purple/magenta -> pale green (hue ~120), keep lightness
def recolor(img):
    op = img[..., 3] > 0; px = img[..., :3] / 255.0
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    mag = op & (b > g + 0.08) & (r > g + 0.02)
    hot = np.zeros(op.shape, bool)
    for y, x in zip(*np.nonzero(mag)):
        h, l, s = colorsys.rgb_to_hls(*px[y, x])
        nh = 0.33 + (h - 0.8) * 0.15
        nr, ng, nb = colorsys.hls_to_rgb(nh % 1, min(0.95, l * 1.05 + 0.04), min(1, s * 0.85))
        img[y, x, :3] = [nr * 255, ng * 255, nb * 255]
        if s > 0.35 and l > 0.45: hot[y, x] = True
    return hot
sk = strip[CELL:CELL * 2]; hotSkill = recolor(sk)

# palette: 48 colours over every opaque pixel (walk + actions share it)
op = atlas[..., 3] > 0; so = strip[..., 3] > 0
allpx = np.concatenate([atlas[op][:, :3], strip[so][:, :3]])
pal = Image.fromarray(allpx.clip(0, 255).astype(np.uint8).reshape(1, -1, 3)).quantize(48, method=Image.Quantize.MEDIANCUT)
P = np.array(pal.getpalette()[:144], np.float32).reshape(48, 3)
def q(px):
    out = np.empty_like(px)
    for i in range(0, len(px), 20000):
        ch = px[i:i + 20000]; out[i:i + 20000] = P[((ch[:, None] - P[None]) ** 2).sum(-1).argmin(-1)]
    return out
atlas[..., :3][op] = q(atlas[op][:, :3]); strip[..., :3][so] = q(strip[so][:, :3])
A = os.path.join(H, '..', '..', 'src', 'creatures', 'art')
glow = np.zeros_like(atlas); glow[..., 3] = 255
Image.fromarray(atlas.astype(np.uint8), 'RGBA').save(os.path.join(A, 'shinoAtlas.png'), optimize=True)
Image.fromarray(glow.astype(np.uint8), 'RGBA').save(os.path.join(A, 'shinoGlow.png'), optimize=True)
sg = np.zeros_like(strip); sg[..., 3] = 255
sgs = sg[CELL:CELL * 2]; sgs[..., :3][hotSkill] = strip[CELL:CELL * 2][..., :3][hotSkill] * [0.35, 0.55, 0.35]  # a soft green glow, not a white-out
Image.fromarray(strip.astype(np.uint8), 'RGBA').save(os.path.join(A, 'shinoAction.png'), optimize=True)
Image.fromarray(sg.astype(np.uint8), 'RGBA').save(os.path.join(A, 'shinoActionGlow.png'), optimize=True)
print('scale', round(scale, 3), 'tallest', tall)
