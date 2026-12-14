# Compose sprite sheets rendered by the browser (sheet_<id>_<b|e>[s].png, 8 dirs x 8 frames of 64px) into one preview.
import sys
from PIL import Image, ImageDraw, ImageFont
D, out, ids = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
names = dict(fluffbun=('絨蒲兔','嵐絨兔'), rippleduck=('漣漪鴨','潮冠鴨'), staticmouse=('靜電絨鼠','雷鬃鼠'), tideshell=('潮殼蝸','漩殼蝸王'))
font = ImageFont.truetype('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', 18)
K, cols = 3, [(1,0),(0,0),(7,0),(2,0),(3,0),(4,0),(2,4),(2,5),(2,6),(2,7),('s',0)]
W = 110 + len(cols)*64*K; rows = [(i,e) for i in ids for e in 'be']
img = Image.new('RGB', (W, len(rows)*64*K + 10), '#3b4a32'); d = ImageDraw.Draw(img)
for r,(i,e) in enumerate(rows):
    sh = Image.open(f'{D}/sheet_{i}_{e}.png'); shs = Image.open(f'{D}/sheet_{i}_{e}s.png')
    y0 = r*64*K + 5; d.text((8, y0+80), names[i][e=='e'], fill='#f0dcc0', font=font)
    for c,(dr,f) in enumerate(cols):
        src = shs if dr=='s' else sh; dr = 1 if dr=='s' else dr
        cell = src.crop((f*64, dr*64, f*64+64, dr*64+64)).resize((64*K,64*K), Image.NEAREST)
        img.paste(cell, (110+c*64*K, y0), cell)
img.save(out)
