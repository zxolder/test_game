import re, sys
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, 'tools/food'); from maps import M, NEWPAL
src = open('src/camp/icons.ts', encoding='utf8').read()
pal = {}
for k, v in re.findall(r"'?([A-Za-z0-9])'?:\s*'(#[0-9a-fA-F]{6})'", src.split('const MAPS')[0]): pal[k] = v
pal.update(NEWPAL)
names = {'ing_chili':'焰椒','ing_sprout':'苔芽','ing_milk':'雷乳','ing_shroom':'暗菇','ing_algae':'泡泡藻','ing_nectar':'風鈴花蜜','ing_salt':'岩鹽','ing_glow':'螢光粉蜜','ing_dewgrass':'夜露草','ing_mossfruit':'古苔果','ing_crystalbone':'晶骨','ing_grain':'天光羽穀',
 'dish_honeyberry':'蜜烤漿果','dish_salad':'苔芽沙拉','dish_saltshroom':'岩鹽烤菇','dish_chilistew':'焰椒燉鍋','dish_algaesoup':'泡泡藻湯','dish_pudding':'雷乳布丁','dish_glowcandy':'螢光蜜糖','dish_mosstart':'古苔果塔','dish_riceball':'夜露飯糰','dish_bonebroth':'晶骨高湯','dish_porridge':'天光羽穀粥','fav':'最愛 ♥'}
S, cw, ch = 6, 130, 118
font = ImageFont.truetype('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', 15)
keys = list(M)
rows = [keys[:12], keys[12:]]
img = Image.new('RGB', (cw*12+20, ch*2+20), '#2a1f17'); d = ImageDraw.Draw(img)
for ri, row in enumerate(rows):
    for ci, k in enumerate(row):
        x0, y0 = 10+ci*cw+(cw-72)//2, 10+ri*ch+6
        d.rectangle([x0-4, y0-4, x0+76, y0+76], fill='#3d2e22')
        for y, r in enumerate(M[k]):
            for x, c in enumerate(r):
                if c in pal: d.rectangle([x0+x*S, y0+y*S, x0+x*S+S-1, y0+y*S+S-1], fill=pal[c])
        t = names[k]; w = d.textlength(t, font=font); d.text((10+ci*cw+(cw-w)/2, y0+84), t, fill='#f0dcc0', font=font)
img.save(sys.argv[1])
