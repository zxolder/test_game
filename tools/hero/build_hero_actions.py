"""Hero action strip from the user's two AI sheets (3 rows x 6 frames on green, side view facing left)
-> src/world/heroAction.png + heroActionGlow.png. Rows: 0 slash, 1 spin slash, 2 stone throw, 3 hit, 4 knocked out, 5 cast.
Cells 112 x 88, feet on y=84; the hero is scaled to the same 64 px standing height as heroAtlas."""
import numpy as np, os
from PIL import Image
from scipy import ndimage
H = os.path.dirname(os.path.abspath(__file__))
SRC = [np.array(Image.open(os.path.join(H, 'src', f)).convert('RGB')).astype(np.float32)
       for f in ['actions1_slash_spin_throw.png', 'actions2_hurt_down_cast.png']]
CW, CH, BOT, STAND = 112, 88, 84, 64

def key(img):
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    a = np.clip(1 - (g - np.maximum(r, b) - 40) / 60, 0, 1)
    out = img.copy(); out[..., 1] = np.minimum(g, np.maximum(r, b) + 10); return out, a

KEYED = [key(s) for s in SRC]
def frames(sheet, row, minblob=6):
    img, a = KEYED[sheet]; h, w = a.shape; ch, cw = h / 3, w / 6
    lab, n = ndimage.label(a > 0.5); idx = range(1, n + 1)
    cms = ndimage.center_of_mass(a > 0.5, lab, idx); sz = ndimage.sum(a > 0.5, lab, idx)
    res = []
    for c in range(6):
        keep = np.zeros(n + 1, bool)
        for i, ((y, x), s) in enumerate(zip(cms, sz), 1):
            if s >= minblob and int(y // ch) == row and int(x // cw) == c: keep[i] = True
        al = a * keep[lab]; res.append((img, al))
    return res

def bbox(al):
    ys, xs = np.nonzero(al > 0.5); return ys.min(), ys.max(), xs.min(), xs.max()

def place(fr, scale, anchor_feet=True):
    out = []
    for img, al in fr:
        y0, y1, x0, x1 = bbox(al)
        crop = img[y0:y1 + 1, x0:x1 + 1] * al[y0:y1 + 1, x0:x1 + 1, None]; ca = al[y0:y1 + 1, x0:x1 + 1]
        W, Hh = max(1, round(crop.shape[1] * scale)), max(1, round(crop.shape[0] * scale))
        pa = np.array(Image.fromarray(ca.astype(np.float32)).resize((W, Hh), Image.BOX))
        pc = np.stack([np.array(Image.fromarray(crop[..., k].astype(np.float32)).resize((W, Hh), Image.BOX)) for k in range(3)], -1)
        rgb = np.where(pa[..., None] > 1e-3, pc / np.maximum(pa[..., None], 1e-3), 0)
        # horizontal anchor: the body column (densest columns) sits at the cell centre, so effects can spill either side
        col = (ca > 0.5).sum(0); cx = int(np.argmax(np.convolve(col, np.ones(40), 'same')) * scale)
        cell = np.zeros((CH, CW, 4), np.float32); top, left = BOT - Hh + 1, CW // 2 - cx
        sy, sx, ty, tx = max(0, -top), max(0, -left), max(0, top), max(0, left)
        hh, ww = min(Hh - sy, CH - ty), min(W - sx, CW - tx)
        cell[ty:ty + hh, tx:tx + ww, :3] = rgb[sy:sy + hh, sx:sx + ww]
        cell[ty:ty + hh, tx:tx + ww, 3] = (pa[sy:sy + hh, sx:sx + ww] > 0.5) * 255
        out.append(cell)
    return out

# scale: the plain standing pose (sheet 2, row 1, frame 1) becomes 64 px tall
y0, y1, *_ = bbox(frames(1, 0)[0][1]); scale = STAND / (y1 - y0 + 1)
rows = [frames(0, 0), frames(0, 1), frames(0, 2, minblob=400), frames(1, 0), frames(1, 1), frames(1, 2)]
strip = np.zeros((CH * 6, CW * 6, 4), np.float32)
for r, fr in enumerate(rows):
    for f, c in enumerate(place(fr, scale)): strip[r * CH:(r + 1) * CH, f * CW:(f + 1) * CW] = c
op = strip[..., 3] > 0
pal = Image.fromarray(strip[op][:, :3].clip(0, 255).astype(np.uint8).reshape(1, -1, 3)).quantize(40, method=Image.Quantize.MEDIANCUT)
P = np.array(pal.getpalette()[:120], np.float32).reshape(40, 3)
px = strip[op][:, :3]; qq = np.empty_like(px)
for i in range(0, len(px), 20000): ch = px[i:i + 20000]; qq[i:i + 20000] = P[((ch[:, None] - P[None]) ** 2).sum(-1).argmin(-1)]
strip[..., :3][op] = qq
r, g, b = strip[..., 0], strip[..., 1], strip[..., 2]
hot = op & (r > 220) & (g > 90) & (r - b > 110)
# only solid patches glow (blade, flame arcs, the cast burst); the gold dots in hair and armour stay matte
hot = hot & (ndimage.uniform_filter(hot.astype(np.float32), 5) > 0.55)
hot = ndimage.binary_dilation(hot) & op & (r > 200)
glow = np.zeros_like(strip); glow[..., 3] = 255; glow[..., :3][hot] = strip[..., :3][hot]
A = os.path.join(H, '..', '..', 'src', 'world')
Image.fromarray(strip.astype(np.uint8), 'RGBA').save(os.path.join(A, 'heroAction.png'), optimize=True)
Image.fromarray(glow.astype(np.uint8), 'RGBA').save(os.path.join(A, 'heroActionGlow.png'), optimize=True)
print('scale', round(scale, 3))
