import * as THREE from 'three';
import { Rng, hash2 } from '../core/rng';
import { VoxelBuilder, boxGeo } from '../core/voxel';
import { PixelBeast, ACTIONS, actHitDelay, actKey, type ActKind } from './pixelBeast';
/** Art-direction test: species drawn as pixel-art billboards instead of voxels. */
export const PIXEL_SPECIES = new Set(['emberfox', 'shadecat', 'mossshell', 'bubblefrog', 'mushkin', 'voltrhino', 'dawnwing', 'windweasel', 'shardcrab', 'glowmoth', 'mossdeer', 'stonehound', 'hearthbadger', 'sproutwing', 'cloudlamb', 'shino', 'seraph', 'fluffbun', 'rippleduck', 'staticmouse', 'tideshell']);
import { LEVELS, Palette, Species, resolveForm, Form } from './species';

/** Voxel edge length before the level scale is applied. */
const S = 0.042;

type Paint = number | [number, number] | null; // colour, [colour, glow], or skip
type PaintFn = (nx: number, ny: number, nz: number, x: number, y: number, z: number) => Paint;

/** Fill the shell of a rounded box/ellipsoid with voxels. `taper` widens the +z end. */
function blob(vb: VoxelBuilder, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number,
  square: number, paint: PaintFn, o: { taper?: number; s?: number; half?: 'top' } = {}) {
  const s = o.s ?? S, taper = o.taper ?? 0;
  const inside = (x: number, y: number, z: number) => {
    const k = 1 + taper * (z / rz);
    return Math.abs(x / (rx * k)) ** square + Math.abs(y / (ry * k)) ** square + Math.abs(z / rz) ** square <= 1;
  };
  const ex = rx * (1 + Math.abs(taper)), ey = ry * (1 + Math.abs(taper));
  for (let x = -ex + s / 2; x < ex; x += s) for (let y = -ey + s / 2; y < ey; y += s) for (let z = -rz + s / 2; z < rz; z += s) {
    if (o.half === 'top' && y < 0) continue;
    if (!inside(x, y, z)) continue;
    if (inside(x + s, y, z) && inside(x - s, y, z) && inside(x, y + s, z) && inside(x, y - s, z) && inside(x, y, z + s) && inside(x, y, z - s)) continue;
    const p = paint(x / ex, y / ey, z / rz, x, y, z);
    if (p == null) continue;
    if (Array.isArray(p)) vb.add(cx + x, cy + y, cz + z, s, p[0], { glow: p[1], jitter: 0.08 });
    else vb.add(cx + x, cy + y, cz + z, s, p, { jitter: 0.1 });
  }
}

const vi = (v: number) => Math.round(v / S);

function shade(hex: number, k: number): number {
  const c = new THREE.Color(hex).multiplyScalar(k);
  return c.getHex();
}

function varyPalette(p: Palette, rng: Rng): Palette {
  const out = { ...p };
  const hsl = { h: 0, s: 0, l: 0 };
  const c = new THREE.Color(p.base); c.getHSL(hsl);
  out.base = c.setHSL((hsl.h + rng.range(-0.018, 0.018) + 1) % 1, Math.min(1, hsl.s * rng.range(0.9, 1.08)), hsl.l * rng.range(0.92, 1.06)).getHex();
  return out;
}

interface Emitter { obj: THREE.Object3D; local: THREE.Vector3 }

/** stage: the codex's look preview (1 young … 3 evolved, 4 evolved with aura). In play the look follows the level. */
export interface CreatureOptions { level?: number; seed?: number; shiny?: boolean; light?: boolean; stage?: number; /** nest lords: the evolved look at their own level */ evolved?: boolean; /** 霧蝕獸: fog hue (FOG_HUE[chapter]); 0 = normal */ fog?: number; /** partner beasts: form 0–3 (1+ shows the evolved look and the form's own name) */ form?: number }

const WHITE = new THREE.Color(1, 1, 1);
export class Creature {
  readonly root = new THREE.Group();
  readonly species: Species;
  readonly level: number;
  readonly shiny: boolean;
  readonly name: string;
  readonly height: number;

  private body = new THREE.Group();
  private head = new THREE.Group();
  private eyes = new THREE.Group();
  private face?: THREE.Mesh;
  private legs: THREE.Group[] = [];
  private arms: THREE.Group[] = [];
  private wings: THREE.Group[] = [];
  private plan: Form['plan'] = 'quad';
  private tails: THREE.Group[][] = [];
  private ears: THREE.Group[] = [];
  private emitters: Emitter[] = [];
  private spikeTips: Emitter[] = [];
  private bodyBaseY = 0;
  private phase = 0;
  private blinkT = 2;
  private lookT = 0;
  private fx: ElementFx;
  private rng: Rng;
  private pixelHeight = 0;
  private pix?: PixelBeast;
  private fog = 0;
  private evolved = false;
  get evolvedForm() { return this.evolved; }
  /** 霧蝕獸 knocked out: the fog clears and the beast's own colours show. */
  get fogged() { return this.fog > 0; }
  unfog() { this.fog = 0; this.pix?.unfog(); }
  /** Play an action-sheet animation (pixelBeast ACTIONS); seconds to its hit frame, 0 when there is no such art. */
  act(k: ActKind) { return this.pix?.play(k) ? actHitDelay(this.species.id, k, this.evolved) : 0; }
  /** has drawn action art for this action (and isn't fogged) */
  hasAct(k: ActKind) { return !this.fog && !!ACTIONS[actKey(this.species.id, this.evolved)]?.act[k]; }
  stand() { this.pix?.stand(); }
  /** a one-off big sprite (森冠巨龜) instead of the species' own: hides the rest, takes the PixelBeast's place */
  useSprite(sp: { mesh: THREE.Object3D; flashU: { value: number }; update(time: number, moving: boolean, dt: number): void; play(k: ActKind): boolean; stand(): void; unfog(): void }, height: number) {
    if (this.pix) { this.pix.mesh.removeFromParent(); }
    this.pixelHeight = 0; this.pix = sp as unknown as PixelBeast;
    this.root.children.forEach(o => { if (o !== sp.mesh) o.visible = false; });
    (this as { height: number }).height = height;
  }

  /** Fixed per beast; also sets its individual aptitude. */
  seed = 1;
  constructor(sp: Species, o: CreatureOptions = {}) {
    this.species = sp;
    this.level = Math.max(1, Math.min(30, o.level ?? 1));
    this.shiny = !!o.shiny; this.fog = o.fog ?? 0;
    // in play there is no automatic evolution: the young form grows a little every level up to Lv8
    // and its markings start to glow from Lv6. Evolved looks are only previewed in the codex for now.
    const lv = o.stage ? LEVELS[Math.min(4, o.stage) - 1]
      : { lv: this.level, scale: 0.78 + 0.05 * (Math.min(8, this.level) - 1), evolved: !!o.evolved || (o.form ?? 0) >= 1, aura: false };
    this.seed = o.seed ?? 1;
    this.rng = new Rng(this.seed);
    const rng = this.rng;
    const f = resolveForm(sp, lv.evolved);
    if (!o.stage && this.level >= 6) f.glowMarks = true;
    // individual variation
    const sizeVar = rng.range(0.94, 1.06);
    f.ears.size *= rng.range(0.9, 1.1);
    f.tail.len *= rng.range(0.9, 1.1);
    f.body.rz *= rng.range(0.96, 1.04);
    const pal = varyPalette(this.shiny ? sp.shiny : sp.palette, rng);
    const patternSeed = rng.range(0, 100);
    this.name = sp.partner && !o.stage ? sp.partner.forms[Math.min(3, o.form ?? 0)] : lv.evolved ? sp.evoName : sp.name;

    this.root.add(this.body);
    this.plan = f.plan;
    const upright = f.plan !== 'quad';
    const legLen = f.legs.len, hipY = legLen + 0.02 + f.hover;
    this.bodyBaseY = hipY + f.body.ry * (upright ? 0.85 : 0.35);
    this.body.position.y = this.bodyBaseY;

    this.buildBody(f, pal, patternSeed);
    this.buildLegs(f, pal, hipY);
    this.buildHead(f, pal);
    this.buildTail(f, pal);
    this.buildBack(f, pal, patternSeed);
    if (upright) this.buildUpright(f, pal);

    const plan = upright ? 1.45 : 1;
    this.root.scale.setScalar(lv.scale * sizeVar * plan);
    this.height = upright
      ? (this.bodyBaseY + f.head.neckY + f.head.ry * 1.3 + f.cap.size * 0.6 + f.ears.size * 0.8) * lv.scale * sizeVar * plan
      : (this.bodyBaseY + f.body.ry + Math.max(f.back.size * (f.back.type === 'shell' ? 1 : 1.2), f.head.ry + f.ears.size + f.head.neckY) + (f.back.tree ? 0.55 : 0)) * lv.scale * sizeVar;
    this.evolved = lv.evolved;
    if (PIXEL_SPECIES.has(sp.id)) this.pixelHeight = this.height / (lv.scale * sizeVar);
    // evolved forms always give off their element, even without a flame tail or glowing back
    if (lv.evolved) this.emitters.push({ obj: this.body, local: new THREE.Vector3(0, f.body.ry * 1.15, 0) });
    this.fx = new ElementFx(this, pal, lv.aura, !!o.light, lv.evolved);
  }

  // ---------------------------------------------------------------- parts
  private buildBody(f: Form, pal: Palette, ps: number) {
    const b = f.body, vb = new VoxelBuilder(this.rng);
    const glowMarks = f.glowMarks;
    blob(vb, 0, 0, 0, b.rx, b.ry, b.rz, b.square, (nx, ny, nz, x, y, z) => {
      if (f.human) { const H = f.human; return ny < -0.35 ? H.cloth : ny > 0.55 ? H.armor : nz > 0.3 ? (Math.abs(nx) < 0.2 && ny > 0 && ny < 0.35 ? [pal.glow, 2.4] : H.armor) : H.armorD; }
      if (f.plan !== 'quad') return nz > 0.35 && ny < 0.5 ? (f.plan === 'flyer' ? pal.belly : pal.soft) : (ny < -0.6 ? shade(pal.base, 0.85) : pal.base);
      if (ny < -0.45 || (nz > 0.55 && ny < 0.15 && f.mane.fur)) return pal.belly;
      const ix = vi(x), iy = vi(y), iz = vi(z);
      if (f.pattern === 'bolts' && ny > -0.35 && ny < 0.75 && Math.abs(nx) > 0.45) {
        // zigzag lightning bands down the flanks
        const zig = Math.abs(((iy % 4) + 4) % 4 - 2);
        if ((((iz + zig + Math.round(ps)) % 7) + 7) % 7 === 0) return glowMarks ? [pal.accent, 1.5] : pal.accent;
      }
      if (f.pattern === 'spots' && ny > -0.25 && hash2(ix + ps, iy * 7.1 + iz * 3.3) > 0.9) return pal.dark;
      if (f.pattern === 'stripes' && ny > -0.2 && Math.sin(z * 30 + ps) > 0.75) return pal.dark;
      if (glowMarks && f.pattern === 'socks' && ny > 0.6 && Math.abs(nx) < 0.25 && iz % 3 === 0) return [pal.glow, 2];
      // evolved: a row of glowing runes down the spine and along the flanks
      if (glowMarks && ny > 0.72 && Math.abs(nx) < 0.14 && ((iz % 2) + 2) % 2 === 0) return [pal.glow, 2.2];
      if (glowMarks && Math.abs(ny) < 0.12 && Math.abs(nx) > 0.8 && ((iz % 3) + 3) % 3 === 0) return [pal.glow, 1.8];
      return ny > 0.55 ? shade(pal.base, 1.06) : pal.base;
    }, { taper: b.frontBias });
    if (f.mane.fur) {
      // neck ruff
      blob(vb, 0, b.ry * 0.25, b.rz * 0.8, b.rx * 1.05, b.ry * 0.9, b.rz * 0.3, 2, (nx, ny) => ny < 0.3 ? pal.soft : null);
    }
    if (f.mane.flame) {
      blob(vb, 0, b.ry * 0.55, b.rz * 0.72, b.rx * 1.25, b.ry * 1.0, b.rz * 0.28, 2, (nx, ny, nz, x, y, z) =>
        ny > -0.1 && hash2(vi(x) * 3.1, vi(y) + vi(z) * 1.7) > 0.35 ? [ny > 0.6 ? pal.accent : pal.glow, 2.4] : null);
      this.emitters.push({ obj: this.body, local: new THREE.Vector3(0, b.ry * 1.3, b.rz * 0.72) });
    }
    vb.build(this.body);
  }

  private buildLegs(f: Form, pal: Palette, hipY: number) {
    const L = f.legs, b = f.body;
    const xs = b.rx * 0.62 + L.splay;
    const upright = f.plan !== 'quad';
    const spots: [number, number][] = upright ? [[b.rx * 0.5, 0], [-b.rx * 0.5, 0]] : [[xs, L.front], [-xs, L.front], [xs, L.back], [-xs, L.back]];
    for (const [x, z] of spots) {
      const pivot = new THREE.Group();
      pivot.position.set(x, hipY, upright ? 0 : z * (b.rz / 0.27) * 0.95);
      const vb = new VoxelBuilder(this.rng);
      const t = L.thick;
      for (let y = -S / 2; y > -L.len - 0.001; y -= S) {
        const k = -y / L.len; // 0 at hip, 1 at foot
        const w = t * (1.15 - k * 0.3);
        const sock = (f.pattern === 'socks' && k > 0.55) || (f.plan === 'biped' && k > 0.45);
        const col = f.plan === 'flyer' ? pal.hard : sock ? pal.dark : (k < 0.25 ? pal.base : shade(pal.base, 0.94));
        for (let ix = -w / 2 + S / 2; ix < w / 2; ix += S) for (let iz = -w / 2 + S / 2; iz < w / 2; iz += S)
          vb.add(ix, y, iz, S, col);
      }
      const fy = -L.len + S / 2;
      if (L.feet === 'paw') for (let ix = -t / 2; ix < t / 2; ix += S) vb.add(ix + S / 2, fy, t / 2 + S / 2, S, f.plan === 'flyer' ? pal.hard : pal.dark);
      if (L.feet === 'hoof') for (let ix = -t / 2 - S / 2; ix < t / 2 + S / 2; ix += S) for (let iz = -t / 2; iz < t / 2 + S; iz += S) vb.add(ix + S / 2, fy, iz, S, pal.dark);
      if (L.feet === 'stump') blob(vb, 0, fy + S, upright ? S * 0.6 : 0, t * 0.75, S * 1.5, t * (upright ? 0.95 : 0.75), 2, () => upright ? pal.dark : shade(pal.base, 0.85));
      vb.build(pivot);
      this.root.add(pivot);
      this.legs.push(pivot);
    }
  }

  private buildHead(f: Form, pal: Palette) {
    const h = f.head, b = f.body;
    this.head.position.set(0, h.neckY, h.neckZ);
    this.body.add(this.head);
    const vb = new VoxelBuilder(this.rng);
    const hy = h.ry * 0.2, hz = h.rz * 0.3;
    blob(vb, 0, hy, hz, h.rx, h.ry, h.rz, h.square, (nx, ny, nz) => {
      if (f.plan !== 'quad') {
        // chibi face: skin in front, hair everywhere else, a fringe across the forehead
        if (nz > 0.5 && ny < 0.45 && Math.abs(nx) < 0.9) return pal.belly;
        return ny > 0.6 && f.glowMarks && Math.abs(nx) < 0.15 ? [pal.glow, 1.8] : pal.base;
      }
      if (ny < -0.45 && f.mane.fur) return pal.belly;
      if (f.glowMarks && ny > 0.7 && Math.abs(nx) < 0.2 && nz > 0.1) return [pal.glow, 2.2];
      return pal.base;
    });
    // snout
    if (h.snout > 0.02) {
      const sz = hz + h.rz * 0.8 + h.snout * 0.45;
      blob(vb, 0, hy - h.ry * 0.3, sz, h.rx * 0.5, h.ry * 0.42, h.snout * 0.75, 2.2, (nx, ny) => (ny < 0 && f.mane.fur ? pal.belly : pal.base));
      vb.add(0, hy - h.ry * 0.12, sz + h.snout * 0.72, S * 1.3, pal.dark);
    }
    // neck connecting head to body
    blob(vb, 0, -h.neckY * 0.5, -h.neckZ * 0.25, h.rx * 0.7, Math.max(h.ry * 0.7, Math.abs(h.neckY) * 0.6 + 0.03), h.neckZ * 0.35 + 0.02, 2, () => pal.base);
    // horns
    if (h && f.horn.type !== 'none') {
      const hornC: Paint = f.horn.glow ? [pal.hard, 1.6] : pal.hard;
      const cone = (x0: number, y0: number, z0: number, len: number, lean: number, base: number) => {
        const n = Math.max(3, Math.round(len / S));
        for (let i = 0; i < n; i++) {
          const k = i / n, w = base * (1 - k * 0.85);
          const cy = y0 + i * S, cz = z0 + Math.pow(k, 1.6) * len * lean;
          for (let ix = -w / 2 + S / 2; ix < w / 2; ix += S) for (let iz = -w / 2 + S / 2; iz < w / 2; iz += S)
            vb.add(x0 + ix, cy, cz + iz, S, k > 0.7 && f.horn.glow ? pal.glow : (hornC as number), k > 0.7 && f.horn.glow ? { glow: 2.5 } : {});
        }
      };
      const front = hz + h.rz * 0.55;
      cone(0, hy + h.ry * 0.55, front, f.horn.size, 0.35, S * 3);
      if (f.horn.type === 'nosePair') cone(0, hy + h.ry * 0.85, hz + h.rz * 0.05, f.horn.size * 0.55, 0.2, S * 2);
    }
    // eyes: animals get voxel eyes; upright (humanoid) forms get the protagonist's pixel-art face
    if (f.plan !== 'quad') {
      const w = h.rx * 1.7, ht = w * 0.75;
      const mat = new THREE.MeshLambertMaterial({ map: faceTexture(pal.eye, false), transparent: true, alphaTest: 0.5, emissive: 0xffffff, emissiveIntensity: 0.25, emissiveMap: faceTexture(pal.eye, false) });
      // wrap the decal around the rounded head so its edges (and the eyes) sit on the surface from any angle
      const fy = hy - h.ry * 0.08, geo = new THREE.PlaneGeometry(w, ht, 10, 6), pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i) + fy - hy;
        const r = Math.max(0, 1 - Math.abs(x / h.rx) ** h.square - Math.abs(y / h.ry) ** h.square);
        pos.setZ(i, h.rz * r ** (1 / h.square) + S * 0.6);
      }
      geo.computeVertexNormals();
      const face = new THREE.Mesh(geo, mat);
      face.position.set(0, fy, hz);
      face.userData.open = mat.map; face.userData.closed = faceTexture(pal.eye, true);
      this.face = face;
      this.head.add(face);
    }
    const es = S * 1.45 * h.eye;
    if (f.plan === 'quad') for (const sx of [-1, 1]) {
      // sit each eye exactly on the rounded head surface so both read the same from any side
      const ex = sx * h.rx * 0.55, ey = hy + h.ry * 0.12;
      const r = Math.max(0, 1 - Math.abs(ex / h.rx) ** h.square - Math.abs((ey - hy) / h.ry) ** h.square);
      const ez = hz + h.rz * r ** (1 / h.square) + es * 0.05;
      this.eyes.add(eyeMesh(ex, ey, ez, es, sx, pal.eye, pal.dark));
    }
    this.head.add(this.eyes);
    vb.build(this.head);
    // ears
    if (f.ears.type !== 'none') {
      for (const sx of [-1, 1]) {
        const ear = new THREE.Group();
        ear.position.set(sx * h.rx * 0.55, hy + h.ry * 0.75, hz - h.rz * 0.15);
        ear.rotation.z = -sx * f.ears.tilt;
        const ev = new VoxelBuilder(this.rng), sz = f.ears.size;
        if (f.ears.type === 'pointy' || f.ears.type === 'long') {
          const n = Math.max(2, Math.round(sz / S)), w0 = f.ears.type === 'long' ? S * 2.5 : sz * 0.75;
          for (let i = 0; i < n; i++) {
            const k = i / n, w = w0 * (f.ears.type === 'long' ? 1 - k * 0.3 : 1 - k * 0.85);
            for (let ix = -w / 2 + S / 2; ix < w / 2 + 0.001; ix += S) {
              const inner = Math.abs(ix) < w / 2 - S && k < 0.75;
              ev.add(ix, i * S, 0, S, inner ? pal.belly : (k > 0.75 && f.tail.flame ? pal.dark : pal.base));
              ev.add(ix, i * S, -S, S, pal.base);
            }
          }
        } else {
          blob(ev, 0, sz * 0.5, 0, sz * 0.7, sz * 0.6, S * 0.9, 2, (nx, ny, nz) => (nz > 0 && Math.abs(nx) < 0.5 && ny < 0.4 ? pal.belly : pal.base));
        }
        ev.build(ear);
        this.head.add(ear);
        this.ears.push(ear);
      }
    }
  }

  private buildTail(f: Form, pal: Palette) {
    const t = f.tail, b = f.body;
    const n = t.type === 'stub' ? 1 : 4;
    const radii = t.type === 'bushy' ? [0.55, 0.95, 1.1, 0.75] : t.type === 'thin' ? [1, 0.9, 0.8, 1.6] : t.type === 'plume' ? [0.7, 0.9, 0.8, 0.55] : [1];
    for (let c = 0; c < t.count; c++) {
      const yaw = t.count > 1 ? (c - (t.count - 1) / 2) * 0.55 : 0;
      let parent: THREE.Object3D = this.body;
      const chain: THREE.Group[] = [];
      const segLen = t.len / n;
      for (let i = 0; i < n; i++) {
        const seg = new THREE.Group();
        if (i === 0) {
          seg.position.set(0, b.ry * 0.35, -b.rz * 0.92);
          seg.rotation.set(t.type === 'bushy' ? 0.75 : t.type === 'plume' ? -0.55 : 0.35, yaw, 0);
        } else {
          seg.position.set(0, 0, -segLen);
          seg.rotation.x = t.type === 'bushy' ? -0.18 : t.type === 'plume' ? 0.18 : 0.12;
        }
        const vb = new VoxelBuilder(this.rng);
        const r = t.thick * radii[i];
        const last = i === n - 1;
        const tip = t.type === 'bushy' && i >= n - 2;
        blob(vb, 0, 0, -segLen / 2, Math.max(r, S * 0.6), Math.max(r, S * 0.6), segLen * 0.62 + S * 0.5, 2, (nx, ny, nz) => {
          if (t.type === 'thin' && last) return pal.dark;
          if (t.type === 'plume') return last ? (f.glowMarks ? [pal.glow, 2] : pal.accent) : i === 0 ? pal.base : pal.soft;
          if (tip && t.flame && (last || nz < -0.2)) return [last ? pal.accent : pal.glow, last ? 2.6 : 1.8];
          if (tip) return pal.belly;
          return pal.base;
        });
        vb.build(seg);
        parent.add(seg);
        parent = seg;
        chain.push(seg);
      }
      if (t.flame) this.emitters.push({ obj: chain[chain.length - 1], local: new THREE.Vector3(0, 0, -segLen) });
      this.tails.push(chain);
    }
  }

  private buildBack(f: Form, pal: Palette, ps: number) {
    const bk = f.back, b = f.body;
    if (bk.type === 'shell') {
      const vb = new VoxelBuilder(this.rng);
      const cy = b.ry * 0.25;
      blob(vb, 0, cy, 0, b.rx * 1.12, bk.size, b.rz * 1.1, 2.2, (nx, ny, nz, x, y, z) => {
        const ix = vi(x), iz = vi(z);
        const moss = ny > 0.55 - hash2(ix * 1.3 + ps, iz * 2.1) * 0.35;
        if (moss) return f.glowMarks && hash2(ix + 3, iz + ps) > 0.93 ? [pal.glow, 1.8] : shade(pal.soft, 0.9 + hash2(ix, iz) * 0.25);
        const edge = ((ix + 100) % 4 === 0) || ((iz + 100) % 4 === 0);
        return edge ? shade(pal.hard, 0.7) : pal.hard;
      }, { half: 'top' });
      const rng = new Rng(Math.floor(ps * 1000));
      const topY = (x: number, z: number) => cy + bk.size * Math.pow(Math.max(0, 1 - Math.abs(x / (b.rx * 1.12)) ** 2.2 - Math.abs(z / (b.rz * 1.1)) ** 2.2), 1 / 2.2);
      for (let i = 0; i < bk.flowers; i++) {
        const x = rng.range(-b.rx * 0.7, b.rx * 0.7), z = rng.range(-b.rz * 0.7, b.rz * 0.7), y = topY(x, z);
        vb.add(x, y + S, z, S, 0x3e7a2a);
        vb.add(x, y + S * 2, z, S * 1.2, pal.accent, f.glowMarks ? { glow: 1.8 } : {});
        vb.add(x, y + S * 2, z, S * 0.6, 0xfff0a0, { sy: S * 1.4 });
      }
      if (bk.tree) {
        const ty = topY(0, 0);
        for (let y = ty; y < ty + 0.3; y += S) for (const [ox, oz] of [[-S / 2, -S / 2], [S / 2, -S / 2], [-S / 2, S / 2], [S / 2, S / 2]]) vb.add(ox, y, oz, S, 0x6a4a2c);
        const leaf = [0x9ccb4c, 0x7fb83e, 0x5f9a30, 0x447a26];
        blob(vb, 0, ty + 0.42, 0, 0.22, 0.17, 0.22, 2, (nx, ny, nz, x, y, z) => hash2(vi(x) * 2.3, vi(y) + vi(z) * 5.1) < 0.12 ? null : leaf[Math.max(0, Math.min(3, Math.round((0.5 - ny * 0.5) * 3 + hash2(vi(x), vi(z)) - 0.5)))], { s: S * 1.3 });
        for (let i = 0; i < 5; i++) {
          const a = i * 1.26, x = Math.sin(a) * 0.2, z = Math.cos(a) * 0.2;
          vb.add(x, ty + 0.4 + (i % 2) * 0.06, z, S * 1.3, pal.accent, { glow: 1.6 });
        }
        this.emitters.push({ obj: this.body, local: new THREE.Vector3(0, ty + 0.45, 0) });
      } else {
        this.emitters.push({ obj: this.body, local: new THREE.Vector3(0, cy + bk.size, 0) });
      }
      vb.build(this.body);
    }
    if (bk.type === 'spikes') {
      const vb = new VoxelBuilder(this.rng);
      for (let i = 0; i < bk.count; i++) {
        const k = bk.count === 1 ? 0.5 : i / (bk.count - 1);
        const z = b.rz * (0.45 - k * 1.05);
        const sizeK = 1 - Math.abs(k - 0.35) * 0.6;
        const h = bk.size * sizeK;
        const y0 = b.ry * 0.82;
        const n = Math.max(3, Math.round(h / S));
        for (let j = 0; j < n; j++) {
          const kk = j / n, w = S * 3 * sizeK * (1 - kk * 0.8);
          const cz = z - kk * kk * h * 0.5;
          for (let ix = -w / 2 + S / 2; ix < w / 2; ix += S) for (let iz = -w / 2 + S / 2; iz < w / 2; iz += S)
            vb.add(ix, y0 + j * S, cz + iz, S, kk > 0.4 ? pal.accent : shade(pal.accent, 0.7), bk.glow && kk > (f.glowMarks ? 0.35 : 0.7) ? { glow: f.glowMarks ? 1.2 + kk * 1.2 : 1.3 } : {});
        }
        this.spikeTips.push({ obj: this.body, local: new THREE.Vector3(0, y0 + n * S, z - h * 0.5) });
      }
      vb.build(this.body);
    }
  }

  /** Arms, wings and mushroom caps for the upright (slightly humanoid) body plans. */
  private buildUpright(f: Form, pal: Palette) {
    const b = f.body, h = f.head;
    if (f.arms.len > 0) for (const sx of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(sx * (b.rx + S * 0.4), b.ry * 0.45, 0);
      arm.rotation.z = sx * 0.18;
      const vb = new VoxelBuilder(this.rng), t = f.arms.thick;
      for (let y = -S / 2; y > -f.arms.len; y -= S) for (let ix = -t / 2 + S / 2; ix < t / 2; ix += S) for (let iz = -t / 2 + S / 2; iz < t / 2; iz += S)
        vb.add(ix, y, iz, S, f.human ? (y < -f.arms.len * 0.55 ? f.human.armor : f.human.skin) : pal.base);
      blob(vb, 0, -f.arms.len - S * 0.3, 0, t * 0.6, t * 0.6, t * 0.6, 2, () => f.human ? f.human.skin : pal.belly);
      // humanoids carry a flaming greatsword in the right hand
      if (f.human && sx > 0) {
        const L = f.human.sword, hy = -f.arms.len - S * 0.3;
        for (let i = -1; i <= 1; i++) vb.add(i * S, hy + S * 0.4, S, S, f.human.armorD);          // cross-guard
        for (let y = 0; y < L; y += S) {
          const k = y / L, z = S * 2 + y * 0.9;
          vb.add(0, hy - S * 0.2 + y * 0.35, z, S, k < 0.12 ? 0xc8c0b8 : 0xfff4c8, k < 0.12 ? {} : { glow: 1.6 });
          if (k >= 0.12) for (const side of [-1, 1]) vb.add(side * S, hy - S * 0.2 + y * 0.35, z, S, k > 0.7 ? 0xd02810 : 0xff7a20, { glow: 2.2 });
        }
        this.emitters.push({ obj: arm, local: new THREE.Vector3(0, hy + L * 0.3, S * 2 + L * 0.7) });
        this.emitters.push({ obj: arm, local: new THREE.Vector3(0, hy + L * 0.15, S * 2 + L * 0.4) });
      }
      vb.build(arm); this.body.add(arm); this.arms.push(arm);
    }
    if (f.wings.span > 0) for (const sx of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(sx * b.rx * 0.45, b.ry * 0.85, -b.rz * 0.75);
      wing.rotation.y = f.human ? sx * 0.55 : -sx * 0.45;
      const vb = new VoxelBuilder(this.rng), span = f.wings.span, ht = f.wings.height;
      for (let u = S / 2; u < span; u += S) {
        const k = u / span, top = k * ht * 0.45, len = ht * (1 - 0.5 * k) + (Math.round(u / S) % 2 ? S : 0);
        for (let v = 0; v < len; v += S) {
          const tipRow = v > len - S * 2.2;
          let c: Paint = k < 0.3 ? pal.base : pal.soft;
          if (tipRow || k > 0.86) c = f.glowMarks && tipRow ? [pal.glow, 1.35] : pal.accent;
          if (k < 0.3 && tipRow) c = pal.soft;
          if (f.human) c = sx < 0
            ? (tipRow || k > 0.75 ? [k > 0.86 ? 0xc02810 : 0xe86a20, f.glowMarks ? 1.5 : 1.15] : k > 0.4 ? 0xe89a3a : 0xf0c890)
            : (tipRow ? (f.glowMarks ? [pal.glow, 1.4] : pal.hard) : k < 0.35 ? 0xe4e0ea : 0xc8cee0);
          if (Array.isArray(c)) vb.add(sx * u, top - v, 0, S, c[0], { glow: c[1] });
          else vb.add(sx * u, top - v, 0, S, c);
        }
      }
      vb.build(wing); this.body.add(wing); this.wings.push(wing);
      this.emitters.push({ obj: wing, local: new THREE.Vector3(sx * span, span * 0.2, 0) });
    }
    if (f.human) {
      // long hair falling down the back (built on the head so it follows it), with a fringe and side locks
      const H = f.human, hv = new VoxelBuilder(this.rng), hy = h.ry * 0.2, hz = h.rz * 0.3;
      for (let y = hy; y > hy - h.ry - H.hairLen; y -= S) {
        const k = (hy - y) / (h.ry + H.hairLen), w = h.rx * (1.05 - k * 0.25);
        for (let x = -w; x <= w; x += S) for (let z = hz - h.rz * 0.95; z < hz - h.rz * 0.35; z += S)
          hv.add(x, y, z, S, k > 0.85 ? shade(pal.base, 0.8) : hash2(x * 40, y * 30) > 0.8 ? shade(pal.base, 1.12) : pal.base);
      }
      for (const sx of [-1, 1]) for (let y = hy; y > hy - h.ry * 1.6; y -= S) hv.add(sx * (h.rx + S * 0.3), y, hz + h.rz * 0.25, S, pal.base);
      for (let x = -h.rx * 0.9; x <= h.rx * 0.9; x += S) {
        const d = (Math.round(x / S) % 3 === 0 ? 2 : 1) * S;
        for (let y = 0; y < d; y += S) hv.add(x, hy + h.ry * 0.9 - y, hz + h.rz * 0.8, S, pal.base);
      }
      hv.add(0, hy + h.ry + S, hz, S, pal.base); hv.add(S * 0.6, hy + h.ry + S * 2, hz, S, pal.base);   // ahoge
      hv.add(h.rx * 0.7, hy + h.ry * 0.7, hz + h.rz * 0.3, S * 1.3, H.armor, { glow: 1.3 });          // hair ornament
      hv.build(this.head);
      // skirt with a gold hem
      const sv = new VoxelBuilder(this.rng);
      for (let y = 0; y < 0.09; y += S) { const r = b.rx * (1.05 + y * 4); for (let a = 0; a < Math.PI * 2; a += S / r) sv.add(Math.cos(a) * r, -b.ry * 0.55 - y, Math.sin(a) * r * 0.9, S, y > 0.07 ? H.armor : H.cloth); }
      sv.build(this.body);
    }
    if (f.cap.size > 0) {
      const vb = new VoxelBuilder(this.rng), r = f.cap.size;
      const hy = h.ry * 0.2, hz = h.rz * 0.3, cy = hy + h.ry * 0.82;
      blob(vb, 0, cy, hz - 0.01, r, r * 0.62, r, 2.1, (nx, ny, nz, x, y, z) => {
        if (ny < 0.12) return shade(pal.soft, 0.82); // gills under the rim
        const spot = hash2(Math.round(x / (S * 2.2)) + 7, Math.round(z / (S * 2.2)) * 3.1 + Math.round(y / (S * 2.2))) > 0.78;
        if (spot) return f.glowMarks ? [pal.glow, 2] : pal.soft;
        return ny > 0.7 ? shade(pal.hard, 1.08) : pal.hard;
      }, { half: 'top' });
      // a stubby stem knob on top and fringe of hair under the rim
      blob(vb, 0, cy - S * 0.5, hz - 0.01, h.rx * 1.05, S * 1.2, h.rz * 1.05, 2, (nx, ny, nz) => (nz > 0.6 ? null : pal.base));
      vb.build(this.head);
      this.emitters.push({ obj: this.head, local: new THREE.Vector3(0, cy + r * 0.62, hz) });
      // little mushrooms growing on the shoulders and back (evolved)
      if (f.back.flowers > 0) {
        const sv = new VoxelBuilder(this.rng);
        const spots: [number, number, number][] = [[-b.rx * 0.9, b.ry * 0.75, 0], [b.rx * 0.85, b.ry * 0.8, -b.rz * 0.3], [0, b.ry * 0.4, -b.rz * 1.0]];
        spots.slice(0, f.back.flowers).forEach(([x, y, z], i) => {
          sv.add(x, y + S, z, S, pal.soft);
          blob(sv, x, y + S * 2.2, z, S * (1.8 + i * 0.3), S * 1.2, S * (1.8 + i * 0.3), 2, (nx, ny) => ny > 0.5 && i % 2 ? [pal.glow, 1.8] : pal.hard, { half: 'top' });
        });
        sv.build(this.body);
      }
    }
  }

  // ---------------------------------------------------------------- per-frame
  /** speed: 0 idle, ~1 walking, ~2 running. */
  /** Ground height under a creature (set by the world view; other views keep their own y). */
  static ground: ((x: number, z: number) => number) | null = null;
  /** 淺水 (12/17): set by the world to WaterFx.wade, so every beast standing in the lake splashes and ripples */
  static wade: ((key: object, x: number, z: number, moving: boolean, size: number) => number) | null = null;
  /** Height above the ground, e.g. standing on a rock platform. */
  lift = 0;
  private flashK = 0;
  private flashMats?: THREE.MeshStandardMaterial[];
  /** Flash white for a moment when hit. */
  flash(k = 1) { this.flashK = Math.max(this.flashK, k); }
  private applyFlash(dt: number) {
    if (!this.flashMats) {
      this.flashMats = [];
      this.root.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m && 'emissive' in m && !this.flashMats!.includes(m)) { m.userData.e0 = m.emissive.clone(); m.userData.i0 = m.emissiveIntensity; this.flashMats!.push(m); } });
    }
    this.flashK = Math.max(0, this.flashK - dt * 7);
    const k = Math.min(1, this.flashK);
    if (this.pix) this.pix.flashU.value = k * 0.85;
    for (const m of this.flashMats) { m.emissive.copy(m.userData.e0).lerp(WHITE, k * 0.9); m.emissiveIntensity = m.userData.i0 + k * 0.9; } // 受擊白閃: towards white, not blown out
  }
  update(dt: number, time: number, speed: number) {
    if (this.pixelHeight && !this.pix) { this.pix = new PixelBeast(this.root, this.pixelHeight, this.shiny, this.species.id, this.shiny ? this.species.shiny : this.species.palette, this.fog, this.evolved); this.root.children.forEach(o => { if (o !== this.pix!.mesh) o.visible = false; }); }
    if (this.pix) this.pix.update(time, speed > 0.05, dt);
    if (this.flashK > 0 || this.flashMats) { if (this.flashK > 0 || this.flashMats!.some(m => m.emissiveIntensity !== m.userData.i0)) this.applyFlash(dt); }
    if (Creature.ground) this.root.position.y = Creature.ground(this.root.position.x, this.root.position.z) + this.lift;
    if (Creature.wade && this.root.visible && this.lift < 0.3) Creature.wade(this, this.root.position.x, this.root.position.z, speed > 0.05, Math.min(1.4, 0.35 + (this.pixelHeight ?? 1) * 0.3));
    const gait = this.species.gait;
    const freq = gait === 'trot' ? 9 : gait === 'plod' ? 4.5 : gait === 'hop' ? 7 : 6;
    const amp = gait === 'trot' ? 0.6 : gait === 'plod' ? 0.38 : 0.42;
    const moving = speed > 0.05;
    this.phase += dt * freq * (moving ? Math.min(2, speed) : 0);
    const ph = this.phase;
    const a = moving ? amp * Math.min(1, speed) : 0;
    const sw = Math.sin(ph) * a;
    if (this.plan !== 'quad') { this.updateUpright(dt, time, speed, moving); return; }
    this.legs.forEach((leg, i) => {
      const diag = i === 0 || i === 3 ? 1 : -1;
      leg.rotation.x += (sw * diag - leg.rotation.x) * Math.min(1, dt * 20);
    });
    const bob = moving ? Math.abs(Math.cos(ph)) * 0.02 * (gait === 'trot' ? 1.2 : 0.8) : 0;
    const breathe = Math.sin(time * 2.2 + this.rng.range(0, 0.01)) * 0.006;
    this.body.position.y = this.bodyBaseY + bob + breathe;
    this.body.rotation.z = moving && gait !== 'trot' ? Math.sin(ph) * 0.04 : 0;
    // head: bob while moving, look around while idle
    this.lookT -= dt;
    if (!moving && this.lookT < 0) { this.lookT = this.rng.range(1.5, 4); this.head.userData.yawT = this.rng.range(-0.5, 0.5); this.head.userData.pitchT = this.rng.range(-0.15, 0.2); }
    const yawT = moving ? 0 : this.head.userData.yawT ?? 0, pitchT = moving ? Math.sin(ph * 2) * 0.06 : this.head.userData.pitchT ?? 0;
    this.head.rotation.y += (yawT - this.head.rotation.y) * Math.min(1, dt * 4);
    this.head.rotation.x += (pitchT - this.head.rotation.x) * Math.min(1, dt * 6);
    // tails
    this.tails.forEach((chain, c) => chain.forEach((seg, i) => {
      if (i === 0) return;
      seg.rotation.y = Math.sin(time * (moving ? 7 : 2.4) - i * 0.7 + c * 1.3) * (moving ? 0.28 : 0.18);
    }));
    // ears twitch
    this.ears.forEach((e, i) => { e.rotation.x = Math.sin(time * 13 + i * 2) > 0.985 ? -0.35 : e.rotation.x * 0.85; });
    // blink
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blinkT = this.rng.range(2, 5); }
    this.eyes.scale.y = this.blinkT < 0.12 ? 0.15 : 1;
    if (this.face) { const m = this.face.material as THREE.MeshLambertMaterial; const t = this.blinkT < 0.12 ? this.face.userData.closed : this.face.userData.open; if (m.map !== t) { m.map = t; m.emissiveMap = t; } }
    this.fx.update(dt, time);
  }

  private updateUpright(dt: number, time: number, speed: number, moving: boolean) {
    const ph = this.phase, a = moving ? Math.min(1, speed) : 0;
    const breathe = Math.sin(time * 2.2) * 0.006;
    if (this.plan === 'flyer') {
      this.body.position.y = this.bodyBaseY + Math.sin(time * 2.6) * 0.03;
      const flap = Math.sin(time * (moving ? 13 : 7.5));
      this.wings.forEach((w, i) => { const sx = i === 0 ? -1 : 1; w.rotation.z = sx * (flap * 0.45 + 0.38); });
      this.body.rotation.x += ((moving ? 0.25 : 0.04) - this.body.rotation.x) * Math.min(1, dt * 4);
      this.legs.forEach((l, i) => { l.rotation.x = 0.35 + Math.sin(time * 2.6 + i) * 0.12; l.position.y = this.body.position.y - this.bodyBaseY + (l.userData.y0 ??= l.position.y); });
    } else {
      const sw = Math.sin(ph) * 0.6 * a;
      this.legs.forEach((l, i) => { l.rotation.x += ((i === 0 ? sw : -sw) - l.rotation.x) * Math.min(1, dt * 20); });
      this.arms.forEach((r, i) => { r.rotation.x = moving ? (i === 0 ? -sw : sw) * 0.9 : Math.sin(time * 2 + i) * 0.08; });
      this.body.position.y = this.bodyBaseY + Math.abs(Math.sin(ph)) * 0.05 * a + breathe;
      this.body.rotation.z = Math.sin(ph) * 0.07 * a + (moving ? 0 : Math.sin(time * 1.3) * 0.03);
    }
    this.lookT -= dt;
    if (!moving && this.lookT < 0) { this.lookT = this.rng.range(1.5, 4); this.head.userData.yawT = this.rng.range(-0.5, 0.5); this.head.userData.pitchT = this.rng.range(-0.12, 0.15); }
    this.head.rotation.y += ((moving ? 0 : this.head.userData.yawT ?? 0) - this.head.rotation.y) * Math.min(1, dt * 4);
    this.head.rotation.x += ((moving ? 0 : this.head.userData.pitchT ?? 0) - this.head.rotation.x) * Math.min(1, dt * 6);
    this.head.rotation.z = this.plan === 'biped' ? Math.sin(time * 1.1) * 0.05 : 0;
    this.tails.forEach((chain, c) => chain.forEach((seg, i) => { if (i) seg.rotation.y = Math.sin(time * 3 - i * 0.7 + c * 1.3) * 0.2; }));
    this.ears.forEach((e, i) => { e.rotation.x = Math.sin(time * 13 + i * 2) > 0.985 ? -0.35 : e.rotation.x * 0.85; });
    this.blinkT -= dt;
    if (this.blinkT < 0) this.blinkT = this.rng.range(2, 5);
    this.eyes.scale.y = this.blinkT < 0.12 ? 0.15 : 1;
    if (this.face) { const m = this.face.material as THREE.MeshLambertMaterial; const t = this.blinkT < 0.12 ? this.face.userData.closed : this.face.userData.open; if (m.map !== t) { m.map = t; m.emissiveMap = t; } }
    this.fx.update(dt, time);
  }

  emitterPoints(): Emitter[] { return this.emitters; }
  spikePoints(): Emitter[] { return this.spikeTips; }

  dispose() {
    this.fx.dispose();
    this.root.traverse(o => {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach(x => x.dispose());
      if (m.geometry && m.geometry !== boxGeo && !(o as THREE.Sprite).isSprite) m.geometry.dispose();
    });
    this.root.removeFromParent();
  }
}

/** Protagonist-style pixel face (same drawing rules as the swordswoman's sprite). */
const faceCache = new Map<string, THREE.CanvasTexture>();
function faceTexture(eyeHex: number, closed: boolean): THREE.CanvasTexture {
  const key = eyeHex + ':' + closed;
  const hit = faceCache.get(key); if (hit) return hit;
  const W = 16, H = 12, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  const px = (col: string, i: number, j: number, w = 1, h = 1) => { x.fillStyle = col; x.fillRect(i, j, w, h); };
  const eye = '#' + new THREE.Color(eyeHex).getHexString();
  const eyeL = '#' + new THREE.Color(eyeHex).lerp(new THREE.Color(0xffd0a0), 0.55).getHexString();
  const lash = '#2a0c0c';
  if (closed) {
    px(lash, 3, 6, 3); px(lash, 10, 6, 3); px(lash, 2, 5); px(lash, 13, 5);
  } else {
    // left eye: lash row, 2×3 iris, highlight top-left, light bottom-right, outer lash tick
    px(lash, 3, 4, 3); px(eye, 4, 5, 2, 3); px('#ffffff', 4, 5); px(eyeL, 5, 7);
    // right eye: an exact mirror of the left one
    px(lash, 10, 4, 3); px(eye, 10, 5, 2, 3); px('#ffffff', 11, 5); px(eyeL, 10, 7);
  }
  px('#ff9a90', 2, 8, 2); px('#ff9a90', 12, 8, 2);
  px('#a03a34', 7, 9, 2);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  faceCache.set(key, t);
  return t;
}

function eyeMesh(x: number, y: number, z: number, s: number, side: number, iris: number, dark: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const ic = new THREE.Color(iris), bright = ic.r * 0.3 + ic.g * 0.59 + ic.b * 0.11 > 0.45;
  // dark eyes sit in a white sclera; bright (glowing) eyes sit in a dark socket with a slit pupil
  const back = new THREE.Mesh(new THREE.BoxGeometry(s * 1.2, s * 1.45, s * 0.4), new THREE.MeshStandardMaterial({ color: bright ? dark : 0xffffff, roughness: 0.6 }));
  const ir = new THREE.Mesh(new THREE.BoxGeometry(s * 0.85, s * 1.1, s * 0.4), bright
    ? new THREE.MeshBasicMaterial({ color: ic.clone().multiplyScalar(1.6) })
    : new THREE.MeshStandardMaterial({ color: iris, roughness: 0.4 }));
  ir.position.set(-side * s * 0.06, -s * 0.08, s * 0.06);
  g.add(back, ir);
  if (bright) {
    const slit = new THREE.Mesh(new THREE.BoxGeometry(s * 0.22, s * 0.9, s * 0.3), new THREE.MeshBasicMaterial({ color: 0x0a0608 }));
    slit.position.set(-side * s * 0.06, -s * 0.08, s * 0.14); g.add(slit);
  } else {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(s * 0.32, s * 0.32, s * 0.3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(side * s * 0.12, s * 0.18, s * 0.16); g.add(hl);
  }
  g.rotation.y = side * 0.32;
  return g;
}

// ===================================================================== element FX
const dotTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
})();

interface Particle { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number }

class ElementFx {
  private pts: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private parts: Particle[] = [];
  private next = 0;
  private arcs?: THREE.LineSegments;
  private arcT = 0;
  private light?: THREE.PointLight;
  private tmp = new THREE.Vector3();
  private color: THREE.Color;
  private glow: THREE.Color;
  private auraT = 0;

  private halo?: THREE.Sprite;
  private evolved: boolean;
  constructor(private c: Creature, pal: Palette, private aura: boolean, withLight: boolean, evolved = false) {
    this.evolved = evolved;
    if (evolved) {
      // a soft element-coloured glow around the body; Lv4 makes it brighter
      this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: new THREE.Color(pal.glow).multiplyScalar(aura ? 0.3 : 0.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.halo.scale.setScalar(aura ? 1.2 : 0.9); this.halo.position.y = 0.3; c.root.add(this.halo);
    }
    const N = 70;
    for (let i = 0; i < N; i++) this.parts.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1 });
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const el = fxEl(c.species.element);
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({ map: dotTex, size: el === 'fire' || el === 'thunder' ? 0.06 : 0.07, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.pts.frustumCulled = false;
    c.root.add(this.pts);
    this.color = new THREE.Color(pal.glow);
    this.glow = new THREE.Color(pal.accent);
    if (el === 'thunder' && c.spikePoints().length > 1) {
      const n = (c.spikePoints().length - 1) * 6 * 2;
      const ag = new THREE.BufferGeometry();
      ag.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      this.arcs = new THREE.LineSegments(ag, new THREE.LineBasicMaterial({ color: new THREE.Color(pal.glow).multiplyScalar(3), transparent: true, blending: THREE.AdditiveBlending }));
      this.arcs.frustumCulled = false;
      c.root.add(this.arcs);
    }
    if (withLight && (el === 'fire' || el === 'thunder')) {
      this.light = new THREE.PointLight(pal.glow, 1.2, 2.5, 1.6);
      c.root.add(this.light);
    }
  }

  private localOf(e: Emitter, out: THREE.Vector3) {
    out.copy(e.local);
    e.obj.localToWorld(out);
    return this.c.root.worldToLocal(out);
  }

  private spawn(at: THREE.Vector3, v: THREE.Vector3, life: number) {
    const p = this.parts[this.next++ % this.parts.length];
    p.p.copy(at); p.v.copy(v); p.life = p.max = life;
  }

  update(dt: number, time: number) {
    const el = fxEl(this.c.species.element), tmp = this.tmp;
    const r = Math.random, dtE = dt;
    dt = dt * (this.evolved ? 1.8 : 1);
    const em = this.c.emitterPoints();
    if (el === 'fire') {
      for (const e of em) if (r() < dt * 26) {
        this.localOf(e, tmp).add(new THREE.Vector3((r() - 0.5) * 0.08, (r() - 0.5) * 0.05, (r() - 0.5) * 0.08));
        this.spawn(tmp, new THREE.Vector3((r() - 0.5) * 0.15, 0.5 + r() * 0.5, (r() - 0.5) * 0.15), 0.4 + r() * 0.5);
      }
    } else if (el === 'dark') {
      for (const e of em) if (r() < dt * 6) {
        this.localOf(e, tmp).add(new THREE.Vector3((r() - 0.5) * 0.35, 0, (r() - 0.5) * 0.35));
        this.spawn(tmp, new THREE.Vector3((r() - 0.5) * 0.08, 0.1 + r() * 0.1, (r() - 0.5) * 0.08), 2 + r() * 1.5);
      }
    } else if (el === 'light') {
      for (const e of em) if (r() < dt * 7) {
        this.localOf(e, tmp).add(new THREE.Vector3((r() - 0.5) * 0.1, (r() - 0.5) * 0.1, (r() - 0.5) * 0.1));
        this.spawn(tmp, new THREE.Vector3((r() - 0.5) * 0.12, -0.15 - r() * 0.1, (r() - 0.5) * 0.12), 1.2 + r());
      }
    } else if (el === 'plant') {
      for (const e of em) if (r() < dt * 3) {
        this.localOf(e, tmp).add(new THREE.Vector3((r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4));
        this.spawn(tmp, new THREE.Vector3((r() - 0.5) * 0.1, 0.12 + r() * 0.12, (r() - 0.5) * 0.1), 1.8 + r());
      }
    } else if (el === 'thunder') {
      for (const e of this.c.spikePoints()) if (r() < dt * 4) {
        this.localOf(e, tmp);
        for (let k = 0; k < 3; k++) this.spawn(tmp, new THREE.Vector3((r() - 0.5) * 1.2, r() * 0.9, (r() - 0.5) * 1.2), 0.12 + r() * 0.15);
      }
    }
    if (this.halo) {
      const k = 1 + Math.sin(time * 2.4) * 0.12;
      this.halo.scale.setScalar((this.aura ? 1.2 : 0.9) * k); this.halo.position.y = this.c.height * 0.45 / Math.max(0.01, this.c.root.scale.y);
    }
    if (this.aura) {
      this.auraT += dt;
      if (r() < dt * 14) {
        const a = r() * Math.PI * 2, rad = 0.45;
        this.spawn(tmp.set(Math.cos(a) * rad, 0.03, Math.sin(a) * rad), new THREE.Vector3(-Math.sin(a) * 0.15, 0.25 + r() * 0.3, Math.cos(a) * 0.15), 1 + r() * 0.6);
      }
    }
    this.parts.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dtE; p.p.addScaledVector(p.v, dtE);
        if (el === 'plant' || el === 'dark' || el === 'light') { p.v.x += Math.sin(time * 2 + i) * dt * 0.1; }
        if (el === 'fire') { p.v.x += Math.sin(time * 9 + i) * dt * 0.4; }
      }
      const k = Math.max(0, p.life / p.max);
      this.pos.set([p.p.x, p.p.y, p.p.z], i * 3);
      const fade = el === 'plant' || el === 'dark' ? Math.sin(k * Math.PI) : el === 'light' ? Math.sin(k * Math.PI) * (0.6 + 0.4 * Math.sin(time * 14 + i)) : k;
      const c = el === 'fire' ? [3 * fade, (0.6 + 0.9 * k) * fade, 0.25 * k * k * fade] : [this.color.r * 2.2 * fade, this.color.g * 2.2 * fade, this.color.b * 2.2 * fade];
      if (el === 'fire') { const g = this.color; c[0] = (g.r * 1.2 + 1.6 * k) * fade; c[1] = (g.g * 1.6) * fade * (0.5 + k); c[2] = g.b * 2 * fade * k; }
      this.col.set(c, i * 3);
    });
    (this.pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.pts.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    if (this.arcs) {
      this.arcT -= dt;
      if (this.arcT < 0) {
        this.arcT = 0.06;
        const on = Math.random() < 0.45;
        this.arcs.visible = on;
        if (on) {
          const tips = this.c.spikePoints().map(e => this.localOf(e, new THREE.Vector3()));
          const arr = (this.arcs.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
          let j = 0;
          for (let s = 0; s < tips.length - 1; s++) {
            const a = tips[s], b = tips[s + 1];
            let prev = a.clone();
            for (let k = 1; k <= 6; k++) {
              const t = k / 6;
              const pnt = a.clone().lerp(b, t);
              if (k < 6) pnt.add(new THREE.Vector3((Math.random() - 0.5) * 0.06, Math.sin(t * Math.PI) * 0.05 + (Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.04));
              arr.set([prev.x, prev.y, prev.z, pnt.x, pnt.y, pnt.z], j); j += 6;
              prev = pnt;
            }
          }
          this.arcs.geometry.attributes.position.needsUpdate = true;
        }
      }
    }
    if (this.light) {
      const e = this.c.emitterPoints()[0] ?? this.c.spikePoints()[0];
      if (e) this.light.position.copy(this.localOf(e, this.tmp));
      this.light.intensity = 1.0 + Math.sin(time * 17) * 0.25 + Math.sin(time * 29) * 0.15;
    }
  }

  dispose() { /* geometries/materials are disposed via the creature root traversal */ }
}

/** Particle style per element: the newer elements borrow an existing motion with their own colour. */
function fxEl(e: string): string { return e === 'water' || e === 'wind' ? 'plant' : e === 'rock' ? 'dark' : e; }
