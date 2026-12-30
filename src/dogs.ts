import * as THREE from 'three';
import info from './folk/dogs.json';
import url from './folk/dogs.bin?url';
import coatUrl from './folk/dogs.webp?url';
import type { Game } from './game';
import { keep, save } from './save';
import { clamp, dist, ease, easeAngle, lerp, wrap } from './util';

type Sort = 'collie' | 'shepherd' | 'beagle';
const SHAPE: Record<Sort, ['dog' | 'beagle', number]> = { collie: ['dog', 0], shepherd: ['dog', 1], beagle: ['beagle', 2] };
const geos = new Map<string, THREE.BufferGeometry>(), mats: THREE.Material[] = [], V = new THREE.Vector3(), W = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export const kennel = {
  async load() {
    const [raw, sheet] = await Promise.all([fetch(url).then((r) => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(coatUrl)]);
    for (const k of ['dog', 'beagle'] as const) {
      const { o: o0, v: nv, i: ni } = info[k]; let o = o0; const next = (n: number) => { const a = o; o += n + (-n & 3); return a; };
      const P = new Int16Array(raw, next(nv * 6), nv * 3), U = new Uint16Array(raw, next(nv * 4), nv * 2), I = new Uint16Array(raw, next(ni * 2), ni), N = new Int8Array(raw, next(nv * 3), nv * 3), J = new Uint8Array(raw, next(nv * 4), nv * 4), Q = new Uint8Array(raw, next(nv * 4), nv * 4), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P, (v) => v / 8192), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(N, (v) => v / 127), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(U), 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(J), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(Q), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1)); geos.set(k, g);
    }
    for (let k = 0; k < 3; k++) { const t = k ? sheet.clone() : sheet; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(1 / 3, 1); t.offset.set(k / 3, 0); t.needsUpdate = true; mats.push(new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })); }
  },
};
/** When each foot comes down, as a part of the stride: near hind, off hind, near fore, off fore. */
const BEAT = [[0, 0.5, 0.25, 0.75], [0, 0.5, 0.5, 1], [0, 0.1, 0.45, 0.58]];
/** One dog: it walks, trots, runs, sits, sniffs and wags. */
export class Pup {
  g = new THREE.Group(); private b: Record<string, THREE.Bone> = {}; private y0 = 0; private z0 = 0; private ph = Math.random(); private t = Math.random() * 30; private v = 0; private down = 0; private nose = 0; private glad = 0; private lift = 0; private tall: number;
  /** what it is at */ sit = false; sniff = false; happy = false; pant = false; look = 0; mouth = 0;
  constructor(sort: Sort) {
    const [k, coat] = SHAPE[sort], B = info[k].bones as [string, number, number, number, number][]; this.tall = B.find((q) => q[0] === 'L_Thigh')[3];
    const list = B.map(([n, p, x, y, z]) => { const b = new THREE.Bone(), a = p < 0 ? [0, 0, 0] : (B[p].slice(2) as number[]); b.position.set(x - a[0], y - a[1], z - a[2]); this.b[n] = b; return b; }); B.forEach(([, p], i) => { if (p >= 0) list[p].add(list[i]); }); this.y0 = list[0].position.y; this.z0 = list[0].position.z;
    const s = new THREE.SkinnedMesh(geos.get(k), mats[coat]); s.add(list[0]); s.updateMatrixWorld(true); s.bind(new THREE.Skeleton(list)); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; this.g.add(s);
  }
  at(bone: string, out: THREE.Vector3, x = 0, y = 0, z = 0) { return out.set(x, y, z).applyMatrix4(this.b[bone].matrixWorld); }
  pose(dt: number, v: number, turn = 0) {
    const B = this.b, L = this.tall; this.t += dt; this.v = ease(this.v, v, 9, dt); const a = this.v, go = clamp(a / 0.35, 0, 1), w1 = clamp((a - 1.3) / 0.7, 0, 1), w2 = clamp((a - 3.6) / 1.4, 0, 1), fast = clamp((a - 5) / 6, 0, 1); this.down = ease(this.down, this.sit && a < 0.3 ? 1 : 0, 6, dt); this.nose = ease(this.nose, this.sniff ? 1 : 0, 5, dt); this.glad = ease(this.glad, this.happy ? 1 : 0, 6, dt); const S = this.down * (1 - go * 0.6), T = this.t;
    const reach = lerp(lerp(0.36, 0.46, w1), lerp(0.62, 0.85, fast), w2), duty = lerp(lerp(0.62, 0.46, w1), lerp(0.36, 0.26, fast), w2), long = (2 * reach * L * 1.08) / duty; this.ph = (this.ph + (a * dt) / long) % 1; const p = this.ph;
    const leg = (i: number, fore: boolean, s: string) => {
      const at = lerp(lerp(BEAT[0][i], BEAT[1][i], w1), BEAT[2][i], w2), q = (p - at + 2) % 1; let th: number, fold: number; if (q < duty) { th = lerp(reach, -reach, q / duty); fold = 0; } else { const u = (q - duty) / (1 - duty); th = lerp(-reach, reach, u * u * (3 - 2 * u)); fold = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.08)), 1.3); } th *= go; fold *= go * lerp(0.6, 1, Math.max(w1, w2));
      if (fore) { B[s + 'UpperArm'].rotation.x = -th * 0.75 - fold * 0.35 + S * 0.62; B[s + 'Forearm'].rotation.x = -th * 0.25 - fold * 0.45 + S * 0.03; B[s + 'Hand'].rotation.x = fold * 1.3; B[s + 'Finger0'].rotation.x = fold * 0.5; }
      else { B[s + 'Thigh'].rotation.x = lerp(-th * 0.95 - fold * 0.45, -0.65, S); B[s + 'Calf'].rotation.x = lerp(fold * 0.9 + Math.max(0, -th) * 0.1, 1.56, S); B[s + 'Foot'].rotation.x = lerp(-fold * 0.85 - Math.max(0, -th) * 0.15, -2.03, S); B[s + 'Toe0'].rotation.x = lerp(fold * 0.7 + Math.max(0, -th) * 0.35, 0.35, S); }
    }; leg(0, false, 'L_'); leg(1, false, 'R_'); leg(2, true, 'L_'); leg(3, true, 'R_');
    const c = p * Math.PI * 2, k = L / 0.4, bob = go * (w2 > 0 ? lerp(Math.cos(c * 2) * 0.012, Math.sin(c - 0.4) * 0.035, w2) : Math.cos(c * 2) * 0.01) * k, rock = go * w2 * Math.sin(c + 0.8) * 0.13, bend = go * w2 * Math.sin(c + 2.2) * 0.17, breath = Math.sin(T * (this.pant ? 17 : 2.2)) * (this.pant ? 0.012 : 0.006) * (1 - go), nod = this.nose, hop = this.glad * (1 - go) * (1 - S) * Math.abs(Math.sin(T * 9)) * 0.03 * k;
    B.Pelvis.position.set(0, lerp(this.y0 + bob + hop, this.y0 * 0.36, S), lerp(this.z0, this.z0 - 0.02, S)); B.Pelvis.rotation.set(rock - S * 0.65, 0, 0); B.Spine.rotation.set(bend * 0.6 + S * 0.05, turn * 0.12, 0); B.Spine1.rotation.set(bend * 0.6 - S * 0.03, turn * 0.12, 0); B.Spine2.rotation.set(breath - bend * 0.4, turn * 0.12, 0);
    const hy = clamp(this.look, -1.2, 1.2); B.Neck.rotation.set(-rock * 0.5 + nod * 0.75 + S * 0.12 + a * 0.02, hy * 0.25 + turn * 0.2, 0); B.Neck1.rotation.set(nod * 0.55 + S * 0.12 + a * 0.012, hy * 0.25, 0); B.Neck2.rotation.set(nod * 0.3 + S * 0.1, hy * 0.2, 0); B.Head.rotation.set(-rock * 0.4 - nod * 0.55 + S * 0.2 - a * 0.025 + Math.sin(T * 11) * 0.05 * nod, hy * 0.3 + Math.sin(T * 0.6) * 0.12 * (1 - go), Math.sin(T * 0.37) > 0.86 ? 0.22 * S : 0);
    this.lift = ease(this.lift, this.mouth > 0 ? this.mouth : this.pant ? 0.28 : 0.03, 12, dt); B.Xtra_Mouth.rotation.x = this.lift; for (const s of ['Ear_L', 'Ear_R']) B[s].rotation.x = -clamp(a / 9, 0, 1) * 0.55 - Math.abs(bob) * 4;
    const wag = Math.sin(T * lerp(6, 15, this.glad)) * lerp(0.1, 0.5, this.glad) * (1 - w2 * 0.7), up = 0.12 + a * 0.07 + this.glad * 0.75 + S * 1.15; B.Tail.rotation.set(up, 0, wag * 0.7); B.Tail1.rotation.set(up * 0.35, wag * 0.6, wag * 0.4); B.Tail2.rotation.set(up * 0.25, wag * 0.6, wag * 0.3); B.Tail3.rotation.set(up * 0.15, wag * 0.5, 0);
  }
}
const NAME = 'Bran', HOME = { x: 24, z: -54.5 };
type Ball = { id: number; x: number; y: number; z: number };
/** Bran, the sheepdog who comes along once he has been patted, and the dogs out for a walk in the towns. */
export class Dogs {
  pup: Pup = null; x = 0; y = 0; z = 0; yaw = 0; v = 0; private out = false; private still = 0; private seen = 0; private stuck = 0; private smell: Ball = null; private bored = new Map<number, number>(); private barkT = 0; private glad = 0; private shot: any = null; private has = false; private ball: THREE.Mesh = null; private spot: { x: number; z: number } = null; private told = false;
  private leads = new Map<any, { pup: Pup; x: number; z: number; y: number; yaw: number; v: number; line: THREE.Mesh; sort: Sort }>(); private spare: { pup: Pup; line: THREE.Mesh; sort: Sort }[] = [];
  constructor(private G: Game) {}
  get mine() { return !!save.best.bran; }
  marks() { return !this.mine && this.spot && !this.G.missions.run ? [{ x: this.spot.x, z: this.spot.z, c: '#3f4a52', t: 'B' }] : []; }
  /** Whether there is room for him here: not when flying, swimming, indoors or in the middle of a game. */
  private get along() { const G = this.G, c = G.car; return !G.room && !G.swim && !G.missions.run?.own && !(c && !c.mount); }
  private put(x: number, z: number) { this.x = x; this.z = z; this.y = this.G.w.floor(x, z, this.G.py + 1); this.v = 0; this.stuck = 0; }
  private bark(n = 1) { this.barkT = 0.3 * n; for (let i = 0; i < n; i++) setTimeout(() => this.G.sound.play('bark', clamp(1.1 - dist(this.x, this.z, this.G.px, this.G.pz) / 60, 0.15, 0.8), 0.92 + Math.random() * 0.12), i * 260); }
  /** Runs towards a place and says how far it still is. */
  private run(tx: number, tz: number, want: number, dt: number) {
    const w = this.G.w, d = dist(tx, tz, this.x, this.z); this.v = ease(this.v, d < 0.25 ? 0 : want, want > this.v ? 4 : 7, dt); if (d > 0.1 && this.v > 0.05) { const aim = Math.atan2(tx - this.x, tz - this.z), was = this.yaw; this.yaw = easeAngle(this.yaw, aim, 5 + this.v * 0.5, dt); this.turn = ease(this.turn, clamp(wrap(this.yaw - was) / Math.max(dt, 0.001) / 4, -1, 1), 6, dt); const s = Math.min(this.v * dt, d) * Math.max(0.25, Math.cos(wrap(aim - this.yaw))), ox = this.x, oz = this.z; this.x += Math.sin(this.yaw) * s; this.z += Math.cos(this.yaw) * s; let q = this.hop > 0 ? null : w.push(this.x, this.z, 0.26, this.y); if (q && this.v > 1.5 && d > 1 && [0.3, 0.6, 0.9].some((k) => w.low(this.x + Math.sin(this.yaw) * k, this.z + Math.cos(this.yaw) * k, this.y + 0.2)) && !w.push(this.x + Math.sin(this.yaw) * 2.6, this.z + Math.cos(this.yaw) * 2.6, 0.3, this.y + 0.3)) { /* over a field wall or a hedge */ this.hop = 0.5; q = null; } if (this.hop > 0) { this.v = Math.max(this.v, 5.5); } /* round a car, not through it */ for (const c of this.G.traffic.cars) if (c !== this.G.car && c.speed < 3 && this.under(c, this.x, this.z, 0.22)) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = this.x - c.x, dz = this.z - c.z, u = dx * s + dz * k, o = dx * k - dz * s, L = c.S.len / 2 + 0.22, W = c.S.wid / 2 + 0.22; if (L - Math.abs(u) < W - Math.abs(o)) { const e = (L - Math.abs(u)) * Math.sign(u); this.x += s * e; this.z += k * e; const g = Math.sign(o || 1) * 2 * dt; this.x += k * g; this.z -= s * g; } else { const e = (W - Math.abs(o)) * Math.sign(o || 1); this.x += k * e; this.z -= s * e; const g = Math.sign(u || 1) * 2 * dt; this.x += s * g; this.z += k * g; } break; } if (q) { this.x += q.x; this.z += q.z; } if (dist(ox, oz, this.x, this.z) < s * 0.35 && d > 1) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2); } else this.turn = ease(this.turn, 0, 6, dt); return d;
  }
  /** Whether a place is within so much of the side of a car. */
  private under(c: any, x: number, z: number, r: number) { const dx = x - c.x, dz = z - c.z; if (Math.abs(dx) > 7 || Math.abs(dz) > 7) return false; const s = Math.sin(c.yaw), k = Math.cos(c.yaw); return Math.abs(dx * s + dz * k) < c.S.len / 2 + r && Math.abs(dx * k - dz * s) < c.S.wid / 2 + r; }
  private turn = 0; private hop = 0; private path: number[] = []; private tries = 0;
  /** A way round houses and walls that you can walk too: corners to go by, or null if there is none. */
  way(ax: number, az: number, bx: number, bz: number): number[] | null {
    const w = this.G.w, S = 1, M = 26, x0 = Math.min(ax, bx) - M, z0 = Math.min(az, bz) - M, nx = Math.ceil((Math.abs(ax - bx) + M * 2) / S), nz = Math.ceil((Math.abs(az - bz) + M * 2) / S), N = nx * nz, X = (i: number) => x0 + (i % nx) * S, Z = (i: number) => z0 + ((i / nx) | 0) * S, id = (x: number, z: number) => Math.round((z - z0) / S) * nx + Math.round((x - x0) / S);
    const best = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), H = new Float32Array(N), shut = new Uint8Array(N), a = id(ax, az), goal = id(bx, bz), heap: [number, number][] = [], cars = this.G.traffic.cars.filter((c) => c.speed < 0.5 && c !== this.G.car && c.x > x0 - 4 && c.z > z0 - 4 && c.x < x0 + nx * S + 4 && c.z < z0 + nz * S + 4), free = (x: number, z: number, y: number) => !w.push(x, z, 0.42, y) && !cars.some((c) => this.under(c, x, z, 0.45)); H[a] = this.y; best[a] = 0;
    const add = (f: number, i: number) => { let k = heap.push([f, i]) - 1; while (k) { const u = (k - 1) >> 1; if (heap[u][0] <= heap[k][0]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; k = u; } }, pop = () => { const t = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let k = 0; for (;;) { let m = k * 2 + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[k][0] <= heap[m][0]) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return t[1]; };
    add(0, a); let end = -1, left = 5200;
    while (heap.length && left-- > 0) { const i = pop(); if (shut[i]) continue; shut[i] = 1; if (i === goal || dist(X(i), Z(i), bx, bz) < 1.2) { end = i; break; } const cx = i % nx, cz = (i / nx) | 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if ((!dx && !dz) || cx + dx < 0 || cz + dz < 0 || cx + dx >= nx || cz + dz >= nz) continue; const j = i + dx + dz * nx; if (shut[j]) continue; const c = best[i] + (dx && dz ? 1.414 : 1); if (c >= best[j]) continue; const x = X(j), z = Z(j), y = w.floor(x, z, H[i] + 0.7); if (Math.abs(y - H[i]) > 0.75 || w.tide(x, z) - y > 0.5) continue; if (!free(x, z, y) || (dx && dz && !free(X(i) + dx * 0.5, Z(i) + dz * 0.5, y))) { if (j !== goal) continue; } best[j] = c; from[j] = i; H[j] = y; add(c + dist(x, z, bx, bz), j); } }
    if (end < 0) return null; const o: number[][] = [[bx, bz, H[end]]]; for (let i = end; i >= 0; i = from[i]) o.unshift([X(i), Z(i), H[i]]);
    // straight lines wherever nothing is in between
    const out: number[] = []; let i = 0; while (i < o.length - 1) { let j = Math.min(o.length - 1, i + 14); for (; j > i + 1; j--) { const d = dist(o[i][0], o[i][1], o[j][0], o[j][1]), n = Math.ceil(d / 0.5); let ok = true; for (let k = 1; k < n && ok; k++) { const f = k / n; ok = free(o[i][0] + (o[j][0] - o[i][0]) * f, o[i][1] + (o[j][1] - o[i][1]) * f, o[i][2] + (o[j][2] - o[i][2]) * f); } if (ok) break; } i = j; out.push(o[i][0], o[i][1]); } return out;
  }
  near() {
    const G = this.G; if (G.car || G.missions.run?.own) return null; if (this.out && dist(this.x, this.z, G.me.x, G.me.z) < 1.9 && (!this.mine || (this.still > 1.2 && this.glad <= 0 && !this.smell && !this.shot))) return { icon: 'dog', short: 'Pat', text: this.mine ? `Pat ${NAME}` : 'Pat the sheepdog', go: () => this.pat() };
    for (const [p, l] of this.leads) if (this.still > 0.3 && !(p as any).patted && dist(l.x, l.z, G.me.x, G.me.z) < 1.7) return { icon: 'dog', short: 'Pat', text: 'Pat the dog', go: () => { (p as any).patted = 4; p.stop = Math.max(p.stop, 3); p.say = 8; G.sound.play('bark', 0.4, SHAPE[l.sort][0] === 'beagle' ? 1.35 : 0.9); G.bubble(p, ['He loves that!', 'She has you wrapped round her paw!', 'Mind, he will follow you home!', 'She had my dinner yesterday!'][Math.floor(Math.random() * 4)]); } };
    return null;
  }
  private pat() {
    const G = this.G, b = G.me; b.yaw = Math.atan2(this.x - b.x, this.z - b.z); this.glad = 3; this.bark(this.mine ? 1 : 2);
    if (!this.mine) { save.best.bran = 1; keep(); this.spot = null; G.sound.play('win'); G.hud.big(`${NAME} is your dog!`, 'He comes everywhere, and he can smell golden sliotars', 3.4); }
  }
  private mates(dt: number) {
    const G = this.G; for (const [p, l] of this.leads) if (!G.walkers.list.includes(p) || p.fright > 0 || p.down > 0 || dist(p.b.x, p.b.z, G.px, G.pz) > 70) { l.pup.g.visible = l.line.visible = false; this.spare.push(l); this.leads.delete(p); }
    if ((this.seen -= dt) <= 0) { this.seen = 0.4; if (this.leads.size < 3) for (const p of G.walkers.list) { const q = p as any; if (p.keep || p.brain || p.still || !p.e || p.fright > 0 || p.b.look.size < 0.9) continue; q.hound ??= Math.random() < 0.22 ? (Math.random() < 0.55 ? 'beagle' : 'shepherd') : ''; const d = dist(p.b.x, p.b.z, G.px, G.pz); if (!q.hound || this.leads.has(p) || d > 60) continue; const i = this.spare.findIndex((s) => s.sort === q.hound); let s = i >= 0 ? this.spare.splice(i, 1)[0] : null; if (!s) { s = { sort: q.hound, pup: new Pup(q.hound), line: new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 5).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#7a1f22', roughness: 0.7 })) }; G.scene.add(s.pup.g, s.line); } s.pup.g.visible = s.line.visible = true; this.leads.set(p, { ...s, x: p.b.x + Math.cos(p.b.yaw) * 0.6, z: p.b.z - Math.sin(p.b.yaw) * 0.6, y: p.b.y, yaw: p.b.yaw, v: 0 }); break; } }
    for (const [p, l] of this.leads) {
      const b = p.b, q = p as any, sx = Math.sin(b.yaw), cx = Math.cos(b.yaw), side = p.side * p.dir > 0 ? -1 : 1, tx = b.x + cx * 0.55 * side + sx * 0.55, tz = b.z - sx * 0.55 * side + cx * 0.55, d = dist(tx, tz, l.x, l.z), on = b.pace > 0.2 || d > 0.7; l.v = ease(l.v, on ? clamp(b.pace + (d - 0.1) * 1.5, 0, 3) : 0, 6, dt); if (on && d > 0.05) { l.yaw = easeAngle(l.yaw, d > 0.35 ? Math.atan2(tx - l.x, tz - l.z) : b.yaw, 6, dt); const s = Math.min(l.v * dt, d); l.x += ((tx - l.x) / d) * s; l.z += ((tz - l.z) / d) * s; } l.y = G.w.floor(l.x, l.z, b.y + 1); q.patted = Math.max(0, (q.patted || 0) - dt);
      const u = l.pup; u.happy = q.patted > 0; u.sit = !on && !u.happy; u.sniff = on && Math.sin(b.t * 0.7) > 0.75; u.look = !on && !G.car ? clamp(wrap(Math.atan2(G.px - l.x, G.pz - l.z) - l.yaw), -1, 1) : 0; u.pose(dt, l.v); this.lay(u, l.x, l.y, l.z, l.yaw);
      u.g.updateMatrixWorld(true); u.at('Neck1', V, 0, 0.05, 0); const drop = b.pose === 'move' ? 0.86 : 1; W.set(b.x + cx * 0.24 * side + sx * 0.08, b.y + drop * b.look.size, b.z - sx * 0.24 * side + cx * 0.08); l.line.position.copy(V); W.sub(V); l.line.scale.set(1, W.length(), 1); l.line.quaternion.setFromUnitVectors(UP, W.normalize());
    }
  }
  /** Stands a dog on sloping ground. */
  private lay(u: Pup, x: number, y: number, z: number, yaw: number) { const w = this.G.w, s = Math.sin(yaw) * 0.25, c = Math.cos(yaw) * 0.25, a = w.floor(x + s, z + c, y + 0.4), b = w.floor(x - s, z - c, y + 0.4); u.g.position.set(x, clamp((a + b) / 2, y - 0.12, y + 0.12), z); u.g.rotation.set(-Math.atan2(clamp(a - b, -0.25, 0.25), 0.5), yaw, 0, 'YXZ'); }
  /** One bark, from wherever he is. */
  speak() { this.bark(2); }
  /** Takes him away until he is next wanted. */
  away() { if (this.mine) this.show(false); }
  tick(dt: number) {
    const G = this.G, w = G.w, me = G.me; if (!geos.size) return; this.mates(dt);
    if (G.trials.on) { /* the player is the dog */ const was = this.yaw; this.show(true); this.barkT = Math.max(0, this.barkT - dt); this.x = me.x; this.y = me.y; this.z = me.z; this.yaw = me.yaw; this.v = Math.hypot(G.vx, G.vz); const u = this.pup; this.turn = ease(this.turn, clamp(wrap(this.yaw - was) / Math.max(dt, 0.001) / 4, -1, 1), 6, dt); u.sit = false; u.happy = false; u.sniff = false; u.pant = this.v < 1; u.look = 0; u.mouth = this.barkT > 0 && this.barkT % 0.3 > 0.14 ? 0.45 : 0; u.pose(dt, this.v, this.turn); this.lay(u, this.x, this.y, this.z, this.yaw); this.spot = null; return; } this.glad = Math.max(0, this.glad - dt); this.barkT = Math.max(0, this.barkT - dt); this.still = !G.car && Math.hypot(me.pace) < 0.1 ? this.still + dt : 0;
    if (!this.mine) {
      if (!this.spot) for (let i = 0; i < 60; i++) { const a = i * 2.4, r = i * 0.35, x = HOME.x + Math.cos(a) * r, z = HOME.z + Math.sin(a) * r; if (dist(x, z, G.px, G.pz) > 260) return; if (!w.push(x, z, 0.8, w.floor(x, z)) && !w.onRoad(x, z, 0.8)) { this.spot = { x, z }; this.put(x, z); break; } }
      const d = this.spot ? dist(this.x, this.z, G.px, G.pz) : 1e9; if (!this.show(d < 120)) return; if (d < 14 && !G.car) this.yaw = easeAngle(this.yaw, Math.atan2(G.px - this.x, G.pz - this.z), 4, dt); const u = this.pup; u.sit = d > 5; u.happy = d < 9; u.pant = true; u.look = 0; u.mouth = 0; u.pose(dt, 0); this.lay(u, this.x, this.y, this.z, this.yaw); return;
    }
    if (!this.along) { this.show(false); this.has = false; this.shot = null; this.smell = null; return; }
    if (!this.out) { if (G.fresh <= 0 && !G.car && this.pup && dist(this.x, this.z, G.px, G.pz) < 1) return; const a = (G.car ? G.car.yaw : me.yaw) + 1.75; let x = G.px + Math.sin(a) * 1.7, z = G.pz + Math.cos(a) * 1.7; const q = w.push(x, z, 0.3, G.py + 0.3); if (q) { x += q.x; z += q.z; } this.put(x, z); this.yaw = a - 1.75; } this.show(true);
    const far = dist(this.x, this.z, G.px, G.pz), u = this.pup, pv = G.car ? G.car.speed : Math.hypot(G.vx, G.vz); u.sniff = false; u.mouth = this.barkT > 0 && this.barkT % 0.3 > 0.14 ? 0.45 : 0; let at: string = 'heel';
    if (far > 45 || this.stuck > 2.5 && far > 6 || Math.abs(this.y - G.py) > 5) { /* lost: he turns up behind, out of sight */ const a = G.camYaw; let x = G.px + Math.sin(a) * -6, z = G.pz + Math.cos(a) * -6; const q = w.push(x, z, 0.3, G.py + 0.3); if (q) { x += q.x; z += q.z; } this.put(x, z); this.yaw = a; this.smell = null; this.shot = null; this.has = false; }
    // a sliotar has been struck: he fetches it
    if (!G.missions.run && !G.car) { const s = G.shots[G.shots.length - 1]; if (s && !s.hit && s.t > 0.25 && !this.shot && !this.has && !(s as any).fetched) { (s as any).fetched = true; this.shot = s; this.smell = null; this.bark(); } } else { this.shot = null; this.has = false; }
    if (this.shot) { at = 'fetch'; const s = this.shot, d = this.run(s.x, s.z, 9.5, dt); if (d < 0.7 && (s.y < this.y + 0.9 || s.t > 4)) { this.has = true; s.t = 9; this.shot = null; } else if (this.stuck > 2 || dist(s.x, s.z, G.px, G.pz) > 70) this.shot = null; }
    else if (this.has) { at = 'bring'; const d = this.run(G.px, G.pz, 6.5, dt); if (d < 1.5) { this.has = false; this.glad = 2.5; G.sound.play('ball'); G.pay(2); if (!this.told) { this.told = true; G.hud.note(`Good dog! Strike a sliotar and ${NAME} will fetch it.`, 3); } } }
    else {
      // golden sliotars near by: he goes ahead, a bit at a time, and waits
      if (!this.smell && !G.car && !G.missions.run && (this.sniffT -= dt) <= 0) { this.sniffT = 1.2; let best = 65; for (const b of G.nearBalls) { const d = dist(b.x, b.z, G.px, G.pz); if (d < best && Math.abs(b.y - G.py) < 4 && G.time > (this.bored.get(b.id) || 0)) { best = d; this.smell = b; } } if (this.smell) { /* only if there is a way to it on foot */ const q = this.way(this.x, this.z, this.smell.x, this.smell.z); if (!q) { this.bored.set(this.smell.id, G.time + 60); this.smell = null; this.sniffT = 0.3; } else { this.path = q; this.tries = 0; } } if (this.smell) { this.bark(2); G.hud.note(`${NAME} smells a golden sliotar. Follow him!`, 3); this.smellT = 0; } }
      const b = this.smell; if (b && (save.balls.includes(b.id) || G.car || G.missions.run)) { if (save.balls.includes(b.id)) this.glad = 2.5; this.smell = null; }
      else if (b) { at = 'smell'; this.smellT += dt; const d = dist(b.x, b.z, this.x, this.z); if (d < 1.3) { this.v = ease(this.v, 0, 8, dt); u.sit = true; if ((this.askT -= dt) <= 0) { this.askT = 3.5; this.bark(); } } else if (far < 9 || d < dist(b.x, b.z, G.px, G.pz) === false) { const P = this.path; while (P.length > 2 && dist(P[0], P[1], this.x, this.z) < 0.7) P.splice(0, 2); this.run(P[0] ?? b.x, P[1] ?? b.z, Math.max(3.2, pv + 1.5), dt); if (this.stuck > 0.9 && this.tries < 4) { this.tries++; this.stuck = 0; this.path = this.way(this.x, this.z, b.x, b.z) || []; } u.sniff = this.v < 4; } else { this.v = ease(this.v, 0, 8, dt); this.yaw = easeAngle(this.yaw, Math.atan2(G.px - this.x, G.pz - this.z), 4, dt); if ((this.askT -= dt) <= 0) { this.askT = 4; this.bark(); } } if (this.stuck > 2 || this.smellT > 90 || dist(b.x, b.z, G.px, G.pz) > 110) { if (dist(b.x, b.z, G.px, G.pz) < 110) G.hud.note(`${NAME} has lost the scent.`, 2.5); this.bored.set(b.id, G.time + 90); this.smell = null; this.stuck = 0; } }
      if (at === 'heel') { const a = G.car ? G.car.yaw : me.yaw, off = G.car ? 2.1 : 1.15, back = G.car ? -0.4 : 0.35, tx = G.px + Math.cos(a) * off - Math.sin(a) * back, tz = G.pz - Math.sin(a) * off - Math.cos(a) * back, d = dist(tx, tz, this.x, this.z); const behind = !G.car && Math.cos(wrap(Math.atan2(this.x - G.px, this.z - G.pz) - G.camYaw)) < -0.55; /* not between you and the picture */ if (pv < 0.3 && far < 2.6 && (d < 0.4 || (d < 1.2 && !behind) || (this.still > 1.5 && !behind))) { this.v = ease(this.v, 0, 8, dt); this.turn = ease(this.turn, 0, 6, dt); const toMe = Math.atan2(G.px - this.x, G.pz - this.z); if (this.still > 1) this.yaw = easeAngle(this.yaw, toMe, 2.5, dt); if (far < 0.75) { this.x -= Math.sin(toMe) * dt; this.z -= Math.cos(toMe) * dt; } } else this.run(tx, tz, clamp(pv + (d - 0.4) * 1.6, 0, G.car ? 19 : 11), dt); }
    }
    this.y = w.floor(this.x, this.z, this.y + 0.9); const sea = w.tide(this.x, this.z); if (sea - this.y > 0.32) this.y = sea - 0.32;
    u.sit = this.v < 0.2 && (at === 'smell' || this.still > 2.5) && this.glad <= 0; u.happy = this.glad > 0 || at === 'smell'; u.pant = at !== 'bring' && (this.still > 0.5 || this.v < 1); u.look = at === 'heel' && this.v < 3 ? clamp(wrap(Math.atan2(G.px - this.x, G.pz - this.z) - this.yaw), -1, 1) * 0.8 : 0; if (this.has) u.mouth = 0.22; u.pose(dt, this.v, this.turn); this.lay(u, this.x, this.y, this.z, this.yaw); if (this.hop > 0) { this.hop = Math.max(0, this.hop - dt); const k = 1 - this.hop / 0.5; u.g.position.y += Math.sin(k * Math.PI) * 1.25; u.g.rotation.x = -Math.cos(k * Math.PI) * 0.5; }
    if (this.has && !this.ball) { this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10), new THREE.MeshStandardMaterial({ color: '#f2efe6', roughness: 0.7 })); G.scene.add(this.ball); } if (this.ball) { this.ball.visible = this.has; if (this.has) { u.g.updateMatrixWorld(true); u.at('Xtra_Mouth', this.ball.position, 0, 0.0, 0.1); } }
  }
  private sniffT = 2; private smellT = 0; private askT = 0;
  private show(on: boolean) { if (on && !this.pup) { this.pup = new Pup('collie'); this.G.scene.add(this.pup.g); } if (this.pup) this.pup.g.visible = on; if (!on && this.ball) this.ball.visible = false; this.out = on; return on; }
}
