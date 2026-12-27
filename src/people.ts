import * as THREE from 'three';
import { Build, col } from './build';
import { clamp, lerp } from './util';

export type Look = { top: string; top2?: string; legs: string; skin: string; hair: string; style: 'short' | 'long' | 'cap' | 'garda' | 'mask' | 'bald' | 'curly'; hat?: string; size?: number; belly?: number };
export type Pose = 'move' | 'sit' | 'ride' | 'wave' | 'dance' | 'dive' | 'puck' | 'swim' | 'cheer' | 'point' | 'sweep' | 'air';
/** Somebody to draw. Everything that moves the limbs is worked out from these few numbers. */
export type Body = { x: number; y: number; z: number; yaw: number; tilt?: number; roll?: number; pace: number; step: number; pose: Pose; t: number; look: Look; hidden?: boolean; hurley?: boolean };
const PARTS = ['torso', 'stripe', 'hips', 'thigh', 'shin', 'shoe', 'arm', 'fore', 'hand', 'head', 'face', 'short', 'long', 'curly', 'cap', 'garda', 'mask', 'hurl'] as const;
type Part = (typeof PARTS)[number];

export class People {
  m = {} as Record<Part, THREE.InstancedMesh>; n = {} as Record<Part, number>;
  constructor(scene: THREE.Scene, public max = 60) {
    const W = col('#ffffff'), I = new THREE.Matrix4(); const g = (f: (b: Build) => void) => { const b = new Build(); f(b); return b.geo(); };
    const cap = (r: number, h: number, seg = 10) => new THREE.CapsuleGeometry(r, h, 3, seg); const sph = (r: number, a = 12, b = 9) => new THREE.SphereGeometry(r, a, b);
    const dark = col('#20242c'), white = col('#ffffff'), pink = col('#d9705f');
    const G: Record<Part, THREE.BufferGeometry> = {
      torso: g((b) => { b.add(cap(0.165, 0.26, 12).scale(1.12, 1, 0.82).translate(0, 0.26, 0), I, W); b.add(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 8).translate(0, 0.53, 0), I, W); }),
      stripe: g((b) => b.add(new THREE.CylinderGeometry(0.17, 0.168, 0.11, 14, 1, true).scale(1.12, 1, 0.84).translate(0, 0.3, 0), I, W)),
      hips: g((b) => b.add(cap(0.15, 0.06, 12).scale(1.12, 1, 0.86), I, W)),
      thigh: g((b) => b.add(cap(0.082, 0.24, 8).translate(0, -0.17, 0), I, W)), shin: g((b) => b.add(cap(0.062, 0.26, 8).translate(0, -0.17, 0), I, W)),
      shoe: g((b) => { b.add(sph(0.085, 9, 6).scale(0.85, 0.7, 1.55).translate(0, -0.02, 0.055), I, W); b.add(new THREE.BoxGeometry(0.14, 0.035, 0.25).translate(0, -0.065, 0.055), I, white); }),
      arm: g((b) => b.add(cap(0.058, 0.17, 8).translate(0, -0.12, 0), I, W)), fore: g((b) => b.add(cap(0.046, 0.16, 8).translate(0, -0.11, 0), I, W)), hand: g((b) => b.add(sph(0.06, 8, 6), I, W)),
      head: g((b) => { b.add(sph(0.215, 16, 12).scale(0.95, 1.04, 0.96), I, W); b.add(sph(0.034, 8, 6).translate(0, -0.02, 0.21), I, W); for (const s of [-1, 1]) b.add(sph(0.045, 8, 6).scale(0.5, 1, 1).translate(0.205 * s, -0.01, 0), I, W); }),
      face: g((b) => { for (const s of [-1, 1]) { b.add(sph(0.042, 9, 7).scale(0.95, 1.2, 0.5).translate(0.078 * s, 0.03, 0.178), I, white); b.add(sph(0.024, 8, 6).scale(1, 1.25, 0.6).translate(0.075 * s, 0.028, 0.197), I, dark); b.add(new THREE.BoxGeometry(0.075, 0.016, 0.02).rotateZ(-0.12 * s).translate(0.08 * s, 0.105, 0.19), I, dark); b.add(sph(0.03, 7, 5).scale(1, 0.7, 0.3).translate(0.12 * s, -0.055, 0.165), I, pink); } b.add(new THREE.TorusGeometry(0.052, 0.011, 5, 10, Math.PI).rotateZ(Math.PI).rotateX(-0.25).translate(0, -0.075, 0.19), I, dark); }),
      short: g((b) => { b.add(new THREE.SphereGeometry(0.232, 14, 8, 0, 6.3, 0, 1.45).rotateX(-0.42).translate(0, 0.012, -0.008), I, W); b.add(sph(0.09, 8, 6).scale(1.5, 0.6, 0.8).translate(0.03, 0.2, 0.12), I, W); }),
      long: g((b) => { b.add(new THREE.SphereGeometry(0.236, 14, 8, 0, 6.3, 0, 1.5).rotateX(-0.45).translate(0, 0.012, -0.01), I, W); b.add(cap(0.13, 0.2, 8).scale(1.35, 1, 0.6).translate(0, -0.13, -0.15), I, W); }),
      curly: g((b) => { for (let i = 0; i < 15; i++) { const a = i * 2.4, h = 0.02 + (i / 15) * 0.2, r = Math.sqrt(Math.max(0, 0.052 - h * h)); b.add(sph(0.085, 7, 5).translate(Math.cos(a) * r, h + 0.04, Math.sin(a) * r * 0.95 - 0.05), I, W); } }),
      cap: g((b) => { b.add(new THREE.SphereGeometry(0.236, 14, 7, 0, 6.3, 0, 1.4).translate(0, 0.03, -0.004), I, W); b.add(new THREE.CylinderGeometry(0.2, 0.2, 0.022, 14, 1, false, -1.2, 2.4).scale(0.9, 1, 1.35).translate(0, 0.08, 0.07), I, W); }),
      garda: g((b) => { const n = col('#1b2a4e'); b.add(new THREE.CylinderGeometry(0.27, 0.22, 0.1, 16).translate(0, 0.2, 0), I, n); b.add(new THREE.CylinderGeometry(0.222, 0.222, 0.07, 16).translate(0, 0.13, 0), I, col('#f2d13c')); b.add(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 12, 1, false, -1.2, 2.4).scale(1, 1, 1.4).translate(0, 0.1, 0.06), I, col('#0c1222')); b.add(sph(0.035, 6, 5).translate(0, 0.19, 0.25), I, col('#ffe27a')); }),
      mask: g((b) => { b.add(new THREE.SphereGeometry(0.24, 14, 8, 0, 6.3, 0, 1.35).translate(0, 0.03, -0.006), I, dark); b.add(new THREE.CylinderGeometry(0.217, 0.217, 0.085, 16, 1, true).scale(0.97, 1, 0.985).translate(0, 0.035, 0), I, dark); b.add(new THREE.ConeGeometry(0.06, 0.18, 8).rotateX(Math.PI / 2).translate(0, -0.02, 0.27), I, col('#f2b134')); b.add(sph(0.07, 8, 6).translate(0, 0.28, 0), I, white); }),
      hurl: g((b) => { const a = col('#d9b277'); b.add(new THREE.CylinderGeometry(0.018, 0.022, 0.75, 6).translate(0, -0.32, 0), I, a); b.add(sph(0.1, 10, 6).scale(0.95, 1.2, 0.22).translate(0.03, -0.75, 0), I, a); b.add(new THREE.CylinderGeometry(0.024, 0.024, 0.2, 6).translate(0, 0, 0), I, col('#c0392b')); b.add(new THREE.BoxGeometry(0.2, 0.025, 0.05).translate(0.03, -0.78, 0), I, col('#444')); }) };
    for (const k of PARTS) { const mt = new THREE.MeshLambertMaterial({ vertexColors: true }); const two = ['thigh', 'shin', 'shoe', 'arm', 'fore', 'hand'].includes(k); const q = new THREE.InstancedMesh(G[k], mt, max * (two ? 2 : 1)); q.setColorAt(0, W); q.castShadow = true; q.receiveShadow = false; q.frustumCulled = false; q.count = 0; this.m[k] = q; this.n[k] = 0; scene.add(q); }
  }
  begin() { for (const k of PARTS) this.n[k] = 0; }
  end() { for (const k of PARTS) { const q = this.m[k]; q.count = this.n[k]; q.visible = q.count > 0; q.instanceMatrix.needsUpdate = true; q.instanceColor.needsUpdate = true; } }
  private put(k: Part, m: THREE.Matrix4, c: string) { const q = this.m[k], i = this.n[k]; if (i >= q.instanceMatrix.count) return; q.setMatrixAt(i, m); q.setColorAt(i, colour(c)); this.n[k] = i + 1; }
  /** Works out one person's limbs and adds them to the picture. */
  draw(b: Body) {
    if (b.hidden || this.n.head >= this.max) return; const L = b.look, s = L.size ?? 1; let bob = 0, lean = 0, hipY = 0.76, twist = 0; const run = clamp((b.pace - 2.2) / 3, 0, 1), go = clamp(b.pace / 1.4, 0, 1), ph = b.step;
    let th = [0, 0], kn = [0, 0], ar = [0.06, 0.06], ou = [0.13, 0.13], el = [0.18, 0.18], spread = 0.02, headTurn = 0, nod = 0, pitch = 0; const t = b.t;
    const sw = Math.sin(ph) * lerp(0.5, 0.95, run) * go; th = [sw, -sw]; kn = [Math.max(0, Math.sin(ph + 1.9)) * lerp(0.7, 1.7, run) * go, Math.max(0, Math.sin(ph + 1.9 + Math.PI)) * lerp(0.7, 1.7, run) * go]; ar = [-sw * 0.95, sw * 0.95]; el = [lerp(0.2, 1.5, run * go), lerp(0.2, 1.5, run * go)]; lean = run * go * 0.16; bob = Math.abs(Math.cos(ph)) * lerp(0.03, 0.08, run) * go; twist = sw * 0.12; if (go < 0.1) { bob += Math.sin(t * 2) * 0.006; headTurn = Math.sin(t * 0.7) * 0.25; ou = [0.15, 0.15]; }
    switch (b.pose) {
      case 'sit': hipY = 0.42; th = [-1.42, -1.42]; kn = [1.15, 1.15]; ar = [-1.05, -1.05]; el = [0.5, 0.5]; spread = 0.1; bob = lean = 0; break;
      case 'ride': hipY = 0.78; th = [-1.05, -1.05]; kn = [1.35, 1.35]; ar = [-1.1, -1.1]; el = [0.3, 0.3]; spread = 0.28; lean = 0.18; bob = 0; break;
      case 'wave': ar[1] = -2.7; ou[1] = 0.35 + Math.sin(t * 9) * 0.3; el[1] = 0.35; break;
      case 'cheer': ar = [-2.8, -2.8]; ou = [0.3, 0.3]; bob = Math.abs(Math.sin(t * 7)) * 0.18; th = [-0.1, 0.1]; break;
      case 'point': ar[1] = -1.5; ou[1] = 0.05; el[1] = 0.05; break;
      case 'dance': { const q = Math.sin(t * 9); th = [Math.max(0, q) * -1, Math.max(0, -q) * -1]; kn = [Math.max(0, q) * 1.6, Math.max(0, -q) * 1.6]; bob = Math.abs(q) * 0.12; ar = [0, 0]; ou = [0.1, 0.1]; twist = Math.sin(t * 4.5) * 0.3; break; }
      case 'sweep': { const q = Math.sin(t * 5); ar = [-0.9 + q * 0.3, -0.9 + q * 0.3]; ou = [-0.2, -0.2]; twist = q * 0.4; lean = 0.25; break; }
      case 'dive': pitch = 1.35; hipY = 0.4; ar = [-2.9, -2.9]; th = [0.2, -0.1]; break;
      case 'swim': pitch = 1.25; hipY = 0.05 + Math.sin(t * 3) * 0.05; ar = [-2.6 + Math.sin(t * 5) * 1.2, -2.6 - Math.sin(t * 5) * 1.2]; th = [Math.sin(t * 9) * 0.35, -Math.sin(t * 9) * 0.35]; kn = [0.2, 0.2]; nod = -0.9; break;
      case 'air': th = [-0.7, 0.35]; kn = [1.1, 0.7]; ar = [-2.2, -2.2]; ou = [0.7, 0.7]; bob = 0; break;
      case 'puck': { const q = clamp(b.t, 0, 1), k = q < 0.4 ? q / 0.4 : 1 - (q - 0.4) / 0.6; twist = q < 0.4 ? -k * 0.9 : lerp(0.9, 0, (q - 0.4) / 0.6); ar = [-1.1 - k, -1.2 - k * 1.2]; ou = [-0.2, q < 0.4 ? 0.7 * k : -0.6 * k]; el = [0.4, 0.3]; break; }
    }
    _e.set(pitch + (b.tilt || 0), b.yaw, b.roll || 0, 'YXZ'); _q.setFromEuler(_e); B0.compose(_p.set(b.x, b.y, b.z), _q, _s.set(s, s, s)); const J = (o: THREE.Matrix4, P: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number) => { _e.set(rx, ry, rz, 'XYZ'); T.makeRotationFromEuler(_e); T.setPosition(x, y, z); return o.multiplyMatrices(P, T); };
    J(H, B0, 0, hipY + bob, 0, 0, twist * 0.5, 0); this.put('hips', H, L.legs); J(C, H, 0, 0.04, 0, lean, twist, 0); if (L.belly) { K.copy(C); C.scale(_s.set(1 + L.belly * 0.35, 1, 1 + L.belly * 0.7)); this.put('torso', C, L.top); if (L.top2) this.put('stripe', C, L.top2); C.copy(K); } else { this.put('torso', C, L.top); if (L.top2) this.put('stripe', C, L.top2); }
    J(D, C, 0, 0.72, 0.01, nod - lean * 0.6, headTurn - twist * 0.6, 0); this.put('head', D, L.skin); this.put('face', D, '#ffffff'); if (L.style !== 'bald') { if (L.style === 'cap' || L.style === 'garda') this.put('short', D, L.hair); this.put(L.style as Part, D, L.style === 'cap' ? L.hat || '#c0392b' : L.style === 'garda' || L.style === 'mask' ? '#ffffff' : L.hair); }
    for (let i = 0; i < 2; i++) { const q = i ? -1 : 1; J(E, H, 0.088 * q, -0.03, 0, th[i], 0, spread * q); this.put('thigh', E, L.legs); J(F, E, 0, -0.34, 0, kn[i], 0, 0); this.put('shin', F, L.legs); J(E, F, 0, -0.35, 0, -th[i] * 0.3 - kn[i] * 0.4, 0, 0); this.put('shoe', E, i ? '#d8dde2' : '#d8dde2'); J(E, C, 0.215 * q, 0.43, 0, ar[i] - lean, 0, ou[i] * q); this.put('arm', E, L.top); J(F, E, 0, -0.24, 0, -el[i], 0, 0); this.put('fore', F, L.skin); J(E, F, 0, -0.25, 0.01, 0, 0, 0); this.put('hand', E, L.skin); if (b.hurley && i === 1) { J(K, E, 0, 0, 0, b.pose === 'puck' ? -1.2 : -1.9, 0, b.pose === 'puck' ? 0.3 : 0.1); this.put('hurl', K, '#ffffff'); } }
  }
}
const B0 = new THREE.Matrix4(), H = new THREE.Matrix4(), C = new THREE.Matrix4(), D = new THREE.Matrix4(), E = new THREE.Matrix4(), F = new THREE.Matrix4(), K = new THREE.Matrix4(), T = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const colours = new Map<string, THREE.Color>(); const colour = (c: string) => { let q = colours.get(c); if (!q) colours.set(c, (q = new THREE.Color(c))); return q; };
const SK = ['#f3c9a5', '#ecb98f', '#f7d5b8', '#c98d62', '#8d5a3b', '#f1c3a0'], HR = ['#5b3a1e', '#2b211b', '#c8642a', '#d9a441', '#8a8a8a', '#a34a1f', '#e8c66a'], TP = ['#2f6fb5', '#c9443f', '#3c9a5f', '#e0a52c', '#7a55a8', '#e67fa4', '#3a4a5c', '#ece5d6', '#138a8a'], LG = ['#2c3e66', '#4a4038', '#30343b', '#6b6f58', '#7a4b57'];
export function somebody(r: () => number): Look { const p = <T,>(a: T[]) => a[(r() * a.length) | 0]; const child = r() < 0.25; return { top: p(TP), top2: r() < 0.3 ? p(TP) : undefined, legs: p(LG), skin: p(SK), hair: p(HR), style: p(['short', 'long', 'curly', 'cap', 'short', 'long']), hat: p(TP), size: child ? 0.72 + r() * 0.1 : 0.95 + r() * 0.12, belly: !child && r() < 0.3 ? r() * 0.6 : 0 }; }
export const GARDA: Look = { top: '#1f3d7a', top2: '#f2e13c', legs: '#16203a', skin: '#f1c3a0', hair: '#5b3a1e', style: 'garda', size: 1.04 }, MAGPIE: Look = { top: '#15171c', top2: '#ffffff', legs: '#15171c', skin: '#f3c9a5', hair: '#111', style: 'mask', size: 1 };
