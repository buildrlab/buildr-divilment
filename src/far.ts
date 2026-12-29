import * as THREE from 'three';
import type { World } from './data';
import { lean } from './build';

type Tile = { x: number; z: number; s: number; mesh: THREE.Mesh; kids: Tile[]; used: number };
/** Sizes of a piece of far land, and how finely each is drawn, in metres: big and rough far away, small and close near by. */
const STEP: Record<number, number> = { 6400: 200, 3200: 80, 1600: 40 }, SPLIT: Record<number, number> = { 6400: 3600, 3200: 1300 }, ROOT = 6400, REACH = 15000;
const POOL = 1600, POOLS = 7000;

/** The land beyond what is built in full, and the rivers and lakes. Only what is near enough to be seen is kept. */
export class Far {
  private roots: Tile[] = []; private tick = 0; private lakes = new Map<string, THREE.Mesh | null>(); private wet = new Set<string>(); group = new THREE.Group();
  constructor(private w: World, private paint: (x: number, z: number, y: number, slope: number, c: THREE.Color) => number, private land: THREE.Material, private water: THREE.Material) {
    for (let x = w.x0; x < w.x0 + (w.nx - 1) * w.c; x += ROOT) for (let z = w.z0; z < w.z0 + (w.nz - 1) * w.c; z += ROOT) this.roots.push({ x, z, s: ROOT, mesh: null, kids: null, used: 0 });
    for (const k of w.pools.keys()) { const x = w.x0 + Math.floor(k / 4096) * 200, z = w.z0 + (k % 4096) * 200; this.wet.add(Math.floor(x / POOL) + ',' + Math.floor(z / POOL)); }
  }
  private build(t: Tile) {
    const w = this.w, d = STEP[t.s], n = t.s / d, N = n + 1, m = N * N, P: number[] = [], C: number[] = [], F: number[] = [], Nn: number[] = [], ix: number[] = [], c = new THREE.Color(), high = (x: number, z: number) => w.ground(x, z);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = t.x + i * d, z = t.z + j * d, h = high(x, z), a = h - w.pool(x, z), gx = (high(x - d, z) - high(x + d, z)) / (2 * d), gz = (high(x, z - d) - high(x, z + d)) / (2 * d), l = Math.hypot(gx, 1, gz), k = w.cover(x, z), wood = k === 2 || k === 3; F.push(this.paint(x, z, h, Math.hypot(gx, gz), c));
      if (wood) { if (k === 2) c.setRGB(0.026, 0.043, 0.018); else c.setRGB(0.045, 0.068, 0.022); F[F.length - 1] = 0; } else if (w.town(x, z).d < -60) c.lerp(_c.setRGB(0.26, 0.26, 0.23), 0.35);
      P.push(x - t.x, h - (a < 0.5 ? 3 : 0.8) + (wood ? 7 : 0), z - t.z); C.push(c.r, c.g, c.b); Nn.push(gx / l, 1 / l, gz / l); if (i < n && j < n) { const o = j * N + i; ix.push(o, o + N, o + 1, o + 1, o + N, o + N + 1); }
    }
    // a skirt hangs from the edge, so that no sky shows between a rough piece and a fine one
    const rim: number[] = []; for (let i = 0; i < n; i++) rim.push(i); for (let j = 0; j < n; j++) rim.push(j * N + n); for (let i = n; i > 0; i--) rim.push(n * N + i); for (let j = n; j > 0; j--) rim.push(j * N);
    rim.forEach((o, q) => { P.push(P[o * 3], P[o * 3 + 1] - d * 0.4, P[o * 3 + 2]); C.push(C[o * 3], C[o * 3 + 1], C[o * 3 + 2]); Nn.push(Nn[o * 3], Nn[o * 3 + 1], Nn[o * 3 + 2]); F.push(F[o]); const e = (q + 1) % rim.length; ix.push(o, rim[e], m + q, rim[e], m + e, m + q); });
    const g = new THREE.BufferGeometry(); for (const [k, v, s] of [['position', P, 3], ['normal', Nn, 3], ['color', C, 3], ['fld', F, 1]] as [string, number[], number][]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s)); g.setIndex(ix); g.computeBoundingSphere();
    const q = new THREE.Mesh(lean(g), this.land); q.position.set(t.x, 0, t.z); q.updateMatrixWorld(); q.matrixAutoUpdate = false; q.visible = false; this.group.add(q); t.mesh = q;
  }
  private lake(k: string) {
    const w = this.w, [I, J] = k.split(',').map(Number), X = I * POOL, Z = J * POOL, P: number[] = [], ix: number[] = [], S = 20;
    for (let x = X; x < X + POOL; x += 200) for (let z = Z; z < Z + POOL; z += 200) {
      const u = (x - w.x0) / 200, v = (z - w.z0) / 200, q = w.pools.get(u * 4096 + v); if (!q) continue;
      const quad = (a: number, b: number, e: number) => { const o = P.length / 3; for (const [i, j] of [[a, b], [a, b + 1], [e, b], [e, b + 1]]) P.push(x + i * 10 - X, q[j * 21 + i] * 0.05, z + j * 10 - Z); ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); };
      for (let b = 0; b < S; b++) { let from = -1, lv = 0; for (let a = 0; a <= S; a++) {
        const h = a < S ? [q[b * 21 + a], q[b * 21 + a + 1], q[b * 21 + a + 21], q[b * 21 + a + 22]] : null, ok = h && Math.min(...h) > -1900 && [[0, 0], [1, 0], [0, 1], [1, 1]].some(([c, d], i) => w.land(x + (a + c) * 10, z + (b + d) * 10) < h[i] * 0.05 + 0.3), flat = ok && h.every((e) => e === h[0]);
        if (from >= 0 && (!flat || h[0] !== lv)) { quad(from, b, a); from = -1; } if (!ok) continue; if (flat) { if (from < 0) { from = a; lv = h[0]; } } else quad(a, b, a + 1); } }
    }
    if (!ix.length) { this.lakes.set(k, null); return; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(lean(g), this.water); m.position.set(X, 0, Z); m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.renderOrder = 1; this.group.add(m); this.lakes.set(k, m);
  }
  private gap(t: Tile, x: number, z: number) { return Math.hypot(Math.max(t.x - x, 0, x - t.x - t.s), Math.max(t.z - z, 0, z - t.z - t.s)); }
  /** Shows what belongs round a place, making one new piece at a time, or all of them at once. */
  update(x: number, z: number, all: boolean) {
    let left = all ? 1e9 : 1; const now = ++this.tick, shown: THREE.Mesh[] = [], seen: Tile[] = [];
    const show = (t: Tile): boolean => {
      if (!t.mesh) { if (left <= 0) return false; left--; this.build(t); } t.used = now; seen.push(t);
      if (SPLIT[t.s] && this.gap(t, x, z) < SPLIT[t.s]) { const h = t.s / 2; t.kids ??= [[0, 0], [h, 0], [0, h], [h, h]].map(([a, b]) => ({ x: t.x + a, z: t.z + b, s: h, mesh: null, kids: null, used: 0 })); const mark = shown.length; let ok = true; for (const k of t.kids) if (!show(k)) ok = false; if (ok) return true; shown.length = mark; }
      shown.push(t.mesh); return true;
    };
    for (const t of this.roots.map((t) => [this.gap(t, x, z), t] as const).filter((q) => q[0] < REACH).sort((a, b) => a[0] - b[0])) show(t[1]);
    const on = new Set(shown); const walk = (t: Tile) => { if (t.mesh) { t.mesh.visible = on.has(t.mesh); if (now - t.used > 900) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh = null; } } t.kids?.forEach(walk); }; this.roots.forEach(walk);
    const I = Math.floor(x / POOL), J = Math.floor(z / POOL), R = Math.ceil(POOLS / POOL); for (const [k, m] of this.lakes) { const [i, j] = k.split(',').map(Number); if (Math.max(Math.abs(i - I), Math.abs(j - J)) > R + 1) { if (m) { this.group.remove(m); m.geometry.dispose(); } this.lakes.delete(k); } }
    let some = left; for (let r = 0; r <= R && some > 0; r++) for (let i = I - r; i <= I + r && some > 0; i++) for (let j = J - r; j <= J + r && some > 0; j++) { const k = i + ',' + j; if (Math.max(Math.abs(i - I), Math.abs(j - J)) !== r || !this.wet.has(k) || this.lakes.has(k)) continue; this.lake(k); some--; }
  }
}
const _c = new THREE.Color();
