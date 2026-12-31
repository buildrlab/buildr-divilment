import { onTrack } from './track';
import { inField } from './field';
import { inLinks } from './links';
import { NOTED } from './noted';
import { settle } from './charlestown';
import heightUrl from './map/height.bin?url';
import worldUrl from './map/world.bin?url';
import groundsUrl from './map/grounds.bin?url';
import { Grounds } from './grounds';
import { airportHomes } from './airport';
import { gunzipSync, strFromU8 } from 'fflate';
import { clamp, lerp, noise, smooth } from './util';
import { inBend, type Corner } from './corners';

/** One stretch of road from one junction to the next. Its middle line is cut up fine, and its heights read, the first time anybody comes near it. */
export class Edge {
  constructor(private land: World, public i: number, public a: number, public b: number, public w: number, public cls: number, public name: string, public ref: string, public oneway: number, public bridge: boolean, public raw: number[], public town: number, /** width of its footpaths */ public walk: number, /** what the sign says, in km/h, or 0 */ public limit: number, public lanes: number, public round: boolean, public lit: boolean, public rough: boolean, /** no overtaking: an unbroken line down the middle */ public solid: boolean) { let l = 0; for (let k = 2; k < raw.length; k += 2) l += Math.hypot(raw[k] - raw[k - 2], raw[k + 1] - raw[k - 1]); this.len = Math.max(l, 0.01); }
  len: number; private cut: { pts: number[]; at: number[]; ys: number[]; up: number[]; up0: number[] } = null;
  private fine() { return (this.cut ??= this.land.level(this)); }
  get pts() { return this.fine().pts; } get at() { return this.fine().at; } get ys() { return this.fine().ys; } /** how much higher each point has to lie so that no ground comes through */ get up() { const c = this.fine(); if (!this.met) { this.met = true; if (this.cls !== 9) for (const [n, i] of [[this.a, 0], [this.b, c.up.length - 1]]) for (const o of this.land.out[n]) if (o.e.cls !== 9 && o.e !== this) { const u = o.e.fine().up0; c.up[i] = Math.max(c.up[i], u[o.e.a === n ? 0 : 1]); } } return c.up; }
  private met = false;
  /** One side of a dual carriageway. */
  get dual() { return this.cls <= 1 && !!this.oneway && !this.walk && !this.round && this.w >= 7.4 && (this.len > 60 || /Dual/.test(this.name)); }
  /** A narrow country road, where grass may grow down the middle. */
  get green() { return this.town < 0 && this.w < 5 && this.cls >= 4 && this.cls < 9 && !this.round && !this.bridge; }
}
export type Building = { i: number; kind: number; h: number; floors: number; name: string; p: number[]; cx: number; cz: number; r: number; area: number };
export type Town = { name: string; x: number; z: number; r: number };
/** Something that stands at the side of a road, or is painted on it, just where the map says. */
export type Mark = { kind: number; e: number; x: number; z: number };
export const CROSSING = 0, LIGHTS = 1, STOP = 2, YIELD = 3, BUS = 4, LAMP = 5;
type Ramp = { x: number; z: number; dx: number; dz: number; len: number; w: number; h: number };

const CELL = 20, /** the country is got ready in squares this big */ REG = 320;
/** One small river. */
export type Brook = { p: number[]; l: number[]; h: number[] };
/** How far its banks reach on each side, from the water up to the field. */
const BANK = 2.2;
class Hash<T> {
  m = new Map<number, T[]>();
  constructor(/** gets the country round a place ready before anything is looked up there */ private wake?: (x: number, z: number) => void) {}
  key(i: number, j: number) { return (i + 4096) * 16384 + (j + 8192); }
  add(x0: number, z0: number, x1: number, z1: number, v: T) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const k = this.key(i, j); const l = this.m.get(k); if (l) l.push(v); else this.m.set(k, [v]);
    }
  }
  at(x: number, z: number) { this.wake?.(x, z); return this.m.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))); }
}

/** One straight piece of road between two points of an edge. */
export type Piece = { e: Edge; k: number; ax: number; az: number; bx: number; bz: number };

/** The nearest spot of a post, or of a wall that runs from one end to another. */
const near = (o: { x: number; z: number; bar?: number[] }, x: number, z: number): [number, number] => { const b = o.bar; if (!b) return [o.x, o.z]; const dx = b[2] - b[0], dz = b[3] - b[1], t = clamp(((x - b[0]) * dx + (z - b[1]) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1); return [b[0] + dx * t, b[1] + dz * t]; };
/** The map: heights, roads and buildings, and quick answers about what is where. */
export class World {
  /** how wet the roads are, from 0 to 1 */ static wet = 0;
  x0 = 0; z0 = 0; c = 10; nx = 0; nz = 0; H: Int16Array;
  nodes: [number, number][]; nodeY: number[]; out: { e: Edge; to: number }[][] = [];
  edges: Edge[] = []; buildings: Building[] = []; towns: Town[] = [];
  /** the bends of the kerbs, by junction */ bends = new Map<number, Corner[]>();
  roads = new Hash<Piece>((x, z) => this.wake(x, z)); bricks = new Hash<Building>((x, z) => this.wake(x, z)); decks = new Hash<Piece>((x, z) => this.wake(x, z)); /** drives and yards laid round houses: nothing grows there */ laid = new Hash<{ ax: number; az: number; bx: number; bz: number; r: number }>(); ramps: Ramp[] = [];
  /** Extra solid circles: trees, statues, parked things. */
  /** platforms that people can walk up on, each with steps on one side */ stages: { x: number; z: number; r: number; y: number; yaw: number; steps: number; wide: number }[] = [];
  /** land with a farm on it, where nothing grows by itself */ keep: { x0: number; z0: number; x1: number; z1: number } = null; /** open ground for a job, as x, z, reach */ greens: [number, number, number][] = [[20910.8, -33694.6, 52], [21193, -34178, 22], [21202, -34203, 17], ...NOTED.filter((q) => q.clear).map((q) => [q.x, q.z, q.clear] as [number, number, number])];
  /** Ground where nothing may grow: the farm, the open ground of a job, and the way on to a ramp and down off it. */
  /** On the golf links, within a short walk of a fairway: no field walls, trees or beasts there. */
  private golf(x: number, z: number) { if (!inLinks(x, z)) return false; for (const r of [0, 24, 48]) for (let a = 0; a < (r ? 8 : 1); a++) if (this.cover(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r) === 9) return true; return false; }
  kept(x: number, z: number, bare = false) { if (this.golf(x, z)) return true; if (onTrack(x, z) || inField(x, z)) return true; if (!bare && this.grounds.covers(x, z)) return true; const k = this.keep; if (k && x > k.x0 && x < k.x1 && z > k.z0 && z < k.z1) return true; if (this.greens.some((g) => Math.hypot(g[0] - x, g[1] - z) < g[2])) return true; return this.ramps.some((r) => { const X = x - r.x, Z = z - r.z, u = X * r.dx + Z * r.dz; return u > -14 && u < 52 && Math.abs(Z * r.dx - X * r.dz) < 8; }); }
  posts = new Hash<{ x: number; z: number; r: number; gone?: boolean; soft?: number; tree?: boolean; /** a wall from end to end, not a round post */ bar?: number[]; /** how high it stands, when that is higher than a field wall */ h?: number }>(); /** how much of its run a vehicle has lost to hedges and fences it broke through */ spent = 0; smashed: { x: number; z: number; soft: number }[] = [];

  /** car parks, pitches, graveyards and walls */ grounds: Grounds;
  constructor(hb: Uint8Array, wb: Uint8Array, gb: Uint8Array) {
    const land = JSON.parse(strFromU8(open(gb))); this.grounds = new Grounds(land, 200);
    const all = open(wb), n0 = new DataView(all.buffer, all.byteOffset).getUint32(0, true), W = JSON.parse(strFromU8(all.subarray(4, 4 + n0))); let o = 4 + n0; const T: Record<string, Int32Array | Int16Array | Uint16Array | Uint8Array | Int8Array> = {};
    for (const [k, [t, n]] of Object.entries(W.index) as [string, [string, number]][]) { const z = Number(t[1]), v = t === 'i4' ? new Int32Array(n) : t === 'i2' ? new Int16Array(n) : t === 'u2' ? new Uint16Array(n) : t === 'i1' ? new Int8Array(n) : new Uint8Array(n); for (let q = 0; q < z; q++) for (let i = 0; i < n; i++) v[i] |= all[o + q * n + i] << (8 * q); T[k] = v; o += z * n; }
    this.x0 = W.x0; this.z0 = W.z0; this.c = W.c; this.nx = W.nx; this.nz = W.nz; this.air = W.air; this.H = heights(hb, W.nx, W.nz); this.cv = T.cv as Uint8Array; this.cs = W.cv; this.cnx = W.cnx; this.cnz = W.cnz; /* Blackrock is a bare reef, not a field */ for (let x = -160; x <= 160; x += 10) for (let z = -120; z <= 120; z += 10) this.cv[Math.floor((-38254 + z - this.z0) / this.cs) * this.cnx + Math.floor((11573 + x - this.x0) / this.cs)] = 6;
    { const n = T.ti.length; for (let k = 0; k < n; k++) { const v = new Int16Array(441); let q = 0; for (let i = 0; i < 441; i++) v[i] = q += T.tv[k * 441 + i]; this.pools.set(T.ti[k] * 4096 + T.tj[k], v); } }
    this.towns = W.towns.map((t: any) => ({ name: t[0], x: t[1], z: t[2], r: t[3] })); this.rx = Math.ceil((W.nx * W.c) / REG) + 1; this.rz = Math.ceil((W.nz * W.c) / REG) + 1; this.up = new Uint8Array(this.rx * this.rz);
    const near = (l: (number[] | undefined)[], x0: number, z0: number, x1: number, z1: number, i: number) => { for (let a = this.reg(x0 - this.x0, this.rx); a <= this.reg(x1 - this.x0, this.rx); a++) for (let c = this.reg(z0 - this.z0, this.rz); c <= this.reg(z1 - this.z0, this.rz); c++) { const q = (l[c * this.rx + a] ??= []); if (q[q.length - 1] !== i) q.push(i); } };
    /** Lists of points, each written as where it starts and the steps along it, in tenths of a metre. */
    const lists = (k: string, each: (i: number, p: number[]) => void) => { const S = T[k + 's'], X = T[k + 'x'], Z = T[k + 'z'], N = T[k + '#'], m = N.length; let x = 0, z = 0, d = 0; for (let i = 0; i < m; i++) { x += S[i]; z += S[m + i]; const p = [x / 10, z / 10]; let a = x, c = z; for (let q = 1; q < N[i]; q++) { a += X[d]; c += Z[d++]; p.push(a / 10, c / 10); } each(i, p); } };
    this.nodes = Array.from(T.nx, (x, i) => [x / 10, T.nz[i] / 10] as [number, number]); this.nodeY = Array.from(T.ny, (y) => y / 20); this.out = this.nodes.map(() => []);
    // some roads that meet were written a hair's breadth apart: they share one junction
    const same = this.nodes.map((_, i) => i); { const cell = new Map<string, number[]>(); this.nodes.forEach(([x, z], i) => { const a = Math.floor(x), c = Math.floor(z); let to = -1; for (let u = -1; u < 2 && to < 0; u++) for (let v = -1; v < 2 && to < 0; v++) for (const m of cell.get(a + u + ',' + (c + v)) || []) if (Math.hypot(this.nodes[m][0] - x, this.nodes[m][1] - z) < 0.35 && Math.abs(this.nodeY[m] - this.nodeY[i]) < 0.6) { to = m; break; } if (to >= 0) { same[i] = to; return; } const k = a + ',' + c, l = cell.get(k); if (l) l.push(i); else cell.set(k, [i]); }); }
    const join = (e: Edge) => { this.edges.push(e); this.out[e.a].push({ e, to: e.b }); if (e.a !== e.b) this.out[e.b].push({ e, to: e.a }); for (let k = 0; k + 3 < e.raw.length; k += 2) { const ax = e.raw[k], az = e.raw[k + 1], bx = e.raw[k + 2], bz = e.raw[k + 3], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 200) || 1, m = e.w / 2 + 6; for (let q = 0; q < n; q++) { const x = lerp(ax, bx, q / n), z = lerp(az, bz, q / n), X = lerp(ax, bx, (q + 1) / n), Z = lerp(az, bz, (q + 1) / n); near(this.roadIn, Math.min(x, X) - m, Math.min(z, Z) - m, Math.max(x, X) + m, Math.max(z, Z) + m, e.i); } } };
    lists('e', (i, p) => { const f = T.ef[i]; join(new Edge(this, i, same[T.ea[i]], same[T.eb[i]], T.ew[i] / 10, T.ec[i], W.names[T.en[i]] || W.names[T.er[i]], W.names[T.er[i]], f & 1, !!(f & 2), p, T.et[i], f & 16 ? 1.7 : 0, T.el[i], T.eq[i], !!(f & 4), !!(f & 32), !!(f & 128), !!(f & 64))); });
    for (const [ax, az, bx, bz, w, name] of W.runways) { const n = this.nodes.length, A = W.air, p = [ax + A[0], az + A[1], bx + A[0], bz + A[1]]; this.nodes.push([p[0], p[1]], [p[2], p[3]]); this.nodeY.push(this.land(p[0], p[1]), this.land(p[2], p[3])); this.out.push([], []); join(new Edge(this, this.edges.length, n, n + 1, w, 9, name, '', 0, false, p, 0, 0, 0, 0, false, false, false, false)); }
    lists('b', (i, p) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1]); } near(this.homeIn, x0 - 3, z0 - 3, x1 + 3, z1 + 3, i); this.plans.push(p); }); this.facts = { k: T.bk, h: T.bh, f: T.bf, n: T.bn, names: W.names };
    for (let i = 0; i < T.mk.length; i++) { const m = { kind: T.mk[i], e: T.me[i], x: T.mx[i] / 10, z: T.mz[i] / 10 }, l = this.marks.get(m.e); if (l) l.push(m); else this.marks.set(m.e, [m]); }
    lists('w', (i, p) => { const l = { high: !!T.wk[i], p }; for (let k = 0; k + 3 < p.length; k += 2) { const key = Math.floor(p[k] / 200) + ',' + Math.floor(p[k + 1] / 200), q = this.wires.get(key); if (q) q.push([l, k]); else this.wires.set(key, [[l, k]]); } });
    this.bw = Math.ceil((W.nx * W.c) / 20) + 1; this.bits = new Uint8Array(((this.bw * (Math.ceil((W.nz * W.c) / 20) + 1)) >> 3) + 1); { let o = 0; lists('r', (i, p) => { const n = p.length / 2; this.brooked({ p, l: Array.from(T.rl.subarray(o, o + n) as Int16Array, (v) => v / 20), h: Array.from(T.rh.subarray(o, o + n) as Uint8Array, (v) => v / 20) }); o += n; }); }
    this.strand(); this.dry(); settle(this); airportHomes(this); this.grounds.clear = ((x, z) => Math.hypot(x, z) > 640 && !this.onRoad(x, z, 0.8) && !this.built(x, z, 1.2));
  }
  /** how far the airport's own measurements lie from the map's */ air: [number, number]; marks = new Map<number, Mark[]>(); /** the electric lines, by the square of 200 m that each pole stands in */ wires = new Map<string, [{ high: boolean; p: number[] }, number][]>();
  /** the outline of every building, whether or not it has been built yet */ plans: number[][] = []; private facts: any; private roadIn: number[][] = []; private homeIn: number[][] = []; private rx = 0; private rz = 0; private up: Uint8Array; private laidE = new Set<number>(); private reg(v: number, n: number) { return clamp(Math.floor(v / REG), 0, n - 1); }
  /** told of each building as it is got ready */ fresh: ((b: Building) => void)[] = [];
  /** Gets the roads and buildings round a place ready, the first time anybody asks about it. */
  wake(x: number, z: number) {
    const k = this.reg(z - this.z0, this.rz) * this.rx + this.reg(x - this.x0, this.rx); if (this.up[k]) return; this.up[k] = 1;
    for (const i of this.homeIn[k] || []) if (!this.buildings[i]) {
      const p = this.plans[i], F = this.facts; let a = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let k = 0; k < p.length; k += 2) { const l = (k + 2) % p.length; a += p[k] * p[l + 1] - p[l] * p[k + 1]; x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1]); }
      const b = { i, kind: F.k[i], h: F.h[i] / 4, floors: F.f[i], name: F.names[F.n[i]], p, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2, area: Math.abs(a) / 2 };
      /* the abbey in Sligo has no roof: src/abbey.ts builds its walls, and people can walk in */ if (b.name === 'Sligo Abbey' && b.area > 600) { b.kind = 9; this.buildings[i] = b; continue; } /* and src/castles.ts builds a few more */ const nt = NOTED.find((q) => Math.hypot(q.x - b.cx, q.z - b.cz) < 14 && b.area > 40 && (b.area > 1000 || q.clear !== 40)); if (nt) { b.kind = 9; if (nt.open) { this.buildings[i] = b; continue; } } this.buildings[i] = b; this.bricks.add(x0 - 3, z0 - 3, x1 + 3, z1 + 3, b); for (const f of this.fresh) f(b);
    }
    for (const i of this.roadIn[k] || []) if (!this.laidE.has(i)) {
      this.laidE.add(i); const e = this.edges[i], p = e.pts, m = e.w / 2 + 3, M = e.w / 2 + 2, ys = e.ys;
      for (let k = 0; k + 3 < p.length; k += 2) {
        const q = { e, k: k >> 1, ax: p[k], az: p[k + 1], bx: p[k + 2], bz: p[k + 3] }, x0 = Math.min(q.ax, q.bx), z0 = Math.min(q.az, q.bz), x1 = Math.max(q.ax, q.bx), z1 = Math.max(q.az, q.bz); this.roads.add(x0 - m, z0 - m, x1 + m, z1 + m, q);
        if (Math.min(ys[k >> 1], ys[(k >> 1) + 1]) > Math.min(this.land(q.ax, q.az), this.land(q.bx, q.bz)) + 0.4) this.decks.add(x0 - M, z0 - M, x1 + M, z1 + M, q);
      }
    }
  }
  /** Gets everything within reach ready, and gives back the buildings there. */
  around(x: number, z: number, r: number) { for (let a = x - r; a < x + r + REG; a += REG) for (let c = z - r; c < z + r + REG; c += REG) this.wake(Math.min(a, x + r), Math.min(c, z + r)); const s = new Set<number>(); for (let a = this.reg(x - r - this.x0, this.rx); a <= this.reg(x + r - this.x0, this.rx); a++) for (let c = this.reg(z - r - this.z0, this.rz); c <= this.reg(z + r - this.z0, this.rz); c++) for (const i of this.homeIn[c * this.rx + a] || []) s.add(i); return [...s].sort((a, b) => a - b).map((i) => this.buildings[i]).filter((b) => b && Math.hypot(b.cx - x, b.cz - z) < r); }
  /** Cuts a road into pieces of 8 m at the most and gives each point its height. Bridges run level from bank to bank; everything else lies on the ground. */
  level(e: Edge) {
    const r = e.raw, p: number[] = [r[0], r[1]]; for (let k = 2; k < r.length; k += 2) { const ax = r[k - 2], az = r[k - 1], bx = r[k], bz = r[k + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8)); for (let i = 1; i <= n; i++) p.push(lerp(ax, bx, i / n), lerp(az, bz, i / n)); }
    const at = [0]; let L = 0; for (let k = 2; k < p.length; k += 2) at.push((L += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]))); L = Math.max(L, 0.01); const n = p.length / 2, y0 = this.nodeY[e.a], y1 = this.nodeY[e.b], ys: number[] = new Array(n);
    for (let i = 0; i < n; i++) { const s = at[i], y = this.land(p[i * 2], p[i * 2 + 1]); ys[i] = e.bridge ? lerp(y0, y1, s / L) + Math.sin((s / L) * Math.PI) * Math.min(0.5, L / 90) : /* the way up to a bridge stands clear of the bank */ Math.max(y, y0 - 0.4 - s * 0.06 - Math.max(0, s - 25), y1 - 0.4 - (L - s) * 0.06 - Math.max(0, L - s - 25)); }
    if (e.cls !== 9) { ys[0] = y0; ys[n - 1] = y1; }
    const up: number[] = new Array(n).fill(0), H = e.w / 2, Y = (i: number, x: number, z: number) => { const l = this.land(x, z); return ys[i] > this.land(p[i * 2], p[i * 2 + 1]) + 0.3 ? ys[i] : Math.max(l, lerp(ys[i], l, 0.6)); };
    if (e.cls !== 9) for (let i = 0; i + 1 < n; i++) { const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2], bz = p[i * 2 + 3], l = Math.hypot(bx - ax, bz - az) || 1, nx = ((bz - az) / l) * H, nz = (-(bx - ax) / l) * H, c = [Y(i, ax - nx, az - nz), Y(i, ax + nx, az + nz), Y(i + 1, bx - nx, bz - nz), Y(i + 1, bx + nx, bz + nz)]; let m = 0;
      for (const t of [0, 0.25, 0.5, 0.75, 1]) for (const q of [-1, -0.5, 0, 0.5, 1]) { const u = q / 2 + 0.5; m = Math.max(m, this.land(lerp(ax, bx, t) + nx * q, lerp(az, bz, t) + nz * q) - lerp(lerp(c[0], c[1], u), lerp(c[2], c[3], u), t)); } if (m > 0.04) { m = Math.min(m, 2); up[i] = Math.max(up[i], m); up[i + 1] = Math.max(up[i + 1], m); } }
    return { pts: p, at, ys, up, up0: [up[0], up[n - 1]] };
  }

  private cv: Uint8Array; private cs = 20; private cnx = 0; private cnz = 0; /** the level of rivers and lakes, by squares of 200 m that hold any */ pools = new Map<number, Int16Array>();
  /** What grows at a place: 0 fields, 1 bog and heath, 2 planted forest, 3 woods, 4 scrub, 5 sand, 6 bare rock, 7 rough grass, 8 gardens, 9 mown grass. */
  cover(x: number, z: number) { return this.cv[clamp(Math.floor((z - this.z0) / this.cs), 0, this.cnz - 1) * this.cnx + clamp(Math.floor((x - this.x0) / this.cs), 0, this.cnx - 1)]; }
  /** The level of the water at a place, if there were any there: that of the river or lake close by, or of the sea. */
  tide(x: number, z: number) { if (this.damp(x, z)) { const b = this.brook(x, z); if (b && b.d < b.h + BANK) return b.l; } return this.pool(x, z); }
  /** The same, leaving out the small rivers. */
  pool(x: number, z: number) { const u = (x - this.x0) / this.c, v = (z - this.z0) / this.c, i = Math.floor(u / 20), j = Math.floor(v / 20), q = this.pools.get(i * 4096 + j); if (!q) return 0; const y = q[Math.round(v - j * 20) * 21 + Math.round(u - i * 20)]; return y < -1900 ? 0 : y * 0.05; }
  /** The satellite's heights put a few roads by the shore below the tide. The ground under them is raised, as whoever built them did. */
  private strand() { /* sand runs down into the open sea at an easy slope: the measured heights end in a step a metre tall */
    const { H, nx, nz, c } = this, a1 = Math.min(nx - 1, Math.floor((16800 - this.x0) / c)), b1 = Math.min(nz - 1, Math.floor((-31500 - this.z0) / c)), W = a1 + 1, sea = (a: number, b: number) => H[b * nx + a] < 0 && this.pool(this.x0 + a * c, this.z0 + b * c) === 0, D = new Int8Array(W * (b1 + 1)); let out: number[] = [], back: number[] = [];
    for (let b = 1; b < b1; b++) for (let a = 1; a < a1; a++) if (sea(a, b) && (!sea(a - 1, b) || !sea(a + 1, b) || !sea(a, b - 1) || !sea(a, b + 1))) { out.push(a, b); back.push(a, b); D[b * W + a] = -1; }
    for (let d = 1; d <= 4; d++) { for (const land of [true, false]) { const next: number[] = [], from = land ? out : back; for (let i = 0; i < from.length; i += 2) for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = from[i] + p, b = from[i + 1] + q, o = b * W + a; if (a < 1 || b < 1 || a >= a1 || b >= b1 || D[o]) continue; const h = H[b * nx + a]; if (land ? h < 0 : !sea(a, b)) continue; D[o] = land ? d : -d - 1; next.push(a, b); } if (land) out = next; else back = next; } }
    for (let b = 1; b < b1; b++) for (let a = 1; a < a1; a++) { const d = D[b * W + a]; if (!d || !this.sandy(this.x0 + a * c, this.z0 + b * c)) continue; const o = b * nx + a; if (d > 0) H[o] = Math.min(H[o], [0, 5, 14, 25, 38][d]); else H[o] = Math.max(H[o], [0, -6, -13, -22, -34, -48][-d]); }
  }
  private dry() {
    const { H, nx, c } = this; for (const e of this.edges) { if (e.bridge || e.cls === 9) continue; const p = e.raw, R = e.w / 2 + 7; for (let i = 0; i + 3 < p.length; i += 2) { const n = Math.max(1, Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 8)); for (let k = 0; k <= n; k++) { const x = lerp(p[i], p[i + 2], k / n), z = lerp(p[i + 1], p[i + 3], k / n); const t = this.tide(x, z); if (this.land(x, z) > t + 0.7) continue;
      for (let b = Math.ceil((z - R - this.z0) / c); b <= Math.floor((z + R - this.z0) / c); b++) for (let a = Math.ceil((x - R - this.x0) / c); a <= Math.floor((x + R - this.x0) / c); a++) { const o = b * nx + a, y = Math.round((t + 0.9) * 20); if (H[o] < y) H[o] = y; } } } }
  }
  /** Is there sand here, or a few steps away? */
  sandy(x: number, z: number) { return [[0, 0], [28, 0], [-28, 0], [0, 28], [0, -28]].some(([a, b]) => this.cover(x + a, z + b) === 5); }
  /** How near the sea is, for the sound of it: 1 at the edge of the tide, nothing three hundred metres away. */
  shore(x: number, z: number) { const wet = (X: number, Z: number) => this.land(X, Z) < -0.4 && this.tide(X, Z) === 0; if (wet(x, z)) return 1; for (const r of [25, 60, 110, 180, 260]) for (let a = 0; a < 12; a++) if (wet(x + Math.cos(a * 0.5236) * r, z + Math.sin(a * 0.5236) * r)) return 1 - r / 300; return 0; }
  /** How far the ground stands above the water. Below nought it is under water. */
  above(x: number, z: number) { return this.land(x, z) - this.tide(x, z); }
  cell(i: number, j: number) { return this.H[clamp(j, 0, this.nz - 1) * this.nx + clamp(i, 0, this.nx - 1)] * 0.05; }
  /** Small rivers: points along each, how high the water stands there and half its width. */
  brooks: Brook[] = []; brookIn = new Map<string, [Brook, number][]>(); private runs = new Hash<[Brook, number]>(); private bits: Uint8Array; private bw = 0;
  private brooked(b: Brook) { const { p, h } = b; this.brooks.push(b); for (let k = 0; k + 1 < h.length; k++) { if (h[k] < 0.5 && h[k + 1] < 0.5) continue; const ax = p[k * 2], az = p[k * 2 + 1], bx = p[k * 2 + 2], bz = p[k * 2 + 3], R = Math.max(h[k], h[k + 1]) + BANK + 8, x0 = Math.min(ax, bx) - R, x1 = Math.max(ax, bx) + R, z0 = Math.min(az, bz) - R, z1 = Math.max(az, bz) + R; this.runs.add(x0, z0, x1, z1, [b, k]);
      for (let j = Math.floor((z0 - this.z0) / 20); j <= Math.floor((z1 - this.z0) / 20); j++) for (let i = Math.floor((x0 - this.x0) / 20); i <= Math.floor((x1 - this.x0) / 20); i++) { const o = j * this.bw + i; this.bits[o >> 3] |= 1 << (o & 7); }
      const key = Math.floor((ax + bx) / 400) + ',' + Math.floor((az + bz) / 400), q = this.brookIn.get(key); if (q) q.push([b, k]); else this.brookIn.set(key, [[b, k]]); } }
  /** A quick answer first: most of the country has no small river near. */
  damp(x: number, z: number) { if (!this.bits) return false; const o = Math.floor((z - this.z0) / 20) * this.bw + Math.floor((x - this.x0) / 20); return (this.bits[o >> 3] & (1 << (o & 7))) !== 0; }
  /** The nearest small river: how far off its middle is, the level of its water and half its width. */
  brook(x: number, z: number): { d: number; l: number; h: number } | null {
    let m = 1e9, l = 0, h = 0; for (const [b, k] of this.runs.at(x, z) || []) { const p = b.p, ax = p[k * 2], az = p[k * 2 + 1], dx = p[k * 2 + 2] - ax, dz = p[k * 2 + 3] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), d = Math.hypot(ax + dx * t - x, az + dz * t - z), w = lerp(b.h[k], b.h[k + 1], t); if (d - w < m && w > 0.5) { m = d - w; l = lerp(b.l[k], b.l[k + 1], t); h = w; } } return m < 1e8 ? { d: m + h, l, h } : null;
  }
  /** Is this in the channel of a small river, or on its bank? */
  sunk(x: number, z: number) { if (!this.damp(x, z)) return false; const b = this.brook(x, z); return !!b && b.d < b.h + BANK; }
  /** Ground height, on exactly the same triangles that are drawn, with the channels of small rivers cut into it. */
  land(x: number, z: number) {
    const g = this.ground(x, z); if (!this.damp(x, z)) return g; const b = this.brook(x, z); if (!b || b.d >= b.h + BANK) return g;
    const u = b.d / b.h, y = u < 1 ? b.l - (b.h > 5.2 ? 1.7 : 0.45) * (1 - u * u) : b.l + (g - b.l) * (1 - (1 - (b.d - b.h) / BANK) ** 2); return Math.min(g, lerp(g, y, smooth(0.5, 1, b.h)));
  }
  /** The ground before any small river cut into it. */
  ground(x: number, z: number) {
    const fx = clamp((x - this.x0) / this.c, 0, this.nx - 1.001), fz = clamp((z - this.z0) / this.c, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * this.nx + i, H = this.H;
    const a = H[o], b = H[o + 1], c = H[o + this.nx], d = H[o + this.nx + 1];
    return (u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)) * 0.05;
  }
  /** The height of the tar at a place on a piece of road, as it is drawn, before it is lifted clear of the ground. */
  private skin(q: Piece, t: number, x: number, z: number) {
    const dx = q.bx - q.ax, dz = q.bz - q.az, l = Math.hypot(dx, dz) || 1, H = q.e.w / 2, nx = (dz / l) * H, nz = (-dx / l) * H, u = clamp(((x - q.ax - dx * t) * nx + (z - q.az - dz * t) * nz) / (H * H) / 2 + 0.5, 0, 1);
    const Y = (cx: number, cz: number, h: number, s: number) => { const g = this.land(cx + nx * s, cz + nz * s); return h > this.land(cx, cz) + 0.3 ? h : Math.max(g, lerp(h, g, 0.6)); }, a = q.e.ys[q.k], b = q.e.ys[q.k + 1];
    return lerp(lerp(Y(q.ax, q.az, a, -1), Y(q.ax, q.az, a, 1), u), lerp(Y(q.bx, q.bz, b, -1), Y(q.bx, q.bz, b, 1), u), t);
  }
  /** Height to stand or drive on: ground, bridge or ramp. `from` stops you hopping up on to a bridge from below. */
  floor(x: number, z: number, from = 1e9) {
    let y = this.land(x, z);
    const l = this.decks.at(x, z);
    if (l) for (const p of l) { const dx = p.bx - p.ax, dz = p.bz - p.az, L = dx * dx + dz * dz; const t = clamp(((x - p.ax) * dx + (z - p.az) * dz) / L, 0, 1); const qx = p.ax + dx * t - x, qz = p.az + dz * t - z; if (qx * qx + qz * qz < (p.e.w / 2 + 1.6) ** 2) { const h = lerp(p.e.ys[p.k], p.e.ys[p.k + 1], t); if (h < from + 1.5) y = Math.max(y, h); } }
    for (const r of this.ramps) { const ex = x - r.x, ez = z - r.z; if (Math.abs(ex) > 20 || Math.abs(ez) > 20) continue; const u = ex * r.dx + ez * r.dz, v = -ex * r.dz + ez * r.dx; if (u > 0 && u < r.len && Math.abs(v) < r.w / 2) { const q = y + r.h * (u / r.len) ** 1.35; if (q < from + 1.1) y = q; } }
    for (const s of this.stages) { const ex = x - s.x, ez = z - s.z; if (Math.abs(ex) > 6 || Math.abs(ez) > 6) continue; const f = ex * Math.sin(s.yaw) + ez * Math.cos(s.yaw), a = ex * Math.cos(s.yaw) - ez * Math.sin(s.yaw), in_ = s.r * Math.cos(Math.PI / 8); let h = -1e9; if (Math.max(Math.abs(f), Math.abs(a), (Math.abs(f) + Math.abs(a)) * Math.SQRT1_2) < in_) h = s.y; else if (Math.abs(a) < s.wide && f > 0 && f < in_ + s.steps) h = lerp(s.y, y, (f - in_) / s.steps); if (h > y && h < from + 1.1) y = h; }
    // roads lie a little above the ground, and footpaths stand a kerb's height above the road
    const near = this.roads.at(x, z); if (near) { let m = 9, on = false; for (const p of near) { const dx = p.bx - p.ax, dz = p.bz - p.az, t = clamp(((x - p.ax) * dx + (z - p.az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), d = Math.hypot(p.ax + dx * t - x, p.az + dz * t - z) - p.e.w / 2; if (d < m) m = d; if (p.e.walk && d < p.e.walk) on = true; const U = p.e.up, u0 = U[p.k], u1 = U[p.k + 1]; if (d < 0.6 && (u0 > 0.04 || u1 > 0.04)) { const h = this.skin(p, t, x, z) + lerp(u0, u1, t); if (h < from + 1.5) y = Math.max(y, h); } } if (on && m > 0 && m < 2 && inBend(this, x, z)) m = 0; y += on && m > 0 ? 0.15 + 0.11 * smooth(0, 0.14, m) : 0.15 * (1 - smooth(0.1, 0.7, m)); }
    return y;
  }
  /** How much grass grows down the middle of the small country roads here, from 0 to 1: it comes and goes along the way. */
  tuft(x: number, z: number) { return smooth(0.42, 0.62, noise(x * 0.0042, z * 0.0042) * 0.75 + noise(x * 0.021, z * 0.021) * 0.25); }
  /** How far to the right of one side of a dual carriageway the middle of the whole road is, and whether the two sides share one barrier. */
  median(e: Edge, s: number) {
    const q = this.point(e, s), g = e.oneway > 0 ? 1 : -1, half = e.w / 2; let best = 99, o: Edge = null; for (const r of [6, 10, 14, 20]) { const l = this.roads.at(q.x - q.dz * g * r, q.z + q.dx * g * r); if (l) for (const p of l) { if (p.e === e || !p.e.dual) continue; const X = p.bx - p.ax, Z = p.bz - p.az, L = Math.hypot(X, Z) || 1; if (((X * q.dx + Z * q.dz) / L) * g * (p.e.oneway > 0 ? 1 : -1) > -0.8) continue; const t = ((q.x - p.ax) * X + (q.z - p.az) * Z) / L / L; if (t < -0.05 || t > 1.05) continue; const d = Math.abs((q.x - p.ax) * Z - (q.z - p.az) * X) / L; if (d < best) { best = d; o = p.e; } } }
    if (!o) return { o: half + 0.7, shared: false, mine: true }; const shared = best < half + o.w / 2 + 3; return { o: shared ? best / 2 : half + 0.7, shared, mine: !shared || e.i < o.i };
  }
  /** That grass thins out where the road ends or meets others. */
  thin(e: Edge, x: number, z: number) { let f = 1; for (const n of [e.a, e.b]) if (this.out[n].length !== 2) f = Math.min(f, smooth(2.5, 10, Math.hypot(this.nodes[n][0] - x, this.nodes[n][1] - z))); return f; }
  /** The same, for a place on such a road: 0 away from the middle strip and on every other road. */
  middle(x: number, z: number) { const l = this.roads.at(x, z); let g = 0; if (l) for (const q of l) { const e = q.e, dx = q.bx - q.ax, dz = q.bz - q.az, t = clamp(((x - q.ax) * dx + (z - q.az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), d = Math.hypot(q.ax + dx * t - x, q.az + dz * t - z); if (d > e.w / 2 + 0.3) continue; if (!e.green) return 0; const s = this.tuft(x, z) * this.thin(e, x, z); if (d < 0.34 * s) g = s; } return g; }
  paved(x: number, z: number) { if (this.grounds.covers(x, z)) return true; const l = this.laid.at(x, z); if (l) for (const p of l) { const dx = p.bx - p.ax, dz = p.bz - p.az, t = clamp(((x - p.ax) * dx + (z - p.az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1); if (Math.hypot(p.ax + dx * t - x, p.az + dz * t - z) < p.r) return true; } return false; }
  wet(x: number, z: number) { return this.floor(x, z) - this.tide(x, z) < -0.35; }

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
  /** openings left in walls where a job goes through, as x, z, reach: out of the car park at Knock to the runway */ ways: [number, number, number][] = [[-1165, 5628, 5]];
  /** Is there a building within r? Walls, hedges and trees don't count, or a place built for the second time would be kept clear by what stood there the first time. */
  built(x: number, z: number, r: number) { return !!this.shove(x, z, r, this.land(x, z) + 1.2); }
  /** Pushes a circle out of walls and posts. Walls never give way. A hedge or a wooden fence does, when `smash`, the weight of a vehicle times its speed squared, is enough. Gives back the push, or null when nothing was touched. */
  push(x: number, z: number, r: number, y = -1e9, smash = 0) { const a = this.shove(x, z, r, y, smash); if (y < -1e8) return a; const b = this.hem(x + (a ? a.x : 0), z + (a ? a.z : 0), r, y); return a && b ? { x: a.x + b.x, z: a.z + b.z } : a || b; }
  /** Is there something here that a horse can leap: a field wall, a hedge, a rail or a fence? */
  low(x: number, z: number, y: number) { const l = this.rails.at(x, z); if (l) for (const q of l) { if (q.h > 1.3 || y > q.y + q.h || y < q.y - 0.9) continue; const dx = q.bx - q.ax, dz = q.bz - q.az, t = clamp(((x - q.ax) * dx + (z - q.az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1); if (Math.hypot(x - q.ax - dx * t, z - q.az - dz * t) < 0.6) return true; } const p = this.posts.at(x, z); return !!p && p.some((o) => { if (!o.soft || o.gone) return false; const [cx, cz] = near(o, x, z); return Math.hypot(cx - x, cz - z) < o.r + 0.35; }); }
  /** The walls along bridges and raised streets, put in as they are drawn. */
  rails = new Hash<{ ax: number; az: number; bx: number; bz: number; y: number; h: number }>(); private railed = new Set<string>();
  rail(id: string, ax: number, az: number, bx: number, bz: number, y: number, h = 0.95) { if (this.railed.has(id)) return; this.railed.add(id); this.rails.add(Math.min(ax, bx) - 2, Math.min(az, bz) - 2, Math.max(ax, bx) + 2, Math.max(az, bz) + 2, { ax, az, bx, bz, y, h }); }
  /** Is there a wall here, taller than a person, that would hide whoever is behind it? */
  hides(x: number, z: number, y: number) { const l = this.rails.at(x, z); return !!l && l.some((q) => { if (q.h < 1.5 || y > q.y + q.h || y < q.y - 1) return false; const dx = q.bx - q.ax, dz = q.bz - q.az, t = clamp(((x - q.ax) * dx + (z - q.az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1); return Math.hypot(x - q.ax - dx * t, z - q.az - dz * t) < 0.75; }); }
  /** Keeps a circle on its own side of those walls. Whoever jumps higher than the wall goes over, and whoever is below the road goes under. */
  private hem(x: number, z: number, r: number, y: number) {
    let ox = 0, oz = 0, hit = false; const l = this.rails.at(x, z);
    if (l) for (const q of l) { if (y > q.y + q.h || y < q.y - 0.9) continue; const px = x + ox, pz = z + oz, dx = q.bx - q.ax, dz = q.bz - q.az, t = clamp(((px - q.ax) * dx + (pz - q.az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), ex = px - q.ax - dx * t, ez = pz - q.az - dz * t, d = Math.hypot(ex, ez) || 1e-6, m = r + (q.h > 1.5 ? 0.48 : 0.18) - d; if (m > 0) { ox += (ex / d) * m; oz += (ez / d) * m; hit = true; } }
    return hit ? { x: ox, z: oz } : null;
  }
  private shove(x: number, z: number, r: number, y: number, smash = 0) {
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
    const up = q ? y - this.land(x, z) : 9; if (q) for (const o of q) { if (o.gone || up >= (o.h || 1.05)) continue; const [cx, cz] = near(o, x + ox, z + oz), dx = x + ox - cx, dz = z + oz - cz, d = Math.hypot(dx, dz); if (d < r + o.r) { const cost = o.soft === 2 ? 45 : 28; if (o.soft > 1 && smash > cost) { o.gone = true; smash -= cost; this.spent += cost; this.smashed.push({ x: cx, z: cz, soft: o.soft }); continue; } const n = d || 1e-6; ox += (dx / n) * (r + o.r - d); oz += (dz / n) * (r + o.r - d); hit = true; } }
    return hit ? { x: ox, z: oz } : null;
  }
  tops = new Map<number, number>(); /** painted places to park, as x, z, yaw */ bays = new Map<string, [number, number, number]>();
  /** works out how high a building stands; the scenery fills this in */ tall: (b: Building) => number = () => 9;
  top(b: Building) { let y = this.tops.get(b.i); if (y === undefined) this.tops.set(b.i, (y = this.land(b.cx, b.cz) + this.tall(b))); return y; }
  /** How far along a road the point nearest to a place is. */
  along(e: Edge, x: number, z: number) { let s = 0, bd = 1e9; const p = e.pts; for (let k = 0; k + 3 < p.length; k += 2) { const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], t = clamp(((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), d = Math.hypot(p[k] + dx * t - x, p[k + 1] + dz * t - z); if (d < bd) { bd = d; s = lerp(e.at[k >> 1], e.at[(k >> 1) + 1], t); } } return s; }
  /** The traffic lights on a road: how far along each stands, and which way it is for. */
  lights(e: Edge) { let l = this.lit.get(e.i); if (!l) this.lit.set(e.i, (l = (this.marks.get(e.i) || []).filter((m) => m.kind === LIGHTS).map((m) => { const s = this.along(e, m.x, m.z), p = this.point(e, s); return { s, fwd: s > e.len / 2, phase: Math.abs(p.dx) > Math.abs(p.dz) ? 1 : 0 }; }))); return l; } private lit = new Map<number, { s: number; fwd: boolean; phase: number }[]>();
  town(x: number, z: number) { let best: Town = null, d = 1e9; for (const t of this.towns) { const q = Math.hypot(x - t.x, z - t.z) - t.r; if (q < d) { d = q; best = t; } } return { t: best, d }; }

  /** A way over open ground, round houses and through the gates of fields, as points to follow. When the far end is too far off to work out, it is the first part of the way and then a straight line. Null when nothing stands between. */
  across(x0: number, z0: number, x1: number, z1: number, r = 1.25): number[] | null {
    const S = 2.6, solid = new Map<number, number>(), key = (i: number, j: number) => (i + 2000) * 4096 + j + 2000, at = (x: number, z: number) => { const y = this.floor(x, z); if (this.built(x, z, r)) return 1e6; if (this.above(x, z) < -0.3) return 1e6; if (this.hem(x, z, r, y)) return 1e6; let c = 0; const q = this.posts.at(x, z); if (q) for (const o of q) { if (o.gone) continue; const [a, b] = near(o, x, z); if (Math.hypot(a - x, b - z) < r + o.r) { if (o.soft === 2 || o.soft === 3) c = 14; else return 1e6; } } return c; };
    const clear = (a: number, b: number, c: number, d: number) => { const l = Math.hypot(c - a, d - b), n = Math.ceil(l / 1.3); for (let i = 1; i < n; i++) if (at(lerp(a, c, i / n), lerp(b, d, i / n)) > 0) return false; return true; };
    const D = Math.hypot(x1 - x0, z1 - z0), k0 = Math.min(1, 260 / D); if (D < 5 || clear(x0, z0, lerp(x0, x1, k0), lerp(z0, z1, k0))) return null;
    const cost = (i: number, j: number) => { const k = key(i, j); let c = solid.get(k); if (c === undefined) solid.set(k, (c = at(x0 + i * S, z0 + j * S))); return c; }, h = (i: number, j: number) => Math.hypot(x1 - x0 - i * S, z1 - z0 - j * S);
    const G = new Map<number, number>([[key(0, 0), 0]]), from = new Map<number, [number, number]>(), heap: [number, number, number][] = [[h(0, 0), 0, 0]], done = new Set<number>(); let best: [number, number] = [0, 0], bh = 1e9;
    const push = (q: [number, number, number]) => { heap.push(q); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t; };
    for (let n = 0; n < 3500 && heap.length; n++) { const [, i, j] = pop(), k = key(i, j); if (done.has(k)) { n--; continue; } done.add(k); const H = h(i, j); if (H < bh) { bh = H; best = [i, j]; } if (H < S * 1.5) break; const g = G.get(k); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const I = i + a, J = j + b, c = cost(I, J); if (c >= 1e6 || Math.abs(I) > 1900 || Math.abs(J) > 1900) continue; const q = key(I, J), v = g + (a && b ? 1.414 : 1) * S + c; if (v < (G.get(q) ?? 1e9)) { G.set(q, v); from.set(q, [i, j]); push([v + h(I, J) * 1.15, I, J]); } } }
    const l: number[][] = [[x1, z1]]; for (let c = best; c && (c[0] || c[1]); c = from.get(key(c[0], c[1]))) l.push([x0 + c[0] * S, z0 + c[1] * S]); l.push([x0, z0]); l.reverse(); if (l.length < 3) return null;
    const out = [x0, z0]; for (let i = 0; i < l.length - 1; ) { let k = Math.min(l.length - 1, i + 40); while (k > i + 1 && !clear(l[i][0], l[i][1], l[k][0], l[k][1])) k = Math.max(i + 1, k - Math.max(1, (k - i) >> 2)); out.push(l[k][0], l[k][1]); i = k; } return out;
  }
  /** Shortest way by road, as points to follow. */
  route(x0: number, z0: number, x1: number, z1: number): number[] | null {
    const A = this.nearest(x0, z0, 500), B = this.nearest(x1, z1, 500); if (!A || !B) return null;
    if (A.e === B.e) return this.cut(A.e, A.s, B.s).concat([x1, z1]);
    const n = this.nodes.length, D = new Float64Array(n).fill(1e12), from: { e: Edge; n: number }[] = new Array(n), done = new Uint8Array(n);
    const heap: [number, number][] = []; const up = (d: number, v: number) => { heap.push([d, v]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const down = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
    const w = (e: Edge) => e.len * (e.cls <= 1 ? 1 : e.cls === 2 ? 1.15 : e.cls === 3 ? 1.3 : e.cls === 4 ? 1.7 : e.cls < 7 ? 1.9 : 3); const h = (i: number) => Math.hypot(this.nodes[i][0] - B.x, this.nodes[i][1] - B.z);
    const k0 = w(A.e) / A.e.len; D[A.e.a] = A.s * k0; D[A.e.b] = (A.e.len - A.s) * k0; up(D[A.e.a] + h(A.e.a), A.e.a); up(D[A.e.b] + h(A.e.b), A.e.b);
    while (heap.length) { const [, v] = down(); if (done[v]) continue; done[v] = 1; if (done[B.e.a] && done[B.e.b]) break; for (const o of this.out[v]) { const d = D[v] + w(o.e) * (o.e.oneway && o.e.a !== v ? 9 : 1); if (d < D[o.to] - 1e-6) { D[o.to] = d; from[o.to] = { e: o.e, n: v }; up(d + h(o.to), o.to); } } }
    const kb = w(B.e) / B.e.len, da = D[B.e.a] + B.s * kb, db = D[B.e.b] + (B.e.len - B.s) * kb; let v = da < db ? B.e.a : B.e.b; if (Math.min(da, db) > 1e11) return null;
    const parts: number[][] = [this.cut(B.e, v === B.e.a ? 0 : B.e.len, B.s)]; let g = 0;
    while (from[v] && g++ < 5000) { const f = from[v]; const fwd = f.e.a === f.n; parts.push(fwd ? this.cut(f.e, 0, f.e.len) : this.cut(f.e, f.e.len, 0)); v = f.n; if ((v === A.e.a || v === A.e.b) && !from[v]) break; }
    parts.push(this.cut(A.e, A.s, v === A.e.a ? 0 : A.e.len)); parts.reverse(); return ([] as number[]).concat(...parts, [x1, z1]);
  }
  cut(e: Edge, s0: number, s1: number) { const o: number[] = []; const p = this.point(e, s0); o.push(p.x, p.z); if (s0 < s1) { for (let i = 0; i < e.at.length; i++) if (e.at[i] > s0 && e.at[i] < s1) o.push(e.pts[i * 2], e.pts[i * 2 + 1]); } else for (let i = e.at.length - 1; i >= 0; i--) if (e.at[i] < s0 && e.at[i] > s1) o.push(e.pts[i * 2], e.pts[i * 2 + 1]); const q = this.point(e, s1); o.push(q.x, q.z); return o; }
}
const Q = [[0, 128, 0, 0], [-9, 111, 29, -3], [-8, 72, 72, -8], [-3, 29, 111, -9]];
/** Heights every 10 m, in twentieths of a metre: a grid of 40 m drawn out smoothly, and what tools/bake.py says has to be added beside roads and water. */
function heights(b: Uint8Array, nx: number, nz: number) {
  const V = new DataView(b.buffer, b.byteOffset), n = V.getUint32(0, true); let o = 4 + n * 4; const band = (i: number) => { const l = V.getUint32(4 + i * 4, true); const q = gunzipSync(b.subarray(o, o + l)); o += l; return q; };
  const bx = (((nx - 1) / 4) | 0) + 1, bz = (((nz - 1) / 4) | 0) + 2, raw = band(0), m = bx * bz, B = new Int16Array(m); for (let i = 0, y = 0; i < m; i++) B[i] = y = (y + (raw[i] | (raw[i + m] << 8))) << 16 >> 16;
  const H = new Int16Array(nx * nz), W = bx + 2, row = (j: number) => { const r = new Int32Array(nx), s = clamp(j - 1, 0, bz - 1) * bx, g = (k: number) => B[s + clamp(k - 1, 0, bx - 1)]; for (let i = 0; i < nx; i++) { const c = Q[i & 3], k = i >> 2; r[i] = g(k) * c[0] + g(k + 1) * c[1] + g(k + 2) * c[2] + g(Math.min(k + 3, W - 1)) * c[3]; } return r; };
  const rows: Int32Array[] = []; const at = (j: number) => (rows[j] ??= row(j)), big = nz % (n - 1), each = Math.floor(nz / (n - 1)); let j = 0;
  for (let q = 1; q < n; q++) { const d = band(q), h = each + (q <= big ? 1 : 0), size = h * nx; for (let a = 0; a < h; a++, j++) { const k = j >> 2, c = Q[j & 3], A = at(k), E = at(k + 1), F = at(k + 2), G = at(Math.min(k + 3, bz + 1)); if (k) rows[k - 1] = undefined; let r = 0; for (let i = 0; i < nx; i++) { const t = a * nx + i; r = (r + (d[t] | (d[t + size] << 8))) << 16 >> 16; H[j * nx + i] = (((A[i] * c[0] + E[i] * c[1] + F[i] * c[2] + G[i] * c[3] + 8192) >> 14) + r) * 2; } } }
  return H;
}
/** Some servers unpack .bin files on the way, so only unpack what is still packed. */
const open = (b: Uint8Array) => (b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b);
export async function loadWorld(progress: (f: number) => void) {
  const got = [0, 0, 0]; const get = async (u: string, i: number) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); const b = new Uint8Array(await r.arrayBuffer()); got[i] = 1; progress((got[0] + got[1] + got[2]) / 3); return b; };
  const [h, w, g] = await Promise.all([get(heightUrl, 0), get(worldUrl, 1), get(groundsUrl, 2)]); return new World(h, w, g);
}
