// @ts-nocheck
/**
 * Pixel-art beast test (art direction): a creature is ray-marched from SDF shapes, quantised into
 * 5-tone hue-shifted ramps with selective outlines, and baked into an 8-direction x 4-frame atlas.
 * In the world it is a camera-facing billboard that picks the atlas row from the view angle.
 * Only 焰尾狐 for now; ported from the standalone test page (project files art-direction/).
 */
import * as THREE from 'three';
import seraphAtlasUrl from './art/seraphAtlas.png';
import seraphGlowUrl from './art/seraphGlow.png';
import seraphActUrl from './art/seraphAction.png';
import seraphActGlowUrl from './art/seraphActionGlow.png';
import shinoAtlasUrl from './art/shinoAtlas.png';
import shinoGlowUrl from './art/shinoGlow.png';
import shinoActUrl from './art/shinoAction.png';
import shinoActGlowUrl from './art/shinoActionGlow.png';
let S = 64, OX = 32, OY = 54; let ZS = 1.3; // let: one big sprite (森冠巨龜) renders on its own grid via renderGrid()
/* ---------- utils ---------- */
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const hexRgb = h => { if (typeof h === 'string') h = parseInt(h.slice(1), 16); return [(h>>16)&255,(h>>8)&255,h&255]; };
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;
function rgbHsl(r,g,b){r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0,s=0;const l=(mx+mn)/2;if(mx!==mn){const d=mx-mn;s=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h*=60}return[h,s,l]}
function hslRgb(h,s,l){h=(((h%360)+360)%360)/360;const f=(p,q,t)=>{if(t<0)t+=1;if(t>1)t-=1;if(t<1/6)return p+(q-p)*6*t;if(t<.5)return q;if(t<2/3)return p+(q-p)*(2/3-t)*6;return p};let r,g,b;if(!s){r=g=b=l}else{const q=l<.5?l*(1+s):l+s-l*s,p=2*l-q;r=f(p,q,h+1/3);g=f(p,q,h);b=f(p,q,h-1/3)}return[Math.round(r*255),Math.round(g*255),Math.round(b*255)]}
function toward(h,t,deg){const d=((t-h+540)%360)-180;return h+Math.sign(d)*Math.min(Math.abs(d),deg)}
/* 5-tone ramp: shadows drift toward violet, highlights toward warm yellow */
function ramp(hex){const [h,s,l]=rgbHsl(...hexRgb(hex));const dl=[-.36,-.19,0,.1,.19],sh=[18,9,0,0,0],hl=[0,0,0,6,11];
  return dl.map((d,i)=>{let H=h;if(sh[i])H=toward(h,265,sh[i]);if(hl[i])H=toward(h,55,hl[i]);const Sx=Math.min(1,Math.max(0,s+(i<2?.06:i>2?-.05:0)));return hslRgb(H,Sx,Math.min(.96,Math.max(.07,l+d)))});}
const BAY=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const bayer=(x,y)=>BAY[(y&3)*4+(x&3)]/16-.47;
function h3(x,y,z){let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1440662683);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296}
function vnoise(x,y,z){const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z);let fx=x-X,fy=y-Y,fz=z-Z;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);fz=fz*fz*(3-2*fz);
  const l=(a,b,t)=>a+(b-a)*t;
  return l(l(l(h3(X,Y,Z),h3(X+1,Y,Z),fx),l(h3(X,Y+1,Z),h3(X+1,Y+1,Z),fx),fy),l(l(h3(X,Y,Z+1),h3(X+1,Y,Z+1),fx),l(h3(X,Y+1,Z+1),h3(X+1,Y+1,Z+1),fx),fy),fz)}
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};

/* ---------- SDF creature ---------- */
function sdEll(px,py,pz,rx,ry,rz){const k0=Math.hypot(px/rx,py/ry,pz/rz);const k1=Math.hypot(px/(rx*rx),py/(ry*ry),pz/(rz*rz));return k1<1e-6?-Math.min(rx,ry,rz):k0*(k0-1)/k1}
function sdRC(px,py,pz,a,b,r1,r2){
  const bax=b[0]-a[0],bay=b[1]-a[1],baz=b[2]-a[2];const l2=bax*bax+bay*bay+baz*baz,rr=r1-r2,a2=l2-rr*rr,il2=1/l2;
  const pax=px-a[0],pay=py-a[1],paz=pz-a[2];const y=pax*bax+pay*bay+paz*baz,z=y-l2;
  const qx=pax*l2-bax*y,qy=pay*l2-bay*y,qz=paz*l2-baz*y;const x2=qx*qx+qy*qy+qz*qz,y2=y*y*l2,z2=z*z*l2;
  const k=Math.sign(rr)*rr*rr*x2;
  if(Math.sign(z)*a2*z2>k)return Math.sqrt(x2+z2)*il2-r2;
  if(Math.sign(y)*a2*y2<k)return Math.sqrt(x2+y2)*il2-r1;
  return(Math.sqrt(x2*a2*il2)+y*rr)*il2-r1}
function smin(a,b,k){const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25}

/* ===== species shapes: SDF in fox units (x forward, y up, z sideways), materials 0-3 = spec.keys, 4 = glow ===== */
let MAT=0;
const noiseBump=(d,x,y,z,f,a,o=0)=>d<a*1.5?d+(vnoise(x*f+o,y*f,z*f)-.5)*a:d;
/* quadruped trot: frames 0-3 idle (breathing), 4-7 trot (diagonal leg pairs swing and lift) */
function trot(f,amp=2.6,lift=1.6){
  const walk=f>=4, ph=(f%4)/4*Math.PI*2;
  const br=walk?Math.abs(Math.sin(ph))*.8:Math.sin(ph), sw=Math.cos(ph)*(walk?2.4:1.6);
  const step=(x,s,front)=>{if(!walk)return [x+.5,1.7];const a=ph+((front?s<0:s>0)?0:Math.PI);return [x+.5+Math.sin(a)*amp,1.7+Math.max(0,Math.cos(a))*lift]};
  return {walk,ph,br,sw,step};
}
/* hop: idle squash-breath, walk = crouch, leap, apex, land */
function hop(f){const walk=f>=4,i=f%4;
  return walk?{jy:[0,3.2,4.6,1.6][i],sq:[.84,1.08,1.04,.94][i],walk}:{jy:0,sq:[1,.97,.95,.97][i],walk};}
const squash=(x,y,z,P)=>{const yy=(y-P.jy)/P.sq,k=1/Math.sqrt(P.sq);return [x*k,yy,z*k]};

const SPECS={
  emberfox:{keys:['base','belly','dark','accent'],
    pose(f){const T=trot(f),hy=18.5+T.br*.35;
      return {...T,hy,ears:[-1,1].map(s=>[[7,hy+4.5,s*3.8],[5.8,hy+12.8,s*5.4]]),
        legs:[[4.5,3.2,2.1,1],[-4.8,3.6,2.4,0]].flatMap(([x,z,r,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,6.5+T.br*.2,s*z],[fx,fy,s*z],r+.3,r]})),
        tail:[[-6,9,0],[-11.5,11.5,T.sw*.4],[-14,17,T.sw*.8],[-12,22.5,T.sw]],tr:[3,4.6,5,3.6]}},
    map(x,y,z,P){
      let best,m;
      let d=sdEll(x,y-(9+P.br*.2),z,8.5,6.6+P.br*.3,6.2); best=d; m=0;
      let c=noiseBump(sdEll(x-5.5,y-9.5,z,4.6,5.4,4.8),x,y,z,.5,.9); if(c<best){best=c;m=1} d=smin(d,c,2.5);
      const hy=P.hy;
      const h=sdEll(x-8.5,y-hy,z,7.4,7,7.6); if(h<best){best=h;m=0} d=smin(d,h,3);
      for(let s=-1;s<=1;s+=2){const ch=noiseBump(sdEll(x-10,y-(hy-3.2),z-s*4.6,3.8,3,2.8),x,y,z,.9,1.2,9);if(ch<best){best=ch;m=1}d=smin(d,ch,1.5)}
      const sn=sdEll(x-14.6,y-(hy-2.4),z,3.6,2.6,3); if(sn<best){best=sn;m=1} d=smin(d,sn,2);
      for(const e of P.ears){const v=sdRC(x,y,z,e[0],e[1],3.4,.5);if(v<best){best=v;m=y>hy+9.6?2:0}d=smin(d,v,1.2)}
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],l[2],l[3]);if(v<best){best=v;m=y<2.9?1:0}d=smin(d,v,1.5)}
      const tp=P.tail,tr=P.tr;
      for(let i=0;i<3;i++){let v=noiseBump(sdRC(x,y,z,tp[i],tp[i+1],tr[i],tr[i+1]),x,y,z,.55,2,3);if(v<best){best=v;m=(i===2&&y>21.5)?3:0}d=smin(d,v,2)}
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.7,.05,s*.71];return {p:[8.5+7.4*n[0],P.hy+7*n[1],7.6*n[2]],n,w:2,blush:true}})},
    nose(P){return [18,P.hy-1.6,0]},
    fx(P){const t=P.tail[3];return [{p:[t[0],t[1]+2,t[2]],kind:'ember'}]}},

  shadecat:{zs:1.55,keys:['base','belly','dark','accent'],eye:{5:[255,214,80],6:[255,255,230],7:[200,120,30]},eyeGlow:true,
    pose(f){const T=trot(f,2.2,1.3),hy=16.5+T.br*.3;
      return {...T,hy,ears:[-1,1].map(s=>[[6.8,hy+4,s*3.4],[6.2,hy+9.6,s*4.4]]),
        legs:[[4,2.6,1.7,1],[-4.4,2.8,1.9,0]].flatMap(([x,z,r,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,6.5+T.br*.2,s*z],[fx,fy,s*z],r+.2,r]})),
        tail:[[-6.5,9,0],[-12,9.5,T.sw*.5],[-15,15,T.sw*.9],[-13.5,22,T.sw*1.2]]}},
    map(x,y,z,P){
      let best,m;
      let d=sdEll(x,y-(8.8+P.br*.2),z,8,5.6+P.br*.3,5); best=d; m=0;
      const ch=sdEll(x-5,y-9,z,3.8,4.2,3.8); if(ch<best){best=ch;m=1} d=smin(d,ch,2.5);
      const hy=P.hy, h=sdEll(x-8,y-hy,z,6.4,5.8,6.6); if(h<best){best=h;m=0} d=smin(d,h,2.6);
      const sn=sdEll(x-13,y-(hy-1.8),z,2.6,2,2.4); if(sn<best){best=sn;m=1} d=smin(d,sn,1.6);
      for(const e of P.ears){const v=sdRC(x,y,z,e[0],e[1],2.8,.35);if(v<best){best=v;m=0}d=smin(d,v,1)}
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],l[2],l[3]);if(v<best){best=v;m=0}d=smin(d,v,1.2)}
      const tp=P.tail; for(let i=0;i<3;i++){const v=sdRC(x,y,z,tp[i],tp[i+1],1.6-i*.15,1.45-i*.15);if(v<best){best=v;m=0}d=smin(d,v,1.2)}
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.72,.12,s*.68];return {p:[8+6.4*n[0],P.hy+5.8*n[1],6.6*n[2]],n,w:2}})},
    nose(P){return [15.4,P.hy-1.4,0]},
    fx(P){const t=P.tail[3];return [{p:[t[0],t[1]+2,t[2]],kind:'violet'}]}},

  mossshell:{zs:1.75,keys:['base','belly','hard','soft'],accentFlowers:true,
    pose(f){const T=trot(f,1.6,1.1);return {...T,hb:T.walk?Math.sin(T.ph*2)*.4:T.br*.3,
      legs:[[5.5,1],[-5.5,0]].flatMap(([x,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,6.5,s*6.8],[fx,fy-.4,s*7.4]]}))}},
    map(x,y,z,P){
      let best,m;
      let sh=Math.max(sdEll(x,y-7,z,10.5,10.5,9.5),4.5-y); sh=noiseBump(sh,x,y,z,.6,.8,5);
      best=sh; m=(y>13+vnoise(x*.4,z*.4,1)*2)?3:2; let d=sh;
      const rim=sdEll(x,y-6,z,11.5,2.4,10.5); if(rim<best){best=rim;m=2} d=smin(d,rim,1);
      const pl=sdEll(x,y-5,z,9.5,2.2,8.5); if(pl<best){best=pl;m=1} d=Math.min(d,pl);
      for(const [fx,fz] of [[-3,-3],[2.5,2.5],[-1,4.5]]){const fy=7+10.5*Math.sqrt(Math.max(0,1-(fx/10.5)**2-(fz/9.5)**2));const v=sdEll(x-fx,y-fy,z-fz,1.4,1.1,1.4);if(v<best){best=v;m=10}d=Math.min(d,v)}
      const hy=10+P.hb, h=sdEll(x-13.5,y-hy,z,5.2,5,5); if(h<best){best=h;m=0} d=smin(d,h,1.5);
      const nk=sdRC(x,y,z,[7.5,7,0],[12,hy-.5,0],3,2.6); if(nk<best){best=nk;m=0} d=smin(d,nk,1.5);
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],2.9,3.1);if(v<best){best=v;m=0}d=smin(d,v,1)}
      const tl=sdEll(x+11,y-5,z,2,1.4,1.4); if(tl<best){best=tl;m=0} d=smin(d,tl,1);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.62,.3,s*.72];return {p:[13.5+5.2*n[0],10+P.hb+5*n[1],5*n[2]],n,w:2}})},
    nose(P){return null}},

  bubblefrog:{zs:2.1,keys:['base','belly','hard','accent'],
    pose(f){return hop(f)},
    map(x0,y0,z0,P){
      const [x,y,z]=squash(x0,y0,z0,P);
      let best,m;
      let d=sdEll(x,y-5.5,z,8,5,8); best=d; m=0;
      const hd=sdEll(x-4.5,y-7.5,z,6.5,4.6,7.6); if(hd<best){best=hd;m=0} d=smin(d,hd,3);
      if(m===0&&(y<4||x>8.5&&y<6.5))m=1;
      if(m===0&&vnoise(x*.55,y*.55,z*.55)>.68)m=2;
      for(const s of [-1,1]){
        const eb=sdEll(x-6,y-11.2,z-s*4.2,2.8,2.8,2.8); if(eb<best){best=eb;m=0} d=smin(d,eb,1.2);
        const bl=sdEll(x+3.5,y-3.2,z-s*6.8,4.8,3.2,2.6); if(bl<best){best=bl;m=0} d=smin(d,bl,1.5);
        const ft=sdEll(x-.5,y-.9,z-s*8,3.2,.9,2.2); if(ft<best){best=ft;m=0} d=smin(d,ft,1);
        const fl=sdRC(x,y,z,[4.5,4,s*4.6],[6,.8,s*5.6],1.4,1.1); if(fl<best){best=fl;m=0} d=smin(d,fl,1);
      }
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.72,.32,s*.62],c=[6,11.2*P.sq+P.jy,4.2*s];return {p:[c[0]+2.8*n[0],c[1]+2.8*n[1],c[2]+2.8*n[2]],n,w:3}})},
    nose(P){return null},
    fx(P){return [{p:[-2,15+P.jy,-5],kind:'bubble'},{p:[3,18+P.jy*.5,6],kind:'bubble'}]}},

  mushkin:{zs:1.32,keys:['base','belly','hard','soft'],
    pose(f){return hop(f)},
    map(x0,y0,z0,P){
      const [x,y,z]=squash(x0,y0,z0,P);
      let best,m;
      let cap=Math.max(sdEll(x,y-18.5,z,10.5,6.6,10.5),15.2-y); best=cap; m=2;
      if(cap<.6){for(const q of SPOTS){if(Math.hypot(x-q[0],y-q[1],z-q[2])<2.3){m=3;break}}}
      let d=cap;
      const gill=sdEll(x,y-15.6,z,9.6,1.3,9.6); if(gill<best){best=gill;m=1} d=smin(d,gill,.8);
      const bd=sdEll(x,y-8.8,z,6.2,7.2,6.2); if(bd<best){best=bd;m=y<7?0:1} d=smin(d,bd,1.5);
      for(const s of [-1,1]){
        const ft=sdEll(x-1,y-1.6,z-s*2.7,2.5,1.6,1.9); if(ft<best){best=ft;m=0} d=smin(d,ft,1);
        const ar=sdRC(x,y,z,[.5,10,s*5.4],[2,6,s*7],1.4,1.2); if(ar<best){best=ar;m=1} d=smin(d,ar,1);
      }
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.9,.02,s*.43];return {p:[6.2*n[0],11*P.sq+P.jy+7.2*n[1],6.2*n[2]],n,w:2,blush:true}})},
    nose(P){return null},
    fx(P){return [{p:[0,26+P.jy,0],kind:'spore'}]}},
  voltrhino:{zs:1.45,keys:['base','belly','hard','dark'],
    pose(f){const T=trot(f,1.8,1.2),hy=10.5+T.br*.3;
      return {...T,hy,legs:[[6,4.5,1],[-6,4.5,0]].flatMap(([x,z,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,7,s*z],[fx,fy,s*z]]}))}},
    map(x,y,z,P){
      let best,m;
      let d=sdEll(x+1,y-(10.5+P.br*.2),z,10,7,7); best=d; m=0;
      const hu=sdEll(x-4,y-12.5,z,6.5,7.5,6.8); if(hu<best){best=hu;m=0} d=smin(d,hu,3);
      if(m===0&&y<7.5)m=1;
      const hy=P.hy, h=sdEll(x-12,y-hy,z,5.6,5,5.2); if(h<best){best=h;m=0} d=smin(d,h,2.5);
      const sn=sdEll(x-16,y-(hy-1.2),z,3,3,3.6); if(sn<best){best=sn;m=1} d=smin(d,sn,1.5);
      const hn=sdRC(x,y,z,[16.5,hy+1.5,0],[18.5,hy+8,0],1.9,.3); if(hn<best){best=hn;m=2} d=smin(d,hn,.6);
      const h2=sdRC(x,y,z,[13.5,hy+4,0],[14,hy+6.5,0],1.2,.3); if(h2<best){best=h2;m=2} d=smin(d,h2,.5);
      for(const s of [-1,1]){const e=sdEll(x-10,y-(hy+4.5),z-s*3.8,1.4,2,1);if(e<best){best=e;m=0}d=smin(d,e,.8)}
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],2.9,3.1);if(v<best){best=v;m=y<2.5?3:0}d=smin(d,v,1.2)}
      for(const [cx,cy,hh] of [[4,18.5,5],[0,17.5,4.5],[-4,16.5,3.8],[-7.5,15,3]]){const v=sdRC(x,y,z,[cx,cy-1.5,0],[cx-1,cy+hh,0],1.6,.25);if(v<best){best=v;m=4}d=Math.min(d,v)}
      const tl=sdRC(x,y,z,[-10,10,0],[-12.5,7,0],1,.6); if(tl<best){best=tl;m=0} d=smin(d,tl,.8);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.5,.3,s*.81];return {p:[12+5.6*n[0],P.hy+5*n[1],5.2*n[2]],n,w:2}})},
    nose(P){return null}},

  dawnwing:{zs:1.3,keys:['base','belly','hard','accent'],
    pose(f){return fly(f)},
    map(x,y,z,P){
      let best,m; const b=P.b;
      let d=sdEll(x,y-(13+b),z,5.4,6.4,5.4); best=d; m=x>2.5&&y<15+b?1:0;
      const hd=sdEll(x-.5,y-(21+b),z,5.6,5.2,5.6); if(hd<best){best=hd;m=0} d=smin(d,hd,2.2);
      for(const [a,l] of [[-.3,5.5],[0,6.5],[.35,5]]){const v=sdRC(x,y,z,[-1,25+b,0],[-3.5,25+b+l,a*6],1.1,.3);if(v<best){best=v;m=2}d=smin(d,v,.6)}
      const bk=sdRC(x,y,z,[5.5,20.5+b,0],[7.6,19.6+b,0],1,.3); if(bk<best){best=bk;m=3} d=smin(d,bk,.4);
      for(const s of [-1,1]){
        const sh=[-1,17+b,s*4.8], tip=[-4.5,17+b+P.flap*6,s*13];
        const w=sdRC(x,y,z,sh,tip,2.8,1.4), w2=sdRC(x,y,z,[sh[0]-1.5,sh[1]-1.5,sh[2]],[tip[0]-2.5,tip[1]-3.5,tip[2]*.85],2.2,1);
        const wd=Math.min(w,w2); if(wd<best){best=wd;m=Math.abs(z)>10.5?3:0} d=smin(d,wd,1.2);
        const lg=sdRC(x,y,z,[.5,8+b,s*2],[1,4.6+b,s*2.2],.8,.6); if(lg<best){best=lg;m=2} d=smin(d,lg,.5);
      }
      const tl=sdRC(x,y,z,[-4,10+b,0],[-8.5,7+b,0],1.6,.6); if(tl<best){best=tl;m=3} d=smin(d,tl,.8);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.85,.05,s*.52];return {p:[.5+5.6*n[0],21+P.b+5.2*n[1],5.6*n[2]],n,w:2,blush:true}})},
    nose(P){return null}},

  windweasel:{keys:['base','belly','hard','accent'],zs:1.75,
    pose(f){const T=trot(f,2.2,1.4),hy=12+T.br*.35;
      return {...T,hy,legs:[[5,2.4,1],[-4.5,2.6,0]].flatMap(([x,z,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,5.5,s*z],[fx,fy,s*z]]})),
        tail:[[-7,8,0],[-11,9,T.sw*.3],[-14,12.5,T.sw*.6],[-14.5,17,T.sw*.8],[-12,20.5,T.sw*.6],[-8,21,T.sw*.3]]}},
    map(x,y,z,P){
      let best,m;
      // arched body, white chest, darker saddle stripes along the back
      let d=sdEll(x,y-(7.5+P.br*.2),z,7.6,4.4,4.2); best=d; m=y<6||x>4.5&&y<9?1:0;
      if(m===0&&y>9.5&&Math.sin(x*1.3)>.55)m=2;
      const nk=sdRC(x,y,z,[5,8.5,0],[8.5,P.hy-2,0],3.4,3); if(nk<best){best=nk;m=x>6.5&&y<P.hy-2.5?1:0} d=smin(d,nk,2);
      const hy=P.hy, h=sdEll(x-9.5,y-hy,z,5,4.6,4.9); if(h<best){best=h;m=0} d=smin(d,h,2);
      for(const s of [-1,1]){const ck=noiseBump(sdEll(x-10.5,y-(hy-2.2),z-s*3.4,2.6,2,2),x,y,z,1.2,.8,s*5);if(ck<best){best=ck;m=1}d=smin(d,ck,1)}
      const sn=sdEll(x-13.8,y-(hy-1.2),z,2.2,1.8,2.1); if(sn<best){best=sn;m=1} d=smin(d,sn,1.2);
      // big round ears with mint inner
      for(const s of [-1,1]){const e=sdEll(x-8.3,y-(hy+4.4),z-s*3.4,1.4,2.6,2.3);if(e<best){best=e;m=x>8.9&&Math.abs(z)<4.4&&Math.abs(z)>2.4?3:0}d=smin(d,e,.8)}
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],1.6,1.4);if(v<best){best=v;m=0}d=smin(d,v,1)}
      // crescent wind tail curling over the back: mint tip glows
      const tp=P.tail; for(let i=0;i<5;i++){const v=noiseBump(sdRC(x,y,z,tp[i],tp[i+1],3-i*.35,2.6-i*.35),x,y,z,.8,.8,i);if(v<best){best=v;m=i===4?4:i>=2?3:0}d=smin(d,v,1.4)}
      // wind chime under the chin: mint bell on a cord + paper strip
      const bell=sdEll(x-11,y-(hy-6),z,1.5,1.6,1.5); if(bell<best){best=bell;m=4} d=Math.min(d,bell);
      const strip=sdRC(x,y,z,[11,hy-7.5,0],[11.4,hy-10,0],.5,.5); if(strip<best){best=strip;m=1} d=Math.min(d,strip);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.66,.22,s*.72];return {p:[9.5+5*n[0],P.hy+4.6*n[1],4.9*n[2]],n,w:2,blush:true}})},
    nose(P){return [16,P.hy-.8,0]}},

  shardcrab:{zs:1.8,keys:['base','belly','hard','dark'],
    pose(f){const T=trot(f,1.4,1.2);return {...T,
      legs:[2.5,-.5,-3.5].flatMap((x,i)=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,i%2===0);return [[x,5.5,s*7.5],[fx-1,fy-.9,s*12]]}))}},
    map(x,y,z,P){
      let best,m; const lb=P.br*.3;
      let d=sdEll(x,y-(6.5+lb),z,7.2,4.2,9.2); best=d; m=y<5.2?1:0;
      for(const [cx,cy,cz,r] of [[0,10.5,-3.2,3],[-1,11,3,3.3],[2.5,11.5,0,2.6],[-3,10,0,2.4]]){let v=sdEll(x-cx,y-(cy+lb),z-cz,r*1.1,r*.9,r);v=v<1?v+(vnoise(x*.8+cx,y*.8,z*.8)-.5)*.9:v;if(v<best){best=v;m=2}d=smin(d,v,.6)}
      for(const s of [-1,1]){
        const ar=sdRC(x,y,z,[4,6.5+lb,s*7],[8.5,7.5+lb,s*9],1.6,1.4); if(ar<best){best=ar;m=0} d=smin(d,ar,1);
        const cl=sdEll(x-11.5,y-(8.5+lb),z-s*9.5,3.6,2.8,2.4); if(cl<best){best=cl;m=0} d=smin(d,cl,1);
        const ct=sdEll(x-14.5,y-(9.6+lb),z-s*9.5,1.8,1.2,1.4); if(ct<best){best=ct;m=3} d=smin(d,ct,.6);
        const st=sdRC(x,y,z,[5,8.5+lb,s*2.4],[6,12+lb,s*2.8],.7,.6); if(st<best){best=st;m=0} d=smin(d,st,.4);
        const eb=sdEll(x-6.2,y-(12.8+lb),z-s*2.9,1.6,1.6,1.6); if(eb<best){best=eb;m=1} d=smin(d,eb,.4);
      }
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],1.1,.7);if(v<best){best=v;m=0}d=smin(d,v,.8)}
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.75,.3,s*.6],lb=P.br*.3;return {p:[6.2+1.6*n[0],12.8+lb+1.6*n[1],s*2.9+1.6*n[2]],n,w:1}})},
    nose(P){return null}},

  glowmoth:{zs:1.4,keys:['base','soft','hard','hard'],
    pose(f){return fly(f)},
    map(x,y,z,P){
      let best,m; const b=P.b;
      let d=noiseBump(sdEll(x,y-(13+b),z,5.2,5.4,4.6),x,y,z,1.1,.9); best=d; m=0;
      const hd=noiseBump(sdEll(x-4.8,y-(16.5+b),z,3.9,3.7,3.9),x,y,z,1.1,.8,4); if(hd<best){best=hd;m=0} d=smin(d,hd,1.6);
      for(const s of [-1,1]){
        const an=sdRC(x,y,z,[6,19.5+b,s*1.4],[7.5,25+b,s*4.2],.9,.6); if(an<best){best=an;m=2} d=smin(d,an,.5);
        const af=sdEll(x-7.2,y-(23.5+b),z-s*3.6,1.4,2.6,.9); if(af<best){best=af;m=2} d=smin(d,af,.5);
        const az=Math.abs(z), wy=y-(16+b)-(az-4)*P.flap*.55;
        const root=sdRC(x,y,z,[-.5,14.5+b,s*2.5],[-1.2,15.5+b+P.flap*1.2,s*5.5],1.7,1.1); if(root<best){best=root;m=0} d=smin(d,root,1.6);
        const w=sdEll(x+1.5,wy,az-8,6.2,5.4,1); if(w<best){best=w;const rr=Math.hypot((x+1.5)/6.2,wy/5.4,(az-8)/3.5);m=rr>.9?4:rr>.55&&vnoise(x*.9,wy*.9,az)>.62?2:1} d=smin(d,w,1.8);
        const w2=sdEll(x+3.5,wy+4.5,az-6.5,3.6,3,.9); if(w2<best){best=w2;m=3} d=smin(d,w2,1.4);
      }
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.8,.15,s*.58];return {p:[4.8+3.9*n[0],16.5+P.b+3.7*n[1],3.9*n[2]],n,w:2}})},
    nose(P){return null},
    fx(P){return [{p:[-2,10+P.b,0],kind:'dust'}]}},

  mossdeer:{zs:1.25,keys:['base','belly','hard','dark'],
    pose(f){const T=trot(f,2.8,1.8),hy=24+T.br*.35;
      return {...T,hy,legs:[[5.8,2.8,1.5,1],[-6,3,1.7,0]].flatMap(([x,z,r,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,12,s*z],[fx,fy,s*z],r+.4,r]}))}},
    map(x,y,z,P){
      let best,m;
      let d=sdEll(x,y-(14+P.br*.2),z,9,5.4,5); best=d; m=y<12?1:0;
      const nk=sdRC(x,y,z,[6,15,0],[9,P.hy-2,0],3.1,2.4); if(nk<best){best=nk;m=x>7.5&&y<P.hy-4?1:0} d=smin(d,nk,2);
      const hy=P.hy, h=sdEll(x-10,y-hy,z,4.6,4,4.2); if(h<best){best=h;m=0} d=smin(d,h,1.6);
      const sn=sdEll(x-13.6,y-(hy-1.4),z,2.5,2,2.2); if(sn<best){best=sn;m=1} d=smin(d,sn,1.2);
      for(const s of [-1,1]){
        const e=sdEll(x-8.5,y-(hy+2.5),z-s*4.4,1.2,1,2.4); if(e<best){best=e;m=0} d=smin(d,e,.6);
        for(const [a,b2,r1,r2] of [[[9.5,hy+3.5,s*1.8],[8.2,hy+9,s*3.8],1,.7],[[8.6,hy+7,s*3.2],[11.2,hy+10,s*4.4],.7,.5],[[8.2,hy+9,s*3.8],[6,hy+11.5,s*5.8],.7,.5]]){
          const v=sdRC(x,y,z,a,b2,r1,r2); if(v<best){best=v;m=2} d=Math.min(d,v);}
        for(const q of [[11.2,hy+10.2,s*4.4],[6,hy+11.7,s*5.8]]){const v=sdEll(x-q[0],y-q[1],z-q[2],1.1,1.1,1.1);if(v<best){best=v;m=10}d=Math.min(d,v)}
      }
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],l[2],l[3]);if(v<best){best=v;m=y<2.2?3:0}d=smin(d,v,1.2)}
      const tl=sdEll(x+9.5,y-16,z,1.6,2,1.4); if(tl<best){best=tl;m=1} d=smin(d,tl,.8);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.5,.2,s*.84];return {p:[10+4.6*n[0],P.hy+4*n[1],4.2*n[2]],n,w:2}})},
    nose(P){return [16,P.hy-1,0]}},

  stonehound:{zs:1.7,keys:['base','belly','hard','dark'],eye:{5:[128,232,255],6:[240,255,255],7:[60,150,210]},eyeGlow:true,
    pose(f){const T=trot(f,1.8,1.3),hy=15+T.br*.3;
      return {...T,hy,legs:[[5.5,3.2,1],[-5.5,3.2,0]].flatMap(([x,z,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [fx,fy-1.7,s*z]}))}},
    map(x,y,z,P){
      let best,m;
      let d=sdRB(x,y-(10.5+P.br*.2),z,8,4.4,4.6,1.4); best=d; m=0;
      const hy=P.hy, h=sdRB(x-10,y-hy,z,4.4,4,4.2,1.1); if(h<best){best=h;m=0} d=smin(d,h,1);
      const sn=sdRB(x-14.2,y-(hy-1.6),z,2.2,1.9,2.6,.6); if(sn<best){best=sn;m=1} d=smin(d,sn,.6);
      for(const s of [-1,1]){const e=sdRB(x-8.4,y-(hy+4.8),z-s*2.9,1,1.6,1.2,.3);if(e<best){best=e;m=0}d=smin(d,e,.5)}
      for(const l of P.legs){const v=sdRB(x-l[0],y-(4+l[1]),z-l[2],1.8,4,1.8,.5);if(v<best){best=v;m=y<1.6+l[1]?3:0}d=smin(d,v,.8)}
      const tl=sdRB(x+9.5,y-14,z,1.2,2,1.2,.4); if(tl<best){best=tl;m=0} d=smin(d,tl,.6);
      if(m===0&&best<.3){const side=Math.abs(z)>4.2&&y>7&&y<14.5,band=((Math.floor((x+30)/3)+Math.floor(y/2.5))%4===0)&&Math.abs(((x+30)%3)-1.5)<.55;
        if(side&&Math.abs(y-11)<.5&&Math.abs(x)<5.5&&((Math.floor(x+30))%3!==0))m=4; if(x>13.7&&y>hy+1&&y<hy+2.6&&Math.abs(z)<.8)m=4;}
      if(m===0&&y>13.5&&x<6)m=2;
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>({p:[14.4,P.hy+.8,s*2],n:[.86,.1,s*.5],w:2}))},
    nose(P){return [16.4,P.hy-1,0]}},
  /* ===== starters (chapter 1): 爐芯獾 fire, 苗翼蜥 plant, 雲絮羊 thunder ===== */
  hearthbadger:{zs:1.8,keys:['base','belly','dark','hard'],
    pose(f){const T=trot(f,1.8,1.1),hy=9.6+T.br*.3;
      return {...T,hy,legs:[[5,3.8,2.2,1],[-5,4,2.4,0]].flatMap(([x,z,r,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,5,s*z],[fx,fy,s*z],r+.2,r]})),
        tail:[[-8,8.5,0],[-11,10.5,T.sw*.3]]}},
    map(x,y,z,P){
      let best,m;
      let d=sdEll(x,y-(8.4+P.br*.2),z,8.6,6.8,7.4); best=d; m=0;
      const hy=P.hy, h=sdEll(x-9,y-hy,z,5.4,4.6,5.6); if(h<best){best=h;m=0} d=smin(d,h,2.5);
      const sn=sdEll(x-13.4,y-(hy-1.4),z,2.8,2.1,2.6); if(sn<best){best=sn;m=1} d=smin(d,sn,1.5);
      for(const s of [-1,1]){const e=sdEll(x-7.6,y-(hy+4),z-s*4,1.7,1.7,1.1);if(e<best){best=e;m=2}d=smin(d,e,.6)}
      if(m===0&&x>5){const az=Math.abs(z);if(az<1.3&&y>hy-1.5)m=1;else if(az>2&&az<3.7&&y>hy-1.2&&x>8)m=2}
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],l[2],l[3]);if(v<best){best=v;m=2}d=smin(d,v,1.4)}
      const tp=P.tail,tl=sdRC(x,y,z,tp[0],tp[1],2.1,1.4); if(tl<best){best=tl;m=0} d=smin(d,tl,1.2);
      // the lantern-wick ember on the chest, held in a little brass ring
      const ring=sdEll(x-9.6,y-4.6,z,.9,2.6,2.6); if(ring<best){best=ring;m=10} d=smin(d,ring,.4);
      const core=sdEll(x-10.6,y-4.6,z,1.7,1.9,1.7); if(core<best){best=core;m=4} d=Math.min(d,core);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.62,.22,s*.74];return {p:[9+5.4*n[0],P.hy+4.6*n[1],5.6*n[2]],n,w:2,blush:true}})},
    nose(P){return [16.2,P.hy-1,0]},
    fx(P){const t=P.tail[1];return [{p:[t[0]-1,t[1]+2,t[2]],kind:'ember'}]}},

  sproutwing:{zs:1.8,keys:['base','belly','soft','hard'],
    pose(f){const T=trot(f,2,1),hy=8.6+T.br*.3,w=T.walk?Math.sin(T.ph)*.8:0;
      return {...T,hy,w,legs:[[4,4,1.4,1],[-3.5,4,1.5,0]].flatMap(([x,z,r,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,4.4,s*z],[fx,fy-.4,s*(z+1.6)],r+.2,r]})),
        tail:[[-6,5,0],[-10,4.2,T.sw*.6+w],[-14,3.6,T.sw*1.2+w*2],[-17,5.2,T.sw*1.6+w*2.5]],flap:T.walk?Math.sin(T.ph*2)*.8:T.br*.3}},
    map(x,y,z,P){
      let best,m;
      let d=sdEll(x,y-(6+P.br*.2),z-P.w*.3,7,4,4.4); best=d; m=y<4.6?1:0;
      const hy=P.hy, h=sdEll(x-8.5,y-hy,z,4.8,4.2,4.6); if(h<best){best=h;m=y<hy-1.6&&x>9?1:0} d=smin(d,h,2);
      const sn=sdEll(x-12,y-(hy-1),z,2.6,2,3); if(sn<best){best=sn;m=0} d=smin(d,sn,1.4);
      const tp=P.tail,tr=[2.4,1.8,1.2,.6]; for(let i=0;i<3;i++){const v=sdRC(x,y,z,tp[i],tp[i+1],tr[i],tr[i+1]);if(v<best){best=v;m=0}d=smin(d,v,1.5)}
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],l[2],l[3]);if(v<best){best=v;m=0}d=smin(d,v,1)}
      // sprout on the head: a stem and two leaves
      const st=sdRC(x,y,z,[8,hy+3.6,0],[7.6,hy+6.4,0],.55,.4); if(st<best){best=st;m=2} d=smin(d,st,.4);
      for(const s of [-1,1]){const v=sdEll(x-7.6+s*.4,y-(hy+6.8+(s>0?.4:0)),z-s*1.9,1.3,.55,2.1);if(v<best){best=v;m=2}d=Math.min(d,v)}
      // pea-pod wings on the back, with the peas showing as bumps
      for(const s of [-1,1]){const a=[1,9.2+P.flap*.3,s*2.4],b=[-5,13.4+P.flap,s*5.2];
        const v=sdRC(x,y,z,a,b,1.9,1.1); if(v<best){best=v;m=3} d=smin(d,v,.8);
        for(const t of [.25,.5,.75]){const c=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+.6,a[2]+(b[2]-a[2])*t+s*.5];const p=sdEll(x-c[0],y-c[1],z-c[2],1.2,1.1,1.2);if(p<best){best=p;m=10}d=Math.min(d,p)}}
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.55,.32,s*.78];return {p:[8.5+4.8*n[0],P.hy+4.2*n[1],4.6*n[2]],n,w:3,blush:true}})},
    nose(P){return null}},

  cloudlamb:{zs:1.6,keys:['base','belly','dark','hard'],
    pose(f){const T=trot(f,1.6,1.3),hy=11+T.br*.3;
      return {...T,hy,legs:[[3.6,3.4,1.25,1],[-3.6,3.4,1.25,0]].flatMap(([x,z,r,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,5.6,s*z],[fx,fy-.5,s*z],r+.1,r]}))}},
    map(x,y,z,P){
      let best=1e9,m=1,d=1e9; const b=P.br*.25;
      // the fleece is a thunder cloud: lumpy balls blended together, darker on the underside
      for(const [cx,cy,cz,r] of CLOUD){const v=noiseBump(sdEll(x-cx,y-cy-b,z-cz,r,r*.9,r*1.12),x,y,z,.55,1.3,4);d=d<1e8?smin(d,v,1.6):v}
      best=d; m=y<7.4+b+(vnoise(x*.5,z*.5,3)-.5)*1.6?3:1;
      const hy=P.hy, h=sdEll(x-8.2,y-hy,z,3.7,3.4,3.2); if(h<best){best=h;m=0} d=smin(d,h,1.2);
      const sn=sdEll(x-10.6,y-(hy-1.3),z,1.9,1.6,2.1); if(sn<best){best=sn;m=0} d=smin(d,sn,1);
      const tf=noiseBump(sdEll(x-7.2,y-(hy+3),z,2.7,1.8,2.7),x,y,z,.7,1,2); if(tf<best){best=tf;m=1} d=smin(d,tf,.8);
      for(const s of [-1,1]){const e=sdRC(x,y,z,[7,hy+1,s*2.6],[6.4,hy-.6,s*5],1,.5);if(e<best){best=e;m=0}d=smin(d,e,.5);
        // lightning-bolt horns
        const H=[[7.6,hy+2.4,s*2],[8.8,hy+4.8,s*3],[7.4,hy+6,s*3.5],[9,hy+9,s*4.3]];
        for(let i=0;i<3;i++){const v=sdRC(x,y,z,H[i],H[i+1],1-i*.15,.8-i*.15);if(v<best){best=v;m=4}d=Math.min(d,v)}}
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],l[2],l[3]);if(v<best){best=v;m=2}d=smin(d,v,.8)}
      const tl=noiseBump(sdEll(x+8,y-10,z,2.2,2,2.2),x,y,z,.7,1,6); if(tl<best){best=tl;m=1} d=smin(d,tl,1);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.7,.22,s*.68];return {p:[8.2+3.7*n[0],P.hy+3.4*n[1],3.2*n[2]],n,w:2,blush:true}})},
    nose(P){return [11.8,P.hy-1.4,0]},
    fx(P){return [{p:[-2,16+P.br*.25,4],kind:'zap'},{p:[3,15,-5],kind:'zap'}]}},
  /* ===== chapter 1 new species (新物種規格 v1, art 12/14) ===== */
  fluffbun:{zs:1.85,keys:['base','belly','hard','accent'],  // 絨蒲兔: round bunny, dandelion-puff ear tips and tail
    pose(f){return hop(f)},
    map(x0,y0,z0,P){
      const [x,y,z]=squash(x0,y0,z0,P);
      let best,m;
      let d=sdEll(x+.5,y-6.4,z,6.8,6,6.4); best=d; m=(x>3&&y<8)||y<2.2?1:0;
      const h=sdEll(x-4.6,y-11.6,z,5.2,4.8,5.1); if(h<best){best=h;m=0} d=smin(d,h,3);
      const mz=sdEll(x-8.8,y-10.4,z,2,1.8,2.6); if(mz<best){best=mz;m=1} d=smin(d,mz,1.6);
      for(const s of [-1,1]){
        const ear=sdRC(x,y,z,[3,15,s*2.1],[.8,21,s*3.4],1.7,1.2); if(ear<best){best=ear;m=y>15.5&&x>3-(y-15)*.37+.7?2:0} d=smin(d,ear,1);
        const pf=noiseBump(sdEll(x-.4,y-23,z-s*3.9,2.9,2.8,2.9),x,y,z,1.1,1.5,s*3); if(pf<best){best=pf;m=3} d=smin(d,pf,.8);
        const ff=sdEll(x-4.6,y-1.1,z-s*2.5,2,1.1,1.5); if(ff<best){best=ff;m=1} d=smin(d,ff,1);
        const hf=sdEll(x+3,y-1.5,z-s*4.4,3.4,1.6,2); if(hf<best){best=hf;m=0} d=smin(d,hf,1.4);
      }
      const tl=noiseBump(sdEll(x+7.2,y-7.6,z,2.7,2.7,2.7),x,y,z,1.1,1.3,8); if(tl<best){best=tl;m=3} d=smin(d,tl,1);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.62,.2,s*.76];return {p:[4.6+5.2*n[0],11.6*P.sq+P.jy+4.8*n[1],5.1*n[2]],n,w:2,blush:true}})},
    nose(P){return [10.6,10.9*P.sq+P.jy,0]},
    fx(P){return [{p:[0,26*P.sq+P.jy,-4],kind:'fluff'},{p:[-8.5,10+P.jy,2],kind:'fluff'}]}},
  rippleduck:{zs:2.05,keys:['base','belly','hard','accent'],  // 漣漪鴨: plump duck, ripple rings on the back, waddles
    pose(f){const walk=f>=4,ph=(f%4)/4*Math.PI*2;
      return {walk,br:Math.sin(ph),roll:walk?Math.sin(ph)*.2:Math.sin(ph)*.03,
        feet:[-1,1].map(s=>{const a=ph+(s>0?0:Math.PI);return walk?[.8+Math.sin(a)*1.8,Math.max(0,Math.cos(a))*1.4]:[.8,0]})}},
    map(x,y0,z0,P){
      const c=Math.cos(P.roll),sn=Math.sin(P.roll),y=y0*c+z0*sn,z=-y0*sn+z0*c;
      let best,m; const b=P.br*.15;
      let d=sdEll(x,y-(7.6+b),z,8.4,6,6.8); best=d; m=y<5.8||(x>4.5&&y<9)?1:0;
      if(m===0&&y>9.5+b){const r=Math.hypot(x+1.5,z);if(Math.sin(r*1.45)>.5)m=2}
      for(const s of [-1,1]){const w=sdEll(x+1.2,y-(8.6+b),z-s*6.1,5.6,3.3,1.5);if(w<best){best=w;m=x<-3.4?2:0}d=smin(d,w,1.2)}
      const tl=sdRC(x,y,z,[-6.5,9.5+b,0],[-10.4,12.6+b,0],2.6,.9); if(tl<best){best=tl;m=0} d=smin(d,tl,1.5);
      const hd=sdEll(x-5.6,y-(14.6+b),z,4.4,4.2,4); if(hd<best){best=hd;m=0} d=smin(d,hd,2.6);
      const bl=sdEll(x-10.2,y-(13.4+b),z,2.9,1,2.1); if(bl<best){best=bl;m=3} d=smin(d,bl,.8);
      for(let i=0;i<2;i++){const s=i?1:-1,[fx,fy]=P.feet[i];
        const lg=sdRC(x,y,z,[1,4.5,s*2.7],[fx,fy+1.2,s*2.8],1,.75); if(lg<best){best=lg;m=3} d=smin(d,lg,.8);
        const ft=sdEll(x-fx-1.1,y-fy-.6,z-s*2.9,2.3,.6,1.7); if(ft<best){best=ft;m=3} d=smin(d,ft,.6);}
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.48,.32,s*.82];return {p:[5.6+4.4*n[0],14.6+P.br*.15+4.2*n[1],4*n[2]],n,w:2,blush:true}})},
    nose(P){return null}},
  staticmouse:{zs:2.15,keys:['base','belly','hard','accent'],  // 靜電絨鼠: fur standing on end, sparking tail tip
    pose(f){const T=trot(f,1.5,1.1),hy=8.6+T.br*.3;
      return {...T,hy,legs:[[3.2,2.2,1],[-2.6,2.6,0]].flatMap(([x,z,fr])=>[-1,1].map(s=>{const [fx,fy]=T.step(x,s,fr);return [[x,4,s*z],[fx,fy-.6,s*z]]})),
        tail:[[-5.2,4.6,0],[-9,5.4,T.sw*.2],[-11.4,8.6,T.sw*.5],[-10.6,12.6,T.sw*.7]]}},
    map(x,y,z,P){
      let best,m; const b=P.br*.2;
      let d=noiseBump(sdEll(x+.4,y-(6+b),z,6,5.2,5),x,y,z,.75,1.7); best=d; m=y<3.6||(x>3.8&&y<6.5)?1:0;
      for(const [cx,cy,cz,tx,ty,tz] of [[1.5,10,0,0,13.8,0],[-1,10,-1.6,-3,13,-2.6],[-1,10,1.6,-3,13,2.6],[-3.5,9,0,-6,11.6,0]]){
        const t=sdRC(x,y,z,[cx,cy+b,cz],[tx,ty+b,tz],1.5,.25); if(t<best){best=t;m=0} d=smin(d,t,1)}
      const hy=P.hy,h=noiseBump(sdEll(x-5.2,y-hy,z,4.3,3.8,4),x,y,z,1,.9,4); if(h<best){best=h;m=0} d=smin(d,h,2);
      const sn=sdEll(x-8.8,y-(hy-1),z,1.9,1.5,1.7); if(sn<best){best=sn;m=1} d=smin(d,sn,1.2);
      for(const s of [-1,1]){const e=sdEll(x-3.6,y-(hy+4.2),z-s*3.4,1,2.8,2.6);if(e<best){best=e;m=x>4.1?2:0}d=smin(d,e,.7)}
      for(const l of P.legs){const v=sdRC(x,y,z,l[0],l[1],1.1,.9);if(v<best){best=v;m=1}d=smin(d,v,.8)}
      const tp=P.tail; for(let i=0;i<3;i++){const v=sdRC(x,y,z,tp[i],tp[i+1],.75-i*.1,.6-i*.1);if(v<best){best=v;m=2}d=smin(d,v,.5)}
      const tb=sdEll(x-tp[3][0],y-tp[3][1]-.6,z-tp[3][2],1.6,1.6,1.6); if(tb<best){best=tb;m=4} d=smin(d,tb,.5);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.62,.26,s*.74];return {p:[5.2+4.3*n[0],P.hy+3.8*n[1],4*n[2]],n,w:2,blush:true}})},
    nose(P){return [10.6,P.hy-.9,0]},
    fx(P){const t=P.tail[3];return [{p:[t[0],t[1]+2,t[2]],kind:'zap'}]}},
  tideshell:{zs:2.1,keys:['base','belly','hard','accent'],  // 潮殼蝸: snail with a spiral crystal shell, water turning inside
    pose(f){const walk=f>=4,ph=(f%4)/4*Math.PI*2;return {walk,br:Math.sin(ph),st:walk?Math.sin(ph)*.9:Math.sin(ph)*.2,sh:walk?Math.cos(ph)*.4:0}},
    map(x,y,z,P){
      let best,m; const st=P.st;
      let d=sdEll(x-1-st*.5,y-2.4,z,11+st,2.6,4.4); best=d; m=y<1.3?1:0;
      const nk=sdRC(x,y,z,[5.5,3.2,0],[10.4+st,7.6,0],3.2,2.5); if(nk<best){best=nk;m=0} d=smin(d,nk,2);
      for(const s of [-1,1]){
        const sk=sdRC(x,y,z,[10.2+st,9,s*1.3],[11.4+st,13.2,s*2.5],.65,.5); if(sk<best){best=sk;m=0} d=smin(d,sk,.6);
        const tb=sdEll(x-11.5-st,y-13.8,z-s*2.6,1.7,1.7,1.7); if(tb<best){best=tb;m=0} d=smin(d,tb,.4);
        const tn=sdRC(x,y,z,[12+st,5.6,s*1.6],[14+st,4.6,s*2.6],.5,.35); if(tn<best){best=tn;m=0} d=smin(d,tn,.4);
      }
      // spiral crystal shell: a dark groove winds in to a glowing pool of water at the centre
      const u=x+2+P.sh,v=y-11.2,sh=sdEll(u,v,z,7.6,7.4,5.3);
      if(sh<best){best=sh;const r=Math.hypot(u,v),a=Math.atan2(v,u)/(Math.PI*2);const q=((r/2.5+a)%1+1)%1;
        m=r<1.9&&Math.abs(z)>3?4:q<.2?2:3}
      d=smin(d,sh,1.2);
      MAT=m; return d;},
    eyes(P){return [-1,1].map(s=>{const n=[.75,.15,s*.64];return {p:[11.5+P.st+1.7*n[0],13.8+1.7*n[1],s*2.6+1.7*n[2]],n,w:1}})},
    nose(P){return null},
    fx(P){return [{p:[-3,20,2],kind:'bubble'}]}},
};
const CLOUD=[[0,8.8,0,6.8],[3.4,9.6,0,5],[-3.4,9.6,0,5.4],[0,12.4,0,5.2],[1.6,8.8,4.8,4.6],[1.6,8.8,-4.8,4.6],[-2.6,8.4,4.8,4.6],[-2.6,8.4,-4.8,4.6],[-5.6,10,0,3.4]];
function fly(f){const walk=f>=4,i=f%4;return {walk,flap:[1,.25,-.7,.25][i],b:(walk?[0,.6,1,.6]:[0,.4,.8,.4])[i]}}
function sdRB(px,py,pz,bx,by,bz,r){const qx=Math.abs(px)-bx+r,qy=Math.abs(py)-by+r,qz=Math.abs(pz)-bz+r;return Math.hypot(Math.max(qx,0),Math.max(qy,0),Math.max(qz,0))+Math.min(Math.max(qx,qy,qz),0)-r}
const SPOTS=[];{for(let i=0;i<9;i++){const a=i*2.39996,r=Math.sqrt((i+.5)/9)*.92;const dx=Math.cos(a)*r,dz=Math.sin(a)*r;const dy=Math.sqrt(Math.max(0,1-dx*dx-dz*dz));SPOTS.push([dx*10.5,18.5+dy*6.6,dz*10.5])}}
/* 蕈音 (菇林憶歌 quest, art line 12/15): a 菌傘仔 Vera raised. Same body; a faded cloth strip tied round the cap (a bit
   crooked: 「歪了。算了，歪的比較可愛。」) with the knot and two tails at the back, and every other cap spot glowing
   pale green. Its girl form (菌林隱者) is the hand-drawn sheet: PixelBeast(…, 'shino', pal, 0, evo = true). */
SPECS.shino={...SPECS.mushkin,
  map(x0,y0,z0,P){
    let d=SPECS.mushkin.map(x0,y0,z0,P),m=MAT;
    const [x,y,z]=squash(x0,y0,z0,P);
    if(m===3&&d<.8){for(let i=0;i<SPOTS.length;i++){if(i%3===2)continue;const q=SPOTS[i];if(Math.hypot(x-q[0],y-q[1],z-q[2])<2.3){m=4;break}}}
    const yb=y-16.9-.11*z+.05*x;                                    // the strip, tied a little crooked
    const band=Math.max(sdEll(x,y-18.5,z,10.95,7.05,10.95),Math.abs(yb)-.75);
    if(band<d+.25){m=10} d=Math.min(d,band);
    const k=[-9.9,16.6-.11*4.6,4.6];                                 // the knot at the back
    const kn=sdEll(x-k[0],y-k[1],z-k[2],1.3,1.2,1.3); if(kn<d){m=10} d=Math.min(d,kn);
    for(const [ex,ey,ez,r] of [[-11.6,10.8,7.2,.62],[-11,11.6,2.6,.55]]){
      const t=sdRC(x,y,z,k,[ex,ey,ez],.85,r); if(t<d){m=10} d=Math.min(d,t);}
    MAT=m; return d;},
  fx(P){return [{p:[0,26+P.jy,0],kind:'mote'},{p:[-6,20+P.jy,6],kind:'mote'}]}};

function cam(yaw){const p=.42,cp=Math.cos(p),sp=Math.sin(p),sa=Math.sin(yaw),ca=Math.cos(yaw);
  return {v:[sa*cp,sp,ca*cp],r:[ca,0,-sa],u:[-sp*sa,cp,-sp*ca]}}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

/* geometry pass -> per-pixel material + tone (colour applied later so palettes swap instantly) */
function renderBeast(spec,yaw,f){
  ZS=spec.zs||1.3;
  const P=spec.pose(f),{v,r,u}=cam(yaw),map=spec.map;
  const L=[-.55*r[0]+.75*u[0]+.5*v[0],-.55*r[1]+.75*u[1]+.5*v[1],-.55*r[2]+.75*u[2]+.5*v[2]];const ll=Math.hypot(...L);L[0]/=ll;L[1]/=ll;L[2]/=ll;
  const mat=new Int8Array(S*S).fill(-1),tone=new Int8Array(S*S),dep=new Float32Array(S*S).fill(1e9);
  for(let py=0;py<S;py++)for(let px=0;px<S;px++){
    const sx=(px+.5-OX)/ZS,sy=(OY-(py+.5))/ZS;
    const ox=r[0]*sx+u[0]*sy+v[0]*40,oy=r[1]*sx+u[1]*sy+v[1]*40,oz=r[2]*sx+u[2]*sy+v[2]*40;
    let t=0,hit=false;
    for(let i=0;i<70;i++){const d=map(ox-v[0]*t,oy-v[1]*t,oz-v[2]*t,P);if(d<.04){hit=true;break}t+=Math.max(d*.8,.02);if(t>80)break}
    if(!hit)continue;
    const x=ox-v[0]*t,y=oy-v[1]*t,z=oz-v[2]*t; map(x,y,z,P); const m=MAT; const e=.25;
    let nx=map(x+e,y,z,P)-map(x-e,y,z,P),ny=map(x,y+e,z,P)-map(x,y-e,z,P),nz=map(x,y,z+e,P)-map(x,y,z-e,P);
    const nl=Math.hypot(nx,ny,nz)||1;nx/=nl;ny/=nl;nz/=nl;
    const lam=nx*L[0]+ny*L[1]+nz*L[2];
    const ao=.6+.4*Math.min(1,Math.max(0,map(x+nx*2.5,y+ny*2.5,z+nz*2.5,P)/2.5));
    let s=(lam*.5+.5)*ao+(y-12)*.005+bayer(px,py)*.035;
    const k=py*S+px; mat[k]=m; dep[k]=t;
    tone[k]=s<.36?0:s<.5?1:s<.68?2:s<.84?3:4;
  }
  /* selective outline + crease lines */
  const out=tone.slice();
  for(let py=0;py<S;py++)for(let px=0;px<S;px++){const k=py*S+px;if(mat[k]<0)continue;
    const E=(x,y)=>x<0||y<0||x>=S||y>=S||mat[y*S+x]<0;
    if(E(px,py+1)||E(px+1,py))out[k]=0;
    else if(E(px,py-1)||E(px-1,py))out[k]=Math.min(1,tone[k]);
    else{for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const q=(py+dy)*S+px+dx;if(dep[q]<dep[k]-3){out[k]=Math.max(0,tone[k]-2);break}}}
  }
  /* face: animal eyes + nose, placed on the 3D head and depth-tested */
  const proj=p=>[Math.floor(dot(p,r)*ZS+OX),Math.floor(OY-dot(p,u)*ZS),40-dot(p,v)];
  const vis=(p,n,lim)=>{const f=dot(n,v);if(f<lim)return null;const [qx,qy,qt]=proj(p);const k=qy*S+qx;if(qx<0||qy<0||qx>=S||qy>=S||mat[k]<0||Math.abs(dep[k]-qt)>(spec.fierce?3.2:2.2))return null;return [qx,qy,f]};
  const set=(x,y,c)=>{if(x>=0&&y>=0&&x<S&&y<S&&mat[y*S+x]>=0){mat[y*S+x]=c}};
  for(const E of spec.eyes(P)){
    const q=vis(E.p,E.n,.12);if(!q)continue;
    const [ex,ey,f]=q,w=f>.5?E.w:Math.max(1,E.w-1);
    // eyes grow outward from their anchor pixel, so the two eyes mirror each other in every view
    const c0=[E.p[0],E.p[1],0],out=dot(E.p,r)>=dot(c0,r),dx=out?1:-1;
    if(spec.fierce){ // evolved: slanted top toward the nose, glowing iris underneath
      for(let i=0;i<w;i++){const X=ex+dx*i,inner=i===0;if(!inner)set(X,ey-2,5);set(X,ey-1,5);set(X,ey,4);set(X,ey+1,i===w-1||i===0?5:4)}
      set(ex+dx*(w-1),ey-1,6);
    } else {
      for(let i=0;i<w;i++){const X=ex+dx*i;set(X,ey-2,5);set(X,ey-1,5);set(X,ey,5);set(X,ey+1,7);if(w>2)set(X,ey-3,5)}
      if(w>=2)set(ex+dx*(w-1),ey-1,6);
    }
    if(E.blush&&!spec.fierce){if(f>.3)set(ex+dx*w,ey+2,8);}
  }
  const np=spec.nose(P); if(np){const nq=vis(np,[1,0,0],-.25); if(nq){const [x,y]=nq;mat[y*S+x]=9;if(dot([1,0,0],v)>.8&&x+1<S)mat[y*S+x+1]=9}}
  const fx=(spec.fx?spec.fx(P):[]).map(F=>{const q=proj(F.p),k=q[1]*S+q[0];
    const behind=q[0]>=0&&q[1]>=0&&q[0]<S&&q[1]<S&&mat[k]>=0&&dep[k]<q[2]-2; return {...F,x:q[0],y:q[1],behind}});
  return {mat,tone:out,fx};
}
/** 森冠巨龜 (12/16): render one sprite on a bigger grid (size × size, feet at row oy) without touching the 64 grid every
 *  other species uses; S/OX/OY are swapped only for this synchronous call */
export function renderGrid(spec: any, pal: any, yaw: number, f: number, size: number, oy: number) {
  const s0 = S, ox0 = OX, oy0 = OY; S = size; OX = size >> 1; OY = oy;
  try { return paint(renderBeast(spec, yaw, f), spec, pal); } finally { S = s0; OX = ox0; OY = oy0; }
}
/** SDF helpers for shapes defined outside this file (boss sprites) */
export const __px = { sdEll, sdRC, smin, noiseBump, vnoise, trot, setMat: (m: number) => { MAT = m; } };
const FIX={5:[42,20,8],6:[255,252,240],7:[150,78,30],8:[242,150,140],9:[40,22,18]};
function paint(g,spec,pal,fog=0){const R={};spec.keys.forEach((k,i)=>R[i]=ramp(pal[k]));R[4]=ramp(pal.glow);R[10]=ramp(pal.accent);
  const FX={...FIX,...(spec.eye||{}),...(fog?FOG_EYE:{})};
  /* 霧蝕獸: same body, recoloured into a cool fog ramp (25% of the original kept so the species still reads),
     dithered see-through holes, crystal-light eyes, and a faint self-glow so it never vanishes in the dark */
  const FR_=fog?ramp(rgbHex(hslRgb(fog,.5,.5))):null;
  const c=mk(S,S),x=c.getContext('2d'),im=x.createImageData(S,S),D=im.data;
  const gc=mk(S,S),gx=gc.getContext('2d'),gi=gx.createImageData(S,S),G=gi.data;
  for(let i=0;i<S*S;i++){const m=g.mat[i];if(m<0)continue;
    let col=(m<5||m===10)?R[m][g.tone[i]]:FX[m];
    const eye=m>=5&&m<=8;
    if(fog&&!eye&&m!==9){const f=FR_[g.tone[i]];col=[f[0]*.68+col[0]*.32|0,f[1]*.68+col[1]*.32|0,f[2]*.68+col[2]*.32|0];
      if(g.tone[i]>1&&bayer(i%S,(i/S)|0)>.3)continue;}
    D[i*4]=col[0];D[i*4+1]=col[1];D[i*4+2]=col[2];D[i*4+3]=255;
    if(m===4||(spec.eyeGlow||fog)&&(m===5||m===6||m===7)){G[i*4]=col[0];G[i*4+1]=col[1];G[i*4+2]=col[2];G[i*4+3]=255}
    else if(fog){G[i*4]=col[0]*.18;G[i*4+1]=col[1]*.18;G[i*4+2]=col[2]*.24;G[i*4+3]=255}}
  x.putImageData(im,0,0);gx.putImageData(gi,0,0);return {c,gc}}

/* ---------- particles ---------- */
const FIRE=['#fff6c8','#ffe27a','#ffb03a','#ff7a2a','#d8442a'];
const BLUE=['#f0ffff','#b8f0ff','#6cd4ff','#3a8ae8','#2a4ab8'];
const VIOLET=['#fff0ff','#e8c0ff','#c48cff','#9a5ae8','#5a2a9a'];
const DUST=['#ffffff','#fff6c0','#ffe07a','#e8b840','#a07820'];
const FLUFF=['#ffffff','#fffdf0','#f4f0dc','#dcd8c4','#b8b4a0'];
const SPORE=['#fff8ff','#e8d8ff','#c4a0ff','#a07ae0','#7a5ab8'];
const MOTE=['#f4fff0','#d4ffc8','#a8f0a0','#78d080','#4a9a5a'];
function flame(ctx,gctx,x,y,t,n,h,w,cols,seed){
  for(let i=0;i<n;i++){const ph=(t*1.3+i/n+h3(i,seed,1)*.5)%1;const sway=Math.sin(i*12.9+t*5+seed)*(1-ph)*w*.5;
    const px=Math.round(x+sway+(h3(i,seed,2)-.5)*w*(1-ph)),py=Math.round(y-ph*h*(.6+.4*h3(i,seed,3)));
    const ci=Math.min(4,Math.floor(ph*5)),sz=ph<.35?2:1;
    ctx.fillStyle=cols[ci];ctx.fillRect(px,py,sz,sz);
    if(gctx){gctx.fillStyle=cols[Math.min(4,ci+1)];gctx.fillRect(px-1,py-1,sz+2,sz+2)}}
  ctx.fillStyle=cols[0];ctx.fillRect(Math.round(x)-1,Math.round(y)-1,2,2);
}
function sparkle(ctx,gctx,x,y,t,n,h,w,cols,seed){
  for(let i=0;i<n;i++){const ph=(t*.7+i/n+h3(i,seed,1)*.4)%1;
    const px=Math.round(x+(h3(i,seed,2)-.5)*w+Math.sin(ph*6+i)*1.5),py=Math.round(y+4-ph*h);
    ctx.fillStyle=cols[1+(i%2)];ctx.fillRect(px,py,1,1);gctx.fillStyle=cols[2];gctx.fillRect(px,py,1,1)}
}
function bubble(ctx,gctx,x,y,t,seed,cols){const r=2+((seed+Math.floor(t*4))%2),yy=Math.round(y-(t%1)*3);
  for(let a=0;a<12;a++){const px=Math.round(x+Math.cos(a/12*6.283)*r),py=Math.round(yy+Math.sin(a/12*6.283)*r);ctx.fillStyle=a===8?cols[0]:cols[2];ctx.fillRect(px,py,1,1)}
  ctx.fillStyle=cols[0];ctx.fillRect(Math.round(x)-1,yy-1,1,1);gctx.fillStyle=cols[3];gctx.fillRect(Math.round(x)-1,yy-1,1,1);}
/* a small lightning crackle that flickers on and off between frames */
function zap(ctx,gctx,x,y,t,seed,big){const k=Math.floor(t*4+.01);if(h3(k,seed,4)<.3)return;
  let px=Math.round(x+(h3(seed,k,1)-.5)*(big?16:10)),py=Math.round(y-2);const n=big?7:5;
  for(let i=0;i<n;i++){ctx.fillStyle=i%2?'#fff6c8':'#ffe25a';ctx.fillRect(px,py,1,2);gctx.fillStyle='#ffd23a';gctx.fillRect(px-1,py,3,2);px+=(i+k)%2?1:-1;py+=2}}
function drawFx(ctx,gctx,F,t,seed){
  if(F.kind==='fire')flame(ctx,gctx,F.x,F.y,t,16,9,5,FIRE,seed);
  else if(F.kind==='ember')flame(ctx,gctx,F.x,F.y,t,8,5,3,FIRE,seed);
  else if(F.kind==='violet')flame(ctx,gctx,F.x,F.y,t,10,6,3.5,VIOLET,seed);
  else if(F.kind==='spore')sparkle(ctx,gctx,F.x,F.y,t,7,12,16,SPORE,seed);
  else if(F.kind==='mote')sparkle(ctx,gctx,F.x,F.y,t,5,12,18,MOTE,seed);
  else if(F.kind==='fluff')sparkle(ctx,gctx,F.x,F.y,t,6,14,14,FLUFF,seed);
  else if(F.kind==='dust')sparkle(ctx,gctx,F.x,F.y+8,t,8,-10,14,DUST,seed);
  else if(F.kind==='bubble')bubble(ctx,gctx,F.x,F.y,t,seed,BLUE);
  else if(F.kind==='zap')zap(ctx,gctx,F.x,F.y,t,seed,F.big);
}

const DIRS = 8, FR = 8;
type Atlas = { map: THREE.Texture; emi: THREE.Texture; base: HTMLCanvasElement; glow: HTMLCanvasElement; subs: THREE.Texture[]; done: boolean; drawn: Uint8Array; q?: (() => void)[] };
const cache: Record<string, Atlas> = {};

/* Rendering a sheet (8 directions x 8 frames of ray-marched sprites) is heavy, so it no longer blocks loading:
   each sheet is drawn a frame at a time in the background, and once finished it is stored in IndexedDB so the
   next visit loads it in a few milliseconds. The cache key includes a hash of this file, so any art change
   invalidates it automatically. */
declare const __PB_HASH__: string;
const VER = typeof __PB_HASH__ === 'string' ? __PB_HASH__ : 'dev';
// one queue per sheet, served round-robin so every beast on screen fills in at the same pace
const queues: (() => void)[][] = []; let pumping = false; const dirty = new Set<Atlas>();
function pump() {
  const t = performance.now();
  while (queues.length && performance.now() - t < 12) {
    const q = queues.shift()!; q.shift()!();
    if (q.length) queues.push(q);
  }
  for (const a of dirty) touch(a); dirty.clear();
  if (queues.length) setTimeout(pump, 0); else pumping = false;
}
/** a UI card wants this sheet now (圖鑑, data card): its queue moves to the front */
export function hurry(a: { q?: (() => void)[] }) { const i = a.q ? queues.indexOf(a.q) : -1; if (i > 0) { queues.splice(i, 1); queues.unshift(a.q!); } }
function enqueue(list: (() => void)[]) { queues.push(list); if (!pumping) { pumping = true; setTimeout(pump, 0); } }
let dbP: Promise<IDBDatabase | null> | null = null;
function db() {
  return dbP ??= new Promise(res => {
    try { const r = indexedDB.open('bf-sprites', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); }
  });
}
async function idbGet(k: string): Promise<{ base: Blob; glow: Blob } | undefined> {
  const d = await db(); if (!d) return undefined;
  return new Promise(res => { try { const q = d.transaction('s').objectStore('s').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } catch { res(undefined); } });
}
async function idbPut(k: string, v: { base: Blob; glow: Blob }) {
  const d = await db(); if (!d) return;
  try { d.transaction('s', 'readwrite').objectStore('s').put(v, k); } catch { /* full or blocked: just render next time */ }
}
const blobOf = (c: HTMLCanvasElement) => new Promise<Blob | null>(res => c.toBlob(res));
function touch(a: Atlas) { a.map.needsUpdate = a.emi.needsUpdate = true; for (const t of a.subs) t.needsUpdate = true; }

/* ===== evolved forms: each species keeps its body and gains the features its codex blurb promises.
   add(): extra shapes [d, material, blend]; glow: a material that turns into glowing material 4; zs grows 15%. ===== */
type EvoShape = [number, number, number];
const EVO: Record<string, { keepEyes?: boolean; add?: (x: number, y: number, z: number, P: any) => EvoShape[]; glow?: number; fx?: (P: any) => any[] }> = {
  emberfox: { // three tails and a flame mane
    add(x, y, z, P) { const o: EvoShape[] = [], tp = P.tail;
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const a = tp[i], b = tp[i + 1], ka = i * 2.6, kb = (i + 1) * 2.6;
        o.push([sdRC(x, y, z, [a[0] + ka * .3, a[1] - ka * .4, a[2] + s * ka], [b[0] + kb * .3, b[1] - kb * .4, b[2] + s * kb], P.tr[i] * .8, P.tr[i + 1] * .8), i === 2 && y > 17 ? 3 : 0, 1.6]); }
      for (const [a, b] of [[[6.5, P.hy + 3, 0], [2, P.hy + 9, 0]], [[4.5, P.hy + 1, -2.6], [.5, P.hy + 6, -4.2]], [[4.5, P.hy + 1, 2.6], [.5, P.hy + 6, 4.2]], [[2, P.hy - 1, 0], [-2, P.hy + 4, 0]]] as any) o.push([sdRC(x, y, z, a, b, 2, .4), 3, 1]);
      return o; },
    fx(P) { const t = P.tail[3]; return [-1, 1].map(s => ({ p: [t[0] + 1.5, t[1] - 2, t[2] + s * 4.8], kind: 'fire' })); } },
  shadecat: { // the tail splits in two
    add(x, y, z, P) { const tp = P.tail, o: EvoShape[] = []; for (let i = 1; i < 3; i++) o.push([sdRC(x, y, z, [tp[i][0], tp[i][1], tp[i][2] + (i - 1) * 2.4], [tp[i + 1][0], tp[i + 1][1] - 1, tp[i + 1][2] + i * 2.4], 1.5 - i * .15, 1.35 - i * .15), 0, 1]); return o; },
    fx(P) { const t = P.tail[3]; return [{ p: [t[0], t[1], t[2] + 4.8], kind: 'violet' }]; } },
  mossshell: { // a little tree grows on the shell
    add(x, y, z) { return [[sdRC(x, y, z, [0, 15.5, 0], [-.6, 22, 0], 1.4, 1), 2, .8], [noiseBump(sdEll(x + .6, y - 24.5, z, 5, 3.8, 5), x, y, z, .7, 1.2, 3), 3, .8], [sdEll(x - 2, y - 26.5, z - 1.5, 1, 1, 1), 10, .3], [sdEll(x + 3, y - 25, z + 2, 1, 1, 1), 10, .3]]; } },
  bubblefrog: { // a glowing water crown on the back
    add(x, y, z, P) { const b = 11.5 * P.sq + P.jy; return [[sdRC(x, y, z, [-1, b - 2, 0], [-1.5, b + 3.5, 0], 2.4, .6), 4, .6], [sdRC(x, y, z, [-2.5, b - 2.5, -3], [-3.5, b + 1.8, -4.2], 1.8, .5), 4, .6], [sdRC(x, y, z, [-2.5, b - 2.5, 3], [-3.5, b + 1.8, 4.2], 1.8, .5), 4, .6]]; } },
  mushkin: { glow: 3, // glowing spots and little mushrooms on the shoulders
    add(x, y, z, P) { const o: EvoShape[] = []; for (const s of [-1, 1]) { const c = [s * 2.5, 26.5 * P.sq + P.jy, s * 3.5];
      o.push([sdRC(x, y, z, [c[0], c[1] - 2, c[2]], [c[0], c[1], c[2]], .7, .6), 1, .5], [Math.max(sdEll(x - c[0], y - (c[1] + .6), z - c[2], 2.2, 1.6, 2.2), c[1] - .1 - y), 3, .5]); } return o; } },
  voltrhino: { // twin horns and more crystal spikes
    add(x, y, z, P) { const o: EvoShape[] = [[sdRC(x, y, z, [14, P.hy + 3, 0], [15.4, P.hy + 9, 0], 1.6, .3), 2, .5]];
      for (const s of [-1, 1]) for (const [cx, cy] of [[3, 16.5], [-2, 15.5], [-6, 14]]) o.push([sdRC(x, y, z, [cx, cy - 1.5, s * 2.8], [cx - 1, cy + 3, s * 4.6], 1.2, .2), 4, .1]);
      return o; } },
  dawnwing: { glow: 3, // three long glowing tail plumes
    add(x, y, z, P) { const b = P.b; return [-1, 0, 1].map(s => [sdRC(x, y, z, [-5, 9.5 + b, s * .8], [-16, 4 + b + Math.abs(s) * 2, s * 5], 1.5, .8), 4, .6] as EvoShape); } },
  windweasel: { // a second wind tail and sharper ears
    add(x, y, z, P) { const tp = P.tail, o: EvoShape[] = []; for (let i = 1; i < 5; i++) o.push([sdRC(x, y, z, [tp[i][0] + .5, tp[i][1] - 1.5, tp[i][2] + 3], [tp[i + 1][0] + .5, tp[i + 1][1] - 1.5, tp[i + 1][2] + 3], 2.4 - i * .35, 2 - i * .35), i === 4 ? 4 : 3, 1]);
      for (const s of [-1, 1]) o.push([sdRC(x, y, z, [8.3, P.hy + 6, s * 3.4], [7.6, P.hy + 9.5, s * 4], 1, .2), 0, .6]); return o; } },
  shardcrab: { glow: 2, // the rocks turn into glowing crystal clusters
    add(x, y, z, P) { const lb = P.br * .3; return ([[0, 13, -3.2], [-1, 14, 3], [2.5, 13.5, 0], [-3, 12.5, 0]] as number[][]).map(([cx, cy, cz], i) => [sdRC(x, y, z, [cx, cy + lb - 2, cz], [cx - .8 + i * .4, cy + lb + 3, cz * 1.2], 1.2, .2), 4, .2] as EvoShape); } },
  glowmoth: { glow: 3 }, // the lower wings glow
  mossdeer: { glow: 2, // the antlers give off a soft green light
    add(x, y, z, P) { const hy = P.hy, o: EvoShape[] = []; for (const s of [-1, 1]) o.push([sdRC(x, y, z, [8.2, hy + 9, s * 3.8], [10, hy + 13.5, s * 6.5], .6, .4), 2, .3], [sdRC(x, y, z, [9.6, hy + 11.5, s * 5.4], [12.5, hy + 12.5, s * 5.6], .5, .35), 2, .3]); return o; } },
  stonehound: { // a crystal ridge down the spine
    add(x, y, z) { return ([5, 1.5, -2, -5.5] as number[]).map((cx, i) => [sdRC(x, y, z, [cx, 14, 0], [cx - 1.2, 18.5 - i * .6, 0], 1.4, .2), 4, .2] as EvoShape); } },
  /* starters, stage 1 (story awakening after the chapter 1 boss) */
  hearthbadger: { // 爐甲獾: brick armour on the back with fire glowing in the seams, a bigger chest flame
    add(x, y, z, P) { const o: EvoShape[] = [[Math.max(sdEll(x, y - 8.6, z, 8.9, 7.1, 7.6), 11.2 - y), 4, 0]];
      for (const cx of [-4.6, -1.4, 1.8, 4.8]) for (const cz of [-3.3, 0, 3.3]) { const q = 1 - (cx / 9.2) ** 2 - (cz / 7.4) ** 2; if (q <= .15) continue;
        const cy = 8.6 + 7.2 * Math.sqrt(q); o.push([sdRB(x - cx, y - cy, z - cz, 1.45, .9, 1.45, .35), 3, 0]); }
      return o; },
    fx() { return [{ p: [9.4, 7.6, 0], kind: 'ember' }]; } },
  sproutwing: { keepEyes: true, // 藤翼蜥: the pods open into big vine leaves; a vine wraps the tail; a bud on the sprout
    add(x, y, z, P) { const o: EvoShape[] = [];
      for (const s of [-1, 1]) { const lx = x + 2.5, ly = y - (13.6 + P.flap), lz = z - s * 5, c = Math.cos(1.15), sn = Math.sin(1.15) * s;
        const ry = ly * c + lz * sn, rz = -ly * sn + lz * c, v = sdEll(lx, ry, rz, 5.6, .7, 3.6); o.push([v, Math.abs(rz) < .45 && lx > -4.5 ? 3 : 2, .3]); }
      const tp = P.tail; for (let i = 0; i < 3; i++) { const a = tp[i], b = tp[i + 1], r = [2.4, 1.8, 1.2][i];
        o.push([sdRC(x, y, z, [a[0], a[1] + r * .9, a[2] + r * .5], [b[0], b[1] + r * .6, b[2] - r * .6], .5, .45), 2, .2]); }
      o.push([sdEll(x - 7.4, y - (P.hy + 8.2), z, 1, 1, 1), 4, 0]);
      return o; } },
  cloudlamb: { keepEyes: true, // 雷絨羊: a towering storm cloud on the back, curled lightning ram horns, a cloud collar, a bolt for a tail, glowing hooves
    add(x, y, z, P) { const b = P.br * .25, hy = P.hy, o: EvoShape[] = [];
      const storm = (v: number) => y < 10.8 + (vnoise(x * .5, z * .5, 5) - .5) * 2 ? 3 : 1;
      o.push([noiseBump(sdEll(x + 1.6, y - 10.2 - b, z, 9.6, 7.2, 9.8), x, y, z, .5, 1.6, 8), storm(0), 1.4]);
      o.push([noiseBump(sdEll(x + 1.8, y - 15.6 - b, z, 8, 4.4, 7.6), x, y, z, .45, 1.8, 11), y < 14.4 + (vnoise(x * .6, z * .6, 7) - .5) * 2.4 ? 3 : 1, 2]);
      o.push([noiseBump(sdEll(x + 1.8, y - 19.4 - b, z - 1, 4.2, 3, 4.8), x, y, z, .6, 1.4, 13), 1, 1.6]);
      o.push([noiseBump(sdEll(x - 4.2, y - 10, z, 2.6, 3.6, 5.4), x, y, z, .7, 1, 15), 1, 1]);
      for (const s of [-1, 1]) { const H = [[7.2, hy + 2.6, s * 2.6], [6, hy + 5.6, s * 4.4], [3.4, hy + 4.8, s * 5.6], [2.8, hy + 1.6, s * 5.6], [4.6, hy - .6, s * 5.2]];
        for (let i = 0; i < 4; i++) o.push([sdRC(x, y, z, H[i], H[i + 1], 1.5 - i * .25, 1.25 - i * .25), 4, .3]); }
      const T = [[-7.4, 9.6, 0], [-10.4, 12, 1.2], [-9, 13.8, 0], [-12.6, 17.4, -1]];
      for (let i = 0; i < 3; i++) o.push([sdRC(x, y, z, T[i], T[i + 1], 1 - i * .2, .8 - i * .2), 4, .2]);
      for (const l of P.legs) o.push([sdEll(x - l[1][0], y - 2.4, z - l[1][2], 1.6, .55, 1.6), 4, 0]);
      return o; },
    fx(P) { return [{ p: [0, 23.5, 0], kind: 'zap', big: true }, { p: [-6, 18, 6], kind: 'zap', big: true }, { p: [5, 12, 8], kind: 'zap' }, { p: [-8, 8, -8], kind: 'zap' }]; } },
  /* chapter 1 new species, evolved (art 12/14) */
  fluffbun: { glow: 3, // 嵐絨兔: puffs turn into glowing wind-fluff, a fluffy collar, a wind ribbon curling round the body
    add(x, y, z, P) { const o: EvoShape[] = [[noiseBump(sdEll(x - 2.6, y - 8.8 * P.sq - P.jy, z, 3.2, 3.4, 6.6), x, y, z, 1, 1.4, 21), 1, 1.2]];
      const R = [[-6, 4, -5.5], [-1, 3, -7.4], [4.5, 4.8, -6.6], [7.5, 7.6, -2], [5.8, 10, 4.4], [1, 9.6, 7.2], [-4.5, 11.6, 6]];
      for (let i = 0; i < R.length - 1; i++) { const a = R[i], b = R[i + 1]; o.push([sdRC(x, y, z, [a[0], a[1] * P.sq + P.jy, a[2]], [b[0], b[1] * P.sq + P.jy, b[2]], .55, .55), 4, 0]); }
      return o; },
    fx(P) { return [{ p: [-5, 14 + P.jy, 7], kind: 'fluff' }]; } },
  rippleduck: { // 潮冠鴨: a curling wave crest on the head, a splash fan for a tail
    add(x, y, z, P) { const b = P.br * .15, o: EvoShape[] = [];
      const C = [[6.5, 18.2 + b, 0], [5, 21.6 + b, 0], [2, 22.4 + b, 0], [.4, 20.4 + b, 0], [1.8, 19 + b, 0]];
      for (let i = 0; i < 4; i++) o.push([sdRC(x, y, z, C[i], C[i + 1], 1.5 - i * .2, 1.3 - i * .2), i < 2 ? 4 : 3, .5]);
      for (const s of [-1, 0, 1]) o.push([sdRC(x, y, z, [-9, 11.5 + b, 0], [-12.6, 16 + b - Math.abs(s), s * 2.6], .9, .5), 4, .4]);
      return o; },
    fx(P) { return [{ p: [2, 25, 0], kind: 'bubble' }]; } },
  staticmouse: { glow: 3, // 雷鬃鼠: a glowing lightning mane down the back, a bolt-shaped tail tip
    add(x, y, z, P) { const b = P.br * .2, o: EvoShape[] = [];
      for (const [cx, h, cz] of [[3, 15.6, 0], [.6, 15, -2], [.6, 15, 2], [-2, 14.4, 0], [-4.4, 12.6, -1.6], [-4.4, 12.6, 1.6]]) o.push([sdRC(x, y, z, [cx, 9.5 + b, cz * .6], [cx - 2.4, h + b, cz], 1.4, .2), 4, .6]);
      const t = P.tail[3]; o.push([sdRC(x, y, z, [t[0], t[1] + 1, t[2]], [t[0] + 2, t[1] + 3.6, t[2]], .7, .5), 4, 0], [sdRC(x, y, z, [t[0] + 2, t[1] + 3.6, t[2]], [t[0], t[1] + 5.6, t[2]], .7, .3), 4, 0]);
      return o; },
    fx(P) { const t = P.tail[3]; return [{ p: [t[0], t[1] + 6, t[2]], kind: 'zap', big: true }, { p: [-1, 17, 0], kind: 'zap' }]; } },
  tideshell: { glow: 2, // 漩殼蝸王: the spiral groove glows, crystal spikes on the shell, a little crystal crown
    add(x, y, z, P) { const o: EvoShape[] = [], u = 2 + P.sh, st = P.st;
      for (const [a, k] of [[1.75, 1], [2.3, .9], [2.85, .8], [1.2, .85]] as number[][]) { const cx = -u + Math.cos(a) * 6.8, cy = 11.2 + Math.sin(a) * 6.6;
        o.push([sdRC(x, y, z, [cx, cy, 0], [cx + Math.cos(a) * 4 * k, cy + Math.sin(a) * 4 * k, 0], 1.5, .2), 3, .3]); }
      for (const [dx, dz, h] of [[0, 0, 3], [-.6, -1.2, 2.2], [-.6, 1.2, 2.2]]) o.push([sdRC(x, y, z, [8.6 + st + dx, 8.4, dz], [8.6 + st + dx - .4, 8.4 + h, dz * 1.3], .7, .15), 4, .2]);
      return o; },
    fx(P) { return [{ p: [-3, 22, 2], kind: 'bubble' }, { p: [3, 16, -5], kind: 'bubble' }]; } },
};
/* adult proportions: [stretch x (length), y (height), z (width)] and the height above which accent markings run along the back */
const EVO_SHAPE: Record<string, { w: number[]; mark?: number }> = {
  emberfox: { w: [1.14, 1.1, .95], mark: 12 }, shadecat: { w: [1.16, 1.08, .92], mark: 11 }, windweasel: { w: [1.15, 1.08, .95], mark: 9 },
  voltrhino: { w: [1.12, 1.06, 1.05], mark: 13.5 }, stonehound: { w: [1.1, 1.1, 1], mark: 13 }, mossdeer: { w: [1.08, 1.12, .95], mark: 16 },
  mossshell: { w: [1.06, 1.12, 1.06] }, bubblefrog: { w: [1.08, 1.14, 1.04], mark: 8 }, mushkin: { w: [1.06, 1.04, 1.06] },
  dawnwing: { w: [1, 1.1, 1.05] }, glowmoth: { w: [1, 1.06, 1.08] }, shardcrab: { w: [1.06, 1.1, 1.04], mark: 8 },
  fluffbun: { w: [1.06, 1.08, 1.04] }, rippleduck: { w: [1.1, 1.08, 1.06] }, staticmouse: { w: [1.12, 1.06, 1] }, tideshell: { w: [1.12, 1.1, 1.08] },
  hearthbadger: { w: [1.08, 1.1, 1.06] }, sproutwing: { w: [1.08, 1.08, 1.02] }, cloudlamb: { w: [1.12, 1.02, 1.2] },
};
/* evolved face: a glowing crest on the forehead [x, y(+P.hy if rel), z offset from the head], and longer pointed ears */
const CREST: Record<string, (P: any) => number[]> = {
  emberfox: P => [13.4, P.hy + 5.6, 0], shadecat: P => [12.6, P.hy + 3.6, 0], windweasel: P => [13.5, P.hy + 3.2, 0],
  stonehound: P => [14.2, P.hy + 3, 0], mossdeer: P => [13.6, P.hy + 2.6, 0],
};
function evolve(spec: any, id: string) {
  const E = EVO[id] || {}, ES = EVO_SHAPE[id] || { w: [1, 1, 1] }, [WX, WY, WZ] = ES.w, k = Math.min(WX, WY, WZ);
  const W = (p: number[] | null) => p && [p[0] * WX, p[1] * WY, p[2] * WZ];
  return { ...spec, fierce: !E.keepEyes, zs: (spec.zs || 1.3) * (id === 'mossshell' ? .8 : id === 'shardcrab' ? .86 : id === 'mossdeer' ? .92 : .95), // size grows on the billboard (PixelBeast px), not in the sprite cell
    map(x, y, z, P) {
      const xw = x / WX, yw = y / WY, zw = z / WZ;
      let d = spec.map(xw, yw, zw, P) * k, m = MAT;
      if (E.glow != null && m === E.glow) m = 4;
      // adult markings: accent stripes running across the back
      if (ES.mark != null && m === 0 && yw > ES.mark && xw < 5 && Math.sin(xw * 1.15 + Math.abs(zw) * .45) > .62) m = 10;
      const cr = CREST[id]?.(P); if (cr) { const v = sdEll(xw - cr[0] - .5, yw - cr[1], zw, 1.5, 1.8, 1.4) * k; if (v < d) m = 4; d = Math.min(d, v); }
      if (P.ears) for (const e of P.ears) { const t = e[1], v = sdRC(xw, yw, zw, [t[0] + .4, t[1] - 2, t[2]], [t[0] - 1.2, t[1] + 4.5, t[2] * 1.25], 1.6, .2) * k; if (v < d) m = 3; d = smin(d, v, .8); }
      if (E.add) for (const [v0, mm, kk] of E.add(xw, yw, zw, P)) { const v = v0 * k; if (v < d) m = mm; d = kk > 0 ? smin(d, v, kk) : Math.min(d, v); }
      MAT = m; return d; },
    eyes(P) { return spec.eyes(P).map(e => ({ ...e, p: W([e.p[0] - e.n[0] * .6, e.p[1] - e.n[1] * .6, e.p[2] - e.n[2] * .6]), w: Math.max(3, e.w + 1) })); },
    nose(P) { return W(spec.nose(P)); },
    fx(P) { return [...(spec.fx ? spec.fx(P).map(F => ({ ...F, kind: F.kind === 'ember' ? 'fire' : F.kind, p: W(F.p) })) : []), ...(E.fx ? E.fx(P).map(F => ({ ...F, p: W(F.p) })) : [])]; } };
}
/* evolved colours: deeper, more saturated body; brighter accent */
function evoPal(pal: any) {
  const adj = (hex, ds, dl) => { const [h, s, l] = rgbHsl(...hexRgb(hex)); return rgbHex(hslRgb(h, Math.min(1, s + ds), Math.max(.08, Math.min(.9, l + dl)))); };
  const o = { ...pal }; for (const k of ['base', 'dark', 'hard']) if (o[k] != null) o[k] = adj(o[k], .12, -.06);
  if (o.accent != null) o.accent = adj(o.accent, .15, .04); return o;
}
export const PIXEL_IDS = Object.keys(SPECS);
/**
 * Action sheets (art line, 2026-12-08): side view facing left only (flipped when facing right), 6 columns, one row per
 * action. While an action plays the billboard shows this sheet whatever the camera angle, then goes back to the 8-way
 * sheet. Any species can get one: add it here with its rows and timings.
 */
export type ActKind = 'attack' | 'skill' | 'hurt' | 'down';
export interface ActSpec { url: string; glow: string; cols: number; rows: number; act: Partial<Record<ActKind, { row: number; dur: number; hit?: number; hold?: boolean }>> }
export const ACTIONS: Record<string, ActSpec> = {
  seraph: { url: seraphActUrl, glow: seraphActGlowUrl, cols: 6, rows: 4, act: {
    attack: { row: 0, dur: 0.4, hit: 2 }, skill: { row: 1, dur: 0.6, hit: 3 }, hurt: { row: 2, dur: 0.3 }, down: { row: 3, dur: 0.6, hold: true } } },
  // 菌林隱者 (蕈音 evo = true): hop-bump attack (spore shot leaves on frame 3), green spore cloud skill
  'shino:evo': { url: shinoActUrl, glow: shinoActGlowUrl, cols: 6, rows: 4, act: {
    attack: { row: 0, dur: 0.45, hit: 3 }, skill: { row: 1, dur: 0.7, hit: 2 }, hurt: { row: 2, dur: 0.3 }, down: { row: 3, dur: 0.7, hold: true } } },
};
/** the ACTIONS key of a beast: its evolved form may have its own sheet ('<id>:evo') */
export const actKey = (id: string, evo = false) => evo && ACTIONS[id + ':evo'] ? id + ':evo' : id;
/** seconds from the start of an action to its hit frame (0 if the species has no such action) */
export const actHitDelay = (id: string, k: ActKind, evo = false) => { id = actKey(id, evo); const a = ACTIONS[id]?.act[k]; return a?.hit !== undefined ? a.dur * a.hit / (ACTIONS[id].cols) : 0; };
const actCache: Record<string, { map: THREE.Texture; emi: THREE.Texture }> = {};
function actTex(id: string) {
  if (actCache[id]) return actCache[id];
  const A = ACTIONS[id], load = (url: string) => { const t = new THREE.TextureLoader().load(url); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t; };
  return actCache[id] = { map: load(A.url), emi: load(A.glow) };
}
/** Hand-drawn sheets (the user's own art, keyed and downscaled offline) that replace the generator for a species. */
const DRAWN: Record<string, [string, string]> = { seraph: [seraphAtlasUrl, seraphGlowUrl], 'shino:evo': [shinoAtlasUrl, shinoGlowUrl] };
function drawnAtlas(id: string): Atlas {
  const key = 'drawn:' + id; if (cache[key]) return cache[key];
  // the sheet may be drawn at a finer density than 64 px a cell (same world size, more pixels): canvases take the image's size
  const base = mk(S * FR, S * DIRS), glow = mk(S * FR, S * DIRS);
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = (window as any).__drawnSmooth ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter; t.generateMipmaps = !!(window as any).__drawnSmooth; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / FR, 1 / DIRS); return t; };
  const a: Atlas = cache[key] = { map: tex(base), emi: tex(glow), base, glow, subs: [], done: false, drawn: new Uint8Array(DIRS * FR) };
  let left = 2;
  DRAWN[id].forEach((url, i) => { const img = new Image(); img.onload = () => { const c = i ? glow : base; if (c.width !== img.width) { c.width = img.width; c.height = img.height; for (const t of [a.map, a.emi, ...a.subs]) t.dispose(); } /* a GPU texture can't change size in place */ c.getContext('2d').drawImage(img, 0, 0); if (--left === 0) { a.done = true; a.drawn.fill(1); touch(a); a.subs = []; } }; img.src = url; });
  return a;
}
function atlas(id: string, shiny: boolean, pal: any, fog = 0, evo = false): Atlas {
  if (DRAWN[id] && !fog) return drawnAtlas(id);
  if (evo && DRAWN[id + ':evo'] && !fog) return drawnAtlas(id + ':evo'); // a hand-drawn evolved form (蕈音 → 菌林隱者)
  const key = id + (shiny ? ':s' : '') + (fog ? ':f' + fog : '') + (evo ? ':e' : '');
  if (cache[key]) return cache[key];
  const spec = evo ? evolve(SPECS[id], id) : SPECS[id]; if (evo) pal = evoPal(pal);
  const base = mk(S * FR, S * DIRS), glow = mk(S * FR, S * DIRS);
  const bx = base.getContext('2d'), gx = glow.getContext('2d');
  gx.fillStyle = '#000'; gx.fillRect(0, 0, glow.width, glow.height);
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / FR, 1 / DIRS); return t; };
  const a: Atlas = cache[key] = { map: tex(base), emi: tex(glow), base, glow, subs: [], done: false, drawn: new Uint8Array(DIRS * FR) };
  const cell = (d: number, f: number) => () => {
    if (a.done) return;
    const g = renderBeast(spec, d * Math.PI / 4, f), { c: sp, gc } = paint(g, spec, pal, fog);
    const fl = mk(S, S), fc = fl.getContext('2d'), gl = mk(S, S), glc = gl.getContext('2d');
    g.fx.forEach((F, i) => drawFx(fc, glc, F, (f % 4) * 0.25, d + i * 7));
    if (fog) fogWisps(fc, g, fog, f, d);
    const x0 = f * S, y0 = d * S, behind = g.fx.some(F => F.behind);
    if (behind) { bx.drawImage(fl, x0, y0); bx.drawImage(sp, x0, y0); }
    else { bx.drawImage(sp, x0, y0); bx.drawImage(fl, x0, y0); }
    gx.drawImage(gc, x0, y0); gx.drawImage(fl, x0, y0);
    a.drawn[d * FR + f] = 1; dirty.add(a);
  };
  // idle frames for every direction first, then the walk cycle
  const list: (() => void)[] = [];
  for (let f = 0; f < FR; f++) for (let d = 0; d < DIRS; d++) list.push(cell(d, f));
  list.push(() => { if (a.done) return; touch(a); a.done = true; a.subs = []; Promise.all([blobOf(base), blobOf(glow)]).then(([b, g]) => { if (b && g) idbPut(VER + ':' + key, { base: b, glow: g }); }); });
  const dbKey = VER + ':' + key;
  idbGet(dbKey).then(async hit => {
    if (hit && !a.done) {
      try {
        const [ib, ig] = await Promise.all([createImageBitmap(hit.base), createImageBitmap(hit.glow)]);
        a.done = true; a.drawn.fill(1);
        bx.clearRect(0, 0, base.width, base.height); bx.drawImage(ib, 0, 0);
        gx.fillRect(0, 0, glow.width, glow.height); gx.drawImage(ig, 0, 0);
        touch(a); a.subs = [];
        return;
      } catch { /* fall back to rendering */ }
    }
    a.q = list; enqueue(list);
  });
  return a;
}
export function beastSheet(id: string, pal: any, fog = 0, evo = false) { return atlas(id, false, pal, fog, evo); }
/** Track a cloned texture so it refreshes while its sheet is still being drawn. */
function follow(a: Atlas, ...t: THREE.Texture[]) { if (!a.done) a.subs.push(...t); }
/** fog motes drifting up off the silhouette edge */
function fogWisps(ctx, g, hue, f, d) {
  const edge = [];
  for (let i = 0; i < S * S; i++) { if (g.mat[i] < 0) continue; const x = i % S, y = (i / S) | 0; if (x < 1 || y < 1 || x > S - 2 || y > S - 2) continue; if (g.mat[i - 1] < 0 || g.mat[i + 1] < 0 || g.mat[i - S] < 0) edge.push(i); }
  if (!edge.length) return;
  const cols = [hslRgb(hue, .5, .9), hslRgb(hue, .45, .78), hslRgb(hue + 20, .4, .66)];
  for (let n = 0; n < 14; n++) {
    const e = edge[Math.floor(h3(n, d, 5) * edge.length)], ph = ((f % 4) / 4 + h3(n, d, 9)) % 1;
    const x = (e % S) + Math.round(Math.sin(ph * 6 + n) * 1.5), y = ((e / S) | 0) - Math.round(ph * 7);
    const c = cols[n % 3]; ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${ph < .7 ? 1 : .6})`; ctx.fillRect(x, y, 1, 1);
  }
}
const FOG_EYE = { 5: [190, 245, 255], 6: [255, 255, 255], 7: [130, 170, 255] };
const rgbHex = c => (c[0] << 16) | (c[1] << 8) | c[2];
/** chapter fog colours: 1 blue-violet, 2 sea-blue, 3 violet, 4 magenta */
export const FOG_HUE = [0, 250, 212, 280, 318];

/** Billboard that replaces the voxel body. `localHeight` is the creature height in root-local units. */
export class PixelBeast {
  readonly mesh: THREE.Mesh;
  private map: THREE.Texture; private emi: THREE.Texture;
  private dir = 0; private frame = 0; private bob = 0;
  /** 0..1 white flash (Creature.flash) */
  flashU = { value: 0 };
  private mat: THREE.MeshLambertMaterial; private src: any; private atl: Atlas;
  /** playing action (ACTIONS): its sheet textures (cloned per beast), kind, seconds played */
  private act?: { k: ActKind; t: number; map: THREE.Texture; emi: THREE.Texture }; private actFog = false;
  constructor(root: THREE.Object3D, localHeight: number, shiny: boolean, id = 'emberfox', pal?: any, fog = 0, evo = false) {
    const a = atlas(id, shiny, pal, fog, evo); this.src = { id, shiny, pal, evo }; this.atl = a;
    this.map = a.map.clone(); this.emi = a.emi.clone(); this.map.needsUpdate = this.emi.needsUpdate = true; follow(a, this.map, this.emi);
    const px = 0.021 * (evo ? 1.15 : 1);
    const geo = new THREE.PlaneGeometry(S * px, S * px); geo.translate(0, (OY - S / 2) * px, 0);
    const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    const mat = new THREE.MeshLambertMaterial({ map: this.map, emissiveMap: this.emi, emissive: 0xffffff, emissiveIntensity: 1.6, alphaTest: .5, side: THREE.DoubleSide });
    mat.onBeforeCompile = sh => {
      // depth bias toward the camera so parts drawn below the ground line (nearer the camera) are not hidden by terrain
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n mvPosition.xyz *= max(0.2, 1.0 - 0.55 / length(mvPosition.xyz));\n gl_Position = projectionMatrix * mvPosition;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
      // 受擊白閃 (打擊感): the whole sprite mixes toward white x0.9, not blown out
      sh.uniforms.uFlash = this.flashU; sh.fragmentShader = 'uniform float uFlash;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.9), uFlash);'); };
    this.mat = mat; this.mesh = new THREE.Mesh(geo, mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    const v = new THREE.Vector3();
    this.mesh.onBeforeRender = (_r, _s, cam) => {
      if (!(cam as THREE.PerspectiveCamera).isPerspectiveCamera) return;
      root.getWorldPosition(v);
      const dx = cam.position.x - v.x, dz = cam.position.z - v.z, l = Math.hypot(dx, dz) || 1, cx = dx / l, cz = dz / l;
      const ry = root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
      const a = Math.atan2(cx * fx + cz * fz, cx * -fz + cz * fx);
      this.dir = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
      this.mesh.rotation.y = Math.atan2(dx, dz) - ry;
      this.mesh.position.y = this.bob;
      const act = this.act, A = act && ACTIONS[actKey(this.src.id, this.src.evo)], sp = act && A?.act[act.k];
      if (act && A && sp) {
        // side sheet, facing left; facing right on screen → mirror
        const right = fx * cz - fz * cx > 0, col = Math.min(A.cols - 1, Math.floor(act.t / sp.dur * A.cols));
        for (const t of [act.map, act.emi]) { t.repeat.set((right ? -1 : 1) / A.cols, 1 / A.rows); t.offset.set((col + (right ? 1 : 0)) / A.cols, 1 - (sp.row + 1) / A.rows); }
        this.mesh.updateMatrixWorld();
        this.mesh.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, this.mesh.matrixWorld);
        this.mesh.normalMatrix.getNormalMatrix(this.mesh.modelViewMatrix);
        return;
      }
      // while the sheet is still being drawn, borrow the nearest finished cell so the beast is never invisible
      let d = this.dir, f = this.frame; const dr = this.atl.drawn;
      if (!this.atl.done && !dr[d * FR + f]) {
        if (dr[d * FR + (f % 4)]) f = f % 4;
        else { f = -1; for (let k = 1; k < DIRS && f < 0; k++) for (const dd of [(d + k) % DIRS, (d - k + DIRS) % DIRS]) for (let ff = 0; ff < FR && f < 0; ff++) if (dr[dd * FR + ff]) { d = dd; f = ff; } if (f < 0) f = 0; }
      }
      for (const t of [this.map, this.emi]) t.offset.set(f / FR, 1 - (d + 1) / DIRS);
      this.mesh.updateMatrixWorld();
      this.mesh.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, this.mesh.matrixWorld);
      this.mesh.normalMatrix.getNormalMatrix(this.mesh.modelViewMatrix);
    };
    root.add(this.mesh);
  }
  /** 霧散開: swap the fog-eroded sheet back to the creature's own colours (call when it is knocked out). */
  unfog() {
    const a = atlas(this.src.id, this.src.shiny, this.src.pal, 0, this.src.evo);
    this.map = a.map.clone(); this.emi = a.emi.clone(); this.map.needsUpdate = this.emi.needsUpdate = true; follow(a, this.map, this.emi);
    this.atl = a; this.mat.map = this.map; this.mat.emissiveMap = this.emi; this.mat.needsUpdate = true;
  }
  /** Play an action from the species' action sheet; returns false if it has none (or is fogged). */
  play(k: ActKind) {
    const A = ACTIONS[actKey(this.src.id, this.src.evo)], sp = A?.act[k]; if (!sp || this.atl !== atlas(this.src.id, this.src.shiny, this.src.pal, 0, this.src.evo)) return false;
    if (this.act?.k === 'down') return false;
    // a hurt never cuts off an attack or a skill
    if (k === 'hurt' && this.act && (this.act.k === 'attack' || this.act.k === 'skill')) return false;
    if (!this.act) { const T = actTex(actKey(this.src.id, this.src.evo)), map = T.map.clone(), emi = T.emi.clone(); map.needsUpdate = emi.needsUpdate = true; this.act = { k, t: 0, map, emi }; this.mat.map = map; this.mat.emissiveMap = emi; this.mat.needsUpdate = true; }
    else { this.act.k = k; this.act.t = 0; }
    return true;
  }
  /** back on its feet (revived): leave the held 倒下 frame */
  stand() { if (this.act) this.endAct(); }
  private endAct() {
    if (!this.act) return; this.act.map.dispose(); this.act.emi.dispose(); this.act = undefined;
    this.mat.map = this.map; this.mat.emissiveMap = this.emi; this.mat.needsUpdate = true;
  }
  update(time: number, moving: boolean, dt = 1 / 60) {
    if (this.act) { const sp = ACTIONS[actKey(this.src.id, this.src.evo)].act[this.act.k]!; this.act.t += dt; if (this.act.t >= sp.dur) { if (sp.hold) this.act.t = sp.dur * 0.999; else this.endAct(); } }
    this.frame = moving ? 4 + Math.floor(time * 10) % 4 : Math.floor(time * 4) % 4;
    this.bob = 0;
  }
}

/* shared with other pixel-art generators (hero) */
export { ramp, bayer, vnoise, sdEll, sdRC, smin, cam, dot, mk, flame, FIRE };

