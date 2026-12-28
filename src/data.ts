import { settle } from './charlestown';
import heightUrl from './map/height.bin?url';
import worldUrl from './map/world.bin?url';
import groundsUrl from './map/grounds.bin?url';
import { Grounds } from './grounds';
import { airportGround, airportHomes } from './airport';
import { gunzipSync, strFromU8 } from 'fflate';
import { clamp, lerp, smooth } from './util';

export type Edge = { i: number; a: number; b: number; w: number; cls: number; name: string; oneway: number; bridge: boolean; pts: number[]; len: number; at: number[]; ys: number[]; town: number; /** width of its footpaths */ walk: number };
export type Building = { i: number; kind: number; h: number; floors: number; name: string; p: number[]; cx: number; cz: number; r: number; area: number };
export type Town = { name: string; x: number; z: number; r: number };
type Ramp = { x: number; z: number; dx: number; dz: number; len: number; w: number; h: number };

const CELL = 20;
class Hash<T> {
  m = new Map<number, T[]>();
  key(i: number, j: number) { return (i + 2000) * 4096 + (j + 2000); }
  add(x0: number, z0: number, x1: number, z1: number, v: T) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const k = this.key(i, j); const l = this.m.get(k); if (l) l.push(v); else this.m.set(k, [v]);
    }
  }
  at(x: number, z: number) { return this.m.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))); }
}

/** One straight piece of road between two points of an edge. */
export type Piece = { e: Edge; k: number; ax: number; az: number; bx: number; bz: number };

/** The map: heights, roads and buildings, and quick answers about what is where. */
export class World {
  x0 = 0; z0 = 0; c = 10; nx = 0; nz = 0; H: Int16Array;
  nodes: [number, number][]; nodeY: Float32Array; out: { e: Edge; to: number }[][] = [];
  edges: Edge[] = []; buildings: Building[] = []; towns: Town[] = [];
  roads = new Hash<Piece>(); bricks = new Hash<Building>(); decks = new Hash<Piece>(); /** drives and yards laid round houses: nothing grows there */ laid = new Hash<{ ax: number; az: number; bx: number; bz: number; r: number }>(); ramps: Ramp[] = [];
  /** Extra solid circles: trees, statues, parked things. */
  /** land with a farm on it, where nothing grows by itself */ keep: { x0: number; z0: number; x1: number; z1: number } = null; /** open ground for a job, as x, z, reach */ greens: [number, number, number][] = [[5135, -9345, 52]];
  /** Ground where nothing may grow: the farm, the open ground of a job, and the way on to a ramp and down off it. */
  kept(x: number, z: number, bare = false) { if (!bare && this.grounds.covers(x, z)) return true; const k = this.keep; if (k && x > k.x0 && x < k.x1 && z > k.z0 && z < k.z1) return true; if (this.greens.some((g) => Math.hypot(g[0] - x, g[1] - z) < g[2])) return true; return this.ramps.some((r) => { const X = x - r.x, Z = z - r.z, u = X * r.dx + Z * r.dz; return u > -14 && u < 52 && Math.abs(Z * r.dx - X * r.dz) < 8; }); }
  posts = new Hash<{ x: number; z: number; r: number; gone?: boolean; soft?: number; tree?: boolean }>(); smashed: { x: number; z: number; soft: number }[] = [];

  /** car parks, pitches, graveyards and walls */ grounds: Grounds;
  constructor(hb: Uint8Array, wb: Uint8Array, gb: Uint8Array) {
    const land = JSON.parse(strFromU8(open(gb))); airportGround(land); this.grounds = new Grounds(land, 200);
    const W = JSON.parse(strFromU8(open(wb))); const raw = open(hb);
    this.x0 = W.x0; this.z0 = W.z0; this.c = W.c; this.nx = W.nx; this.nz = W.nz;
    const n = W.nx * W.nz, H = (this.H = new Int16Array(n));
    for (let i = 0; i < n; i++) H[i] = raw[i] | (raw[i + n] << 8);
    for (let j = 0; j < W.nz; j++) { const o = j * W.nx; if (j) H[o] += H[o - W.nx]; for (let i = 1; i < W.nx; i++) H[o + i] += H[o + i - 1]; }
    this.towns = W.towns.map((t: any) => ({ name: t[0], x: t[1], z: t[2], r: t[3] }));
    this.nodes = W.nodes; this.out = W.nodes.map(() => []);
    W.edges.forEach((q: any, i: number) => {
      const pts = q[7]; let len = 0; const at = [0];
      for (let k = 2; k < pts.length; k += 2) at.push((len += Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1])));
      const mx = pts[pts.length >> 2 << 1], mz = pts[(pts.length >> 2 << 1) + 1];
      const town = this.towns.findIndex((t) => Math.hypot(mx - t.x, mz - t.z) < t.r + 2);
      const e: Edge = { i, a: q[0], b: q[1], w: q[2], cls: q[3], name: q[4], oneway: q[5], bridge: !!q[6], pts, len, at, ys: [], town, walk: town >= 0 && this.towns[town].name !== 'Knock Airport' && q[3] !== 8 ? 1.7 : 0 };
      this.edges.push(e); this.out[e.a].push({ e, to: e.b }); if (e.a !== e.b) this.out[e.b].push({ e, to: e.a });
    });
    this.runway(); this.levelRoads();
    for (const e of this.edges) for (let k = 0; k + 3 < e.pts.length; k += 2) {
      const p = { e, k: k >> 1, ax: e.pts[k], az: e.pts[k + 1], bx: e.pts[k + 2], bz: e.pts[k + 3] }; const m = e.w / 2 + 3;
      this.roads.add(Math.min(p.ax, p.bx) - m, Math.min(p.az, p.bz) - m, Math.max(p.ax, p.bx) + m, Math.max(p.az, p.bz) + m, p);
    }
    W.b.forEach((q: any, i: number) => {
      const p = q[4]; let a = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let k = 0; k < p.length; k += 2) { const l = (k + 2) % p.length; a += p[k] * p[l + 1] - p[l] * p[k + 1]; x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1]); }
      const b = { i, kind: q[0], h: q[1], floors: q[2], name: q[3], p, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2, area: Math.abs(a) / 2 };
      this.buildings.push(b); this.bricks.add(x0 - 3, z0 - 3, x1 + 3, z1 + 3, b);
    });
    settle(this); airportHomes(this); this.grounds.fill((x, z) => Math.hypot(x, z) > 640 && !this.onRoad(x, z, 0.8) && !this.built(x, z, 1.2));
  }

  /** The runway and the aprons at Knock are roads as far as wheels are concerned, but not for finding the way. */
  private runway() {
    const add = (ax: number, az: number, bx: number, bz: number, w: number, name: string) => { const n = this.nodes.length; this.nodes.push([ax, az], [bx, bz]); this.out.push([], []); this.edges.push({ i: this.edges.length, a: n, b: n + 1, w, cls: 9, name, oneway: 0, bridge: false, pts: [ax, az, bx, bz], len: 0, at: [], ys: [], town: 0, walk: 0 }); };
    add(-1870, 2095, -149, 1750, 45, 'Runway'); add(-330, 1500, -262, 1700, 70, 'Apron'); add(-262, 1700, -240, 1770, 24, 'Taxiway'); add(-1350, 1720, -1325, 1985, 24, 'Taxiway'); add(-1425, 1755, -1290, 1728, 50, 'Apron');
  }
  /** Bridges run level from bank to bank; everything else lies on the ground. */
  private levelRoads() {
    const y = (this.nodeY = new Float32Array(this.nodes.length)); const wet: number[] = [];
    this.nodes.forEach((p, i) => { const h = this.land(p[0], p[1]); if (h < 1.05) { wet.push(i); y[i] = 3; } else y[i] = h; });
    for (let k = 0; k < 40; k++) for (const i of wet) { let s = 0, w = 0; for (const o of this.out[i]) { const q = 1 / Math.max(o.e.len, 2); s += y[o.to] * q; w += q; } if (w) y[i] = s / w; }
    for (const e of this.edges) {
      // add points so that no straight piece is longer than 8 m
      const p: number[] = [e.pts[0], e.pts[1]];
      for (let k = 2; k < e.pts.length; k += 2) { const ax = e.pts[k - 2], az = e.pts[k - 1], bx = e.pts[k], bz = e.pts[k + 1]; const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8)); for (let i = 1; i <= n; i++) p.push(lerp(ax, bx, i / n), lerp(az, bz, i / n)); }
      e.pts = p; e.at = [0]; let L = 0; for (let k = 2; k < p.length; k += 2) e.at.push((L += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]))); e.len = Math.max(L, 0.01);
      const n = p.length / 2, ys = (e.ys = new Array(n)); const dry = new Array(n);
      for (let i = 0; i < n; i++) { ys[i] = this.land(p[i * 2], p[i * 2 + 1]); dry[i] = ys[i] >= 1.05; }
      ys[0] = y[e.a]; ys[n - 1] = y[e.b]; dry[0] = dry[n - 1] = true;
      for (let i = 1; i < n; i++) if (!dry[i]) { let j = i; while (!dry[j]) j++; for (let k = i; k < j; k++) { const t = (e.at[k] - e.at[i - 1]) / (e.at[j] - e.at[i - 1]); ys[k] = lerp(ys[i - 1], ys[j], t) + Math.sin(t * Math.PI) * Math.min(1.2, (e.at[j] - e.at[i - 1]) / 50); } i = j; }
      for (let i = 0; i + 1 < n; i++) {
        const g = Math.min(this.land(p[i * 2], p[i * 2 + 1]), this.land(p[i * 2 + 2], p[i * 2 + 3]));
        if (Math.min(ys[i], ys[i + 1]) > g + 0.4) { const m = e.w / 2 + 2; const d = { e, k: i, ax: p[i * 2], az: p[i * 2 + 1], bx: p[i * 2 + 2], bz: p[i * 2 + 3] }; this.decks.add(Math.min(d.ax, d.bx) - m, Math.min(d.az, d.bz) - m, Math.max(d.ax, d.bx) + m, Math.max(d.az, d.bz) + m, d); }
      }
    }
  }

  cell(i: number, j: number) { return this.H[clamp(j, 0, this.nz - 1) * this.nx + clamp(i, 0, this.nx - 1)] * 0.05; }
  /** Ground height, on exactly the same triangles that are drawn. */
  land(x: number, z: number) {
    const fx = clamp((x - this.x0) / this.c, 0, this.nx - 1.001), fz = clamp((z - this.z0) / this.c, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * this.nx + i, H = this.H;
    const a = H[o], b = H[o + 1], c = H[o + this.nx], d = H[o + this.nx + 1];
    return (u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)) * 0.05;
  }
  /** Height to stand or drive on: ground, bridge or ramp. `from` stops you hopping up on to a bridge from below. */
  floor(x: number, z: number, from = 1e9) {
    let y = this.land(x, z);
    const l = this.decks.at(x, z);
    if (l) for (const p of l) { const dx = p.bx - p.ax, dz = p.bz - p.az, L = dx * dx + dz * dz; const t = clamp(((x - p.ax) * dx + (z - p.az) * dz) / L, 0, 1); const qx = p.ax + dx * t - x, qz = p.az + dz * t - z; if (qx * qx + qz * qz < (p.e.w / 2 + 1.6) ** 2) { const h = lerp(p.e.ys[p.k], p.e.ys[p.k + 1], t); if (h < from + 1.5) y = Math.max(y, h); } }
    for (const r of this.ramps) { const ex = x - r.x, ez = z - r.z; if (Math.abs(ex) > 20 || Math.abs(ez) > 20) continue; const u = ex * r.dx + ez * r.dz, v = -ex * r.dz + ez * r.dx; if (u > 0 && u < r.len && Math.abs(v) < r.w / 2) { const q = y + r.h * (u / r.len) ** 1.35; if (q < from + 1.1) y = q; } }
    // roads lie a little above the ground, and footpaths stand a kerb's height above the road
    const near = this.roads.at(x, z); if (near) { let m = 9, on = false; for (const p of near) { const dx = p.bx - p.ax, dz = p.bz - p.az, t = clamp(((x - p.ax) * dx + (z - p.az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), d = Math.hypot(p.ax + dx * t - x, p.az + dz * t - z) - p.e.w / 2; if (d < m) m = d; if (p.e.walk && d < p.e.walk) on = true; } y += on && m > 0 ? 0.15 + 0.11 * smooth(0, 0.14, m) : 0.15 * (1 - smooth(0.1, 0.7, m)); }
    return y;
  }
  paved(x: number, z: number) { if (this.grounds.covers(x, z)) return true; const l = this.laid.at(x, z); if (l) for (const p of l) { const dx = p.bx - p.ax, dz = p.bz - p.az, t = clamp(((x - p.ax) * dx + (z - p.az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1); if (Math.hypot(p.ax + dx * t - x, p.az + dz * t - z) < p.r) return true; } return false; }
  wet(x: number, z: number) { return this.floor(x, z) < -0.35; }

  /** The nearest road within reach, with the point on it. */
  nearest(x: number, z: number, reach = 60, ok?: (e: Edge) => boolean) {
    let best: { e: Edge; k: number; t: number; x: number; z: number; d: number; s: number; dx: number; dz: number } = null; const seen = new Set<Piece>(); const R = Math.ceil(reach / CELL);
    for (let r = 0; r <= R; r++) {
      if (best && best.d < (r - 1) * CELL) break;
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const l = this.roads.at(x + i * CELL, z + j * CELL); if (!l) continue;
        for (const p of l) { if (seen.has(p) || p.e.cls === 9 || (ok && !ok(p.e))) continue; seen.add(p); const dx = p.bx - p.ax, dz = p.bz - p.az, L = dx * dx + dz * dz || 1e-6; const t = clamp(((x - p.ax) * dx + (z - p.az) * dz) / L, 0, 1); const qx = p.ax + dx * t, qz = p.az + dz * t, d = Math.hypot(qx - x, qz - z); if (!best || d < best.d) { const q = Math.sqrt(L); best = { e: p.e, k: p.k, t, x: qx, z: qz, d, s: p.e.at[p.k] + t * q, dx: dx / q, dz: dz / q }; } }
      }
    }
    return best;
  }
  onRoad(x: number, z: number, pad = 0) { const l = this.roads.at(x, z); if (l) for (const p of l) { const dx = p.bx - p.ax, dz = p.bz - p.az, L = dx * dx + dz * dz || 1e-6; const t = clamp(((x - p.ax) * dx + (z - p.az) * dz) / L, 0, 1); const m = p.e.w / 2 + pad; if ((p.ax + dx * t - x) ** 2 + (p.az + dz * t - z) ** 2 < m * m) return true; } return false; }
  point(e: Edge, s: number) { const a = e.at; let k = 0, h = a.length - 2; while (k < h) { const m = (k + h + 1) >> 1; if (a[m] <= s) k = m; else h = m - 1; } const L = a[k + 1] - a[k] || 1e-6, t = clamp((s - a[k]) / L, 0, 1), p = e.pts; const ax = p[k * 2], az = p[k * 2 + 1], bx = p[k * 2 + 2], bz = p[k * 2 + 3]; return { x: lerp(ax, bx, t), z: lerp(az, bz, t), y: lerp(e.ys[k], e.ys[k + 1], t), dx: (bx - ax) / L, dz: (bz - az) / L }; }

  inside(b: Building, x: number, z: number) { let c = false; const p = b.p; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }
  /** Is there a building within r? Walls, hedges and trees don't count, or a place built for the second time would be kept clear by what stood there the first time. */
  built(x: number, z: number, r: number) { return !!this.push(x, z, r, this.land(x, z) + 1.2); }
  /** Pushes a circle out of walls and posts. With `smash`, field walls and hedges give way instead. Gives back the push, or null when nothing was touched. */
  push(x: number, z: number, r: number, y = -1e9, smash = false) {
    let ox = 0, oz = 0, hit = false; const l = this.bricks.at(x, z);
    if (l) for (const b of l) {
      if (Math.hypot(b.cx - x, b.cz - z) > b.r + r + 1) continue;
      if (y > this.top(b)) continue;
      const p = b.p, px = x + ox, pz = z + oz, inn = this.inside(b, px, pz); let bd = 1e9, bx = 0, bz = 0;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], t = clamp(((px - p[j]) * dx + (pz - p[j + 1]) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1); const qx = p[j] + dx * t, qz = p[j + 1] + dz * t, d = Math.hypot(px - qx, pz - qz); if (d < bd) { bd = d; bx = qx; bz = qz; } }
      if (inn) { const n = bd || 1e-6; ox += ((bx - px) / n) * (bd + r); oz += ((bz - pz) / n) * (bd + r); hit = true; }
      else if (bd < r) { const n = bd || 1e-6; ox += ((px - bx) / n) * (r - bd); oz += ((pz - bz) / n) * (r - bd); hit = true; }
    }
    const q = this.posts.at(x, z);
    if (q && y - this.land(x, z) < 1.05) for (const o of q) { if (o.gone) continue; const dx = x + ox - o.x, dz = z + oz - o.z, d = Math.hypot(dx, dz); if (d < r + o.r) { if (smash && o.soft) { o.gone = true; this.smashed.push({ x: o.x, z: o.z, soft: o.soft }); continue; } const n = d || 1e-6; ox += (dx / n) * (r + o.r - d); oz += (dz / n) * (r + o.r - d); hit = true; } }
    return hit ? { x: ox, z: oz } : null;
  }
  tops = new Map<number, number>(); /** painted places to park, as x, z, yaw */ bays = new Map<string, [number, number, number]>();
  top(b: Building) { return this.tops.get(b.i) ?? this.land(b.cx, b.cz) + 9; }
  town(x: number, z: number) { let best: Town = null, d = 1e9; for (const t of this.towns) { const q = Math.hypot(x - t.x, z - t.z) - t.r; if (q < d) { d = q; best = t; } } return { t: best, d }; }

  /** Shortest way by road, as points to follow. */
  route(x0: number, z0: number, x1: number, z1: number): number[] | null {
    const A = this.nearest(x0, z0, 500), B = this.nearest(x1, z1, 500); if (!A || !B) return null;
    if (A.e === B.e) return this.cut(A.e, A.s, B.s).concat([x1, z1]);
    const n = this.nodes.length, D = new Float64Array(n).fill(1e12), from: { e: Edge; n: number }[] = new Array(n), done = new Uint8Array(n);
    const heap: [number, number][] = []; const up = (d: number, v: number) => { heap.push([d, v]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const down = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
    const w = (e: Edge) => e.len * (e.cls <= 2 ? 1 : e.cls <= 4 ? 1.15 : 1.4); const h = (i: number) => Math.hypot(this.nodes[i][0] - B.x, this.nodes[i][1] - B.z);
    const k0 = w(A.e) / A.e.len; D[A.e.a] = A.s * k0; D[A.e.b] = (A.e.len - A.s) * k0; up(D[A.e.a] + h(A.e.a), A.e.a); up(D[A.e.b] + h(A.e.b), A.e.b);
    while (heap.length) { const [, v] = down(); if (done[v]) continue; done[v] = 1; if (done[B.e.a] && done[B.e.b]) break; for (const o of this.out[v]) { const d = D[v] + w(o.e); if (d < D[o.to] - 1e-6) { D[o.to] = d; from[o.to] = { e: o.e, n: v }; up(d + h(o.to), o.to); } } }
    const kb = w(B.e) / B.e.len, da = D[B.e.a] + B.s * kb, db = D[B.e.b] + (B.e.len - B.s) * kb; let v = da < db ? B.e.a : B.e.b; if (Math.min(da, db) > 1e11) return null;
    const parts: number[][] = [this.cut(B.e, v === B.e.a ? 0 : B.e.len, B.s)]; let g = 0;
    while (from[v] && g++ < 5000) { const f = from[v]; const fwd = f.e.a === f.n; parts.push(fwd ? this.cut(f.e, 0, f.e.len) : this.cut(f.e, f.e.len, 0)); v = f.n; if ((v === A.e.a || v === A.e.b) && !from[v]) break; }
    parts.push(this.cut(A.e, A.s, v === A.e.a ? 0 : A.e.len)); parts.reverse(); return ([] as number[]).concat(...parts, [x1, z1]);
  }
  cut(e: Edge, s0: number, s1: number) { const o: number[] = []; const p = this.point(e, s0); o.push(p.x, p.z); if (s0 < s1) { for (let i = 0; i < e.at.length; i++) if (e.at[i] > s0 && e.at[i] < s1) o.push(e.pts[i * 2], e.pts[i * 2 + 1]); } else for (let i = e.at.length - 1; i >= 0; i--) if (e.at[i] < s0 && e.at[i] > s1) o.push(e.pts[i * 2], e.pts[i * 2 + 1]); const q = this.point(e, s1); o.push(q.x, q.z); return o; }
}
/** Some servers unpack .bin files on the way, so only unpack what is still packed. */
const open = (b: Uint8Array) => (b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b);
export async function loadWorld(progress: (f: number) => void) {
  const got = [0, 0, 0]; const get = async (u: string, i: number) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); const b = new Uint8Array(await r.arrayBuffer()); got[i] = 1; progress((got[0] + got[1] + got[2]) / 3); return b; };
  const [h, w, g] = await Promise.all([get(heightUrl, 0), get(worldUrl, 1), get(groundsUrl, 2)]); return new World(h, w, g);
}
