import * as THREE from 'three';
import type { World } from './data';
import { Build } from './build';
import { L, surface } from './surface';
import { clamp, hash, lerp } from './util';

/** An opening in a wall: how far along its middle is, half its width, and the heights of its foot and of where its point begins. */
export type Gap = [at: number, half: number, foot: number, spring: number];
export const grey = (v: number) => new THREE.Color().setRGB(v, v * 0.995, v * 0.96), WALL = grey(0.42), DARK = grey(0.3), DRESSED = grey(0.56), MOSS = new THREE.Color(0.94, 1, 0.84);
/** Where the abbey's outline is on the map; its measurements below are in metres from here, x east and z south. */
export const ABBEY = { x: 21180, z: -34190 };

/** Builds old stone walls into a mesh whose middle is at X, Z: broken along the top if they are ruined, with pointed openings, and solid. */
export function mason(w: World, B: Build, X: number, Z: number, floor: number, tag: string) {
  const land = (x: number, z: number) => w.land(X + x, Z + z);
  /** How high an opening is at a distance from its middle: two arcs that meet in a point. */
  const head = (g: Gap, u: number) => { const o = Math.min(g[1], Math.abs(u - g[0])), R = g[1] * 2; return g[3] + Math.sqrt(Math.max(0, R * R - (o + g[1]) ** 2)); };
  const wall = (ax: number, az: number, bx: number, bz: number, h: number | ((u: number) => number), T: number, gaps: Gap[] = [], ruin = 0, from: number | null = null) => {
    const l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, sd = Math.round(ax * 7 + az * 13), cuts = new Set<number>([0, l]); for (let u = 0.7; u < l - 0.3; u += 0.7) cuts.add(u); for (const g of gaps) { for (const u of [...cuts]) if (Math.abs(u - g[0]) < g[1] + 0.05 && u > 0 && u < l) cuts.delete(u); for (let i = 0; i <= 10; i++) cuts.add(g[0] - g[1] + (g[1] * i) / 5); }
    const at = [...cuts].filter((u) => u >= 0 && u <= l).sort((a, b) => a - b), gy = (u: number) => (from === null ? land(ax + dx * u, az + dz * u) : floor + from), base = Math.min(gy(0), gy(l)), level = Math.max(gy(0), gy(l)); /* a broken top steps down where stones have fallen */ const full = (u: number) => (typeof h === 'number' ? h : h(u)), top = (u: number) => { const k = u / 2.3, i = Math.floor(k), n = lerp(hash(sd, i), hash(sd, i + 1), clamp((k - i) * 3 - 1, 0, 1)); return level + full(u) * (1 - ruin * n) + (ruin ? hash(sd + 5, Math.round(u * 10)) * 0.22 : 0); };
    const P = (u: number, s: number, y: number) => [ax + dx * u - dz * s * T * 0.5, y, az + dz * u + dx * s * T * 0.5]; B.of(L.stone);
    /* damp and moss at the foot, and streaks where the rain runs down */ const slab = (u0: number, u1: number, y0: number, y1: number, t0: number, t1: number) => { const k = hash(sd + 9, Math.floor(u0 / 1.4)), foot = grey(0.31 + k * 0.1).multiply(MOSS), high = grey(0.36 + hash(sd + 3, Math.floor(u0 / 0.7)) * 0.16); for (const s of [1, -1]) { const a = s > 0 ? [u0, y0, t0] : [u1, y1, t1], b = s > 0 ? [u1, y1, t1] : [u0, y0, t0]; const uv = s > 0 ? [u0, 0, u1, (t0 + t1 - y0 - y1) / 2] : [u1, 0, u0, (t0 + t1 - y0 - y1) / 2]; B.quad(P(a[0], s, a[1]), P(b[0], s, b[1]), P(b[0], s, b[2]), P(a[0], s, a[2]), foot, uv, high); } };
    const lid = (u0: number, u1: number, y0: number, y1: number, c: THREE.Color, up = true) => (up ? B.quad(P(u0, 1, y0), P(u1, 1, y1), P(u1, -1, y1), P(u0, -1, y0), c, [u0, 0, u1, T]) : B.quad(P(u0, -1, y0), P(u1, -1, y1), P(u1, 1, y1), P(u0, 1, y0), c, [u0, 0, u1, T])), jamb = (u: number, y0: number, y1: number, way: number) => { const a = way > 0 ? 1 : -1; B.quad(P(u, a, y0), P(u, -a, y0), P(u, -a, y1), P(u, a, y1), DRESSED, [0, 0, T, y1 - y0]); };
    for (let i = 0; i + 1 < at.length; i++) {
      const u0 = at[i], u1 = at[i + 1], m = (u0 + u1) / 2, g = gaps.find((q) => Math.abs(m - q[0]) < q[1]), lo = (u: number) => gy(u) - (from === null ? 0.5 : 0); if (!g) { slab(u0, u1, lo(u0), lo(u1), top(u0), top(u1)); lid(u0, u1, top(u0), top(u1), WALL); continue; }
      if (g[3] > full(m)) continue; const h0 = Math.min(level + head(g, u0), top(u0) - 0.05), h1 = Math.min(level + head(g, u1), top(u1) - 0.05); if (g[2] > 0) { slab(u0, u1, lo(u0), lo(u1), level + g[2], level + g[2]); lid(u0, u1, level + g[2], level + g[2], DRESSED); } slab(u0, u1, h0, h1, top(u0), top(u1)); lid(u0, u1, top(u0), top(u1), WALL); lid(u0, u1, h0, h1, DARK, false);
      /* a moulding of cut stone round the point, on both faces */ B.of(L.slab); for (const s of [1, -1]) { const o = s * 1.1, a = s > 0 ? [u0, h0] : [u1, h1], b = s > 0 ? [u1, h1] : [u0, h0]; B.quad(P(a[0], o, a[1]), P(b[0], o, b[1]), P(b[0], o, b[1] + 0.2), P(a[0], o, a[1] + 0.2), DRESSED, [0, 0, u1 - u0, 0.2]); } B.of(L.stone);
    }
    jamb(0, gy(0) - 0.5, top(0), -1); jamb(l, gy(l) - 0.5, top(l), 1); for (const g of gaps) { const y = g[2] > 0 ? level + g[2] : base - 0.4; jamb(g[0] - g[1], y, Math.min(level + g[3], top(g[0] - g[1])), 1); jamb(g[0] + g[1], y, Math.min(level + g[3], top(g[0] + g[1])), -1); }
    /* solid, except where somebody can walk through */ if (from === null) { const doors = gaps.filter((g) => g[2] <= 0).sort((a, b) => a[0] - b[0]); let u = 0; for (const [e, next] of [...doors.map((g) => [g[0] - g[1], g[0] + g[1]]), [l, l]]) { const n = Math.max(1, Math.ceil((e - u) / 5)); if (e - u > 0.05) for (let i = 0; i < n; i++) { const a = lerp(u, e, i / n), b = lerp(u, e, (i + 1) / n); for (const o of T > 1.6 ? [-0.5, 0.5] : [0]) w.rail(`${tag}${ax}:${az}:${bx}:${o}${a.toFixed(2)}`, X + ax + dx * a - dz * o * (T - 0.8), Z + az + dz * a + dx * o * (T - 0.8), X + ax + dx * b - dz * o * (T - 0.8), Z + az + dz * b + dx * o * (T - 0.8), (gy(a) + gy(b)) / 2, full((a + b) / 2)); } u = next; } }
  };
  return { wall, head };
}

/** Sligo Abbey, a friary in ruins since the seventeenth century: roofless walls on the outline the map gives, a tower on tall arches, a great east window and a cloister of small ones. The heights are guessed. */
export function abbey(w: World, scene: THREE.Object3D) {
  const B = new Build(), X = ABBEY.x, Z = ABBEY.z, land = (x: number, z: number) => w.land(X + x, Z + z), floor = land(13, 16);
  const { wall, head } = mason(w, B, X, Z, floor, 'abbey');
  const row = (n: number, a: number, b: number, half: number, foot: number, spring: number): Gap[] => Array.from({ length: n }, (_, i) => [a + ((b - a) * (i + 0.5)) / n, half, foot, spring]);
  const T = 0.95;
  // the nave, open to the sky, and the arches to its south aisle
  wall(-6.4, 11.9, -6.4, 20.4, (u) => 6 + 3 * (1 - Math.abs(u - 4.25) / 4.25), T, [[4.25, 0.95, 0, 2.1]]); wall(-6.4, 11.9, 10.6, 11.9, 6.2, T, [[3, 0.6, 0, 1.7], [8, 0.5, 3, 4.3], [14, 0.8, 0, 1.9]], 0.35); wall(-6.4, 20.4, -3, 20.4, 5.5, T, [], 0.2); wall(-3, 20.4, 10.6, 20.4, 5.6, T, row(3, 0.3, 13.3, 1.75, 0, 2.4), 0.12); wall(-3, 22.9, 10.6, 22.9, 3.2, T, row(3, 1, 13, 0.4, 1.3, 2), 0.6); wall(-3, 20.4, -3, 22.9, 3.6, T, [], 0.3);
  // the south transept
  wall(10.6, 20.4, 10.6, 28.2, 5.2, T, [[1.4, 0.8, 0, 2]], 0.35); wall(16.2, 20.9, 16.2, 28.2, 5.4, T, [[3.6, 0.55, 1.6, 3.2]], 0.3); wall(10.6, 28.2, 16.2, 28.2, (u) => 5.4 + 2.4 * (1 - Math.abs(u - 2.8) / 2.8), T, [[2.8, 1.15, 1.5, 3.4]]);
  // the choir, with a row of narrow windows and the great one to the east
  wall(16.2, 12.3, 35.4, 12.3, 6.6, T, [[4, 0.7, 0, 1.9]], 0.14); wall(16.2, 20.9, 35.4, 20.9, 6.8, T, row(7, 2, 18.4, 0.55, 1.7, 4.2), 0.05); wall(35.4, 12.3, 35.4, 20.9, (u) => 7 + 4 * (1 - Math.abs(u - 4.3) / 4.3), T, [[4.3, 1.75, 1.7, 4.7]]);
  { /* stone bars in the great window */ B.of(L.slab); const y = Math.max(land(35.4, 12.3), land(35.4, 20.9)), g: Gap = [16.6, 1.75, 1.7, 4.7]; for (const o of [-0.875, 0, 0.875]) B.block(35.4, y + 1.7, 16.6 + o, 0.2, head(g, 16.6 + o) - 1.7, 0.14, DRESSED); for (const o of [-1.31, -0.44, 0.44, 1.31]) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const p = (k: number) => { const a = (k / 4) * 1.05; return [0.44 - 0.88 * (1 - Math.cos(a)), 0.88 * Math.sin(a)]; }, a = p(i), b = p(i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.03; B.add(new THREE.BoxGeometry(0.18, l, 0.1).rotateX(s * Math.atan2(a[0] - b[0], b[1] - a[1]) * -1).translate(35.4, y + 4.4 + (a[1] + b[1]) / 2, 16.6 + o + (s * (a[0] + b[0])) / 2), new THREE.Matrix4(), DRESSED); } }
  // the tower, on two tall arches, narrower than the church
  const t0 = 10.9, t1 = 15.9, n0 = 12.3, n1 = 20.5; for (const x of [t0, t1]) wall(x, n0, x, n1, 9, 1.05, [[4.1, 1.75, 0, 4.4]]); for (const z of [n0, n1]) wall(t0, z, t1, z, 9, 1.05, z === n1 ? [[2.5, 1.5, 0, 3.2]] : [[2.5, 0.5, 5, 6.3]]);
  { const a = 13.7, c0 = 11.2, c1 = 15.6, up = 9, h = 8.2, belfry: Gap[] = [[2.2, 0.42, 5.1, 6.4]]; const q0 = a, z0 = q0 + 0.5, z1 = z0 + 4.4; wall(c0, z0, c1, z0, h, 0.8, belfry, 0, up); wall(c0, z1, c1, z1, h, 0.8, belfry, 0, up); wall(c0, z0, c0, z1, h, 0.8, belfry, 0, up); wall(c1, z0, c1, z1, h, 0.8, belfry, 0, up);
    B.of(L.slab); B.block((c0 + c1) / 2, floor + 8.6, (n0 + n1) / 2, t1 - t0 + 1.1, 0.5, n1 - n0 + 1.1, DRESSED, 0, 0.98); for (const y of [up + 4.2, up + h - 0.05]) B.block((c0 + c1) / 2, floor + y, (z0 + z1) / 2, c1 - c0 + 1.15, 0.24, z1 - z0 + 1.15, DRESSED);
    /* battlements in steps, the Irish way */ B.of(L.stone); const y = floor + up + h + 0.19; for (const z of [z0, z1]) for (const [o, k, e] of [[-1.95, 0.9, 1.5], [-1.2, 0.6, 0.9], [0, 0.9, 1.3], [1.2, 0.6, 0.9], [1.95, 0.9, 1.5]]) B.block((c0 + c1) / 2 + o, y, z, k, e, 0.55, WALL); for (const x of [c0, c1]) for (const [o, k, e] of [[-1.2, 0.6, 0.9], [0, 0.9, 1.3], [1.2, 0.6, 0.9]]) B.block(x, y, (z0 + z1) / 2 + o, 0.55, e, k, WALL); }
  // the cloister: rows of small arches round a square of grass
  wall(8.2, 8, 19.4, 8, 2.75, 0.55, row(11, 0.3, 10.9, 0.33, 0.55, 1.6)); wall(8.2, -8.6, 19.4, -8.6, 2.75, 0.55, [...row(4, 0.3, 4.4, 0.33, 0.55, 1.6), [5.6, 0.7, 0, 1.45], ...row(4, 6.8, 10.9, 0.33, 0.55, 1.6)]); wall(19.4, -8.6, 19.4, 8, 2.75, 0.55, row(16, 0.3, 16.3, 0.33, 0.55, 1.6)); wall(8.2, -8.6, 8.2, 8, 1.1, 0.55, [[8.3, 0.7, 0, 9]], 0.5);
  // the rooms round it
  wall(4.6, -12.9, 4.6, 11.4, 3.6, T, [[8, 0.8, 0, 1.8], [16, 0.45, 1.2, 2]], 0.55); wall(4.6, -12.9, 20.8, -12.9, 3.4, T, row(3, 3, 14, 0.4, 1.2, 2), 0.6); wall(21.6, -27.6, 21.6, 8.6, 4.6, T, [[4, 0.7, 0, 1.8], [18.5, 0.8, 0, 1.9], [24, 0.45, 1.3, 2.2], [31, 0.8, 0, 1.9]], 0.4); wall(28.2, -27.6, 28.2, 8.6, 5, T, [...row(4, 3, 24, 0.42, 1.4, 2.6), [30, 0.5, 1.4, 2.6]], 0.35); wall(21.6, -27.6, 28.2, -27.6, (u) => 4.6 + 2.6 * (1 - Math.abs(u - 3.3) / 3.3), T, [[3.3, 0.7, 1.5, 3]]); wall(21.6, -12, 28.2, -12, 3.2, T, [[3.3, 0.7, 0, 1.8]], 0.5);
  const m = new THREE.Mesh(B.geo(), surface('wall')); m.position.set(X, 0, Z); m.castShadow = m.receiveShadow = true; m.updateMatrixWorld(); m.matrixAutoUpdate = false; scene.add(m); return m;
}
