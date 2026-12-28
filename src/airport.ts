import * as THREE from 'three';
import type { World } from './data';
import type { Raw } from './grounds';
import { Build, col } from './build';
import { board } from './paint';
import { L, ON, shared } from './surface';

/** The land side of Knock airport, where the game starts: the car park, the front of the terminal and the way in. The map has only the buildings and the roads. */
const SIZE = 9, LANES = [1364, 1380.2, 1396.4, 1412.6, 1428.8, 1445], WAY = [-288, -270], EAST = -207, WEST = -369;

/** Adds tarmac and painted spaces to what the map gives. */
export function airportGround(raw: Raw) {
  const tar = (x0: number, z0: number, x1: number, z1: number) => { for (let x = x0; x < x1; x += SIZE) for (let z = z0; z < z1; z += SIZE) raw.tar.push([x, z, x + SIZE, z, x + SIZE, z + SIZE, x, z + SIZE].map((v) => v * 10)); };
  tar(WEST, 1359, EAST, 1467); tar(WAY[0], 1341, WAY[1], 1359); tar(-405, 1431, WEST, 1476); tar(-387, 1476, -324, 1521); tar(-387, 1521, -306, 1575); tar(-378, 1575, -288, 1692);
  for (const z of LANES) for (const s of [1, -1]) for (let x = WEST + 5; x < EAST - 4; x += 2.5) { if (x > WAY[0] - 1.5 && x < WAY[1] + 1.5) continue; raw.bays.push([x * 10, (z + (s > 0 ? 0 : 11.2)) * 10, s > 0 ? 0 : Math.PI]); }
  for (const [a, b] of [[WEST, WAY[0] - 2], [WAY[1] + 2, EAST]]) raw.walls.push([3, a * 10, 13562, b * 10, 13562]); raw.walls.push([1, (EAST + 2) * 10, 13562, (EAST + 2) * 10, 14690]);
}
/** The small buildings round the terminal are offices, stores and the fire station, not houses. */
export function airportHomes(w: World) {
  for (const b of w.buildings) { if (b.cx < -500 || b.cx > -170 || b.cz < 1360 || b.cz > 1620 || b.kind > 1) continue;
    if (Math.abs(b.cx + 379) < 12 && b.cz < 1425) { /* two that would stand in the middle of the car park, before the front of the terminal, become the huts where people pay */ const k = b.area > 200 ? 0.16 : 0.4; for (let i = 0; i < b.p.length; i += 2) { b.p[i] = b.cx + (b.p[i] - b.cx) * k; b.p[i + 1] = b.cz + (b.p[i + 1] - b.cz) * k; } b.area *= k * k; b.r *= k; }
    b.kind = b.area > 100 ? 2 : 4; b.floors = 1; }
}
/** Street lamps between the rows of the car park. */
export const airportLamps = () => { const l: [number, number, number][] = []; for (const z of [1364, 1396.4, 1428.8]) for (let x = WEST + 20; x < EAST; x += 32) if (x < WAY[0] - 3 || x > WAY[1] + 3) l.push([x, z - 2.7, 0]); /* and by the doors */ l.push([-389, 1433, 1.77], [-383, 1472, 1.77]); return l; };

type Put = (x: number, z: number, f: (b: Build, s: Build) => void, fat?: number) => void;
type Sign = (x: number, y: number, z: number, w: number, h: number, t: THREE.Texture, yaw: number) => THREE.Mesh;
const GLASS = col('#24404d'), FRAME = col('#d9dcdb'), DARK = col('#3a4247'), NAVY = '#17344f';
export function airport(w: World, put: Put, sign: Sign, paint: (x: number, z: number, b: Build) => void) {
  const hall = w.buildings.find((b) => Math.hypot(b.cx + 425, b.cz - 1496) < 6); if (!hall) return null;
  // the long wall that looks over the car park becomes the front of the terminal: glass in white frames, a canopy and the name
  const ax = -409, az = 1429, bx = -399, bz = 1479; let P = [ax, az, bx, bz]; { let best = 9; const p = hall.p; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, d = Math.min(Math.hypot(p[i] - ax, p[i + 1] - az) + Math.hypot(p[j] - bx, p[j + 1] - bz), Math.hypot(p[j] - ax, p[j + 1] - az) + Math.hypot(p[i] - bx, p[i + 1] - bz)); if (d < best) { best = d; P = Math.hypot(p[i] - ax, p[i + 1] - az) < 5 ? [p[i], p[i + 1], p[j], p[j + 1]] : [p[j], p[j + 1], p[i], p[i + 1]]; } } }
  const l = Math.hypot(P[2] - P[0], P[3] - P[1]), tx = (P[2] - P[0]) / l, tz = (P[3] - P[1]) / l, nx = tz, nz = -tx, mx = (P[0] + P[2]) / 2, mz = (P[1] + P[3]) / 2, turn = -Math.atan2(tz, tx), tall = Math.max(5, w.top(hall) - w.land(hall.cx, hall.cz) - 1.7), at = (u: number, o: number) => [tx * u + nx * o, tz * u + nz * o];
  put(mx, mz, (_, t) => {
    const box = (u: number, o: number, y: number, a: number, h: number, d: number, c: THREE.Color) => { const q = at(u, o); t.block(q[0], y, q[1], a, h, d, c, turn); }; const half = l / 2 - 1.2, n = Math.round((half * 2) / 2.4), step = (half * 2) / n, up = Math.min(tall - 1.5, 5.6);
    t.of(L.render, ON.trim); box(0, 0.12, 0, half * 2, up, 0.2, GLASS); box(0, 0.2, up, half * 2 + 0.6, tall - up + 0.35, 0.5, FRAME); box(0, 0.2, 0, half * 2 + 0.3, 0.28, 0.34, DARK);
    for (let i = 0; i <= n; i++) box(-half + i * step, 0.24, 0, 0.09, up, 0.16, FRAME); for (const y of [2.55, 4.1]) if (y < up) box(0, 0.24, y, half * 2, 0.08, 0.14, FRAME);
    for (const u of [-9.6, 9.6]) { box(u, 0.7, 0, 4.4, 2.75, 1.1, GLASS); box(u, 0.72, 2.7, 4.7, 0.22, 1.3, FRAME); for (const e of [-2.25, -0.75, 0, 0.75, 2.25]) box(u + e, 1.27, 0, e ? 0.09 : 0.05, 2.7, 0.06, FRAME); }
    t.of(L.steel, ON.trim); box(0, 2.6, 3.5, l + 1, 0.28, 5, FRAME); box(0, 5.05, 3.42, l + 1.1, 0.44, 0.16, col(NAVY)); t.of(L.steel); for (let u = -half + 1; u < half; u += 6.1) { const q = at(u, 4.6); t.block(q[0], 0, q[1], 0.18, 3.5, 0.18, DARK, turn); } t.of(L.slab); box(0, 2.4, -0.06, l + 2, 0.14, 4.6, new THREE.Color(0.42, 0.42, 0.41));
  });
  for (let u = -l / 2 + 2; u < l / 2; u += 6.1) { const q = at(u, 4.6); w.posts.add(mx + q[0] - 1, mz + q[1] - 1, mx + q[0] + 1, mz + q[1] + 1, { x: mx + q[0], z: mz + q[1], r: 0.2 }); }
  const name = board([{ t: 'Aerfort Chnoc Mhuire', s: 40, c: '#e8ecee', f: 'italic' }, { t: 'Ireland West Airport  Knock', s: 58, c: '#ffffff' }], 1024, 128, NAVY), y = w.land(mx, mz), q = at(0, 0.62); { const m = sign(mx + q[0], y + Math.min(tall - 0.2, 6.6), mz + q[1], 17, 2.1, name, Math.atan2(nx, nz)), k = m.material as THREE.MeshStandardMaterial; k.emissive.set('#ffffff'); k.emissiveMap = name; m.onBeforeRender = () => { k.emissiveIntensity = 0.12 + shared.night.value * 0.8; }; }
  // the hall inside, seen through the glass: lamps under the ceiling, the desks and people waiting. It and the name are lit after dark
  { const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const g = c.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, 128); sky.addColorStop(0, '#5d6a6c'); sky.addColorStop(0.3, '#8d9490'); sky.addColorStop(0.68, '#a39d8c'); sky.addColorStop(0.7, '#6d675c'); sky.addColorStop(1, '#4b4740'); g.fillStyle = sky; g.fillRect(0, 0, 1024, 128); let q = 7; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647);
    g.fillStyle = '#fff6dd'; for (let x = 6; x < 1024; x += 34) { g.fillRect(x, 14 + (x % 3), 20, 3); g.fillRect(x + 9, 27, 13, 2); } g.fillStyle = '#6a7376'; for (let x = 60; x < 1024; x += 190) g.fillRect(x, 20, 9, 74);
    for (let x = 90; x < 1000; x += 118) { g.fillStyle = '#1f4e6e'; g.fillRect(x, 40, 74, 11); g.fillStyle = '#dfe9ec'; g.fillRect(x + 6, 44, 38, 3); g.fillStyle = '#c9c2b0'; g.fillRect(x + 4, 74, 66, 18); g.fillStyle = '#7f7a6d'; g.fillRect(x + 4, 90, 66, 4); }
    for (let k = 0; k < 46; k++) { const x = r() * 1016, y = 70 + r() * 9, h = 32 + r() * 9; g.fillStyle = ['#2b3038', '#3a2f2c', '#48545e', '#6b3b34', '#33463c', '#7a7263'][(r() * 6) | 0]; g.fillRect(x, y + 6, 8, h * 0.45); g.fillRect(x + 1, y + 6 + h * 0.42, 2.6, h * 0.52); g.fillRect(x + 4.6, y + 6 + h * 0.42, 2.6, h * 0.52); g.fillStyle = '#b08a70'; g.beginPath(); g.arc(x + 4, y + 2, 3.1, 0, 7); g.fill(); if (r() < 0.4) { g.fillStyle = '#23272e'; g.fillRect(x + 11, y + h - 9, 7, 12); } }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const up = Math.min(tall - 1.5, 5.6), o = at(0, 0.235), m = sign(mx + o[0], w.land(mx, mz) + up / 2, mz + o[1], l - 2.6, up, t, Math.atan2(nx, nz)), glow = m.material as THREE.MeshStandardMaterial; glow.roughness = 0.12; glow.color.set('#5b666b'); glow.emissive.set('#ffffff'); glow.emissiveMap = t; m.onBeforeRender = () => { glow.emissiveIntensity = 0.1 + shared.night.value * 0.75; }; }
  // the sign by the road, and a covered way over from the car park
  put(-262, 1350, (b, t) => { t.of(L.stone).block(0, 0, 0, 7.4, 0.7, 0.9, new THREE.Color(0.5, 0.5, 0.48)); b.box(0, 0.7, 0, 7, 1.9, 0.3, col(NAVY)); }, 2.6); for (const s of [1, -1]) sign(-262, w.land(-262, 1350) + 1.65, 1350 + s * 0.17, 6.8, 0.85, name, s > 0 ? 0 : Math.PI);
  put(-383, 1454, (_, t) => { t.of(L.steel, ON.trim).block(0, 2.7, 0, 30, 0.16, 3.4, FRAME); t.of(L.steel); for (let x = -14; x <= 14; x += 4) for (const z of [-1.5, 1.5]) t.block(x, 0, z, 0.1, 2.7, 0.1, DARK); t.of(L.slab).block(0, -0.05, 0, 30, 0.21, 3.2, new THREE.Color(0.42, 0.42, 0.41)); });
  // the set-down in front of the doors: a kerbed footpath under the canopy, a crossing and a line of taxis
  put(mx, mz, (_, t) => { const box = (u: number, o: number, y: number, a: number, h: number, d: number, c: THREE.Color) => { const q = at(u, o); t.block(q[0], y, q[1], a, h, d, c, turn); };
    t.of(L.slab); box(0, 5.2, -0.1, l + 2, 0.24, 0.24, new THREE.Color(0.5, 0.5, 0.49)); t.of(L.render); t.of(L.steel); for (let u = -l / 2 + 3; u < l / 2 - 2; u += 3) if (Math.abs(u) > 4) box(u, 5, 0, 0.11, 0.95, 0.11, DARK); });
  { const R = new Build().of(L.tar, ON.paint), WHITE = new THREE.Color(0.9, 0.9, 0.86), YELLOW = new THREE.Color(0.8, 0.52, 0.06), line = (u: number, o: number, a: number, d: number, c: THREE.Color) => { const n = Math.ceil(a / 2); for (let k = 0; k < n; k++) { const v = [[k, -1], [k + 1, -1], [k + 1, 1], [k, 1]].map(([i, e]) => { const q = at(u - a / 2 + (i * a) / n, o + (e * d) / 2), x = mx + q[0], z = mz + q[1]; return R.v(x - mx, w.land(x, z) + 0.075, z - mz, 0, 1, 0, c, x, z); }); R.tri(v[0], v[1], v[2]); R.tri(v[0], v[2], v[3]); } };
    for (const o of [5.6, 5.85]) line(0, o, l, 0.1, YELLOW); for (let k = 0; k < 7; k++) line(-2.7 + k * 0.9, 8.6, 0.5, 5.4, WHITE); for (const e of [-1, 1]) { for (let k = 0; k < 4; k++) line(e * (6 + k * 5.2), 7.4, 0.1, 2.2, WHITE); line(e * 13.8, 8.5, 15.7, 0.1, WHITE); for (let k = 0; k < 6; k++) line(e * (5 + k * 3.6), 12.4, 1.8, 0.12, WHITE); }
    paint(mx, mz, R); }
  for (const e of [-1, 1]) for (let k = 0; k < 3; k++) { const q2 = at(e * (8.6 + k * 5.2), 7.4); w.bays.set('taxi' + e + k, [mx + q2[0], mz + q2[1], Math.atan2(tx, tz)]); }
  return hall;
}
/** Seats, bins and flowers outside the terminal. */
export const airportBits: [string, number, number, number][] = [['bench', -400.6, 1441, -1.37], ['bin', -400.2, 1444, 0], ['bench', -397.9, 1467, -1.37], ['bin', -397.7, 1470, 0], ['pot', -402.5, 1434, 0], ['pot', -396.5, 1474, 0]];
