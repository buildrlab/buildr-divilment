import * as THREE from 'three';
import { Build, col } from './build';
import { clamp, lerp, smooth } from './util';
import { beasts } from './beasts';
import head from './folk/folk.json';
import clips from './folk/motion.json';
import folkUrl from './folk/folk.bin?url';
import motionUrl from './folk/motion.bin?url';

const SHEETS = import.meta.glob('./folk/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export type Model = 'shirt' | 'jacket' | 'jumper' | 'suit' | 'farmer' | 'tee' | 'blouse' | 'nana' | 'boy' | 'girl' | 'garda' | 'magpie' | 'bride' | 'lad' | 'lass';
export type Wear = 'flat' | 'garda' | 'pilot' | 'helmet' | 'woolly';
/** What somebody looks like: which body and clothes, what colours they are dyed, and what is on their head. */
export type Look = { model: Model; top: string; top2?: string; legs: string; skin: string; hair: string; wear?: Wear; hat?: string; size?: number };
export type Hold = 'fists' | 'hurl' | 'shovel' | 'rake' | 'fork' | 'gun';
export type Pose = 'down' | 'hit' | 'move' | 'sit' | 'ride' | 'wave' | 'dance' | 'dive' | 'puck' | 'swim' | 'cheer' | 'point' | 'sweep' | 'air';
/** Somebody to draw. Everything that moves the limbs is worked out from these few numbers. */
export type Body = { x: number; y: number; z: number; yaw: number; tilt?: number; roll?: number; pace: number; step: number; pose: Pose; t: number; look: Look; hidden?: boolean; hurley?: boolean; /** what is in the hand when hurley is set */ arm?: Hold; aim?: boolean; /** 1 while lying down, falling to 0 as they get up */ up?: number; /** kept by People: where they are in the stride, and how they stood last */ life?: Life };
type Life = { ph: number; idle: number; pace: number; q: Float32Array; seen: number };
type Clip = { off: number; n: number; dur: number; loop: number; speed: number };

const NB = 24, ST = NB * 4 + 3, WIDE = NB * 3 + 5, FAR = [6.5, 36];
const B = { pelvis: 0, spine1: 1, spine2: 2, spine3: 3, neck: 4, head: 5, uarmL: 7, larmL: 8, handL: 9, fingL: 10, uarmR: 12, larmR: 13, handR: 14, fingR: 15, thighL: 16, calfL: 17, footL: 18, toeL: 19, thighR: 20, calfR: 21, footR: 22, toeR: 23 };
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 9, 3, 11, 12, 13, 14, 0, 16, 17, 18, 0, 20, 21, 22];
type Part = (typeof head)[number];
type Kit = { h: number; J: number[][]; row: THREE.InstancedBufferAttribute[]; mesh: THREE.Mesh[]; n: number[]; top: number[]; wide: number };

let folk: ArrayBuffer, motion: Float32Array; const sheet: Record<string, THREE.Texture> = {}; const C = clips as unknown as Record<string, Clip>;
/** Fetches the bodies, their clothes and the recorded movement. */
export async function loadFolk() {
  await beasts.load();
  const [a, m] = await Promise.all([fetch(folkUrl).then((r) => r.arrayBuffer()), fetch(motionUrl).then((r) => r.arrayBuffer())]); folk = a; const L = new THREE.TextureLoader();
  await Promise.all((head as Part[]).map((p) => L.loadAsync(SHEETS[`./folk/${p.name}.webp`]).then((t) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; sheet[p.name] = t; })));
  motion = new Float32Array(Object.values(C).reduce((s, c) => s + c.n, 0) * ST); let o = 0;
  for (const c of Object.values(C)) { const q = new Int16Array(m, c.off, c.n * ST), base = o; for (let f = 0; f < c.n; f++) { for (let i = 0; i < NB * 4; i++) motion[o + i] = q[f * NB * 4 + i] / 32767; for (let i = 0; i < 3; i++) motion[o + NB * 4 + i] = q[c.n * NB * 4 + f * 3 + i] / 4000; o += ST; } c.off = base; }
}
/** Blends a recorded clip into out: joint turns, then where the hips are. t runs 0 to 1 through a stride, or in seconds. */
function sample(name: string, t: number, out: Float32Array, w = 1, first = true) {
  const c = C[name]; let f: number, a: number, b: number; if (c.loop === 1) { f = (((t % 1) + 1) % 1) * c.n; a = Math.floor(f) % c.n; b = (a + 1) % c.n; } else if (c.loop === 2) { const L = c.n - 1; f = ((t / c.dur) * L) % (2 * L); if (f > L) f = 2 * L - f; a = Math.min(L, Math.floor(f)); b = Math.min(L, a + 1); } else { f = clamp(t / c.dur, 0, 1) * (c.n - 1); a = Math.floor(f); b = Math.min(c.n - 1, a + 1); }
  const k = f - Math.floor(f), A = c.off + a * ST, D = c.off + b * ST, M = motion;
  for (let i = 0; i < NB; i++) { const o = i * 4; let s = 0, r = w; for (let j = 0; j < 4; j++) s += M[A + o + j] * M[D + o + j]; s = s < 0 ? -1 : 1; if (!first) { let e = 0; for (let j = 0; j < 4; j++) e += out[o + j] * M[A + o + j]; if (e < 0) r = -w; } for (let j = 0; j < 4; j++) { const v = (M[A + o + j] * (1 - k) + M[D + o + j] * k * s) * r; out[o + j] = first ? v : out[o + j] + v; } }
  for (let j = 0; j < 3; j++) { const v = (M[A + NB * 4 + j] * (1 - k) + M[D + NB * 4 + j] * k) * w; out[NB * 4 + j] = first ? v : out[NB * 4 + j] + v; }
}

const VERT = `attribute float zone;attribute vec4 si;attribute vec4 sw;attribute float iRow;uniform highp sampler2D bones;varying vec3 vDye;varying float vZone;varying vec2 vSheet;varying vec3 vHoop,vRest;
mat4 bone(float i){int r=int(iRow+.5),x=int(i+.5)*3;vec4 a=texelFetch(bones,ivec2(x,r),0),b=texelFetch(bones,ivec2(x+1,r),0),c=texelFetch(bones,ivec2(x+2,r),0);return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);}
vec3 dye(int i){return texelFetch(bones,ivec2(${NB * 3}+i,int(iRow+.5)),0).rgb;}
`;
const SKINNED = `vec4 sq=sw/(sw.x+sw.y+sw.z+sw.w);mat4 sk=bone(si.x)*sq.x+bone(si.y)*sq.y+bone(si.z)*sq.z+bone(si.w)*sq.w;`;
const skinned = (s: THREE.WebGLProgramParametersWithUniforms, bones: THREE.Texture) => { s.uniforms.bones = { value: bones }; s.vertexShader = VERT + s.vertexShader.replace('#include <beginnormal_vertex>', `${SKINNED}\nvec3 objectNormal=mat3(sk)*normal;`).replace('#include <begin_vertex>', `#ifndef USE_FOLK_NORMAL\n${''}#endif\nvec3 rest=position*${1 / 16000};vec3 transformed=(sk*vec4(rest,1.)).xyz;vZone=zone;vSheet=uv;`); };

/** Everybody in view. Each kind of body is drawn in one go at each of three levels of detail, its joints read from a small picture. */
export class People {
  private kits = {} as Record<Model, Kit>; private rows: Float32Array; private tex: THREE.DataTexture; private n = 0; hats = {} as Record<Wear | 'hurl', THREE.InstancedMesh>; private hn = {} as Record<Wear | 'hurl', number>; private dt = 0.016; private clock = 0; /** where the picture is taken from */ eye = new THREE.Vector3(); /** how near somebody must be for the finest detail: less on a phone */ detail = 1;
  constructor(scene: THREE.Scene, public max = 60) {
    this.rows = new Float32Array(WIDE * max * 4); this.tex = new THREE.DataTexture(this.rows, WIDE, max, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; const bones = this.tex;
    for (const p of head as Part[]) {
      const v = new THREE.InterleavedBuffer(new Int16Array(folk, p.pos, p.nv * 4), 4), at = { position: new THREE.InterleavedBufferAttribute(v, 3, 0), zone: new THREE.InterleavedBufferAttribute(v, 1, 3), normal: new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(folk, p.nor, p.nv * 4), 4), 3, 0, true), uv: new THREE.BufferAttribute(new Uint16Array(folk, p.uv, p.nv * 2), 2, true), si: new THREE.BufferAttribute(new Uint8Array(folk, p.si, p.nv * 4), 4), sw: new THREE.BufferAttribute(new Uint8Array(folk, p.sw, p.nv * 4), 4, true) };
      const mt = new THREE.MeshStandardMaterial({ map: sheet[p.name], roughness: 0.85, metalness: 0 }); mt.onBeforeCompile = (s) => { skinned(s, bones); s.vertexShader = s.vertexShader.replace('vZone=zone;', `vZone=zone;int z=int(zone+.5);vDye=z==0?dye(3):z==1?dye(0):z==2?dye(2):z==3?dye(4):vec3(1.);vHoop=z==1?dye(1):vec3(-1.);vRest=rest/tall;`).replace('#include <common>', '#include <common>\nuniform float tall;'); s.uniforms.tall = { value: p.h };
        s.fragmentShader = 'varying vec3 vDye,vHoop,vRest;varying float vZone;varying vec2 vSheet;\n' + s.fragmentShader.replace('#include <map_fragment>', `vec4 T=texture2D(map,vSheet);int Zn=int(vZone+.5);if(Zn==3&&T.a<.42)discard;diffuseColor.rgb=Zn==1||Zn==2?T.rgb*2.65*(vHoop.r>=0.&&abs(vRest.y-.685)<.03&&abs(vRest.x)<.128?vHoop:vDye):Zn==3?T.rgb*4.6*vDye:T.rgb*vDye;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=Zn==0?.56:Zn==3?.5:Zn==4?.5:Zn==5?.6:.92;'); };
      const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = (s) => { skinned(s, bones); s.vertexShader = s.vertexShader.replace('vec3 transformed', `${SKINNED}vec3 transformed`); };
      const k: Kit = { h: p.h, J: p.joints, row: [], mesh: [], n: [0, 0, 0], top: [p.head[1][1], (p.head[0][2] + p.head[1][2]) / 2], wide: p.head[1][0] - p.head[0][0] };
      for (const [o, n] of p.lod) { const g = new THREE.InstancedBufferGeometry(); for (const a in at) g.setAttribute(a, (at as any)[a]); g.setIndex(new THREE.BufferAttribute(new Uint16Array(folk, o as number, n as number), 1)); const r = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); r.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iRow', r); g.instanceCount = 0; const m = new THREE.Mesh(g, mt); m.customDepthMaterial = dm; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.visible = false; scene.add(m); k.row.push(r); k.mesh.push(m); }
      this.kits[p.name as Model] = k;
    }
    const I = new THREE.Matrix4(), g = (f: (b: Build) => void) => { const b = new Build(); f(b); return b.geo(); }, W = col('#ffffff'), dark = col('#15171c'); const lathe = (p: number[][], s = 20) => new THREE.LatheGeometry(p.map((q) => new THREE.Vector2(q[0], q[1])), s); const peak = (r: number, tip: number, y: number) => new THREE.CylinderGeometry(r, r * 1.02, 0.008, 18, 1, false, -1.15, 2.3).scale(1, 1, tip).rotateX(0.16).translate(0, y, r * 0.18);
    // measured in metres round a head 15.5 cm wide, with the brow at nought
    const wood = col('#a77d4c'), iron = col('#6d7278'), rust = col('#7a5b45'), blued = col('#23262b'), stock = col('#5a3420'), pole = (b: Build, l: number, y: number) => b.add(new THREE.CylinderGeometry(0.0165, 0.018, l, 9).translate(0, y - l / 2, 0), I, wood);
    const G: Record<Wear | Exclude<Hold, 'fists'> | 'shells', THREE.BufferGeometry> = {
      shovel: g((b) => { pole(b, 1.0, 0.42); b.add(new THREE.TorusGeometry(0.055, 0.012, 7, 16).translate(0, 0.46, 0), I, wood); b.add(new THREE.CylinderGeometry(0.021, 0.026, 0.2, 9).translate(0, -0.6, 0), I, iron); b.add(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 12, 1, true, -0.85, 1.7).translate(0, -0.82, -0.13), I, iron); b.add(new THREE.ConeGeometry(0.1, 0.09, 10, 1, true, -0.95, 1.9).rotateX(Math.PI).scale(1, 1, 0.35).translate(0, -1.0, -0.03), I, iron); }),
      rake: g((b) => { pole(b, 1.35, 0.5); b.box(0, -0.88, 0, 0.42, 0.03, 0.025, iron); for (let i = 0; i < 12; i++) b.add(new THREE.CylinderGeometry(0.004, 0.0025, 0.085, 5).rotateX(Math.PI / 2 - 0.15).translate(-0.198 + i * 0.036, -0.87, 0.045), I, iron); b.add(new THREE.CylinderGeometry(0.02, 0.022, 0.1, 9).translate(0, -0.8, 0), I, iron); }),
      fork: g((b) => { pole(b, 1.2, 0.45); b.add(new THREE.CylinderGeometry(0.02, 0.022, 0.12, 9).translate(0, -0.76, 0), I, rust); b.box(0, -0.84, 0, 0.2, 0.02, 0.016, iron); for (const x of [-0.095, -0.032, 0.032, 0.095]) b.add(new THREE.CylinderGeometry(0.006, 0.0025, 0.3, 6).rotateX(-0.12).translate(x, -0.98, 0.018), I, iron); }),
      gun: g((b) => { for (const x of [-0.0125, 0.0125]) b.add(new THREE.CylinderGeometry(0.0115, 0.0125, 0.7, 12).translate(x, -0.47, 0.022), I, blued); b.box(0, -0.8, 0.024, 0.006, 0.66, 0.01, blued); b.add(new THREE.CapsuleGeometry(0.021, 0.2, 5, 10).scale(1.15, 1, 0.8).translate(0, -0.32, 0.002), I, stock); b.box(0, -0.13, 0.008, 0.042, 0.13, 0.05, iron); b.add(new THREE.TorusGeometry(0.024, 0.004, 5, 14).rotateY(Math.PI / 2).translate(0, -0.03, -0.032), I, blued); b.add(new THREE.CylinderGeometry(0.017, 0.021, 0.15, 10).scale(1, 1, 1.25).rotateX(-0.3).translate(0, 0.05, -0.012), I, stock); b.add(new THREE.CylinderGeometry(0.02, 0.028, 0.24, 10).scale(0.85, 1, 2).rotateX(-0.12).translate(0, 0.22, -0.045), I, stock); b.box(0, 0.33, -0.06, 0.042, 0.018, 0.115, dark); }),
      shells: g((b) => { b.box(0, -0.06, 0, 0.2, 0.12, 0.13, col('#a5231f')); b.box(0, 0.055, 0, 0.202, 0.012, 0.132, col('#d9c27a')); for (let i = 0; i < 8; i++) { const x = -0.072 + (i % 4) * 0.048, z = i < 4 ? -0.032 : 0.032; b.add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.05, 10).translate(x, 0.075, z), I, col('#b3201d')); b.add(new THREE.CylinderGeometry(0.0135, 0.0135, 0.014, 10).translate(x, 0.102, z), I, col('#d2a94c')); } }),
      flat: g((b) => { b.add(lathe([[0.0, 0.088], [0.045, 0.084], [0.083, 0.066], [0.098, 0.04], [0.094, 0.02], [0.082, 0.008]]).scale(0.93, 1, 1.16).rotateX(0.1).translate(0, 0.012, 0.004), I, W); b.add(peak(0.086, 1.32, 0.012), I, W); }),
      garda: g((b) => { const n = col('#141d38'); b.add(lathe([[0, 0.098], [0.08, 0.1], [0.122, 0.082], [0.118, 0.07], [0.086, 0.052]]).scale(1, 1, 1.12).rotateX(-0.08), I, n); b.add(new THREE.CylinderGeometry(0.087, 0.085, 0.045, 22, 1, true).scale(1, 1, 1.18).translate(0, 0.032, 0), I, n); b.add(new THREE.CylinderGeometry(0.0885, 0.0885, 0.006, 22, 1, true).scale(1, 1, 1.18).translate(0, 0.022, 0), I, col('#c9b26a')); b.add(peak(0.082, 1.5, 0.012), I, dark); b.add(new THREE.CylinderGeometry(0.016, 0.016, 0.006, 10).rotateX(Math.PI / 2 - 0.2).translate(0, 0.055, 0.113), I, col('#d8c07a')); }),
      pilot: g((b) => { const n = col('#11182b'); b.add(lathe([[0, 0.1], [0.08, 0.104], [0.128, 0.09], [0.122, 0.076], [0.087, 0.054]]).scale(1, 1, 1.1).rotateX(-0.12), I, col('#f0f0ec')); b.add(new THREE.CylinderGeometry(0.088, 0.086, 0.045, 22, 1, true).scale(1, 1, 1.18).translate(0, 0.033, 0), I, n); b.add(peak(0.083, 1.5, 0.012), I, dark); b.add(new THREE.BoxGeometry(0.05, 0.018, 0.006).translate(0, 0.045, 0.106), I, col('#d9b04a')); }),
      helmet: g((b) => { b.add(lathe([[0, 0.125], [0.05, 0.12], [0.092, 0.085], [0.106, 0.03], [0.112, 0.002], [0.13, -0.012], [0.128, -0.016], [0.1, -0.004]]).scale(0.95, 1, 1.18), I, W); b.add(new THREE.TorusGeometry(0.105, 0.007, 6, 20, Math.PI).rotateY(Math.PI / 2).scale(1, 1.15, 1.18).translate(0, 0.01, 0), I, W); b.add(new THREE.CylinderGeometry(0.108, 0.108, 0.012, 24, 1, true).scale(0.97, 1, 1.2).translate(0, 0.022, 0), I, col('#f4e24a')); }),
      woolly: g((b) => { b.add(lathe([[0, 0.128], [0.04, 0.12], [0.075, 0.092], [0.092, 0.045], [0.094, 0.012]]).scale(0.95, 0.86, 1.18), I, W); b.add(new THREE.TorusGeometry(0.09, 0.012, 7, 24).rotateX(Math.PI / 2).scale(0.96, 1.5, 1.18).translate(0, 0.016, 0), I, W); }),
      hurl: g((b) => { const a = col('#c79a62'); b.add(new THREE.CylinderGeometry(0.0135, 0.0175, 0.66, 8).scale(1.15, 1, 0.8).translate(0, -0.24, 0), I, a); b.add(new THREE.SphereGeometry(0.075, 14, 8).scale(0.92, 1.45, 0.17).translate(0.022, -0.63, 0), I, a); b.add(new THREE.CylinderGeometry(0.0155, 0.0155, 0.24, 8).translate(0, -0.02, 0), I, col('#23262b')); b.add(new THREE.BoxGeometry(0.135, 0.018, 0.03).translate(0.022, -0.655, 0), I, col('#8b8f94')); }) };
    const hm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }); for (const k in G) { const q = new THREE.InstancedMesh(G[k as Wear], hm, /hurl|shovel|rake|fork|gun/.test(k) ? 14 : 24); q.setColorAt(0, W); q.castShadow = true; q.frustumCulled = false; q.count = 0; this.hats[k as Wear] = q; this.hn[k as Wear] = 0; scene.add(q); }
  }
  begin(dt = 0.016, eye?: THREE.Vector3) { this.dt = dt; this.clock += dt; if (eye) this.eye.copy(eye); this.n = 0; for (const k in this.kits) this.kits[k as Model].n.fill(0); for (const k in this.hn) this.hn[k as Wear] = 0; }
  end() {
    for (const k in this.kits) { const q = this.kits[k as Model]; q.mesh.forEach((m, i) => { m.visible = q.n[i] > 0; (m.geometry as THREE.InstancedBufferGeometry).instanceCount = q.n[i]; if (q.n[i]) q.row[i].needsUpdate = true; }); } this.tex.needsUpdate = true;
    for (const k in this.hats) { const q = this.hats[k as Wear]; q.count = this.hn[k as Wear]; q.visible = q.count > 0; if (q.count) { q.instanceMatrix.needsUpdate = true; q.instanceColor.needsUpdate = true; } }
  }
  private put(k: string, m: THREE.Matrix4, c: string) { const q = this.hats[k], i = this.hn[k]; if (i >= q.instanceMatrix.count) return; q.setMatrixAt(i, m); q.setColorAt(i, colour(c)); this.hn[k] = i + 1; }
  /** Works out how one person holds themselves and adds them to the picture. */
  draw(b: Body) {
    if (b.hidden || this.n >= this.max) return; const L = b.look, K = this.kits[L.model] || this.kits.shirt, s = L.size ?? 1, S = K.h / 1.83; const life = (b.life ||= { ph: Math.random(), idle: Math.random() * 20, pace: 0, q: new Float32Array(ST), seen: -9 }); const dt = Math.min(this.dt, 0.1), fresh = this.clock - life.seen > 0.3; life.seen = this.clock; life.idle += dt; life.pace += (b.pace - life.pace) * (fresh ? 1 : 1 - Math.exp(-dt * 9)); const v = life.pace, t = b.t;
    // how they stand or go: recorded walking, jogging and running, in step with the ground
    const go = smooth(0.08, 0.6, v), sc = S * s, vv = v / sc, w1 = smooth(1.7, 3, vv), w2 = smooth(3.4, 5.6, vv); let first = true; const add = (n: string, w: number, p: number) => { if (w < 0.004) return; sample(n, p, q, w, first); first = false; };
    life.ph += (dt * vv) / lerp(lerp(1.32, 2.35, w1), 3.3, w2) ; add('idle', (1 - go) * 0.7, life.idle); add('ready', (1 - go) * 0.3, life.idle + 3); add('walk', go * (1 - w1), life.ph); add('jog', go * w1 * (1 - w2) * 0.5, life.ph); add('run', go * w1 * (1 - w2) * 0.5, life.ph); add('sprint', go * w2, life.ph); let py = 0, pitch = 0, drop = 0, tw = 0, bent = 0, nod = 0, hold = true;
    if (b.pose === 'down') { const f = Math.min(1, b.t / 0.42), u = b.up ?? 1, k = Math.min(f * f, u * u * (3 - 2 * u)); pitch = -1.52 * k; drop = 0.13 * k; nod = 0.12 * k; }
    if (b.pose === 'puck') sample('swing', 0.9 + (clamp(t, 0, 1) - 0.4) * 1.5, q); if (b.pose === 'air') { sample('jump', 0.62, q); hold = false; } norm(); q[NB * 4] = q[NB * 4 + 2] = 0; if (hold) q[NB * 4 + 1] = Math.min(q[NB * 4 + 1], 1.03);
    if (b.pose === 'sit' || b.pose === 'ride') { for (let i = 0; i < NB; i++) q.set(REST, i * 4); py = b.pose === 'sit' ? 0.42 / sc : 0.8 / sc; } else if (b.pose === 'dive' || b.pose === 'swim') { for (let i = 0; i < NB; i++) q.set(REST, i * 4); pitch = b.pose === 'dive' ? 1.35 : 1.3; py = b.pose === 'dive' ? 0.4 : 0.1 + Math.sin(t * 3) * 0.04; }
    const J = K.J, held = b.hurley ? b.arm || 'hurl' : 'fists', gun = held === 'gun'; if (!py) py = q[NB * 4 + 1] / 1.01522 * J[0][1] / S; const hop = b.pose === 'cheer' ? Math.abs(Math.sin(t * 6)) * 0.1 : b.pose === 'dance' ? Math.abs(Math.sin(t * 9)) * 0.08 : 0;
    if (b.pose === 'dance') tw = Math.sin(t * 4.5) * 0.15; if (b.pose === 'sweep') { bent = 0.35; tw = Math.sin(t * 4) * 0.35; } if (b.pose === 'ride') bent = 0.22; if (b.pose === 'hit') { const k = Math.sin(Math.min(1, b.t / 0.45) * Math.PI); bent = 0.55 * k; tw = 0.35 * k; } if (b.pose === 'swim') nod = -0.7; if (b.pose === 'move' && go < 0.1) nod = Math.sin(life.idle * 0.5) * 0.02;
    if (bent || tw) for (const i of [B.spine1, B.spine2, B.spine3]) turn(i, bent / 3, tw / 3); if (nod) turn(B.neck, nod * 0.5, 0), turn(B.head, nod * 0.5, 0); if (go < 0.1 && b.pose !== 'puck') turn(B.neck, 0, Math.sin(life.idle * 0.45) * Math.sin(life.idle * 0.17) * 0.35);
    lean(6, -0.17); lean(11, 0.17); /* the shoulders hang */ P[0] = 0; P[1] = py * S; P[2] = 0; fk(J, 0);
    if (b.pose !== 'swim' && b.pose !== 'dive') { const o = B.head * 4, x = g[o], y = g[o + 1], z = g[o + 2], w = g[o + 3], p = Math.asin(clamp(2 * (y * z - x * w), -1, 1)) + 0.04; /* they look ahead of them, not at their feet */ turn(B.neck, p * 0.45, 0); turn(B.head, p * 0.5, 0); fk(J, B.neck); }
    switch (b.pose) {
      case 'sit': for (const e of SIDES) { aim(J, e.thigh, e.s * 0.13, -0.04, 1); aim(J, e.calf, e.s * 0.02, -0.82, 0.55); aim(J, e.uarm, e.s * 0.22, -0.78, 0.6); aim(J, e.larm, e.s * -0.12, 0.22, 1); aim(J, e.hand, e.s * -0.35, 0.05, 1); } break;
      case 'ride': for (const e of SIDES) { aim(J, e.thigh, e.s * 0.42, -0.35, 0.85); aim(J, e.calf, e.s * 0.04, -0.95, -0.25); aim(J, e.uarm, e.s * 0.35, -0.6, 0.75); aim(J, e.larm, e.s * 0.02, -0.12, 1); } break;
      case 'wave': aim(J, B.uarmR, -0.85, 0.42, 0.25); aim(J, B.larmR, -0.15 + Math.sin(t * 7) * 0.38, 1, 0.18); aim(J, B.handR, Math.sin(t * 7 - 0.5) * 0.45, 1, 0.1); break;
      case 'cheer': for (const e of SIDES) { aim(J, e.uarm, e.s * 0.6, 0.75, 0.2); aim(J, e.larm, e.s * (0.1 + Math.sin(t * 6 + e.s) * 0.15), 1, 0.1); } break;
      case 'point': aim(J, B.uarmR, -0.45, -0.25, 0.85); aim(J, B.larmR, -0.25, 0.1, 1); aim(J, B.handR, -0.2, 0.05, 1); break;
      case 'dance': for (const e of SIDES) { const k = Math.max(0, Math.sin(t * 9) * e.s); aim(J, e.thigh, e.s * 0.08, -1 + k * 0.5, k * 1.1 + 0.05); aim(J, e.calf, e.s * -0.03, -1, -k * 1.1); aim(J, e.uarm, e.s * 0.14, -1, 0.02); aim(J, e.larm, e.s * 0.04, -1, 0.06); } break;
      case 'sweep': aim(J, B.uarmL, 0.1, -0.7, 0.6); aim(J, B.larmL, -0.3, -0.5, 0.8); aim(J, B.uarmR, -0.15, -0.75, 0.5); aim(J, B.larmR, 0.25, -0.1, 0.9); break;
      case 'dive': for (const e of SIDES) { aim(J, e.uarm, e.s * 0.2, 1, 0.12); aim(J, e.larm, e.s * 0.05, 1, 0.1); aim(J, e.thigh, e.s * 0.06, -1, -0.12); aim(J, e.calf, 0, -1, -0.25); } break;
      case 'swim': for (const e of SIDES) { const a = t * 4 + (e.s > 0 ? 0 : Math.PI), k = Math.sin(t * 9) * 0.22 * e.s; aim(J, e.uarm, e.s * 0.3, Math.cos(a), -Math.sin(a) * 0.9); aim(J, e.larm, e.s * 0.05, Math.cos(a) * 0.8 + 0.35, Math.max(-0.2, -Math.sin(a))); aim(J, e.thigh, e.s * 0.05, -1, k); aim(J, e.calf, e.s * 0.03, -1, k - 0.12); } break;
      case 'air': for (const e of SIDES) { aim(J, e.uarm, e.s * 0.8, 0.1, 0.45); aim(J, e.larm, e.s * 0.35, 0.45, 0.8); } break;
      case 'puck': break; case 'hit': break;
      case 'down': { const k = -pitch / 1.52; if (k > 0.1) for (const e of SIDES) { aim(J, e.uarm, e.s * (0.3 + 0.75 * k), -0.75 + 0.3 * k, 0.1); aim(J, e.larm, e.s * (0.5 + e.s * 0.25), -0.5 + (e.s > 0 ? 0.9 : 0) * k, 0.12); aim(J, e.thigh, e.s * 0.2, -1, 0.1 + (e.s > 0 ? 0.35 : 0) * k); aim(J, e.calf, e.s * 0.12, -1, e.s > 0 ? -0.35 * k : -0.02); } break; }
      default: if (gun) { if (b.aim) { aim(J, B.uarmR, -0.45, -0.42, 0.42); aim(J, B.larmR, 0.42, 0.42, 0.75); aim(J, B.uarmL, -0.12, -0.42, 0.95); aim(J, B.larmL, -0.42, 0.36, 0.85); } else { aim(J, B.uarmR, -0.25, -0.95, 0.02); aim(J, B.larmR, 0.25, -0.3, 0.8); aim(J, B.uarmL, 0.05, -0.85, 0.42); aim(J, B.larmL, -0.45, -0.05, 0.75); } } else if (b.hurley && held !== 'hurl') { aim(J, B.uarmR, -0.2, -1, -0.02); aim(J, B.larmR, -0.05, -0.62, 0.72); } else if (b.hurley) { aim(J, B.larmR, -0.12, -0.75, 0.62); } }
    if (b.hurley && b.pose === 'puck') { const e = 1 - Math.abs(clamp(t, 0, 1) - 0.4); aim(J, B.larmL, -0.55 * e, -0.45, 0.75); }
    // into the world
    _e.set(pitch + (b.tilt || 0), b.yaw, b.roll || 0, 'YXZ'); _q.setFromEuler(_e); World.compose(_p.set(b.x, b.y + hop + drop, b.z), _q, _s.set(s, s, s)); const W = World.elements, row = this.n++, R = this.rows; let o = row * WIDE * 4;
    for (let i = 0; i < NB; i++, o += 12) { const a = i * 4, x = g[a], y = g[a + 1], z = g[a + 2], w = g[a + 3], j = J[i]; const m0 = 1 - 2 * (y * y + z * z), m1 = 2 * (x * y - z * w), m2 = 2 * (x * z + y * w), m3 = 2 * (x * y + z * w), m4 = 1 - 2 * (x * x + z * z), m5 = 2 * (y * z - x * w), m6 = 2 * (x * z - y * w), m7 = 2 * (y * z + x * w), m8 = 1 - 2 * (x * x + y * y); const tx = P[i * 3] - m0 * j[0] - m1 * j[1] - m2 * j[2], ty = P[i * 3 + 1] - m3 * j[0] - m4 * j[1] - m5 * j[2], tz = P[i * 3 + 2] - m6 * j[0] - m7 * j[1] - m8 * j[2];
      for (let r = 0; r < 3; r++) { const A = W[r], D = W[r + 4], E = W[r + 8]; R[o + r * 4] = A * m0 + D * m3 + E * m6; R[o + r * 4 + 1] = A * m1 + D * m4 + E * m7; R[o + r * 4 + 2] = A * m2 + D * m5 + E * m8; R[o + r * 4 + 3] = A * tx + D * ty + E * tz + W[r + 12]; } }
    const dyes = [L.top, L.top2, L.legs, L.skin, L.hair]; for (let i = 0; i < 5; i++, o += 4) { const c = dyes[i]; if (!c) { R[o] = -1; continue; } const q = i === 3 ? tan(c) : colour(c); R[o] = q.r; R[o + 1] = q.g; R[o + 2] = q.b; }
    const d = Math.hypot(this.eye.x - b.x, this.eye.y - b.y - 1, this.eye.z - b.z), lod = d < FAR[0] * this.detail ? 0 : d < FAR[1] * this.detail || CRUDE.test(L.model) ? 1 : 2; K.row[lod].array[K.n[lod]++] = row;
    if (L.wear && d < 70) { const j = B.head; _q.set(g[j * 4], g[j * 4 + 1], g[j * 4 + 2], g[j * 4 + 3]); const k = (K.wide / 0.155) * 1.02; _p.set(0, K.top[0] - 0.066 * k - J[j][1], K.top[1] - J[j][2]).applyQuaternion(_q); _p.x += P[j * 3]; _p.y += P[j * 3 + 1]; _p.z += P[j * 3 + 2]; Hat.compose(_p, _q, _s.set(k, k, k)); this.put(L.wear, Hat.premultiply(World), L.hat || '#ffffff'); }
    if (b.hurley && held !== 'fists') { const a = B.larmR * 3, h = B.handR * 3, f = B.fingR * 3; if (b.pose === 'puck') _p.set(P[h] - P[a], P[h + 1] - P[a + 1], P[h + 2] - P[a + 2]); else if (gun) { if (b.aim) _p.set(0.02, 0.02, 1); else _p.set(0.62, -0.3, 0.72); } else if (b.pose === 'down') _p.set(-0.9, 0.2, 0.1); else if (held === 'hurl') _p.set(-0.12, -0.55, 0.85); else _p.set(-0.1, 0.72, 0.62); _q.setFromUnitVectors(_d.set(0, -1, 0), _p.normalize()); Hat.compose(_p.set((P[h] + P[f]) / 2, (P[h + 1] + P[f + 1]) / 2 - 0.01, (P[h + 2] + P[f + 2]) / 2), _q, _s.set(1, 1, 1)); this.put(held, Hat.premultiply(World), '#ffffff'); }
  }
}
const CRUDE = /jacket|blouse|bride/;
const REST = [0, 0, 0, 1], SIDES = [{ s: 1, thigh: B.thighL, calf: B.calfL, uarm: B.uarmL, larm: B.larmL, hand: B.handL }, { s: -1, thigh: B.thighR, calf: B.calfR, uarm: B.uarmR, larm: B.larmR, hand: B.handR }];
/** q: each joint's turn from its parent. g: its turn in the body's own space. P: where it is. */
const q = new Float32Array(ST), g = new Float32Array(NB * 4), P = new Float32Array(NB * 3);
function norm() { for (let i = 0; i < NB; i++) { const o = i * 4, l = 1 / (Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]) || 1); for (let j = 0; j < 4; j++) q[o + j] *= l; } }
function times(o: Float32Array, k: number, a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number) { const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = b[j], by = b[j + 1], bz = b[j + 2], bw = b[j + 3]; o[k] = aw * bx + ax * bw + ay * bz - az * by; o[k + 1] = aw * by - ax * bz + ay * bw + az * bx; o[k + 2] = aw * bz + ax * by - ay * bx + az * bw; o[k + 3] = aw * bw - ax * bx - ay * by - az * bz; }
function fk(J: number[][], from: number) { for (let i = from; i < NB; i++) { const p = PARENT[i]; if (p < 0) { g.set(q.subarray(0, 4), 0); continue; } times(g, i * 4, g, p * 4, q, i * 4); const a = J[i], b = J[p], x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2], qx = g[p * 4], qy = g[p * 4 + 1], qz = g[p * 4 + 2], qw = g[p * 4 + 3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); P[i * 3] = P[p * 3] + x + qw * tx + qy * tz - qz * ty; P[i * 3 + 1] = P[p * 3 + 1] + y + qw * ty + qz * tx - qx * tz; P[i * 3 + 2] = P[p * 3 + 2] + z + qw * tz + qx * ty - qy * tx; } }
const t4 = new Float32Array(4), u4 = new Float32Array(4);
/** Bends a joint forward and turns it to the side, before the limbs are placed. */
function turn(i: number, x: number, y: number) { u4[0] = Math.sin(x / 2) * Math.cos(y / 2); u4[1] = Math.cos(x / 2) * Math.sin(y / 2); u4[2] = -Math.sin(x / 2) * Math.sin(y / 2); u4[3] = Math.cos(x / 2) * Math.cos(y / 2); t4.set(q.subarray(i * 4, i * 4 + 4)); times(q, i * 4, u4, 0, t4, 0); }
/** Tips a joint sideways. */
function lean(i: number, z: number) { u4[0] = u4[1] = 0; u4[2] = Math.sin(z / 2); u4[3] = Math.cos(z / 2); t4.set(q.subarray(i * 4, i * 4 + 4)); times(q, i * 4, u4, 0, t4, 0); }
/** Points a limb a given way, the shortest way round. */
function aim(J: number[][], i: number, x: number, y: number, z: number) {
  const c = i + 1; _p.set(P[c * 3] - P[i * 3], P[c * 3 + 1] - P[i * 3 + 1], P[c * 3 + 2] - P[i * 3 + 2]).normalize(); _q.setFromUnitVectors(_p, _d.set(x, y, z).normalize()); u4[0] = _q.x; u4[1] = _q.y; u4[2] = _q.z; u4[3] = _q.w; times(t4, 0, u4, 0, g, i * 4); const p = PARENT[i] * 4; u4[0] = -g[p]; u4[1] = -g[p + 1]; u4[2] = -g[p + 2]; u4[3] = g[p + 3]; times(q, i * 4, u4, 0, t4, 0); fk(J, i);
}
const World = new THREE.Matrix4(), Hat = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3();
const colours = new Map<string, THREE.Color>(), tans = new Map<string, THREE.Color>(); const colour = (c: string) => { let q = colours.get(c); if (!q) colours.set(c, (q = new THREE.Color(c))); return q; };
/** Skin is a photograph already, so its colour is a change from that. */
const tan = (c: string) => { let q = tans.get(c); if (!q) { const a = colour('#e3b795'), b = colour(c); tans.set(c, (q = new THREE.Color(b.r / a.r, b.g / a.g, b.b / a.b))); } return q; };

const SK = ['#e3b795', '#dcab86', '#ecc6a8', '#a9764f', '#6d4530', '#e6bd9f', '#e3b795', '#d8a27c'], HR = ['#3b2716', '#1d1512', '#6e3716', '#a97f48', '#77736e', '#54301a', '#c0a064', '#2a1d14'], TP = ['#34506e', '#7c2f2f', '#3f5a46', '#a0813e', '#4b4458', '#8f8a80', '#2b3440', '#c9c2b2', '#2f5f66', '#5f3b2c'], LG = ['#2b3850', '#3a3733', '#23262c', '#55523f', '#3f4a5c'];
const MEN: Model[] = ['shirt', 'jacket', 'jumper', 'suit', 'jacket', 'jumper'], WOMEN: Model[] = ['tee', 'blouse', 'tee', 'nana', 'blouse'];
export function somebody(r: () => number): Look { const p = <T,>(a: T[]) => a[(r() * a.length) | 0]; const child = r() < 0.22, man = r() < 0.5, model: Model = child ? (man ? 'boy' : 'girl') : p(man ? MEN : WOMEN); const old = model === 'nana'; return { model, top: p(TP), top2: child && r() < 0.5 ? p(TP) : undefined, legs: model === 'suit' ? p(['#22252c', '#2d3140', '#3a3631']) : p(LG), skin: p(SK), hair: old ? p(['#b9b6b0', '#8f8b85', '#d2cfc8']) : p(HR), wear: man && !child && r() < 0.16 ? p<Wear>(['flat', 'woolly']) : undefined, hat: p(['#4a4437', '#3a3a3c', '#5a4a38', '#2c3440']), size: 0.96 + r() * 0.08 }; }
export const GARDA: Look = { model: 'garda', top: '#ffffff', legs: '#1b2338', skin: '#e3b795', hair: '#3b2716', wear: 'garda', size: 1 }, MAGPIE: Look = { model: 'magpie', top: '#ffffff', legs: '#1a1b1f', skin: '#e3b795', hair: '#15110f', wear: 'woolly', hat: '#17181b', size: 1 };
