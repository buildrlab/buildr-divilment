import * as THREE from 'three';
import type { Game } from './game';
import { SPECS } from './vehicles';
import { somebody } from './people';
import { race, type Job } from './missions';
import { keep, save } from './save';
import { clamp, dist, rng } from './util';

/** Races between towns, on the roads as they really run. Everybody turns up in whatever you are driving, so a tractor race is as fair as a car race. */
export interface Run { id: string; name: string; at: [number, number][]; laps?: number }
export const RUNS: Run[] = [
  { id: 'square', name: 'Twice round Charlestown', at: [[307, 45], [-169, 130], [-104, 25], [307, 45], [-169, 130], [-104, 25], [307, 45]] },
  { id: 'curry', name: 'Charlestown to Curry', at: [[170, -520], [1435, -4303]] },
  { id: 'knock', name: 'The road to the airport', at: [[-250, 560], [-1099, 5480]] },
  { id: 'tubber', name: 'The road to Tubbercurry', at: [[1620, -4900], [4256, -9900]] },
  { id: 'bala', name: 'The road to Collooney', at: [[15650, -19400], [19842, -24400]] },
  { id: 'colloo', name: 'Collooney to Ballysadare', at: [[19800, -24800], [18660, -27300]] },
  { id: 'strand', name: 'The road to Strandhill', at: [[19700, -34700], [12800, -34138]] },
  { id: 'rosses', name: 'The road to Rosses Point', at: [[20700, -35100], [14900, -38100]] },
];
const MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 40, 80, 150], OUT = 420;
export const clockOf = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export const medal = (id: string) => MEDAL[save.best['medal-' + id] || 0] || '';
export const bestOf = (id: string) => save.best['run-' + id] || 0;

type Placed = Run & { x: number; z: number; yaw: number; w: number; pts: [number, number][]; arch: THREE.Group };
export class Runs {
  list: Placed[] = []; private end: THREE.Group; private mats: THREE.Material[]; private last: Run = null;
  constructor(private G: Game) {
    const banner = (t: string) => { const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#f2f1ec'; x.fillRect(0, 0, 1024, 128); x.fillStyle = '#15181a'; for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 && (i < 8 || i > 23)) x.fillRect(i * 32, j * 32, 32, 32); x.fillStyle = '#a3161f'; x.fillRect(256, 0, 512, 128); x.fillStyle = '#fff'; x.font = '700 104px "Barlow Condensed",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 512, 70, 480); const q = new THREE.CanvasTexture(c); q.colorSpace = THREE.SRGBColorSpace; q.anisotropy = 8; return new THREE.MeshStandardMaterial({ map: q, roughness: 0.85, side: THREE.FrontSide }); };
    this.mats = [banner('RACE START'), banner('FINISH'), new THREE.MeshStandardMaterial({ color: '#9aa1a4', roughness: 0.4, metalness: 0.7 }), new THREE.MeshStandardMaterial({ color: '#b3202a', roughness: 0.7 })];
    for (const r of RUNS) {
      const pts = r.at.map(([x, z]) => { const n = G.w.nearest(x, z, 300, (e) => e.cls < 4) || G.w.nearest(x, z, 300, (e) => e.cls < 6) || G.w.nearest(x, z, 400, (e) => e.cls < 8); return [n.x, n.z] as [number, number]; }), full = G.w.route(pts[0][0], pts[0][1], pts[1][0], pts[1][1]); let way = full; if (!way) { console.error('No road for the race', r.name); continue; }
      /* four and a half kilometres is long enough for anybody: start that far from the finish */ if (pts.length === 2) { let i = way.length - 2, L = 0; while (i > 1 && L < 4500) { L += dist(way[i], way[i + 1], way[i - 2], way[i - 1]); i -= 2; } if (i > 1) { pts[0] = [way[i], way[i + 1]]; way = way.slice(i); } } let k = 0; while (k + 2 < way.length - 2 && dist(way[k], way[k + 1], pts[0][0], pts[0][1]) < 9) k += 2; const yaw = Math.atan2(way[k] - pts[0][0], way[k + 1] - pts[0][1]), n = G.w.nearest(pts[0][0], pts[0][1], 40); this.list.push({ ...r, x: pts[0][0], z: pts[0][1], yaw, w: n ? n.e.w : 6, pts, arch: null });
    }
  }
  /** Two poles and a banner across the road. */
  private arch(x: number, z: number, yaw: number, w: number, m: THREE.Material) {
    const g = new THREE.Group(), W = w + 2.6, H = 5.6; for (const s of [-1, 1]) { const px = x + Math.cos(yaw) * s * W * 0.5, pz = z - Math.sin(yaw) * s * W * 0.5, y = this.G.w.land(px, pz) - 0.3, top = this.G.w.floor(x, z) + H - y, p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, top, 12).translate(0, top / 2, 0), this.mats[2]), f = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.5, 16), this.mats[3]); p.position.set(px, y, pz); f.position.set(px, y + 0.5, pz); g.add(p, f); }
    for (const back of [0, Math.PI]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(W, W / 8, 16, 1), m); const p = b.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 0.16 * (1 - (2 * p.getX(i) / W) ** 2)); b.position.set(x, this.G.w.floor(x, z) + H - W / 16 - 0.1, z); b.rotation.y = yaw + back; b.geometry.computeVertexNormals(); g.add(b); }
    g.traverse((o) => { o.castShadow = true; }); this.G.scene.add(g); return g;
  }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? this.list.map((r) => ({ x: r.x, z: r.z, c: '#f2f1ec', t: 'R' })) : []; }
  near() {
    const G = this.G; if (!this.open) return null; const c = G.car; if (c && (c.flying || c.kind === 'boat' || c.kind === 'plane' || c.speed > 7 || c.fuse > 0)) return null;
    for (const r of this.list) if (dist(r.x, r.z, G.px, G.pz) < 13) return { icon: 'flag', short: 'Race', text: `Race: ${r.name}${bestOf(r.id) ? `. Your best ${clockOf(bestOf(r.id))}` : ''}`, go: () => this.start(r) }; return null;
  }
  tick() { const G = this.G; for (const r of this.list) { const on = this.open && dist(r.x, r.z, G.px, G.pz) < OUT; if (on && !r.arch) r.arch = this.arch(r.x, r.z, r.yaw, r.w, this.mats[0]); else if (!on && r.arch) { this.drop(r.arch); r.arch = null; } } }
  private drop(g: THREE.Group) { this.G.scene.remove(g); g.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
  start(r: Placed | Run) {
    const G = this.G, p = this.list.find((q) => q.id === r.id); if (!p || G.missions.run) return; if (G.car?.mount) G.leave(true); if (!G.car) G.call('hatch'); const me = G.car; me.hp = Math.max(me.hp ?? 100, 70); const k = me.kind, S = SPECS[k], golds = this.list.filter((q) => save.best['medal-' + q.id] === 3).length, had = save.best['medal-' + p.id] || 0, hard = (save.easy ? 0 : 0.05) + Math.min(0.06, golds * 0.01) + (had === 3 ? 0.03 : 0), rnd = rng(p.id.length * 31 + (save.lifts % 7)); let t = 0;
    const [ax, az] = p.pts[p.pts.length - 1], n = G.w.nearest(ax, az, 60); this.last = p; let way = G.w.route(...p.pts[p.pts.length - 2], ax, az), j = way.length - 4; while (j > 0 && dist(way[j], way[j + 1], ax, az) < 9) j -= 2; if (this.end) this.drop(this.end); this.end = dist(ax, az, p.x, p.z) < 12 ? null : this.arch(ax, az, Math.atan2(ax - way[j], az - way[j + 1]), n ? n.e.w : 6, this.mats[1]);
    const names = ['Packie', 'Small Dan', 'Aunty Pat'], pace = [0.82, 0.74, 0.66]; const step = race(G, p.pts, names.map((name, i) => ({ k, name, pace: pace[i] + hard, look: somebody(rnd) })), p.name, () => me, { free: true, lead: [8, 30, 58].map((v) => v - hard * 220), time: (v) => (t = v) });
    const tick = step.tick; step.tick = (dt) => { tick(dt); if (!G.traffic.cars.includes(me) || me.fuse > 0) step.fail = `Your ${S.name.toLowerCase()} is wrecked`; };
    const job: Job = { id: 'race', name: p.name, icon: '🏁', who: '', look: null, at: [p.x, p.z], pay: 0, hello: [], steps: () => [step] };
    G.missions.special(job, (place) => this.done(p, place, t), () => this.card(p, 'Not this time', step.fail || ''));
  }
  private done(p: Placed, place: number, t: number) {
    const G = this.G, m = Math.max(0, 4 - place), had = save.best['medal-' + p.id] || 0, was = bestOf(p.id), first = !was || t < was; if (first) save.best['run-' + p.id] = Math.round(t * 10) / 10; const win = Math.max(0, PAY[m] - PAY[had]); if (m > had) save.best['medal-' + p.id] = m; save.money += win; keep(); if (m) { G.sound.play('win'); G.puffs.confetti(G.px, G.py + 2.5, G.pz, m * 30); } else G.sound.play('lose');
    G.hud.big(['', 'You won!', 'Second!', 'Third!', 'Fourth'][place], m ? `${MEDAL[m][0].toUpperCase() + MEDAL[m].slice(1)} medal  ${clockOf(t)}${win ? `  +€${win}` : ''}` : clockOf(t), 3); this.card(p, ['', 'You won!', 'Second place', 'Third place', 'Fourth place'][place], `Your time was <b>${clockOf(t)}</b>.${first && was ? ` That beats your old best of ${clockOf(was)}!` : was && !first ? ` Your best is ${clockOf(was)}.` : ''}`, m);
  }
  private card(p: Run, title: string, text: string, m = 0) {
    const G = this.G; setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:18dvh;text-align:center">${m ? `<i class="medal ${MEDAL[m]}">${4 - m}</i>` : ''}<h2 style="margin:4px">${title}</h2><p>${p.name}. ${text}</p><div class="row"><button class="go" id="again">Race again</button><button class="bt" id="nah">Drive on</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.again(p); }; document.getElementById('nah').onclick = () => { shut(); if (this.end) { this.drop(this.end); this.end = null; } }; document.getElementById('again').focus(); }, m ? 2600 : 1900);
  }
  again(r: Run) { const G = this.G, p = this.list.find((q) => q.id === r.id), k = G.car?.kind; G.fade(() => { G.busy = false; G.guards.clear(); G.jump(p.x, p.z, p.yaw, !!G.car && !(G.car.fuse > 0)); if (!G.car) G.call(k || 'hatch'); this.start(p); }); }
}
