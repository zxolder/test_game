"""焰翼天使: the user's AI-drawn sheets (3 rows x 6 frames on green) -> src/creatures/art/seraphAtlas.png / seraphGlow.png.
Atlas: 8 directions x 8 frames, 128 px cells (frames 0-3 idle, 4-7 move). Directions (pixelBeast): 0 side-right, 1 front-3/4 right,
2 front, 3 front-3/4 left, 4 side-left, 5 back-3/4 left, 6 back, 7 back-3/4 right. Right-facing rows mirror the left ones.
She floats, so idle and move both use the floating cycle (idle samples it more gently)."""
import numpy as np
from PIL import Image
from scipy import ndimage
import os
H = os.path.dirname(__file__)
SRC = {k: np.array(Image.open(os.path.join(H, 'src', f)).convert('RGB')).astype(np.float32) for k, f in
       [('s1', 'sheet1_float_front.png'), ('s2', 'sheet2_float_back_hurt.png'), ('s3', 'sheet3_attack_skill_down.png')]}
CELL, BOTTOM, TH = 128, 98, 90           # cell size, lowest pixel (ground is 108: she hovers ~10 px), tallest frame (px)

def key(img):
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    green = (g - np.maximum(r, b))
    a = np.clip(1 - (green - 40) / 60, 0, 1)          # strong green -> 0, mixed edge -> partial
    out = img.copy(); out[..., 1] = np.minimum(g, np.maximum(r, b) + 10)  # despill
    return out, a

def frames(sheet, row):
    img, a = key(SRC[sheet]); h, w = a.shape; ch, cw = h / 3, w / 6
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

def place(fr, scale, flip, bottom=None):
    """box-downscale each frame by one scale; the row keeps its own bob (shared offset)."""
    y0 = min(f[2] for f in fr); y1 = max(f[3] for f in fr); x0 = min(f[4] for f in fr); x1 = max(f[5] for f in fr)
    out = []
    for img, al, _a, _b, _c, _d, oy, ox in fr:
        Y0, Y1, X0, X1 = y0 + oy, y1 + oy, x0 + ox, x1 + ox
        crop = img[Y0:Y1 + 1, X0:X1 + 1] * al[Y0:Y1 + 1, X0:X1 + 1, None]; ca = al[Y0:Y1 + 1, X0:X1 + 1]
        W = max(1, round(crop.shape[1] * scale)); Hh = max(1, round(crop.shape[0] * scale))
        pa = np.array(Image.fromarray(ca.astype(np.float32)).resize((W, Hh), Image.BOX))
        pc = np.stack([np.array(Image.fromarray(crop[..., k].astype(np.float32)).resize((W, Hh), Image.BOX)) for k in range(3)], -1)
        rgb = np.where(pa[..., None] > 1e-3, pc / np.maximum(pa[..., None], 1e-3), 0)
        cell = np.zeros((CELL, CELL, 4), np.float32)
        top = (bottom or BOTTOM) - Hh + 1; left = (CELL - W) // 2
        sy0, sx0 = max(0, -top), max(0, -left); ty0, tx0 = max(0, top), max(0, left)
        hh, ww = min(Hh - sy0, CELL - ty0), min(W - sx0, CELL - tx0)
        cell[ty0:ty0 + hh, tx0:tx0 + ww, :3] = rgb[sy0:sy0 + hh, sx0:sx0 + ww]
        cell[ty0:ty0 + hh, tx0:tx0 + ww, 3] = (pa[sy0:sy0 + hh, sx0:sx0 + ww] > 0.5) * 255
        if flip: cell = cell[:, ::-1]
        out.append(cell)
    return out

rows = {'front': ('s1', 0), 'f34': ('s1', 1), 'side': ('s1', 2), 'b34': ('s2', 0), 'back': ('s2', 1), 'hurt': ('s2', 2)}
F = {k: frames(*v) for k, v in rows.items()}
tall = max(max(f[3] for f in F[k]) - min(f[2] for f in F[k]) for k in F)
scale = TH / tall
DIRS = [('side', True), ('f34', True), ('front', False), ('f34', False), ('side', False), ('b34', False), ('back', False), ('b34', True)]
IDLE, MOVE = [0, 1, 2, 1], [0, 2, 3, 5]
atlas = np.zeros((CELL * 8, CELL * 8, 4), np.float32)
for d, (k, flip) in enumerate(DIRS):
    cells = place(F[k], scale, flip)
    for f, s in enumerate(IDLE + MOVE): atlas[d * CELL:(d + 1) * CELL, f * CELL:(f + 1) * CELL] = cells[s]
hurt = place(F['hurt'], scale, False)
# palette: 48 colours over every opaque pixel
op = atlas[..., 3] > 0
pal = Image.fromarray(atlas[op][:, :3].clip(0, 255).astype(np.uint8).reshape(1, -1, 3)).quantize(48, method=Image.Quantize.MEDIANCUT)
P = np.array(pal.getpalette()[:144], np.float32).reshape(48, 3)
def q(px):
    out = np.empty_like(px)
    for i in range(0, len(px), 20000):
        ch = px[i:i + 20000]; out[i:i + 20000] = P[((ch[:, None] - P[None]) ** 2).sum(-1).argmin(-1)]
    return out
atlas[..., :3][op] = q(atlas[op][:, :3])
# glow: the flaming sword and embers (hot, saturated orange-yellow)
r, g, b = atlas[..., 0], atlas[..., 1], atlas[..., 2]
hot = op & (r > 220) & (b < 140) & (g > 90) & (r - b > 120)
glow = np.zeros_like(atlas); glow[..., 3] = 255; glow[..., :3][hot] = atlas[..., :3][hot]
A = os.path.join(H, '..', '..', 'src', 'creatures', 'art')
Image.fromarray(atlas.astype(np.uint8), 'RGBA').save(os.path.join(A, 'seraphAtlas.png'), optimize=True)
Image.fromarray(glow.astype(np.uint8), 'RGBA').save(os.path.join(A, 'seraphGlow.png'), optimize=True)
# action strip (side view facing left; mirror for right): rows attack, skill, hurt, down; 6 frames each, 128 px cells.
# The knock-down row sits on the ground line (108) instead of hovering.
act = [place(frames('s3', 0), scale, False), place(frames('s3', 1), scale, False), hurt, place(frames('s3', 2), scale, False, 108)]
strip = np.zeros((CELL * 4, CELL * 6, 4), np.float32)
for r, cells in enumerate(act):
    for f, c in enumerate(cells): strip[r * CELL:(r + 1) * CELL, f * CELL:(f + 1) * CELL] = c
so = strip[..., 3] > 0; strip[..., :3][so] = q(strip[so][:, :3])
r, g, b = strip[..., 0], strip[..., 1], strip[..., 2]
hot = so & (r > 220) & (b < 140) & (g > 90) & (r - b > 120)
sg = np.zeros_like(strip); sg[..., 3] = 255; sg[..., :3][hot] = strip[..., :3][hot]
Image.fromarray(strip.astype(np.uint8), 'RGBA').save(os.path.join(A, 'seraphAction.png'), optimize=True)
Image.fromarray(sg.astype(np.uint8), 'RGBA').save(os.path.join(A, 'seraphActionGlow.png'), optimize=True)
print('scale', round(scale, 3), 'tallest', tall)
