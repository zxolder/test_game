import re, sys
from PIL import Image, ImageDraw
sys.path.insert(0, 'tools/ui'); from maps import M
src = open('src/camp/icons.ts', encoding='utf8').read()
pal = {k: v for k, v in re.findall(r"'?([A-Za-z0-9])'?:\s*'(#[0-9a-fA-F]{6})'", src.split('const MAPS')[0])}
img = Image.new('RGB', (len(M)*90+10, 160), '#2a1f17'); d = ImageDraw.Draw(img)
for i, (k, rows) in enumerate(M.items()):
    for S, y0 in ((6, 8), (2, 100)):
        x0 = 10 + i*90
        for y, r in enumerate(rows):
            for x, c in enumerate(r):
                if c in pal: d.rectangle([x0+x*S, y0+y*S, x0+x*S+S-1, y0+y*S+S-1], fill=pal[c])
img.save(sys.argv[1])
