import * as THREE from 'three';
import type { Game } from './game';
import type { Car } from './vehicles';
import { keep, save } from './save';
import { dist } from './util';

/** Speed check vans at the side of the main roads. The faster you go past, the better your medal. */
export const TRAPS: { id: string; name: string; at: [number, number] }[] = [
  { id: 'airport', name: 'Airport road', at: [-620, 2700] }, { id: 'curryroad', name: 'Charlestown to Curry', at: [900, -2300] }, { id: 'curry', name: 'North of Curry', at: [2570, -6985] }, { id: 'tubber', name: 'Outside Tubbercurry', at: [3700, -8900] },
  { id: 'achonry', name: 'Past Tubbercurry', at: [6900, -12600] }, { id: 'halfway', name: 'Halfway to Sligo', at: [10500, -16200] }, { id: 'balla', name: 'Outside Ballinacarrow', at: [14300, -18300] }, { id: 'colloo', name: 'Near Collooney', at: [18000, -22600] },
  { id: 'bally', name: 'Ballysadare', at: [19300, -26000] }, { id: 'sligo', name: 'Into Sligo', at: [20500, -30800] }, { id: 'strand', name: 'Strandhill road', at: [16000, -34600] }, { id: 'rosses', name: 'Rosses Point road', at: [17600, -36800] },
];
/** Kilometres an hour for bronze, silver and gold. */
export const SPEEDS = [90, 120, 150];
const MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 20, 40, 80];
export const topOf = (id: string) => save.best['cam-' + id] || 0;
export const rank = (v: number) => SPEEDS.filter((s) => v >= s).length;
export const camMedal = (id: string) => MEDAL[rank(topOf(id))];
type Site = { id: string; name: string; x: number; z: number; dx: number; dz: number; vx: number; vz: number; yaw: number; w: number; van: Car; kit: THREE.Group; was: number; cool: number };
export class Traps {
  list: Site[] = []; private light = 0; private board: THREE.Material; private sheet: HTMLElement;
  constructor(private G: Game) {
    for (const t of TRAPS) {
      /* a straight stretch with room beside it, close to where it is wanted */ let best: Site = null, bs = 1e9;
      const n = G.w.nearest(t.at[0], t.at[1], 900, (e) => e.cls <= 2 && e.town < 0 && !e.round && e.len > 160) || G.w.nearest(t.at[0], t.at[1], 900, (e) => e.cls <= 3 && !e.round && e.len > 160); if (!n) { console.error('No road for the speed van', t.name); continue; }
      for (let s = 60; s < n.e.len - 60; s += 20) { const q = G.w.point(n.e, s), a = G.w.point(n.e, s - 50), b = G.w.point(n.e, s + 50), o = n.e.w / 2 + 1.05, f = 1, x = q.x + q.dz * o * f, z = q.z - q.dx * o * f; const bend = 1 - (a.dx * b.dx + a.dz * b.dz), d = Math.abs(dist(q.x, q.z, t.at[0], t.at[1])) / 900, bad = [-6, -3, 0, 3, 6].some((k) => G.w.onRoad(x + q.dx * k, z + q.dz * k, -0.4)) ? 9 : 0; if (bend * 6 + d + bad < bs) { bs = bend * 6 + d + bad; best = { id: t.id, name: t.name, x: q.x, z: q.z, dx: q.dx, dz: q.dz, vx: x, vz: z, yaw: Math.atan2(q.dx, q.dz), w: n.e.w, van: null, kit: null, was: 0, cool: 0 }; } }
      if (best) this.list.push(best);
    }
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#f2c21a'; g.fillRect(0, 0, 256, 256); g.strokeStyle = g.fillStyle = '#15181a'; g.lineWidth = 8; g.strokeRect(10, 10, 236, 236); g.fillRect(58, 60, 112, 66); g.fillRect(84, 44, 40, 20); g.fillRect(170, 76, 30, 34); g.fillStyle = '#f2c21a'; g.beginPath(); g.arc(114, 93, 24, 0, 7); g.fill(); g.fillStyle = '#15181a'; g.beginPath(); g.arc(114, 93, 14, 0, 7); g.fill(); g.font = '700 44px "Barlow Condensed",Arial,sans-serif'; g.textAlign = 'center'; g.fillText('SPEED', 128, 176); g.fillText('CHECK', 128, 222); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.board = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 });
    this.sheet = document.createElement('div'); this.sheet.id = 'snap'; document.getElementById('hud').parentElement.append(this.sheet);
  }
  get open() { return save.done.includes('chips'); }
  get golds() { return this.list.filter((s) => topOf(s.id) >= SPEEDS[2]).length; }
  marks() { return this.open ? this.list.map((s) => ({ x: s.x, z: s.z, c: '#b98a00', t: 'S' })) : []; }
  /** A folding board behind the van, a camera on three legs in front of it, and cones. */
  private kitOf(s: Site) {
    const G = this.G, g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#2a2e31', roughness: 0.5, metalness: 0.5 }), y = (x: number, z: number) => G.w.land(x, z), put = (o: THREE.Object3D, a: number, u: number, h: number) => { const x = s.vx + s.dx * a + s.dz * u, z = s.vz + s.dz * a - s.dx * u; o.position.set(x, y(x, z) + h, z); o.rotation.y = s.yaw; g.add(o); return o; };
    for (const f of [-1, 1]) { const b = put(new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.98, 0.025), [steel, steel, steel, steel, this.board, this.board]), -5.6 + f * 0.17, 0.1, 0.5); b.rotation.order = 'YXZ'; b.rotation.x = -f * 0.17; }
    put(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.34), steel), 3.9, 0, 1.28); put(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 16).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#0a0f1a', roughness: 0.1, metalness: 0.6 })), 3.71, 0, 1.28); for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.26, 6), steel), h = new THREE.Group(); leg.position.set(0, 0.6, 0.2); leg.rotation.x = -0.32; h.add(leg); put(h, 3.9, 0, 0); h.rotation.y = a; }
    g.traverse((o) => { o.castShadow = true; }); G.scene.add(g); return g;
  }
  tick(dt: number) {
    const G = this.G, me = G.car; if (this.light > 0) { this.light = Math.max(0, this.light - dt * 3.2); this.sheet.style.opacity = String(this.light); }
    for (const s of this.list) {
      const d = dist(s.x, s.z, G.px, G.pz), on = this.open && d < 330; if (on && !s.kit) { s.kit = this.kitOf(s); s.van = G.traffic.add('van', s.vx, s.vz, s.yaw, '#e9ebea'); s.van.keep = true; s.van.parked = true; s.was = 0; } else if (!on && s.kit && d > 360) { G.scene.remove(s.kit); s.kit.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); s.kit = null; if (s.van !== me && G.traffic.cars.includes(s.van)) G.traffic.drop(s.van); else if (s.van) s.van.keep = false; s.van = null; }
      s.cool -= dt; if (!s.kit || !me || me.flying || d > 60) { s.was = 0; continue; }
      const a = (G.px - s.x) * s.dx + (G.pz - s.z) * s.dz, side = Math.abs((G.px - s.x) * s.dz - (G.pz - s.z) * s.dx), was = s.was; s.was = a; if (!was || was * a > 0 || s.cool > 0 || side > s.w / 2 + 3 || me === s.van || me.speed < 6) continue; s.cool = 6; this.snap(s, Math.round(me.speed * 3.3));
    }
  }
  private snap(s: Site, v: number) {
    const G = this.G, had = topOf(s.id), r0 = rank(had), r = rank(v), best = v > had; this.light = 0.75; this.sheet.style.opacity = '.75'; G.sound.play('snap'); let win = 0; if (best) { save.best['cam-' + s.id] = v; if (r > r0) win = PAY[r] - PAY[r0]; save.money += win; keep(); }
    const next = SPEEDS[r], all = r > r0 && r === 3 && this.golds === this.list.length; if (all) { save.money += 500; keep(); }
    if (r && r <= r0) G.reward('Say cheese!', 2 + r, 0.25 * r);
    if (all) G.hud.big('Fastest in the west!', 'Gold at every speed van  +€500', 4); else if (r > r0) { G.hud.big(`${v} km/h`, `${MEDAL[r][0].toUpperCase() + MEDAL[r].slice(1)} at ${s.name}  +€${win}${next ? `  ${next} for ${MEDAL[r + 1]}` : ''}`, 2.6); G.sound.play('win'); G.puffs.confetti(G.px, G.py + 2, G.pz, r * 14); }
    else G.hud.note(best ? `<b>${v} km/h.</b> ${had ? 'Your best here yet!' : 'Smile!'}${next ? ` ${next} gets you ${MEDAL[r + 1]}.` : ''}` : `<b>${v} km/h.</b> Your best here is ${had}.${next && r0 < 3 ? ` ${SPEEDS[r0]} gets you ${MEDAL[r0 + 1]}.` : ''}`, 3.4);
  }
}
