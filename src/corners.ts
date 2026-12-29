import type { Edge, World } from './data';
import { clamp, lerp } from './util';

/** Where two streets meet, the kerb goes round the corner in an arc. C is its middle, on the footpath's side. */
export type Corner = { A: Edge; B: Edge; /** which side of each road, as its own line counts sides */ sa: number; sb: number; /** at which end of each road */ ea: boolean; eb: boolean; /** how far from the junction the bend begins */ da: number; db: number; x: number; z: number; r: number; /** the arc, from A's kerb to B's */ a0: number; turn: number; /** where the two kerbs would have met */ px: number; pz: number; /** the headings of the two roads out of the junction */ ha: number; hb: number };

/** The bends of the kerb at one junction, worked out the first time it is needed. */
export function corners(w: World, n: number): Corner[] {
  const known = w.bends.get(n); if (known) return known; const out: Corner[] = []; w.bends.set(n, out);
  const ways = w.out[n].filter((o) => o.e.cls !== 9 && o.e.a !== o.e.b).map((o) => { const end = o.e.b === n, q = w.point(o.e, end ? Math.max(o.e.len - 6, 0) : Math.min(6, o.e.len)), h = Math.atan2(q.z - w.nodes[n][1], q.x - w.nodes[n][0]); return { e: o.e, end, h }; }).sort((a, b) => a.h - b.h); if (ways.length < 2) return out;
  /** how far out along a road a place is, how far to one side, and which way that side is */
  const from = (v: { e: Edge; end: boolean }, s: number, x: number, z: number) => { const e = v.e, len = e.at[e.at.length - 1], a = w.along(e, x, z), q = w.point(e, a), g = v.end ? -1 : 1, nx = -q.dz * g * s, nz = q.dx * g * s; return { d: v.end ? len - a : a, off: (x - q.x) * nx + (z - q.z) * nz, nx, nz }; };
  for (let i = 0; i < ways.length; i++) {
    const A = ways[i], B = ways[(i + 1) % ways.length]; if (!A.e.walk || !B.e.walk || A.e === B.e) continue; const th = (B.h - A.h + Math.PI * 4) % (Math.PI * 2); if (th < 0.7 || th > 2.6) continue;
    const walk = Math.max(A.e.walk, B.e.walk); let r = walk + (th < 1.2 ? 1.4 : 2.4); const oa = A.e.w / 2 + r, ob = B.e.w / 2 + r, ta = (ob + oa * Math.cos(th)) / Math.sin(th); let x = w.nodes[n][0] + Math.cos(A.h) * ta - Math.sin(A.h) * oa, z = w.nodes[n][1] + Math.sin(A.h) * ta + Math.cos(A.h) * oa, p = null, q = null, ok = false;
    // both roads may bend, so close in on the place that is just as far from both
    for (let k = 0; k < 14; k++) { p = from(A, 1, x, z); q = from(B, -1, x, z); const ea = oa - p.off, eb = ob - q.off, D = p.nx * q.nz - p.nz * q.nx; if (Math.abs(D) < 0.3) break; if (Math.abs(ea) + Math.abs(eb) < 0.01) { ok = true; break; } const mx = (ea * q.nz - eb * p.nz) / D, mz = (p.nx * eb - q.nx * ea) / D, m = Math.min(1, 6 / Math.hypot(mx, mz)); x += mx * m; z += mz * m; }
    if (!ok || p.d < 0.5 || q.d < 0.5 || p.d > A.e.len * 0.6 - 1 || q.d > B.e.len * 0.6 - 1 || p.d > 30 || q.d > 30) continue;
    const a0 = Math.atan2(-p.nz, -p.nx); let turn = Math.atan2(-q.nz, -q.nx) - a0; while (turn > Math.PI) turn -= Math.PI * 2; while (turn < -Math.PI) turn += Math.PI * 2; const D = p.nx * q.nz - p.nz * q.nx, px = x + (-r * q.nz + r * p.nz) / D, pz = z + (-p.nx * r + q.nx * r) / D;
    out.push({ A: A.e, B: B.e, sa: A.end ? -1 : 1, sb: B.end ? 1 : -1, ea: A.end, eb: B.end, da: p.d, db: q.d, x, z, r, a0, turn, px, pz, ha: A.h, hb: B.h });
  }
  return out;
}

/** Is this place on the bit of road that the bend of a kerb leaves open? */
export function inBend(w: World, x: number, z: number) {
  const near = w.roads.at(x, z); if (!near) return false; const seen = new Set<number>();
  for (const q of near) for (const n of [q.e.a, q.e.b]) { if (seen.has(n)) continue; seen.add(n); for (const c of w.bends.get(n) || []) { if (Math.hypot(x - c.x, z - c.z) < c.r) continue; const a = Math.atan2(z - c.z, x - c.x); let t = a - c.a0; while (t > Math.PI) t -= Math.PI * 2; while (t < -Math.PI) t += Math.PI * 2; if (Math.hypot(x - c.px, z - c.pz) < c.r && t * Math.sign(c.turn) > 0 && Math.abs(t) < Math.abs(c.turn)) return true; } }
  return false;
}

/** How far along a road its footpath runs on one side, between the bends at its two ends. */
export function between(w: World, e: Edge, side: number) {
  const len = e.at[e.at.length - 1]; let a = 0, b = len;
  for (const c of corners(w, e.a)) { if (c.A === e && !c.ea && c.sa === side) a = Math.max(a, c.da); if (c.B === e && !c.eb && c.sb === side) a = Math.max(a, c.db); }
  for (const c of corners(w, e.b)) { if (c.A === e && c.ea && c.sa === side) b = Math.min(b, len - c.da); if (c.B === e && c.eb && c.sb === side) b = Math.min(b, len - c.db); }
  return [a, b];
}

/** The height of a road's surface beside a place, as its own strips are drawn. */
export function level(w: World, e: Edge, x: number, z: number) {
  const s = w.along(e, x, z), q = w.point(e, s); let i = 0; while (i < e.at.length - 2 && e.at[i + 1] < s) i++;
  const y = q.y > w.land(q.x, q.z) + 0.3 ? q.y : Math.max(w.land(x, z), lerp(q.y, w.land(x, z), 0.6)); return y + lerp(e.up[i], e.up[i + 1], clamp((s - e.at[i]) / (e.at[i + 1] - e.at[i] || 1), 0, 1));
}

/** Looking this way from a junction, does one road simply run on into the next, so that their footpaths meet by themselves? */
export function straight(w: World, n: number, h: number) {
  const T = Math.PI * 2, l = w.out[n].filter((o) => o.e.cls !== 9).map((o) => { const e = o.e, q = w.point(e, e.b === n ? Math.max(e.len - 6, 0) : Math.min(6, e.len)); return { e, h: (Math.atan2(q.z - w.nodes[n][1], q.x - w.nodes[n][0]) - h + T * 2) % T }; }).sort((a, b) => a.h - b.h); if (l.length < 2) return false;
  const a = l[0], b = l[l.length - 1]; return a.e.walk === b.e.walk && Math.abs(a.e.w - b.e.w) < 0.25 && Math.abs(T - b.h + a.h - Math.PI) < 0.07;
}
