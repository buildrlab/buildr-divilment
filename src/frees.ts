import * as THREE from 'three';
import type { Game } from './game';
import type { Job, Step } from './missions';
import type { Pitch } from './grounds';
import type { Walker } from './actors';
import { keep, save } from './save';
import { clamp, dist } from './util';

/** Free-taking on the Gaelic pitches, just where the map has them: five frees, two taps each, one to aim and one to strike. */
const WHERE: { id: string; name: string; at: [number, number] }[] = [
  { id: 'charlestown', name: 'Charlestown', at: [-558, 554] }, { id: 'curry', name: 'Curry', at: [659, -4668] }, { id: 'tubber', name: 'Tubbercurry', at: [2111, -10122] }, { id: 'colloo', name: 'Collooney', at: [19905, -23810] }, { id: 'bally', name: 'Ballysadare', at: [19666, -27631] }, { id: 'sligo', name: 'Sligo', at: [20727, -33484] },
];
/** How far out from the goal, and how far to one side, in metres. */
const SPOTS: [number, number][] = [[21, 0], [25, -9], [30, 11], [37, -6], [45, 8]];
const MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 30, 60, 120], G9 = 10.5, TILT = 0.84, BAR = 2.44, SWEET = 0.72;
export const freeBest = (id: string) => save.best['frees-' + id] ?? -1;
export const freeRank = (n: number) => (n >= 5 ? 3 : n >= 4 ? 2 : n >= 3 ? 1 : 0);
export const freeMedal = (id: string) => MEDAL[freeRank(freeBest(id))];
type Ground = { id: string; name: string; p: Pitch; k: number; x: number; z: number; half: number };
export class Frees {
  list: Ground[] = []; on = false; private tap = false; /** a tap on the glass, for whoever asks first */ taken() { const t = this.tap; this.tap = false; return t; } private el: HTMLElement; private ball: THREE.Mesh; private flag: THREE.Group; private cloth: THREE.MeshStandardMaterial;
  constructor(private G: Game) {
    for (const w of WHERE) { const p = G.w.grounds.pitches.filter((q) => q.l > 118).sort((a, b) => dist(a.x, a.z, ...w.at) - dist(b.x, b.z, ...w.at))[0]; if (!p || dist(p.x, p.z, ...w.at) > 60) { console.error('No pitch for the frees', w.name); continue; } const near = (k: number) => dist(p.x + p.dx * k * 50, p.z + p.dz * k * 50, G.w.towns[0].x, G.w.towns[0].z), k = near(1) < near(-1) ? 1 : -1, g = { id: w.id, name: w.name, p, k, x: 0, z: 0, half: Math.min(3.66, (p.w / 2 - 1.5) * 0.16) }; [g.x, g.z] = this.place(g, 24, 0); this.list.push(g); }
    this.el = document.createElement('div'); this.el.id = 'meter'; this.el.innerHTML = '<div id="mscore"></div><div id="mbox"><b id="mlabel"></b><div id="mbar"><i id="mgood"></i><u id="mmark"></u></div><small id="mwind"></small></div>'; document.getElementById('hud').append(this.el);
    this.el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.tap = true; }); for (const t of ['touchstart', 'mousedown']) this.el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.6, emissive: '#55534c' })); this.ball.castShadow = true; this.ball.visible = false; G.scene.add(this.ball);
    this.cloth = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide }); this.flag = new THREE.Group(); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.1, 6).translate(0, 0.55, 0), new THREE.MeshStandardMaterial({ color: '#7a5a34' })), f = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.46, 6, 1).translate(0.31, 0.86, 0), this.cloth); this.flag.add(pole, f); this.flag.visible = false; G.scene.add(this.flag);
  }
  /** A spot so many metres out from the goal line, and so many to one side. */
  private place(g: Ground, out: number, side: number): [number, number] { const { p, k } = g, u = k * (p.l / 2 - 1.5 - out); return [p.x + p.dx * u - p.dz * side, p.z + p.dz * u + p.dx * side]; }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? this.list.map((g) => ({ x: g.x, z: g.z, c: '#2f8f4e', t: 'F' })) : []; }
  near() { const G = this.G; if (!this.open || (G.car && (G.car.flying || G.car.speed > 7 || G.car.fuse > 0))) return null; for (const g of this.list) if (dist(g.x, g.z, G.px, G.pz) < 17) { const b = freeBest(g.id); return { icon: '🏑', short: 'Frees', text: `Take five frees${b >= 0 ? `. Your best: ${b} of 5` : ''}`, go: () => this.start(g) }; } return null; }
  /** Takes the player's taps, and holds their feet still, while the frees are on. */
  grab() { if (!this.on) return; const I = this.G.input; for (const b of ['act', 'jump', 'horn'] as const) { if (I.pressed.has(b)) this.tap = true; I.pressed.delete(b); } I.x = I.y = 0; I.lookX = I.lookY = 0; }
  private show(v: boolean) { this.on = v; this.el.classList.toggle('on', v); document.getElementById('hud').classList.toggle('frees', v); if (!v) { this.ball.visible = this.flag.visible = false; } }
  start(g: Ground) {
    const G = this.G; if (G.missions.run) return; if (G.car) { G.car.vx = G.car.vz = 0; G.leave(true); } const $ = (id: string) => document.getElementById(id), step: Step = { text: '', calm: true, stay: true }; let n = 0, won = 0, phase = '', t = 0, aim = 0, pow = 0, sx = 0, sz = 0, face = 0, wind = 0, good = [0, 0], D = 0, v = [0, 0, 0], crossed = false; const marks: string[] = [], [gx, gz] = this.place(g, 0, 0), ball = this.ball, w = G.w, umps: Walker[] = [];
    const score = () => { $('mscore').innerHTML = SPOTS.map((_, i) => `<i class="${marks[i] || (i === n ? 'now' : '')}"></i>`).join(''); };
    const next = () => {
      const [out, side] = SPOTS[n]; [sx, sz] = this.place(g, out, side); D = dist(sx, sz, gx, gz); face = Math.atan2(gx - sx, gz - sz); wind = n < 2 ? 0 : [0.55, -0.8, 1][n - 2] * (save.easy ? 1 : 1.5) * (g.id.length % 2 ? 1 : -1); phase = 'aim'; t = 0; crossed = false; this.tap = false; G.me.x = sx - Math.sin(face) * 0.75; G.me.z = sz - Math.cos(face) * 0.75; G.me.y = w.floor(G.me.x, G.me.z); G.me.yaw = face; G.camYaw = face; G.camPitch = 0.17; G.cut(); ball.position.set(sx, w.land(sx, sz) + 0.11, sz); ball.visible = true; this.flag.visible = false;
      /* the middle of the green: where the ball has to start so that the wind brings it back */ const fly = this.time(D), drift = 0.5 * wind * fly * fly, mid = -Math.atan2(drift, D), wide = Math.atan2(g.half, D) * Math.max(0.55, Math.abs(Math.cos(face - Math.atan2(g.p.dx * g.k, g.p.dz * g.k)))) * 0.86; good = [mid - wide, mid + wide]; score(); label();
    };
    const RANGE = 0.21, bar = (a: number, b: number) => { $('mgood').style.left = `${a * 100}%`; $('mgood').style.width = `${(b - a) * 100}%`; }, label = () => { const key = G.input.touch ? 'Tap' : 'Press Space'; $('mlabel').textContent = phase === 'aim' ? `${key} to aim` : phase === 'power' ? `${key} to strike` : ''; $('mwind').textContent = wind && phase !== 'fly' ? `Wind ${wind > 0 ? '→' : '←'}` : ''; if (phase === 'aim') bar(clamp(good[0] / RANGE / 2 + 0.5, 0, 1), clamp(good[1] / RANGE / 2 + 0.5, 0, 1)); else if (phase === 'power') bar(SWEET - 0.1, SWEET + 0.15); $('mbox').classList.toggle('fly', phase === 'fly'); };
    const strike = () => {
      phase = 'fly'; t = -0.17; label(); G.puckT = G.puckLen = 0.42; G.me.hurley = true; G.sound.play('swish'); /* hit too hard, it slices */ const off = aim + (pow > SWEET + 0.17 ? (Math.random() < 0.5 ? -1 : 1) * (pow - SWEET - 0.12) * 0.62 : 0), a = face - off, need = this.speed(D), s = need * Math.sqrt(clamp(pow / SWEET, 0.12, 1.5)); v = [Math.sin(a) * s * Math.cos(TILT), s * Math.sin(TILT), Math.cos(a) * s * Math.cos(TILT)];
    };
    const call = (what: 'point' | 'goal' | 'wide' | 'short') => {
      const ok = what === 'point' || what === 'goal'; marks[n] = ok ? 'yes' : 'no'; if (ok) won++; score(); G.sound.play(ok ? 'win' : 'lose'); G.hud.big({ point: 'Over the bar!', goal: 'Goal!', wide: 'Wide', short: 'Short' }[what], ok ? '' : what === 'wide' ? 'Stop the marker in the green' : 'Give it more power', 1.5); if (ok) { G.puffs.confetti(gx, w.land(gx, gz) + 5, gz, 24); this.cloth.color.set(what === 'goal' ? '#1f8a45' : '#ffffff'); this.flag.visible = true; umps.forEach((u) => (u.b.pose = 'cheer')); } t = 100;
    };
   
    step.start = () => { this.show(true); const { p, k } = g; for (const s of [-1, 1]) { const u = k * (p.l / 2 + 0.6), sd = s * (g.half + 1.3), q = G.missions.person({ model: 'coat', top: '#e9e9e4', legs: '#23262d', skin: '#e3b48f', hair: '#8a8a86' } as any, p.x + p.dx * u - p.dz * sd, p.z + p.dz * u + p.dx * sd, Math.atan2(-p.dx * k, -p.dz * k)); q.b.pose = 'move'; umps.push(q); } next(); };
    step.end = () => this.show(false);
    step.tick = (dt) => {
      const tap = this.tap; this.tap = false; t += dt; G.me.x = sx - Math.sin(face) * 0.75; G.me.z = sz - Math.cos(face) * 0.75; G.vx = G.vz = 0; G.camYaw = face; const slow = save.easy ? 1 : 1.35;
      if (phase === 'aim') { const m = Math.sin(t * 2.1 * slow); $('mmark').style.left = `${(m + 1) * 50}%`; G.me.yaw = face - m * RANGE; if (tap && t > 0.25) { aim = m * RANGE; phase = 'power'; t = 0; G.sound.play('ui'); label(); } }
      else if (phase === 'power') { const c = (t * 0.72 * slow) % 2, m = c < 1 ? c : 2 - c; $('mmark').style.left = `${m * 100}%`; if (tap && t > 0.12) { pow = m; strike(); } }
      else if (phase === 'fly') {
        if (t < 0) return; if (t - dt < 0) G.sound.play('puck'); if (t >= 100) { if (this.flag.visible) { const u = umps[0].b; this.flag.position.set(u.x, u.y + 1.45, u.z); this.flag.rotation.set(0, face, Math.sin(t * 11) * 0.75); } if (t > 101.7) { if (umps[0]) umps.forEach((u) => (u.b.pose = 'move')); n++; if (n >= SPOTS.length) step.done = true; else next(); return; } }
        const o = ball.position, r = [-Math.cos(face), Math.sin(face)], was = (o.x - gx) * g.p.dx * g.k + (o.z - gz) * g.p.dz * g.k; v[1] -= G9 * dt; v[0] += r[0] * wind * dt; v[2] += r[1] * wind * dt; const ox = o.x, oy = o.y, oz = o.z; o.x += v[0] * dt; o.y += v[1] * dt; o.z += v[2] * dt; const now = (o.x - gx) * g.p.dx * g.k + (o.z - gz) * g.p.dz * g.k, fl = w.land(o.x, o.z) + 0.11;
        if (o.y < fl) { o.y = fl; v[1] = Math.abs(v[1]) * 0.42; v[0] *= 0.62; v[2] *= 0.62; } if (!crossed && t < 90) G.puffs.add(o.x, o.y, o.z, 0, 0, 0, [1, 1, 1, 0.35], 0.09, 0.45, 0, 0.6);
        if (!crossed && was < 0 && now >= 0) { crossed = true; const f = was / (was - now), y = oy + (o.y - oy) * f - w.land(gx, gz), x = ox + (o.x - ox) * f, z = oz + (o.z - oz) * f, side = -(x - gx) * g.p.dz + (z - gz) * g.p.dx; if (Math.abs(side) > g.half - 0.05) { if (Math.abs(Math.abs(side) - g.half) < 0.16 && y < 7) { G.sound.play('clang'); v[0] *= -0.4; v[2] *= -0.4; } call('wide'); } else if (Math.abs(y - BAR) < 0.13) { G.sound.play('clang'); v[1] = 3; call('point'); } else if (y > BAR) call('point'); else { v[0] *= 0.1; v[2] *= 0.1; call('goal'); } }
        else if (!crossed && t < 90 && (t > 7 || (o.y <= fl + 0.01 && Math.hypot(v[0], v[2]) < 3.2))) { crossed = true; call('short'); }
      }
    };
    const job: Job = { id: 'race', name: `Frees at ${g.name}`, icon: '', who: '', look: null, at: [g.x, g.z], pay: 0, hello: [], steps: () => [step] };
    G.missions.special(job, () => this.done(g, won), () => {});
  }
  /** How hard to hit it so that it passes a couple of metres over the bar, and how long that takes. */
  private speed(d: number) { return Math.sqrt((G9 * d * d) / (2 * Math.cos(TILT) ** 2 * (d * Math.tan(TILT) - 5.2))); }
  private time(d: number) { return d / (this.speed(d) * Math.cos(TILT)); }
  private done(g: Ground, n: number) {
    const G = this.G, had = freeBest(g.id), r = freeRank(n), win = Math.max(0, PAY[r] - PAY[freeRank(had)]); if (n > had) save.best['frees-' + g.id] = n; save.money += win; keep(); if (r) { G.sound.play('win'); G.puffs.confetti(G.px, G.py + 2.5, G.pz, r * 24); }
    G.hud.big(n === 5 ? 'Five from five!' : `${n} of 5`, r ? `${MEDAL[r][0].toUpperCase() + MEDAL[r].slice(1)} medal${win ? `  +€${win}` : ''}` : 'Three wins you a medal', 2.4);
    setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:18dvh;text-align:center">${r ? `<i class="medal ${MEDAL[r]}">${4 - r}</i>` : ''}<h2 style="margin:4px">${n} of 5</h2><p>Frees at ${g.name}. ${n > had && had >= 0 ? 'Your best yet!' : had > n ? `Your best is ${had}.` : ''}</p><div class="row"><button class="go" id="again">Five more</button><button class="bt" id="nah">Done</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(g); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus(); }, 2300);
  }
}
