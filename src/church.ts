import * as THREE from 'three';
import { Build } from './build';
import { L, ON } from './surface';
import type { Building } from './data';

type Frame = { x: number; z: number; ax: number; az: number };
type Hall = { a0: number; a1: number; t0: number; t1: number };
type Say = { solid: (x: number, z: number) => boolean; road: (x: number, z: number) => number; sd: number; y0: number; base: number; H: number; ox: number; oz: number; q: { c: number; s: number; u0: number; u1: number; v0: number; v1: number } };
const grey = (v: number, r = 1, g = 1, b = 1) => new THREE.Color().setRGB(v * r, v * g, v * b), COPE = grey(0.6, 1, 0.99, 0.95), LEAD = grey(0.42, 0.97, 1, 1.05), SLATE = grey(0.8, 0.96, 1, 1.06), GUTTER = grey(0.035);
const mid = (l: number[], at = 0.5) => l.sort((a, b) => a - b)[Math.floor(l.length * at)];

/** Finds the long hall of a church in its outline, and the wings that cross it, looking along a. */
function plan(b: Building, f: Frame, s: Say, A0: number, A1: number, T0: number, T1: number) {
  const step = 0.5, cuts: { a: number; lo: number; hi: number }[] = [];
  for (let a = A0 + 0.25; a < A1; a += step) { let lo = 0, hi = -1, from = NaN; for (let t = T0 - step; t <= T1 + step; t += step) { const [x, z] = place(f, a, t), on = s.solid(x, z); if (on && Number.isNaN(from)) from = t; if (!on && !Number.isNaN(from)) { if (t - from > hi - lo) { lo = from - step / 2; hi = t - step / 2; } from = NaN; } } if (hi > lo) cuts.push({ a, lo, hi }); }
  if (cuts.length < 8) return null; const wide = mid(cuts.map((c) => c.hi - c.lo), 0.4), like = cuts.filter((c) => Math.abs(c.hi - c.lo - wide) < Math.max(1.5, wide * 0.2)), t0 = mid(like.map((c) => c.lo)), t1 = mid(like.map((c) => c.hi));
  let best: Hall | null = null, run: Hall | null = null, wing: Hall | null = null, w: { a0: number; a1: number; lo: number[]; hi: number[] } | null = null;
  const shut = () => { if (w && w.a1 - w.a0 > 3.5 && w.a1 - w.a0 < Math.min(16, (A1 - A0) * 0.6) && (!wing || w.a1 - w.a0 > wing.a1 - wing.a0)) wing = { a0: w.a0, a1: w.a1, t0: mid(w.lo), t1: mid(w.hi) }; w = null; };
  for (const c of cuts) {
    if (c.lo < t0 + 0.8 && c.hi > t1 - 0.8) { if (run && c.a - run.a1 < step) run.a1 = c.a + step / 2; else run = { a0: c.a - step / 2, a1: c.a + step / 2, t0, t1 }; if (!best || run.a1 - run.a0 > best.a1 - best.a0) best = run; }
    if (c.lo < t0 - 1.6 || c.hi > t1 + 1.6) { if (w && c.a - w.a1 < step) { w.a1 = c.a + step / 2; w.lo.push(c.lo); w.hi.push(c.hi); } else { shut(); w = { a0: c.a - step / 2, a1: c.a + step / 2, lo: [c.lo], hi: [c.hi] }; } } else shut();
  }
  shut(); return best && { nave: best as Hall, wing: wing as Hall | null };
}
const place = (f: Frame, a: number, t: number) => [f.x + f.ax * a - f.az * t, f.z + f.az * a + f.ax * t];

/** A country church: a long hall under a steep slate roof, wings across it, buttresses, a great window, a door and a spire. */
export function church(b: Building, B: Build, s: Say) {
  const { q, base, y0, sd } = s, area = b.area; const frames: [Frame, number[]][] = [[{ x: 0, z: 0, ax: q.c, az: q.s }, [q.u0, q.u1, q.v0, q.v1]], [{ x: 0, z: 0, ax: -q.s, az: q.c }, [q.v0, q.v1, -q.u1, -q.u0]]];
  let F = frames[0][0], got: ReturnType<typeof plan> = null, score = 0; for (const [f, r] of frames) { const p = plan(b, f, s, r[0], r[1], r[2], r[3]); if (!p) continue; const l = p.nave.a1 - p.nave.a0, w = p.nave.t1 - p.nave.t0, k = l * w * (l > w * 1.15 ? 1.6 : 1); if (k > score) { score = k; got = p; F = f; } } if (!got) return false;
  let { nave, wing } = got; const m0 = (nave.t0 + nave.t1) / 2;
  // the door is at the end nearest a road
  { const e0 = place(F, nave.a0 - 3, m0), e1 = place(F, nave.a1 + 3, m0); if (s.road(e1[0], e1[1]) < s.road(e0[0], e0[1])) { const turn = (h: Hall): Hall => ({ a0: -h.a1, a1: -h.a0, t0: -h.t1, t1: -h.t0 }); F = { ...F, ax: -F.ax, az: -F.az }; nave = turn(nave); if (wing) wing = turn(wing); } }
  const dash = sd > 0.9, ly = dash ? L.render : L.stone, wall = dash ? grey(0.42, 1, 0.98, 0.93) : grey(0.4 + sd * 0.2, 0.98, 1, 1.03), foot = wall.clone().multiplyScalar(0.7);
  const W = nave.t1 - nave.t0, H = Math.min(s.H, 5.6 + W * 0.32), rise = W > 14 ? W * 0.36 : W * 0.6;
  const P = (f: Frame, a: number, t: number, y: number) => { const [x, z] = place(f, a, t); return [x - s.ox, y, z - s.oz]; };
  /** Four corners, turned to face the way given. */
  const face = (p: number[][], n: number[], c: THREE.Color, uv: number[][]) => { const [a, d, , e] = p, cx = (d[1] - a[1]) * (e[2] - a[2]) - (d[2] - a[2]) * (e[1] - a[1]), cy = (d[2] - a[2]) * (e[0] - a[0]) - (d[0] - a[0]) * (e[2] - a[2]), cz = (d[0] - a[0]) * (e[1] - a[1]) - (d[1] - a[1]) * (e[0] - a[0]), l = Math.hypot(n[0], n[1], n[2]), i = B.count; p.forEach((g, k) => B.v(g[0], g[1], g[2], n[0] / l, n[1] / l, n[2] / l, c, uv[k][0], uv[k][1])); if (cx * n[0] + cy * n[1] + cz * n[2] > 0) { B.tri(i, i + 1, i + 2); B.tri(i, i + 2, i + 3); } else { B.tri(i, i + 2, i + 1); B.tri(i, i + 3, i + 2); } };
  const metres = (w: number, h: number) => [[0, 0], [w, 0], [w, h], [0, h]], quoin = (f: Frame, a: number, t: number, w: number, y: number, h: number, d: number, c: THREE.Color, top = 1) => { const [x, z] = place(f, a, t); B.block(x - s.ox, y, z - s.oz, w, h, d, c, -Math.atan2(f.az, f.ax), top); };
  const hall = (f: Frame, h: Hall, tall: number, up: number, great: [boolean, boolean], gap: Hall | null, piers: boolean) => {
    const w = h.t1 - h.t0, m = (h.t0 + h.t1) / 2, l = h.a1 - h.a0, n = Math.max(1, Math.round(l / 3.6)), bay = l / n, dirT = (k: number) => [-f.az * k, 0, f.ax * k], dirA = (k: number) => [f.ax * k, 0, f.az * k];
    for (const k of [-1, 1]) {
      const t = k < 0 ? h.t0 : h.t1; B.of(ly, ON.none); face([P(f, h.a0, t, y0), P(f, h.a1, t, y0), P(f, h.a1, t, base), P(f, h.a0, t, base)], dirT(k), foot, metres(l, base - y0)); B.of(ly, ON.church, bay, sd); face([P(f, h.a0, t, base), P(f, h.a1, t, base), P(f, h.a1, t, base + tall), P(f, h.a0, t, base + tall)], dirT(k), wall, metres(l, tall));
      B.of(L.slab); if (tall > 5) { quoin(f, (h.a0 + h.a1) / 2, t + k * 0.05, l, base + 0.55, 0.14, 0.16, COPE); quoin(f, (h.a0 + h.a1) / 2, t + k * 0.08, l, base + tall - 0.24, 0.2, 0.22, COPE); }
      if (piers) for (let i = 0; i <= n; i++) { const a = h.a0 + i * bay; if (gap && a > gap.a0 - 0.6 && a < gap.a1 + 0.6) continue; const q2 = i === 0 ? 0.3 : i === n ? -0.3 : 0; B.of(ly); quoin(f, a + q2, t + k * 0.35, 0.6, y0, base - y0 + tall * 0.42, 0.8, wall); quoin(f, a + q2, t + k * 0.22, 0.56, base + tall * 0.42, tall * 0.34, 0.5, wall); B.of(L.slab); quoin(f, a + q2, t + k * 0.36, 0.68, base + tall * 0.42, 0.34, 0.84, COPE, 0.55); quoin(f, a + q2, t + k * 0.24, 0.64, base + tall * 0.76, 0.42, 0.52, COPE, 0.3); }
      // the roof, its gutter and the stone along the gables
      const o = 0.28, e = tall - (o * up) / (w / 2), nt = up, ny = w / 2, g = Math.hypot(w / 2 + o, up + (o * up) / (w / 2)), nn = [dirT(k)[0] * nt, ny, dirT(k)[2] * nt], R = [P(f, h.a0 + 0.1, t + k * o, base + e), P(f, h.a1 - 0.1, t + k * o, base + e), P(f, h.a1 - 0.1, m, base + tall + up), P(f, h.a0 + 0.1, m, base + tall + up)]; B.of(L.slate); face(R, nn, SLATE, metres(l, g)); B.of(L.render); quoin(f, (h.a0 + h.a1) / 2, t + k * (o + 0.05), l - 0.3, base + e - 0.09, 0.11, 0.13, GUTTER);
      for (const z of [0, 1]) { const a = z ? h.a1 : h.a0, d = z ? 1 : -1, y = 0.22, th = 0.42, in_ = a - d * th, ou = a + d * 0.09; B.of(L.slab); const E = (aa: number, dy: number) => P(f, aa, t + k * 0.34, base + tall - (0.34 * up) / (w / 2) + dy), T = (aa: number, dy: number) => P(f, aa, m, base + tall + up + dy); face([E(ou, y), E(in_, y), T(in_, y), T(ou, y)], nn, COPE, [[0, 0], [th, 0], [th, g], [0, g]]); face([E(ou, -0.12), T(ou, -0.12), T(ou, y), E(ou, y)], dirA(d), COPE, [[0, 0], [g, 0], [g, 0.3], [0, 0.3]]); face([E(in_, -0.05), T(in_, -0.05), T(in_, y), E(in_, y)], dirA(-d), COPE, [[0, 0], [g, 0], [g, 0.3], [0, 0.3]]); face([E(ou, -0.12), E(in_, -0.12), E(in_, y), E(ou, y)], dirT(k), COPE, metres(th, 0.3)); }
    }
    // the two ends: a wall up to the ridge, in upright strips so the window can stand in the middle
    for (const z of [0, 1]) { const a = z ? h.a1 : h.a0, d = z ? 1 : -1, half = w / 2, c = Math.min(half, 3), top = (t: number) => tall + up * (1 - Math.abs(t - m) / half), big = great[z]; B.of(ly, ON.none); face([P(f, a, h.t0, y0), P(f, a, h.t1, y0), P(f, a, h.t1, base), P(f, a, h.t0, base)], dirA(d), foot, metres(w, base - y0));
      for (const [p0, p1] of [[-half, -c], [-c, 0], [0, c], [c, half]]) { if (p1 - p0 < 0.02) continue; const mid_ = Math.abs(p0 + p1) < c + 0.01; B.of(ly, big && mid_ ? ON.great : ON.none, c * 2, sd); face([P(f, a, m + p0, base), P(f, a, m + p1, base), P(f, a, m + p1, base + top(m + p1)), P(f, a, m + p0, base + top(m + p0))], dirA(d), wall, [[p0 + c, 0], [p1 + c, 0], [p1 + c, top(m + p1)], [p0 + c, top(m + p0)]]); }
      if (tall > 5) { B.of(L.slab); quoin(f, a + d * 0.05, m, 0.16, base + 0.55, 0.14, w, COPE); const y = base + tall + up + 0.2; quoin(f, a, m, 0.3, y - 0.05, 0.35, 0.3, COPE); quoin(f, a, m, 0.13, y + 0.3, 1.05, 0.14, COPE); quoin(f, a, m, 0.12, y + 0.9, 0.14, 0.62, COPE); } }
    B.of(L.slab); quoin(f, (h.a0 + h.a1) / 2, m, l - 0.8, base + tall + up - 0.06, 0.13, 0.22, grey(0.4));
  };
  const m0b = m(nave); hall(F, nave, H, rise, [true, true], wing, true);
  const X: Frame = { x: 0, z: 0, ax: -F.az, az: F.ax }; if (wing) { if (wing.t0 > nave.t0 - 1.6) wing.t0 = m0b; if (wing.t1 < nave.t1 + 1.6) wing.t1 = m0b; const ww = wing.a1 - wing.a0, up = Math.min(rise - 0.3, ww * 0.6); hall(X, { a0: wing.t0, a1: wing.t1, t0: -wing.a1, t1: -wing.a0 }, H - 0.05, up, [true, true], null, false); }
  // the door, in a porch of its own
  { const w = Math.min(3.4, W * 0.42), h: Hall = { a0: nave.a0 - 1.5, a1: nave.a0 + 0.3, t0: m(nave) - w / 2, t1: m(nave) + w / 2 }; const k = B.count; hall(F, h, 2.75, w * 0.55, [false, false], null, false); for (let i = k; i < B.count; i++) if (B.f[i * 4 + 1] === ON.church) B.f[i * 4 + 1] = ON.none; B.of(ly, ON.porch, w, sd); const top = (t: number) => 2.75 + w * 0.55 * (1 - Math.abs(t) / (w / 2)); for (const [p0, p1] of [[-w / 2, 0], [0, w / 2]]) face([P(F, h.a0 - 0.03, m(nave) + p0, base), P(F, h.a0 - 0.03, m(nave) + p1, base), P(F, h.a0 - 0.03, m(nave) + p1, base + top(p1)), P(F, h.a0 - 0.03, m(nave) + p0, base + top(p0))], [-F.ax, 0, -F.az], wall, [[p0 + w / 2, 0], [p1 + w / 2, 0], [p1 + w / 2, top(p1)], [p0 + w / 2, top(p0)]]); B.of(L.slab); quoin(F, h.a0 - 0.45, m(nave), 0.9, y0, base - y0 - 0.02, w * 0.8, COPE); }
  // a tower at the corner by the door, or on a small church a bell in a stone frame
  if (area > 300) {
    const t = Math.min(5.4, Math.max(3.2, W * 0.36)), side = sd * 7 % 1 < 0.5 ? -1 : 1, at = side < 0 ? nave.t0 - t * 0.12 : nave.t1 + t * 0.12, a = nave.a0 + t / 2 - 0.35, belfry = 7.2, low = H + rise * 0.5; B.of(ly); quoin(F, a, at, t, y0, base - y0 + low, t, wall); B.of(L.slab); quoin(F, a, at, t + 0.3, base + low - 0.12, 0.24, t + 0.3, COPE); quoin(F, a, at, t + 0.25, base + 0.55, 0.14, t + 0.25, COPE);
    B.of(ly, ON.church, t, sd); quoin(F, a, at, t - 0.1, base + low, belfry, t - 0.1, wall); const y = base + low + belfry; B.of(L.slab); quoin(F, a, at, t + 0.45, y - 0.15, 0.32, t + 0.45, COPE); for (const i of [-1, 1]) for (const j of [-1, 1]) { quoin(F, a + i * (t / 2 - 0.2), at + j * (t / 2 - 0.2), 0.55, y + 0.15, 1.1, 0.55, COPE); quoin(F, a + i * (t / 2 - 0.2), at + j * (t / 2 - 0.2), 0.62, y + 1.25, 1.3, 0.62, COPE, 0.02); for (const [di, dj] of [[0, 0]]) { B.of(ly); quoin(F, a + i * (t / 2 + di), at + j * (t / 2 + dj), 0.75, y0, base - y0 + low * 0.8, 0.75, wall); B.of(L.slab); quoin(F, a + i * t / 2, at + j * t / 2, 0.82, base + low * 0.8, 0.6, 0.82, COPE, 0.2); } }
    B.of(sd > 0.4 ? L.slate : L.slab); quoin(F, a, at, t * 0.86, y + 0.15, t * 2.7, t * 0.86, sd > 0.4 ? SLATE : COPE, 0.02); B.of(L.steel); quoin(F, a, at, 0.07, y + t * 2.68, 1.5, 0.07, GUTTER); quoin(F, a, at, 0.8, y + t * 2.68 + 0.95, 0.08, 0.07, GUTTER);
  }
  // whatever else is in the outline is lower: a sacristy, an aisle, a side porch
  const p = b.p, n = p.length, within = (x: number, z: number) => { const a = x * F.ax + z * F.az, t = -x * F.az + z * F.ax; for (const h of wing ? [nave, wing] : [nave]) if (a > h.a0 - 0.9 && a < h.a1 + 0.9 && t > h.t0 - 0.9 && t < h.t1 + 0.9) return true; return false; }; let loose = 0;
  for (let i = 0; i < n; i += 2) { const ax = p[i], az = p[i + 1], bx = p[(i + 2) % n], bz = p[(i + 3) % n], l = Math.hypot(bx - ax, bz - az); if (l < 0.3 || (within(ax, az) && within(bx, bz) && within((ax + bx) / 2, (az + bz) / 2))) continue; loose += l; const nx = (bz - az) / l, nz = -(bx - ax) / l, G = (x: number, z: number, y: number) => [x - s.ox, y, z - s.oz], low = 3.3, bays = Math.max(1, Math.round(l / 3)); B.of(ly); face([G(bx, bz, y0), G(ax, az, y0), G(ax, az, base), G(bx, bz, base)], [nx, 0, nz], foot, metres(l, base - y0)); B.of(ly, l > 2.4 ? ON.window : ON.none, l / bays, sd); face([G(bx, bz, base), G(ax, az, base), G(ax, az, base + low), G(bx, bz, base + low)], [nx, 0, nz], wall, metres(l, low)); B.of(L.slab).block((ax + bx) / 2 - s.ox, base + low - 0.1, (az + bz) / 2 - s.oz, l + 0.15, 0.28, 0.36, COPE, -Math.atan2(bz - az, bx - ax)); }
  if (loose > 2) { const pts: THREE.Vector2[] = []; for (let i = 0; i < n; i += 2) pts.push(new THREE.Vector2(p[i], p[i + 1])); B.of(L.gravel); const o = B.count; for (const g of pts) B.v(g.x - s.ox, base + 3.28, g.y - s.oz, 0, 1, 0, LEAD, g.x, g.y); for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) { const c = (pts[j].x - pts[i].x) * (pts[k].y - pts[i].y) - (pts[j].y - pts[i].y) * (pts[k].x - pts[i].x); if (c > 0) B.tri(o + i, o + k, o + j); else B.tri(o + i, o + j, o + k); } }
  return true;
}
const m = (h: Hall) => (h.t0 + h.t1) / 2;
