import * as THREE from 'three';
import type { World } from './data';
import { Build, col } from './build';
import { hash } from './util';
import { L, ON } from './surface';

/** What lies between the buildings in the towns, as tools/grounds.py read it from the map. Lengths are in tenths of a metre, but pitches are in metres. */
export type Raw = { tar: number[][]; stones: number[][]; bays: [number, number, number][]; pitches: [number, number, number, number, number][]; graves: [number, number, number][]; walls: number[][]; trees: [number, number, number][] };
export type Yard = { p: number[]; tar: boolean };
export type Pitch = { x: number; z: number; dx: number; dz: number; l: number; w: number };
type Plot = { yards: Yard[]; bays: number[][]; pitches: Pitch[]; graves: number[][]; walls: number[][]; trees: number[][] };

/** Everything on the ground in one place, sorted by the square of country it stands in. */
export class Grounds {
  plots = new Map<string, Plot>(); yards = new Map<number, Yard[]>(); pitches: Pitch[] = [];
  constructor(raw: Raw, size: number) {
    const at = (x: number, z: number) => { const k = Math.floor(x / size) + ',' + Math.floor(z / size); let q = this.plots.get(k); if (!q) this.plots.set(k, (q = { yards: [], bays: [], pitches: [], graves: [], walls: [], trees: [] })); return q; };
    const m = (l: number[]) => l.map((v) => v / 10);
    for (const [l, tar] of [[raw.tar, true], [raw.stones, false]] as const) for (const q of l) { const p = m(q), y = { p, tar }; let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } x /= p.length / 2; z /= p.length / 2; at(x, z).yards.push(y); const k = this.cell(x, z), c = this.yards.get(k); if (c) c.push(y); else this.yards.set(k, [y]); }
    for (const b of raw.bays) at(b[0] / 10, b[1] / 10).bays.push([b[0] / 10, b[1] / 10, b[2]]);
    for (const [x, z, a, l, w] of raw.pitches) { const p = { x, z, dx: Math.cos(a), dz: Math.sin(a), l, w }; at(x, z).pitches.push(p); this.pitches.push(p); }
    for (const g of raw.graves) at(g[0] / 10, g[1] / 10).graves.push([g[0] / 10, g[1] / 10, g[2]]);
    for (const q of raw.walls) for (let i = 1; i + 3 < q.length; i += 2) { const [ax, az, bx, bz] = m(q.slice(i, i + 4)), l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 2.6)); for (let k = 0; k < n; k++) { const s = k / n, t = (k + 1) / n; at(ax + (bx - ax) * s, az + (bz - az) * s).walls.push([q[0], ax + (bx - ax) * s, az + (bz - az) * s, ax + (bx - ax) * t, az + (bz - az) * t]); } }
    for (const t of raw.trees) at(t[0] / 10, t[1] / 10).trees.push([t[0] / 10, t[1] / 10, t[2] / 100]);
  }
  /** The pieces were cut on squares of nine metres, so a piece is always filed under the square it lies in. */
  private cell(x: number, z: number) { return Math.floor(x / 9) * 8192 + Math.floor(z / 9); }
  /** Is this tarmac, broken stone or a playing field? */
  covers(x: number, z: number) {
    for (const q of this.pitches) { const X = x - q.x, Z = z - q.z; if (Math.abs(X * q.dx + Z * q.dz) < q.l / 2 + 2.5 && Math.abs(Z * q.dx - X * q.dz) < q.w / 2 + 2) return true; }
    for (const { p } of this.yards.get(this.cell(x, z)) || []) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; if (c) return true; }
    return false;
  }
}

const TAR = new THREE.Color(0.46, 0.46, 0.46), STONE = new THREE.Color(0.52, 0.5, 0.47), COURT = new THREE.Color(0.2, 0.36, 0.25), LINE = col('#c9c7bd'), WHITE = col('#dfe0dc'), PLAIN = ['#cfc6b2', '#b9b6ab', '#d9d4c7'].map(col);
type Site = { w: World; R: Build; N: Build; ox: number; oz: number; solid: number[][]; hedge: (a: number[], b: number[], stone: boolean, id: number) => void; tree: (x: number, z: number, s: number) => void };

/** Lays out one square: tarmac, painted bays, pitches with their goals, headstones, walls and trees. */
export function layOut(g: Grounds, key: string, s: Site) {
  const q = g.plots.get(key); if (!q) return; const { w, R, N, ox, oz } = s;
  /** A flat shape that follows the ground. */
  const lay = (p: number[][], up: number, c: THREE.Color) => {
    const o = R.count; for (const [x, z] of p) R.v(x - ox, w.land(x, z) + up, z - oz, 0, 1, 0, c, x, z);
    for (const [i, j, k] of p.length === 4 && up > 0.05 ? [[0, 1, 2], [0, 2, 3]] : THREE.ShapeUtils.triangulateShape(p.map(([x, z]) => new THREE.Vector2(x, z)), [])) { const cr = (p[j][0] - p[i][0]) * (p[k][1] - p[i][1]) - (p[j][1] - p[i][1]) * (p[k][0] - p[i][0]); if (cr > 0) R.tri(o + i, o + k, o + j); else R.tri(o + i, o + j, o + k); }
  };
  for (const y of q.yards) { const p: number[][] = []; for (let i = 0; i < y.p.length; i += 2) p.push([y.p[i], y.p[i + 1]]); R.of(y.tar ? L.tar : L.gravel); lay(p, 0.04, y.tar ? TAR : STONE); }
  R.of(L.tar, ON.paint);
  for (const [x, z, yaw] of q.bays) {
    const nx = Math.sin(yaw), nz = Math.cos(yaw), at = (a: number, o: number) => [x + nz * a + nx * o, z - nx * a + nz * o]; for (const a of [-1.25, 1.25]) lay([at(a - 0.05, -2.4), at(a + 0.05, -2.4), at(a + 0.05, 2.4), at(a - 0.05, 2.4)], 0.07, LINE);
    const t = hash(x * 10 | 0, z * 10 | 0); if (t < 0.4) w.bays.set('p' + (x * 10 | 0) + ':' + (z * 10 | 0), [x, z, t < 0.3 ? yaw : yaw + Math.PI]);
  }
  for (const p of q.pitches) {
    const at = (u: number, v: number) => [p.x + p.dx * u - p.dz * v, p.z + p.dz * u + p.dx * v], U = p.l / 2, V = p.w / 2, hard = p.l < 40;
    if (hard) { R.of(L.tar); for (let u = -U; u < U - 0.1; u += p.l / 6) for (let v = -V; v < V - 0.1; v += p.w / 4) lay([at(u, v), at(u + p.l / 6, v), at(u + p.l / 6, v + p.w / 4), at(u, v + p.w / 4)], 0.045, COURT); }
    R.of(L.tar, ON.paint); const line = (u0: number, v0: number, u1: number, v1: number) => { const l = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.ceil(l / 3)), a = ((v1 - v0) / l) * 0.06, b = ((u1 - u0) / l) * 0.06; for (let k = 0; k < n; k++) { const f = (t: number, d: number) => at(u0 + (u1 - u0) * t + a * d, v0 + (v1 - v0) * t - b * d); lay([f(k / n, -1), f((k + 1) / n, -1), f((k + 1) / n, 1), f(k / n, 1)], 0.075, WHITE); } }, e = hard ? 0.4 : 1.5, A = U - e, B = V - e;
    for (const k of [-1, 1]) { line(-A, k * B, A, k * B); line(k * A, -B, k * A, B); } line(0, -B, 0, B); const r = Math.min(9.15, B * 0.32); for (let k = 0; k < 20; k++) { const a = (k / 20) * 6.2832, c = ((k + 1) / 20) * 6.2832; line(Math.cos(a) * r, Math.sin(a) * r, Math.cos(c) * r, Math.sin(c) * r); }
    if (p.l < 40) continue; const wide = Math.min(20, B * 0.62), deep = Math.min(16.5, A * 0.3), goal = Math.min(3.66, B * 0.16), gaelic = p.l > 118;
    for (const k of [-1, 1]) { line(k * A, -wide, k * (A - deep), -wide); line(k * (A - deep), -wide, k * (A - deep), wide); line(k * (A - deep), wide, k * A, wide); N.of(L.render); const post = (v: number, tall: number) => { const [x, z] = at(k * A, v); N.block(x - ox, w.land(x, z) - 0.1, z - oz, 0.11, tall + 0.1, 0.11, WHITE); w.posts.add(x - 1, z - 1, x + 1, z + 1, { x, z, r: 0.12 }); }; post(-goal, gaelic ? 7 : 2.44); post(goal, gaelic ? 7 : 2.44); const [x, z] = at(k * A, 0); N.block(x - ox, w.land(x, z) + 2.39, z - oz, goal * 2, 0.1, 0.1, WHITE, -Math.atan2(p.dx, -p.dz)); }
  }
  for (const [x, z, a] of q.graves) {
    if (w.onRoad(x, z, 1.2) || w.paved(x, z)) continue; const r = hash(x * 10 | 0, z * 10 | 0), y = w.land(x, z), X = x - ox, Z = z - oz, dark = r > 0.62, c = dark ? new THREE.Color(0.16, 0.16, 0.17) : new THREE.Color(0.42 + r * 0.2, 0.42 + r * 0.2, 0.41 + r * 0.18), T = a - Math.PI / 2, tall = 0.75 + ((r * 7) % 1) * 0.45;
    N.of(L.slab); if (r < 0.16) { N.block(X, y - 0.1, Z, 0.55, 0.38, 0.4, c, T, 0.8); N.block(X, y + 0.25, Z, 0.15, 1.05, 0.12, c, T); N.block(X, y + 0.85, Z, 0.6, 0.14, 0.11, c, T); } else { N.block(X, y - 0.1, Z, 0.95, 0.22, 0.34, c, T); N.block(X, y + 0.1, Z, 0.78, tall, 0.11, c, T, r < 0.4 ? 0.86 : 1); }
  }
  for (const [k, ax, az, bx, bz] of q.walls) {
    if (k > 0 || hash(ax | 0, 3) < 0.45) { s.hedge([ax, az], [bx, bz], k !== 1, (ax * 7 + az) | 0); continue; }
    const l = Math.hypot(bx - ax, bz - az), x = (ax + bx) / 2, z = (az + bz) / 2, y = Math.min(w.land(ax, az), w.land(bx, bz)), top = Math.max(w.land(ax, az), w.land(bx, bz)) + 1 - y, T = -Math.atan2(bz - az, bx - ax);
    N.of(L.render).block(x - ox, y - 0.2, z - oz, l + 0.02, top + 0.2, 0.2, PLAIN[Math.abs((ax / 40) | 0) % 3], T); N.of(L.slab).block(x - ox, y + top, z - oz, l + 0.03, 0.07, 0.3, new THREE.Color(0.4, 0.4, 0.39), T); s.solid.push([x, z, l / 2, ax, az, bx, bz, 1]);
  }
  for (const [x, z, h] of q.trees) s.tree(x, z, h * 1.15);
}
