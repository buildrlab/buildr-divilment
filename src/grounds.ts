import * as THREE from 'three';
import type { World } from './data';
import { Build, col } from './build';
import { hash } from './util';
import { L, ON } from './surface';

/** What lies between the buildings in the towns, as tools/grounds.py read it from the map. Lengths are in tenths of a metre, but pitches are in metres. */
export type Raw = { tar: number[][]; stones: number[][]; bays: [number, number, number][]; pitches: [number, number, number, number, number][]; graves: [number, number, number][]; walls: number[][]; trees: [number, number, number][] };
export type Yard = { p: number[]; tar: boolean };
export type Pitch = { x: number; z: number; dx: number; dz: number; l: number; w: number };
type Plot = { yards: Yard[]; bays: number[][]; pitches: Pitch[]; graves: number[][]; walls: number[][]; trees: number[][]; /** the graves have been looked over, and those on a road or a yard left out */ dug?: boolean };

/** Everything on the ground in one place, sorted by the square of country it stands in. */
export class Grounds {
  plots = new Map<string, Plot>(); yards = new Map<number, Yard[]>(); pitches: Pitch[] = [];
  constructor(raw: Raw, private size: number) {
    const at = (x: number, z: number) => { const k = Math.floor(x / size) + ',' + Math.floor(z / size); let q = this.plots.get(k); if (!q) this.plots.set(k, (q = { yards: [], bays: [], pitches: [], graves: [], walls: [], trees: [] })); return q; };
    const m = (l: number[]) => l.map((v) => v / 10);
    for (const [l, tar] of [[raw.tar, true], [raw.stones, false]] as const) for (const q of l) { const p = m(q), y = { p, tar }; let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } x /= p.length / 2; z /= p.length / 2; at(x, z).yards.push(y); const k = this.cell(x, z), c = this.yards.get(k); if (c) c.push(y); else this.yards.set(k, [y]); }
    for (const b of raw.bays) at(b[0] / 10, b[1] / 10).bays.push([b[0] / 10, b[1] / 10, b[2]]);
    for (const [x, z, a, l, w] of raw.pitches) { const p = { x, z, dx: Math.cos(a), dz: Math.sin(a), l, w }; at(x, z).pitches.push(p); this.pitches.push(p); const m = Math.hypot(l, w) / 2 + 3; for (let a = Math.floor((x - m) / 100); a <= Math.floor((x + m) / 100); a++) for (let c = Math.floor((z - m) / 100); c <= Math.floor((z + m) / 100); c++) { const k = a * 8192 + c, q = this.pitchAt.get(k); if (q) q.push(p); else this.pitchAt.set(k, [p]); } }
    for (const g of raw.graves) at(g[0] / 10, g[1] / 10).graves.push([g[0] / 10, g[1] / 10, g[2]]);
    for (const q of raw.walls) for (let i = 1; i + 3 < q.length; i += 2) { const [ax, az, bx, bz] = m(q.slice(i, i + 4)), l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 2.6)); for (let k = 0; k < n; k++) { const s = k / n, t = (k + 1) / n; at(ax + (bx - ax) * s, az + (bz - az) * s).walls.push([/* one wall is built of one thing from end to end */ q[0] === 0 ? (hash(q[1] | 0, 3) < 0.45 ? 2 : 4) : q[0], ax + (bx - ax) * s, az + (bz - az) * s, ax + (bx - ax) * t, az + (bz - az) * t]); } }
    for (const t of raw.trees) at(t[0] / 10, t[1] / 10).trees.push([t[0] / 10, t[1] / 10, t[2] / 100]);
    this.find();
  }
  private pitchAt = new Map<number, Pitch[]>(); /** says whether a place is free of roads and buildings */ clear: (x: number, z: number) => boolean = () => true;
  /** the car parks that touch each square, and whose spaces have still to be laid out */ private lots = new Map<string, { yards: Yard[]; done: boolean }[]>();
  /** Lays out the spaces of every car park that reaches into a square, the first time it is built. */
  ready(key: string) { for (const l of this.lots.get(key) || []) if (!l.done) { l.done = true; this.fill(l.yards); } this.lots.delete(key); }
  /** A big empty stretch of tarmac beside a road is a car park, though the map does not say where its spaces are painted. Pieces that touch belong to one. */
  private find() {
    const G = 9, key = (x: number, z: number) => Math.floor(x / G) * 8192 + Math.floor(z / G) + 4096, tar = new Map<number, Yard[]>(); for (const l of this.yards.values()) for (const y of l) if (y.tar) { const k = key((y.p[0] + y.p[2] + y.p[4]) / 3, (y.p[1] + y.p[3] + y.p[5]) / 3), q = tar.get(k); if (q) q.push(y); else tar.set(k, [y]); }
    const bays = new Set<number>(); for (const p of this.plots.values()) for (const b of p.bays) bays.add(key(b[0], b[1])); const done = new Set<number>();
    for (const k0 of tar.keys()) {
      if (done.has(k0)) continue; const lot = [k0]; done.add(k0); let had = false; for (let i = 0; i < lot.length; i++) { if (bays.has(lot[i])) had = true; for (let c = -1; c < 2; c++) for (let d = -1; d < 2; d++) { const k = lot[i] + c * 8192 + d; if (tar.has(k) && !done.has(k)) { done.add(k); lot.push(k); } } }
      if (had || lot.length < 9) continue; const l = { yards: lot.flatMap((k) => tar.get(k)), done: false }, at = new Set<string>(); for (const { p } of l.yards) at.add(Math.floor(p[0] / this.size) + ',' + Math.floor(p[1] / this.size)).add(Math.floor(p[4] / this.size) + ',' + Math.floor(p[5] / this.size)); for (const k of at) { const q = this.lots.get(k); if (q) q.push(l); else this.lots.set(k, [l]); }
    }
  }
  /** Rows of spaces are laid out square to the edges of a car park, wherever they fit. */
  private fill(yards: Yard[]) {
      const turns = new Array(18).fill(0); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const { p } of yards) for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], l = Math.hypot(dx, dz); x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); /* edges along the grid come from the cutting, not from the ground */ if (Math.min(Math.abs(dx), Math.abs(dz)) > 0.15) turns[Math.floor((((Math.atan2(dz, dx) * 180) / Math.PI + 360) % 90) / 5)] += l; }
      const best = turns.indexOf(Math.max(...turns)), a = ((turns[best] ? best * 5 + 2.5 : 0) * Math.PI) / 180, C = Math.cos(a), S = Math.sin(a), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, R = Math.min(130, Math.hypot(x1 - x0, z1 - z0) / 2), on = (x: number, z: number) => this.covers(x, z) && this.clear(x, z);
      let most: number[][] = []; for (const [c, s] of [[C, S], [-S, C]]) for (const off of [0, 5.4, 10.8]) { const got: number[][] = [], yaw = Math.atan2(-s, c); for (let v = -R + off; v < R; v += 16.2) for (const e of [0, 11.2]) { let run: number[][] = []; const end = () => { if (run.length > 3) got.push(...run); run = []; }; for (let u = -R; u < R; u += 2.5) { const at = (du: number, dv: number) => [mx + (u + du) * c - (v + e + dv) * s, mz + (u + du) * s + (v + e + dv) * c], o = e ? -5.4 : 5.4; if ([[0, 0], [-1.5, -2.9], [1.5, -2.9], [1.5, 2.9], [-1.5, 2.9], [0, o]].every(([x, z]) => { const q = at(x, z); return on(q[0], q[1]); })) { const q = at(0, 0); run.push([q[0], q[1], e ? yaw + Math.PI : yaw]); } else end(); } end(); } if (got.length > most.length) most = got; }
      for (const b of most) { const k = Math.floor(b[0] / this.size) + ',' + Math.floor(b[1] / this.size); let q = this.plots.get(k); if (!q) this.plots.set(k, (q = { yards: [], bays: [], pitches: [], graves: [], walls: [], trees: [] })); q.bays.push(b); this.filled++; }
  }
  /** how many spaces were laid out this way */ filled = 0;
  /** The pieces were cut on squares of nine metres, so a piece is always filed under the square it lies in. */
  private cell(x: number, z: number) { return Math.floor(x / 9) * 8192 + Math.floor(z / 9); }
  /** Is this tarmac, broken stone or a playing field? */
  covers(x: number, z: number) {
    for (const q of this.pitchAt.get(Math.floor(x / 100) * 8192 + Math.floor(z / 100)) || []) { const X = x - q.x, Z = z - q.z; if (Math.abs(X * q.dx + Z * q.dz) < q.l / 2 + 2.5 && Math.abs(Z * q.dx - X * q.dz) < q.w / 2 + 2) return true; }
    for (const { p } of this.yards.get(this.cell(x, z)) || []) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; if (c) return true; }
    return false;
  }
}

const TAR = new THREE.Color(0.46, 0.46, 0.46), STONE = new THREE.Color(0.52, 0.5, 0.47), COURT = new THREE.Color(0.2, 0.36, 0.25), LINE = col('#c9c7bd'), WHITE = col('#dfe0dc'), PLAIN = ['#cfc6b2', '#b9b6ab', '#d9d4c7'].map(col);
const BLOOM = ['#c2202c', '#e8d23c', '#efeeea', '#d9689a', '#7a4fa8'].map(col), CORD = col('#e9ebe7');
/** The net of a goal: cords crossing over the back, the sides and the top, held up by two bent poles. at(u, v) is u metres behind the goal line and v along it. */
function net(N: Build, at: (u: number, v: number) => number[], y: number, half: number) {
  const cord = (a: number[], b: number[], r: number) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]), s = Math.hypot(d[0], d[2]) > l * 0.1 ? [-d[2], 0, d[0]] : [1, 0, 0], m = Math.hypot(s[0], s[2]) || 1, S = [(s[0] / m) * r, 0, (s[2] / m) * r], t = [d[1] * S[2] - d[2] * S[1], d[2] * S[0] - d[0] * S[2], d[0] * S[1] - d[1] * S[0]].map((v) => v / l); for (const [e, f] of [[S, t], [t, S]]) for (const k of [-1, 1]) { const P = (c: number[], j: number) => [0, 1, 2].map((i) => c[i] + e[i] * k + f[i] * j); const o = e === t ? k : -k; N.quad(P(a, -o), P(b, -o), P(b, o), P(a, o), CORD); } };
  const P = (u: number, v: number, h: number) => { const [x, z] = at(u, v); return [x, y + h, z]; }, back = 1.9, top = 0.9, tall = 2.4;
  N.of(L.render); for (const s of [-1, 1]) { cord(P(0, s * half, tall), P(top, s * half, tall), 0.03); cord(P(top, s * half, tall), P(back, s * half, 0), 0.03); } cord(P(top, -half, tall), P(top, half, tall), 0.02); N.fine = true;
  const n = Math.round((half * 2) / 0.42); for (let i = 0; i <= n; i++) { const v = -half + (i / n) * half * 2; cord(P(0, v, tall), P(top, v, tall), 0.012); cord(P(top, v, tall), P(back, v, 0), 0.012); }
  for (let i = 1; i < 7; i++) { const f = i / 7, u = back + (top - back) * f, h = tall * f; cord(P(u, -half, h), P(u, half, h), 0.012); for (const s of [-1, 1]) cord(P(0, s * half, h), P(u, s * half, h), 0.012); }
  for (const s of [-1, 1]) for (const u of [0.45, 0.9, 1.4]) cord(P(u, s * half, 0), P(u, s * half, u <= top ? tall : (tall * (back - u)) / (back - top)), 0.012); N.fine = false;
}
type Site = { w: World; R: Build; N: Build; ox: number; oz: number; solid: number[][]; hedge: (a: number[], b: number[], stone: boolean, id: number) => void; tree: (x: number, z: number, s: number) => void; /** a street lamp */ lamp: (x: number, z: number, a: number) => void; /** a tree set where nothing else may grow */ young: (x: number, z: number, s: number) => void };

/** Lays out one square: tarmac, painted bays, pitches with their goals, headstones, walls and trees. */
export function layOut(g: Grounds, key: string, s: Site) {
  g.ready(key); const q = g.plots.get(key); if (!q) return; const { w, R, N, ox, oz } = s;
  /** A flat shape that follows the ground. */
  const lay = (p: number[][], up: number, c: THREE.Color) => {
    const o = R.count; for (const [x, z] of p) R.v(x - ox, w.land(x, z) + up, z - oz, 0, 1, 0, c, x, z);
    for (const [i, j, k] of p.length === 4 && up > 0.05 ? [[0, 1, 2], [0, 2, 3]] : THREE.ShapeUtils.triangulateShape(p.map(([x, z]) => new THREE.Vector2(x, z)), [])) { const cr = (p[j][0] - p[i][0]) * (p[k][1] - p[i][1]) - (p[j][1] - p[i][1]) * (p[k][0] - p[i][0]); if (cr > 0) R.tri(o + i, o + k, o + j); else R.tri(o + i, o + j, o + k); }
  };
  /** The same for a wide one: cut finer wherever the ground bends, or a bank would come up through the tarmac. */
  const drape = (p: number[][], up: number, c: THREE.Color) => {
    const at = new Map<string, number>(), put = (x: number, z: number) => { const k = x.toFixed(2) + ':' + z.toFixed(2); let i = at.get(k); if (i === undefined) { i = R.count; R.v(x - ox, w.land(x, z) + up, z - oz, 0, 1, 0, c, x, z); at.set(k, i); } return i; };
    const off = (a: number[], b: number[]) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (l < 2.4) return 0; const h = (u: number) => w.land(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u), h0 = h(0), h1 = h(1); let e = 0; for (const u of [0.25, 0.5, 0.75]) e = Math.max(e, Math.abs(h(u) - h0 - (h1 - h0) * u)); return e > 0.03 ? l : 0; };
    const cut = (a: number[], b: number[], d: number[], n: number) => { const e = [off(a, b), off(b, d), off(d, a)], m = Math.max(...e); if (n > 11 || m === 0) { const i = put(a[0], a[1]), j = put(b[0], b[1]), k = put(d[0], d[1]); if ((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) > 0) R.tri(i, k, j); else R.tri(i, j, k); return; } const s = e.indexOf(m), [A, B, C] = s === 0 ? [a, b, d] : s === 1 ? [b, d, a] : [d, a, b], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; cut(A, M, C, n + 1); cut(M, B, C, n + 1); };
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(p.map(([x, z]) => new THREE.Vector2(x, z)), [])) cut(p[i], p[j], p[k], 0);
  };
  for (const y of q.yards) { const p: number[][] = []; for (let i = 0; i < y.p.length; i += 2) p.push([y.p[i], y.p[i + 1]]); R.of(y.tar ? L.tar : L.gravel); drape(p, 0.04, y.tar ? TAR : STONE); }
  R.of(L.tar, ON.paint);
  for (const [x, z, yaw] of q.bays) {
    { /* a space that runs out over the grass isn't painted */ const S = Math.sin(yaw), C = Math.cos(yaw); if ([[-1.1, -2], [1.1, -2], [-1.1, 2], [1.1, 2]].some(([a, o]) => { const X = x + C * a + S * o, Z = z - S * a + C * o; return !g.covers(X, Z) && !w.onRoad(X, Z, 0.5); })) continue; }
    const pick = hash(x * 10 | 0, (z * 10 | 0) + 77); if (pick < 0.055 && !w.onRoad(x, z, 3) && !w.built(x, z, 3)) { // a kerbed bed with a young tree in place of a parking space
      const T = yaw, y = w.land(x, z), X = x - ox, Z = z - oz; N.of(L.slab).block(X, y - 0.25, Z, 2.5, 0.4, 4.7, new THREE.Color(0.42, 0.42, 0.41), T); N.of(L.grass).block(X, y - 0.2, Z, 2.2, 0.39, 4.4, new THREE.Color(0.3, 0.42, 0.2), T); s.young(x, z, 0.62 + pick * 3); w.posts.add(x - 3, z - 3, x + 3, z + 3, { x, z, r: 0.3, tree: true }); continue;
    }
    if (pick > 0.055 && pick < 0.1) s.lamp(x - Math.sin(yaw) * 2.55 + Math.cos(yaw) * 1.25, z - Math.cos(yaw) * 2.55 - Math.sin(yaw) * 1.25, yaw);
    const nx = Math.sin(yaw), nz = Math.cos(yaw), at = (a: number, o: number) => [x + nz * a + nx * o, z - nx * a + nz * o]; for (const a of [-1.25, 1.25]) lay([at(a - 0.06, -2.4), at(a + 0.06, -2.4), at(a + 0.06, 2.4), at(a - 0.06, 2.4)], 0.07, LINE);
    const t = hash(x * 10 | 0, z * 10 | 0); { // now and then an arrow on the lane that the space opens on to
      const [cx, cz] = at(0, 5.4); if (pick > 0.9 && g.covers(cx, cz) && !w.onRoad(cx, cz, 2)) { const A = (a: number, o: number) => { const e = pick > 0.95 ? 1 : -1; return [cx + nz * a * e + nx * o, cz - nx * a * e + nz * o]; }; lay([A(-1.5, -0.09), A(0.4, -0.09), A(0.4, 0.09), A(-1.5, 0.09)], 0.07, LINE); lay([A(0.4, -0.42), A(1.5, 0), A(0.4, 0.42)], 0.07, LINE); } }
    if (t < 0.55) w.bays.set('p' + (x * 10 | 0) + ':' + (z * 10 | 0), [x, z, t < 0.42 ? yaw : yaw + Math.PI]);
  }
  for (const p of q.pitches) {
    const at = (u: number, v: number) => [p.x + p.dx * u - p.dz * v, p.z + p.dz * u + p.dx * v], U = p.l / 2, V = p.w / 2, hard = p.l < 40;
    if (hard) { R.of(L.tar); for (let u = -U; u < U - 0.1; u += p.l / 6) for (let v = -V; v < V - 0.1; v += p.w / 4) lay([at(u, v), at(u + p.l / 6, v), at(u + p.l / 6, v + p.w / 4), at(u, v + p.w / 4)], 0.045, COURT); }
    R.of(L.tar, ON.paint); const line = (u0: number, v0: number, u1: number, v1: number) => { const l = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.ceil(l / 3)), a = ((v1 - v0) / l) * 0.075, b = ((u1 - u0) / l) * 0.075; for (let k = 0; k < n; k++) { const f = (t: number, d: number) => at(u0 + (u1 - u0) * t + a * d, v0 + (v1 - v0) * t - b * d); lay([f(k / n, -1), f((k + 1) / n, -1), f((k + 1) / n, 1), f(k / n, 1)], 0.075, WHITE); } }, e = hard ? 0.4 : 1.5, A = U - e, B = V - e;
    for (const k of [-1, 1]) { line(-A, k * B, A, k * B); line(k * A, -B, k * A, B); } line(0, -B, 0, B); const r = Math.min(9.15, B * 0.32); for (let k = 0; k < 20; k++) { const a = (k / 20) * 6.2832, c = ((k + 1) / 20) * 6.2832; line(Math.cos(a) * r, Math.sin(a) * r, Math.cos(c) * r, Math.sin(c) * r); }
    if (p.l < 40) continue; const wide = Math.min(20, B * 0.62), deep = Math.min(16.5, A * 0.3), goal = Math.min(3.66, B * 0.16), gaelic = p.l > 118;
    for (const k of [-1, 1]) { line(k * A, -wide, k * (A - deep), -wide); line(k * (A - deep), -wide, k * (A - deep), wide); line(k * (A - deep), wide, k * A, wide); N.of(L.render); const post = (v: number, tall: number) => { const [x, z] = at(k * A, v); N.block(x - ox, w.land(x, z) - 0.1, z - oz, 0.11, tall + 0.1, 0.11, WHITE); w.posts.add(x - 1, z - 1, x + 1, z + 1, { x, z, r: 0.12 }); }; post(-goal, gaelic ? 7 : 2.44); post(goal, gaelic ? 7 : 2.44); const [x, z] = at(k * A, 0); N.block(x - ox, w.land(x, z) + 2.39, z - oz, goal * 2, 0.1, 0.1, WHITE, -Math.atan2(p.dx, -p.dz)); net(N, (u, v) => { const [X, Z] = at(k * (A + u), v); return [X - ox, Z - oz]; }, w.land(x, z), goal); }
  }
  if (!q.dug) { q.dug = true; q.graves = q.graves.filter(([x, z]) => !w.onRoad(x, z, 1.2) && !w.paved(x, z)); }
  const trod = new Set<string>();
  for (const [x, z, a] of q.graves) {
    const r = hash(x * 10 | 0, z * 10 | 0), r2 = hash(z * 10 | 0, (x * 10 | 0) + 5), dx = Math.sin(a), dz = -Math.cos(a), u = x * dx + z * dz, v = z * dx - x * dz, seat = (((u % 25.3) + 25.3) % 25.3), P = (U: number, V: number) => [U * dx - V * dz, U * dz + V * dx];
    // a gravel path runs through the rows every eleven graves
    if (seat < 4.7) { const c = u - seat + 1.2, k = Math.round(c) + ',' + Math.round(v / 3.9); if (!trod.has(k)) { trod.add(k); R.of(L.gravel); lay([P(c - 1, v - 2), P(c + 1, v - 2), P(c + 1, v + 2), P(c - 1, v + 2)], 0.05, STONE); w.laid.add(x - 7, z - 7, x + 7, z + 7, { ax: P(c, v - 2)[0], az: P(c, v - 2)[1], bx: P(c, v + 2)[0], bz: P(c, v + 2)[1], r: 1.15 }); } if (seat < 2.5) continue; }
    const y = w.land(x, z), X = x - ox, Z = z - oz, T = a - Math.PI / 2, lean = T + (r2 - 0.5) * 0.09, c = r > 0.72 ? new THREE.Color(0.1, 0.1, 0.11) : r > 0.6 ? new THREE.Color(0.3, 0.17, 0.15) : new THREE.Color(0.36 + r * 0.26, 0.36 + r * 0.26, 0.35 + r * 0.23), tall = 0.7 + ((r * 7) % 1) * 0.5, wide = 0.62 + r2 * 0.3;
    N.of(L.slab); if (r < 0.2) { const h = 0.7 + r2 * 0.6; N.block(X, y - 0.1, Z, 0.62, 0.36, 0.46, c, lean, 0.8); N.block(X, y + 0.25, Z, 0.16, h + 0.3, 0.13, c, lean); N.block(X, y + 0.05 + h, Z, 0.58, 0.14, 0.12, c, lean); }
    else if (r > 0.9) { N.block(X, y - 0.1, Z, 1.5, 0.24, 0.36, c, lean); for (const e of [-0.36, 0.36]) N.block(X + dx * e, y + 0.13, Z + dz * e, 0.66, tall, 0.11, c, lean, 0.94); }
    else { N.block(X, y - 0.1, Z, wide + 0.18, 0.22, 0.34, c, lean); N.block(X, y + 0.1, Z, wide, tall, 0.11, c, lean); if (r2 < 0.6) N.block(X, y + 0.1 + tall, Z, wide, 0.16, 0.11, c, lean, 0.45); }
    // most have a kerb round the plot, with stone chips inside and something left in front of the stone
    const m = P(u, v + 1.2), my = w.land(m[0], m[1]); if (r2 > 0.26) { N.of(L.slab).block(m[0] - ox, my - 0.12, m[1] - oz, Math.max(0.95, wide + 0.2), 0.26, 1.95, c.clone().multiplyScalar(r > 0.6 ? 1.6 : 0.9), T); N.of(L.gravel).block(m[0] - ox, my - 0.12, m[1] - oz, Math.max(0.78, wide), 0.275, 1.78, [new THREE.Color(0.95, 0.95, 0.93), new THREE.Color(0.5, 0.5, 0.48), new THREE.Color(0.36, 0.48, 0.38)][(r * 31 | 0) % 3], T); w.laid.add(x - 3, z - 3, x + 3, z + 3, { ax: P(u, v + 0.4)[0], az: P(u, v + 0.4)[1], bx: P(u, v + 2)[0], bz: P(u, v + 2)[1], r: 0.55 }); }
    if (r2 > 0.55) { const f = P(u + (r2 - 0.75) * 0.8, v + 0.45), fx = f[0] - ox, fz = f[1] - oz, h = my + (r2 > 0.26 ? 0.14 : 0); N.of(L.slab).block(fx, h, fz, 0.17, 0.16, 0.17, new THREE.Color(0.3, 0.29, 0.27), T, 1.2); N.fine = true; N.of(L.render).block(fx, h + 0.15, fz, 0.2, 0.13, 0.2, new THREE.Color(0.05, 0.13, 0.03), T + 0.4, 1.3); for (let k = 0; k < 5; k++) N.block(fx + Math.cos(k * 2.4) * 0.1, h + 0.25 + (k % 3) * 0.03, fz + Math.sin(k * 2.4) * 0.1, 0.075, 0.07, 0.075, BLOOM[((r * 97 | 0) + (k % 2)) % BLOOM.length], k); N.fine = false; }
  }
  for (const [k, ax, az, bx, bz] of q.walls) {
    if (k !== 3 && (k !== 4 || w.town(ax, az).d > 0)) { s.hedge([ax, az], [bx, bz], k !== 1, (ax * 7 + az) | 0); continue; }
    const l = Math.hypot(bx - ax, bz - az), x = (ax + bx) / 2, z = (az + bz) / 2, y = Math.min(w.land(ax, az), w.land(bx, bz)), top = Math.max(w.land(ax, az), w.land(bx, bz)) + 1 - y, T = -Math.atan2(bz - az, bx - ax);
    N.of(L.render).block(x - ox, y - 0.2, z - oz, l + 0.02, top + 0.2, 0.2, PLAIN[Math.abs((ax / 40) | 0) % 3], T); N.of(L.slab).block(x - ox, y + top, z - oz, l + 0.03, 0.07, 0.3, new THREE.Color(0.4, 0.4, 0.39), T); s.solid.push([x, z, l / 2, ax, az, bx, bz, 1]);
  }
  for (const [x, z, h] of q.trees) s.tree(x, z, h * 1.15);
}
