import type { Building, World } from './data';
import { col } from './build';
import { hash } from './util';
import { TRADES } from './paint';

/**
 * Charlestown as it really is. The streets and the outline of every building come from the map; this says which doors
 * are shops and pubs, and how the fronts look that could be seen in photographs. Signs say the trade, not the owner's name.
 * Anything not listed is a house, in the pale paint most of the town wears.
 */
type Trade = (typeof TRADES)[number][0];
export type Front = { wall?: string; trim?: string; edge?: string; sign?: Trade; hip?: boolean; dash?: boolean; coping?: string; big?: boolean };
/** [x, z of the middle of the building, how it looks, how sure: seen in a photograph or only listed as a business] */
const FRONTS: [number, number, Front, 'seen' | 'listed'][] = [
  // the square
  [-32, -17, { wall: '#a9c6d6', trim: '#2a3a46', edge: '#e6e5df', sign: 'BAR' }, 'seen'],
  [-18, -13, { wall: '#e9e8e3', trim: '#8f8b9b', edge: '#3c3f45', sign: 'SHOP' }, 'seen'],
  [15, -30, { wall: '#e6d3cd', trim: '#15120f', edge: '#5e1a26', sign: 'BAR & LOUNGE' }, 'seen'],
  [24, -27, { wall: '#93ab52', trim: '#24468f', edge: '#eceae2' }, 'seen'],
  [33, -31, { trim: '#1f5a45', sign: 'PHARMACY' }, 'listed'],
  [61, -34, { trim: '#3a2f3d', sign: 'HAIR STUDIO' }, 'listed'],
  [71, -37, { trim: '#5b3f28', sign: 'FLOORS & DOORS' }, 'listed'],
  [61, -67, { trim: '#1c2c47', sign: 'BAR' }, 'listed'],
  [31, -74, { trim: '#a4858b', sign: 'CAKES' }, 'listed'],
  [17, -76, { trim: '#23384a', sign: 'PROPERTY' }, 'listed'],
  [-2, 28, { trim: '#7a2a1d', sign: 'TAKE AWAY' }, 'listed'],
  [6, -21, {}, 'listed'],
  // Main Street
  [-40, -53, { trim: '#4a1f1a', sign: 'BAR' }, 'listed'],
  [-36, -69, { trim: '#a3231d', sign: 'CHIPS & PIZZA' }, 'listed'],
  [1, -81, { trim: '#1f3b2c', sign: 'BAR & OFF LICENCE' }, 'listed'],
  [1, -100, { trim: '#1d5c40', sign: 'PHARMACY' }, 'listed'],
  [-50, -103, { trim: '#1f3f77', sign: 'HARDWARE' }, 'listed'],
  [-11, -106, { trim: '#2c3a34', sign: 'BISTRO' }, 'listed'],
  [-44, -108, { trim: '#26262b', sign: 'BOUTIQUE' }, 'listed'],
  [-12, -117, { trim: '#5a4470', sign: 'SEWING' }, 'listed'],
  [-15, -143, { trim: '#20242b', sign: 'BARBER' }, 'listed'],
  [-38, -180, { trim: '#96281f', sign: 'TAKE AWAY' }, 'listed'],
  [-5, -234, { trim: '#a5281f', sign: 'FOOD STORE' }, 'listed'],
  [-10, -322, { trim: '#1d5c40', sign: 'POST OFFICE' }, 'listed'],
  // Chapel Street
  [-53, 1, { trim: '#3a2c22', sign: 'RESTAURANT' }, 'listed'],
  [-107, 6, { trim: '#1f4f34', sign: 'FOOD STORE' }, 'listed'],
  [-131, 32, { wall: '#e6dfca', trim: '#6d5b52', edge: '#8d7e76', dash: true }, 'seen'],
  [-342, 197, { trim: '#1f4f34', sign: 'FOOD STORE' }, 'listed'],
  // Barrack Street
  [188, -43, { trim: '#4a1f1a', sign: 'RESTAURANT' }, 'listed'],
  [240, -18, { wall: '#ece8dc', trim: '#a57f3e', edge: '#d8d2c2', big: true }, 'seen'],
  [295, -41, { wall: '#eeede8', trim: '#2f63a5', edge: '#eeede8', hip: true, dash: true, coping: '#9dbfd6' }, 'seen'],
  // Ballyhaunis Road
  [107, 376, { trim: '#1f4f34', sign: 'FOOD STORE' }, 'listed'],
];
/** Most of the town is white, cream or pale grey, with a coloured house here and there. */
const PALE = ['#e8e6df', '#e6dfca', '#dfd9c8', '#e9e8e4', '#d9dad6', '#e4dcc3', '#ddd6cb', '#ebe7dc'].map(col), TINT = ['#b9cdd6', '#c3cdb2', '#e2cf9c', '#dcc0b4', '#b8bfc9', '#d3c39d'].map(col), EDGES = ['#8d7e76', '#2a3350', '#4a4d52', '#6d5b52', '#d9d7cf', '#3e5a48', '#7f8a90'].map(col);
export type Look = Front & { street: boolean; /** a house in a row in one of the other towns: the shape of a terrace, but its own paint */ kin?: boolean };
const LOOKS = new Map<number, Look>();

/** Market Square, inside the ring of terraces: paved from wall to wall, with the roads crossing it. */
const SQUARE = [-38, -128, -33, -60, -42, -36, -32, -21, 9, -31, 46, -45, 47, -61, 25, -62, 5, -75, -9, -95, -16, -128];
export function inSquare(x: number, z: number) { let c = false; const p = SQUARE; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }

/** Goes over the buildings once, when the map is read: which are shops, which are houses, and which stand on the footpath. */
export function settle(w: World) {
  const near = w.buildings.filter((b) => Math.hypot(b.cx, b.cz) < 620 && (b.kind < 2 || b.area < 900)), used = new Set<number>();
  for (const [x, z, f] of FRONTS) {
    let best: Building | null = null, d = 4; for (const b of near) { const e = Math.hypot(b.cx - x, b.cz - z); if (e < d) { d = e; best = b; } }
    if (!best || used.has(best.i)) { console.error('Charlestown: no building at', x, z); continue; }
    used.add(best.i); best.kind = f.sign ? 1 : 0; best.floors = 2; LOOKS.set(best.i, { ...f, street: !f.hip && !f.big });
  }
  for (let x = -44; x < 50; x += 2) for (let z = -130; z < -18; z += 2) if (inSquare(x, z)) w.laid.add(x - 2, z - 2, x + 2, z + 2, { ax: x, az: z, bx: x + 0.01, bz: z, r: 1.5 });
  for (const b of near) {
    if (b.kind > 1 || used.has(b.i)) continue; const main = Math.abs(b.cx + 20) < 45 && b.cz < -40 && b.cz > -260; b.kind = 0; if (b.area < 45 || Math.hypot(b.cx, b.cz) > 420) continue; let gap = 99, big = false;
    for (let i = 0; i < b.p.length; i += 2) for (const h of [0, 0.5]) { const j = (i + 2) % b.p.length, r = w.nearest(b.p[i] + (b.p[j] - b.p[i]) * h, b.p[i + 1] + (b.p[j + 1] - b.p[i + 1]) * h, 30, (e) => e.cls < 8); if (r && r.d - r.e.w / 2 < gap) { gap = r.d - r.e.w / 2; big = r.e.cls <= 3; } }
    if (gap > (main ? 12 : big ? 11 : 6)) continue; b.floors = 2; LOOKS.set(b.i, { street: true });
  }
  for (const b of w.buildings) {
    if (b.kind > 1 || b.area < 45 || LOOKS.has(b.i) || Math.hypot(b.cx, b.cz) < 620) continue; const t = w.town(b.cx, b.cz); if (t.d > 0 || t.t.name === 'Knock Airport') continue; let gap = 99;
    for (let i = 0; i < b.p.length && gap > 5; i += 2) { const j = (i + 2) % b.p.length, r = w.nearest((b.p[i] + b.p[j]) / 2, (b.p[i + 1] + b.p[j + 1]) / 2, 24, (e) => e.cls < 8); if (r) gap = Math.min(gap, r.d - r.e.w / 2); }
    if (gap <= 5) LOOKS.set(b.i, { street: true, kin: true });
  }
}
export const lookOf = (b: Building) => LOOKS.get(b.i);
/** The paint on one front: the wall, and the bands and corners round it. */
export function paintOf(b: Building, l: Look, k = 0) {
  const r = hash(b.i, 500 + k), set = r < 0.76 ? PALE : TINT, wall = l.wall ? col(l.wall) : set[(hash(b.i, 520 + k) * set.length) | 0], edge = l.edge ? col(l.edge) : hash(b.i, 540 + k) < 0.55 ? EDGES[(hash(b.i, 560 + k) * EDGES.length) | 0] : null;
  return { wall, edge };
}
export const signOf = (l: Look) => TRADES.findIndex((t) => t[0] === l.sign);
/** Which of the photographed rooms suits a trade: 0 a bar, 1 a cafe, 2 shelves and a counter, 3 a dining room. Gives the building's own number for the wall shader. */
const ROOM: Record<string, number> = { BAR: 0, 'BAR & LOUNGE': 0, 'BAR & OFF LICENCE': 0, BISTRO: 1, CAKES: 1, BARBER: 1, 'HAIR STUDIO': 1, RESTAURANT: 3, 'TAKE AWAY': 3, 'CHIPS & PIZZA': 3 };
export function roomSeed(sign: string, from: number) { const want = ROOM[sign] ?? 2; for (let i = 0; i < 255; i++) { const k = 1 + ((from + i) % 254), f = ((k / 255) * 17.3 % 1) * 4; if (Math.floor(f) === want && f % 1 > 0.12 && f % 1 < 0.88 && Math.floor((((k / 255) * 93.7) % 1) * 2) === sign.charCodeAt(2) % 2) return k / 255; } return 0.5; }
/** The big sheds of the town that are shops: what the sign over the glass says. Other sheds have none. */
const SHEDS: [number, number, Trade][] = [[-51, -155, 'FOOD STORE'], [87, 379, 'TAKE AWAY']];
export function shedSign(b: Building) { if (Math.hypot(b.cx, b.cz) > 620) return undefined; const q = SHEDS.find((t) => Math.hypot(t[0] - b.cx, t[1] - b.cz) < 4); return q ? TRADES.findIndex((t) => t[0] === q[2]) : -1; }
