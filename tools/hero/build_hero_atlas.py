import numpy as np, json
from PIL import Image
def key(path):
  A=np.array(Image.open(path).convert('RGB')).astype(int)
  R,G,B=A[...,0],A[...,1],A[...,2]
  green=(G>140)&(G>R+50)&(G>B+50)
  mx=np.maximum(R,B); G2=np.where(G>mx+10, np.minimum(G, (mx*1.05).astype(int)), G)
  A2=np.stack([R,G2,B],-1).astype(np.uint8)
  alpha=(~green).astype(np.uint8)*255
  alpha[(G>R+25)&(G>B+25)&(G>110)]=0   # loose green-ish edge pixels
  return np.dstack([A2,alpha])
RGBA=key('src.png'); SIDE=key('side.png')
HW,HH,HOY,TH=112,80,78,64
top=[(71,343),(379,636),(669,901),(953,1182),(1245,1496)]
gcols=[(43,257),(266,474),(479,683),(690,901),(939,1151),(1203,1424)]
grows=[(326,492),(494,640),(638,776),(776,897),(897,1014)]
def cell(x0,x1,y0,y1,src=None):
  sub=(RGBA if src is None else src)[y0:y1,x0:x1]; m=sub[...,3]>0
  ys,xs=np.where(m); sub=sub[ys.min():ys.max()+1, xs.min():xs.max()+1]
  return sub
def glowmask(c):
  r,g,b=c[...,0].astype(int),c[...,1].astype(int),c[...,2].astype(int)
  return (c[...,3]>0)&(r>215)&(g>100)&(b<140)&(r-b>110)
def down(c, th, s=None):
  h,w=c.shape[:2]; s=s or th/h; th=max(1,round(h*s)); W=max(1,round(w*s))
  gm=glowmask(c)
  # head centre: centroid of top 40% rows (excluding glow)
  top=(c[...,3]>0)&~gm; top[int(h*.4):]=False; hx=np.where(top)[1].mean()*s
  im=Image.fromarray(c,'RGBA')
  # premultiplied box downscale
  pm=c.astype(float); pm[...,:3]*=pm[...,3:4]/255
  pim=[Image.fromarray(pm[...,k].astype(np.float32),'F').resize((W,th),Image.BOX) for k in range(4)]
  P=np.stack([np.array(p) for p in pim],-1)
  a=P[...,3]; rgb=P[...,:3]/np.maximum(a[...,None],1e-3)*255
  g=np.array(Image.fromarray(gm.astype(np.float32)*255,'F').resize((W,th),Image.BOX))
  return np.clip(rgb,0,255), a>110, g>90, hx
cells={}
for v,(a,b) in enumerate(top): cells[('top',v)]=cell(a,b,20,310)
for r,(y0,y1) in enumerate(grows):
  for k,(a,b) in enumerate(gcols): cells[(r,k)]=cell(a,b,y0,y1)
# views: 0 front, 1 3/4 front-left, 2 side-left, 3 back 3/4-left, 4 back
GRIDCOL={0:0,1:1,2:3,3:4,4:5}
frames={}
for v in range(5):
  fl=[cells[('top',v)]]*6
  one=down(fl[0],TH); frames[v]=[one]*6
# real walk cycle for the side view (user's 1x6 sheet): one shared scale so strides keep their proportions
sc=[cell(a,b,150,600,SIDE) for a,b in [(23,341),(372,690),(713,1070),(1080,1386),(1415,1753),(1785,2123)]]
s0=TH/sc[0].shape[0]; frames[2]=[down(c,TH,s0) for c in sc]
REAL={2}
# palette: quantise all sprite pixels together
allpx=np.concatenate([f[0][f[1]] for v in frames for f in frames[v]]).astype(np.uint8)
pal=Image.fromarray(allpx.reshape(1,-1,3),'RGB').quantize(40,method=Image.Quantize.MEDIANCUT)
palette=np.array(pal.getpalette()[:120]).reshape(40,3)
def q(rgb):
  d=((rgb[...,None,:]-palette[None,None])**2).sum(-1); return palette[d.argmin(-1)]
DIRS=[(2,1),(1,1),(0,0),(1,0),(2,0),(3,0),(4,0),(3,1)]
base=np.zeros((HH*8,HW*6,4),np.uint8); glow=np.zeros((HH*8,HW*6,3),np.uint8); tips=[]
for d,(v,flip) in enumerate(DIRS):
  tips.append([])
  for f in range(6):
    rgb,m,g,hx=frames[v][f]; rgb=q(rgb)
    h,w=m.shape; ox=round(HW/2-hx); oy=HOY+1-h+(1 if f==1 else 0)
    tile=np.zeros((HH,HW,4),np.uint8); gt=np.zeros((HH,HW,3),np.uint8)
    ys,xs=np.where(m)
    for y,x in zip(ys,xs):
      X,Y=x+ox,y+oy
      if v in REAL: pass
      elif f==1 and y>h-9: Y-=1   # idle breath: feet stay planted
      if f>=2 and v not in REAL:  # walk: body bobs, the two feet lift in turn (original pixel kept underneath = no holes)
        ph=f-2; left=x+ox<HW/2; lifted=(ph==0 and left) or (ph==2 and not left)
        if not (lifted and y>h-4) and 0<=X<HW and 0<=Y<HH and not tile[Y,X,3]:
          tile[Y,X,:3]=rgb[y,x]; tile[Y,X,3]=255
        if y<=h-9: Y-=(ph%2)
        elif lifted: Y-=2
      if 0<=X<HW and 0<=Y<HH:
        tile[Y,X,:3]=rgb[y,x]; tile[Y,X,3]=255
        if g[y,x]: gt[Y,X]=rgb[y,x]
    if flip: tile=tile[:,::-1]; gt=gt[:,::-1]
    base[d*HH:(d+1)*HH, f*HW:(f+1)*HW]=tile; glow[d*HH:(d+1)*HH, f*HW:(f+1)*HW]=gt
    gy,gx=np.where(gt.sum(-1)>0)
    if len(gx):
      i=np.argmax(np.abs(gx-HW/2)); tips[d].append([int(gx[i]),int(gy[i])])
    else: tips[d].append([HW//2,HOY-30])
Image.fromarray(base,'RGBA').save('heroAtlas.png',optimize=True)
Image.fromarray(np.dstack([glow,np.full(glow.shape[:2],255,np.uint8)]),'RGBA').save('heroGlow.png',optimize=True)
json.dump(tips,open('tips.json','w'))
prev=Image.new('RGBA',base.shape[1::-1],(70,100,70,255)); prev.alpha_composite(Image.fromarray(base,'RGBA'))
prev.resize((base.shape[1]*2,base.shape[0]*2),Image.NEAREST).save('preview.png')
