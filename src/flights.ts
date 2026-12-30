import * as THREE from 'three';
import type { Game } from './game';
import type { Car } from './vehicles';
import { visit, type Job, type Step } from './missions';
import { clockOf } from './runs';
import { keep, save } from './save';
import { dist } from './util';

/** Flights through rings, against the clock. They start in the air, so nobody has to take off first. Rings are x, z and metres above the ground. */
interface Course { id: string; name: string; at: [number, number]; from: [number, number, number]; rings: [number, number, number][]; times: [number, number, number]; /** by speedboat, through hoops that stand in the water */ sea?: boolean }
export const COURSES: Course[] = [
  { id: 'knock', name: 'Knock to Charlestown and back', at: [-1160, 5560], from: [-1150, 5300, 70], rings: [[-900, 4300, 70], [-560, 2900, 60], [-300, 1500, 50], [-60, 420, 38], [190, -260, 40], [560, -760, 60], [960, -420, 60], [900, 500, 55], [420, 1700, 60], [-150, 3100, 60], [-650, 4300, 50], [-980, 5200, 40]], times: [360, 285, 245] },
  { id: 'strand', name: 'Knocknarea and the surf', at: [12262, -34236], from: [12080, -33700, 60], rings: [[12060, -34300, 24], [12250, -35000, 24], [12900, -35500, 40], [13800, -35300, 60], [14600, -34500, 60], [14900, -33500, 110], [14300, -32700, 62], [13400, -32500, 130], [12700, -33000, 60], [12200, -33600, 40], [12060, -34250, 16]], times: [320, 225, 185] },
  { id: 'sligo', name: 'Over Sligo and the harbour', at: [20745, -34560], from: [19700, -35200, 60], rings: [[20250, -34950, 40], [20660, -34680, 26], [20950, -34300, 36], [21080, -33800, 45], [20800, -33300, 60], [20200, -33300, 60], [19900, -33800, 50], [20250, -34250, 40], [20650, -34150, 36], [20990, -34420, 36], [20950, -34900, 50], [20450, -35150, 30]], times: [220, 155, 130] },
  { id: 'lights', name: 'Round the lighthouses', sea: true, at: [14762, -37998], from: [14650, -37830, 0], rings: [[14480, -37790, 2], [14140, -37930, 2], [13850, -38090, 2], [13350, -38290, 2], [12800, -38330, 2], [12250, -38370, 2], [11760, -38430, 2], [11330, -38350, 2], [11300, -38130, 2], [11620, -38040, 2], [12200, -38130, 2], [12800, -38210, 2], [13350, -38190, 2], [13850, -38020, 2], [14160, -37880, 2], [14380, -37760, 2], [14650, -37800, 2]], times: [330, 260, 225] },
];
const MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 40, 80, 150];
export const flightBest = (id: string) => save.best['fly-' + id] || 0;
const rank = (c: Course, t: number) => (t ? c.times.filter((q) => t <= q).length : 0);
export const flightMedal = (c: Course) => MEDAL[rank(c, flightBest(c.id))];
export class Flights {
  list: (Course & { x: number; z: number; sock: THREE.Group })[] = []; private cone: THREE.Mesh[] = [];
  constructor(private G: Game) {
    const w = G.w, pole = new THREE.MeshStandardMaterial({ color: '#d8dadb', roughness: 0.5, metalness: 0.4 }), cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
    const g = new THREE.CylinderGeometry(0.2, 0.46, 2.6, 16, 20, true).rotateZ(-Math.PI / 2).translate(1.3, 0, 0), P = g.attributes.position, C: number[] = []; for (let i = 0; i < P.count; i++) { const o = Math.floor((P.getX(i) / 2.6) * 4.99) % 2 === 0; C.push(...(o ? [0.9, 0.24, 0.03] : [0.9, 0.9, 0.87])); } g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    for (const c of COURSES) { let x = c.at[0], z = c.at[1]; for (let r = 0; r < 120 && (w.onRoad(x, z, 2.5) || w.paved(x, z) || w.paved(x + 4, z) || w.paved(x - 4, z) || w.paved(x, z + 4) || w.paved(x, z - 4) || w.built(x, z, 3) || w.above(x, z) < 0.4); r += 1) { const a = r * 2.4; x = c.at[0] + Math.sin(a) * r; z = c.at[1] + Math.cos(a) * r; } const s = new THREE.Group(), p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 6.2, 12).translate(0, 3.1, 0), pole), k = new THREE.Mesh(g, cloth); k.position.y = 5.85; p.castShadow = k.castShadow = true; s.add(p, k); s.position.set(x, w.land(x, z) - 0.1, z); s.visible = false; G.scene.add(s); this.cone.push(k); this.list.push({ ...c, x, z, sock: s }); }
  }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? this.list.map((c) => ({ x: c.x, z: c.z, c: c.sea ? '#1f8fa8' : '#e8622c', t: c.sea ? 'B' : 'A' })) : []; }
  tick() { this.list.forEach((c, i) => { const on = dist(c.x, c.z, this.G.px, this.G.pz) < 320; c.sock.visible = on; if (on) { const t = this.G.time; this.cone[i].rotation.set(0, 0.7 + Math.sin(t * 0.4) * 0.25, -0.22 + Math.sin(t * 2.7) * 0.05); this.cone[i].scale.set(1, 1 + Math.sin(t * 6) * 0.04, 1); } }); }
  near() { const G = this.G; if (!this.open || (G.car && (G.car.flying || G.car.speed > 7 || G.car.fuse > 0))) return null; for (const c of this.list) if (dist(c.x, c.z, G.px, G.pz) < 11) { const b = flightBest(c.id); return { icon: c.sea ? '🚤' : '✈️', short: c.sea ? 'Go' : 'Fly', text: `${c.sea ? 'Take a speedboat' : 'Fly the course'}: ${c.name}${b ? `. Your best: ${clockOf(b)}` : ''}`, go: () => this.start(c) }; } return null; }
  start(c: this['list'][0]) {
    const G = this.G; if (G.missions.run || G.busy) return; G.busy = true;
    G.fade(() => {
      G.busy = false; if (G.missions.run) return; if (G.car) G.leave(true); const w = G.w, [x, z, h] = c.from, yaw = Math.atan2(c.rings[0][0] - x, c.rings[0][1] - z), sea = c.sea, y = Math.max(0, w.land(x, z)) + h; let q: Car = null, wait = 3.2, t = 0;
      const step: Step = visit(G as any, c.rings.map(([X, Z, H]) => ({ x: X, z: Z, y: Math.max(0, w.floor(X, Z)) + H })), (n) => `${sea ? 'Steer' : 'Fly'} through the rings  (${n} to go)`, { ring: true, r: 17, need: () => q }), begin = step.start, tick = step.tick;
      step.start = () => { begin(); G.jump(x, z, yaw); q = G.missions.car(sea ? 'boat' : 'plane', x, z, yaw, '#e8412f'); if (!sea) { q.y = y; q.flying = true; q.v = 40; } G.enter(q, true); q.place(0); G.cut(); };
      step.tick = (dt) => {
        if (wait > 0) { const was = wait; wait -= dt; q.x = x; q.z = z; q.yaw = yaw; if (sea) q.vx = q.vz = q.v = 0; else { q.y = y; q.v = 40; q.flying = true; } if (Math.ceil(was) !== Math.ceil(wait)) { G.hud.big(wait > 0 ? String(Math.ceil(wait)) : 'Go!', '', 0.8); G.sound.play(wait > 0 ? 'tick' : 'go'); } return; }
        if (G.car !== q || q.fuse > 0) { step.fail = `You left the ${sea ? 'boat' : 'plane'}`; return; } t += dt; G.missions.up = t; tick(dt); if (!sea && !q.flying) step.fail = 'You touched the ground';
      };
      const job: Job = { id: 'race', name: c.name, icon: sea ? '🚤' : '✈️', who: '', look: null, at: [c.x, c.z], pay: 0, hello: [], steps: () => [step] };
      G.missions.special(job, () => this.done(c, t), () => this.card(c, 'Not this time', step.fail || '', 0));
    });
  }
  private done(c: this['list'][0], t: number) {
    const G = this.G, was = flightBest(c.id), r = rank(c, t), win = Math.max(0, PAY[r] - PAY[rank(c, was)]); if (!was || t < was) save.best['fly-' + c.id] = Math.round(t * 10) / 10; save.money += win; keep(); G.sound.play(r ? 'win' : 'coin');
    G.hud.big(clockOf(t), r ? `${MEDAL[r][0].toUpperCase() + MEDAL[r].slice(1)} medal${win ? `  +€${win}` : ''}` : `${clockOf(c.times[0])} wins you a medal`, 2.6); this.card(c, clockOf(t), `${r < 3 ? `${clockOf(c.times[r])} wins ${MEDAL[r + 1]}. ` : ''}${was && t < was ? 'Your best yet!' : was ? `Your best is ${clockOf(was)}.` : ''}`, r);
  }
  private card(c: this['list'][0], title: string, text: string, r: number) {
    const G = this.G; setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:18dvh;text-align:center">${r ? `<i class="medal ${MEDAL[r]}">${4 - r}</i>` : ''}<h2 style="margin:4px">${title}</h2><p>${c.name}. ${text}</p><div class="row"><button class="go" id="again">${c.sea ? 'Go' : 'Fly'} again</button><button class="bt" id="nah">${G.car?.flying ? 'Keep flying' : G.car?.kind === 'boat' ? 'Keep sailing' : 'Done'}</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(c); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus(); }, 2300);
  }
}
