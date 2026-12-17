"""天光之羽 碎片「焦黑的羽毛」: a 36x36 pixel sprite (feather.png) and its glow layer (feather_glow.png).
A charred black feather lying diagonally: pale ash-grey quill, black-brown vane with a few lighter barb lines,
the edges and the tip still smouldering (orange-red embers, glowing)."""
import numpy as np, os
from PIL import Image
N = 36
img = np.zeros((N, N, 4), np.uint8); glow = np.zeros((N, N, 4), np.uint8); glow[..., 3] = 255
OUT, BODY, DARK, BARB, QUILL, QD = (168, 74, 38), (52, 40, 36), (34, 26, 24), (92, 76, 66), (214, 200, 178), (140, 124, 108)  # outline: a dull ember rim so it reads against dark ground
EMB = [(255, 236, 150), (255, 176, 58), (232, 92, 36), (150, 40, 24)]
# feather axis from bottom-left (quill end) to top-right (tip)
p0, p1 = np.array([6.0, 31.0]), np.array([30.0, 5.0])
ax = (p1 - p0) / np.linalg.norm(p1 - p0); nx = np.array([-ax[1], ax[0]]); L = np.linalg.norm(p1 - p0)
def half(t):  # vane half-width along the shaft (t 0..1); starts after the bare quill
    if t < 0.18: return 0
    u = (t - 0.18) / 0.82
    return 6.2 * np.sin(np.pi * min(1, u * 0.95 + 0.05)) ** 0.7 * (1 - 0.25 * u)
rng = np.random.default_rng(7)
mask = np.zeros((N, N), bool); edge = np.zeros((N, N), float)
for y in range(N):
    for x in range(N):
        v = np.array([x + .5, y + .5]) - p0; t = v @ ax / L; s = v @ nx
        if t < 0 or t > 1.02: continue
        w = half(t) * (1.0 if s > 0 else 0.82)           # one side a bit narrower
        # ragged burnt notches
        notch = 1.6 * (np.sin(t * 40 + (s > 0) * 2) > 0.55)
        if abs(s) <= max(0.6, w - notch):
            mask[y, x] = True; edge[y, x] = (max(0.6, w - notch) - abs(s))
            img[y, x, :3] = BODY if abs(s) > 1 else QUILL
            if abs(s) > 1 and (int((t * L) * 1.3 + abs(s) * 1.0) % 3 == 0): img[y, x, :3] = BARB
            if abs(s) > 1 and abs(s) > w - notch - 1.6: img[y, x, :3] = DARK
            img[y, x, 3] = 255
# outline
out = np.zeros_like(mask)
for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
    out |= np.roll(np.roll(mask, dy, 0), dx, 1)
out &= ~mask
img[out] = (*OUT, 255); glow[out, :3] = (90, 34, 14)
# embers: along the outer edge of the vane (upper half more) and the tip
for y in range(N):
    for x in range(N):
        if not mask[y, x]: continue
        v = np.array([x + .5, y + .5]) - p0; t = v @ ax / L
        if t < 0.25: continue
        e = edge[y, x]
        hot = (e < 1.2 and rng.random() < 0.55 * t) or (t > 0.9 and rng.random() < 0.8)
        if hot:
            k = 0 if (t > 0.95 or rng.random() < 0.2) else 1 if rng.random() < 0.6 else 2
            img[y, x, :3] = EMB[k]; glow[y, x, :3] = EMB[k]
# a few ember pixels just outside the edge (flaking sparks)
for _ in range(7):
    t = rng.uniform(0.5, 1.0); s = rng.choice([-1, 1]) * (half(t) + rng.uniform(1.5, 3))
    x, y = (p0 + ax * t * L + nx * s).astype(int)
    if 0 <= x < N and 0 <= y < N and img[y, x, 3] == 0:
        c = EMB[rng.integers(0, 3)]; img[y, x] = (*c, 255); glow[y, x, :3] = c
A = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'story', 'art')
Image.fromarray(img, 'RGBA').save(os.path.join(A, 'feather.png'))
Image.fromarray(glow, 'RGBA').save(os.path.join(A, 'feather_glow.png'))
big = Image.new('RGBA', (N * 8, N * 8), (90, 110, 80, 255)); big.alpha_composite(Image.fromarray(img, 'RGBA').resize((N * 8, N * 8), Image.NEAREST))
big.save('/tmp/claude-0/-home-user/0c35fa6a-30cf-521d-94e4-8907685e3fde/scratchpad/feather_big.png')
