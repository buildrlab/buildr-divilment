import * as THREE from 'three';
import type { Game } from './game';
import type { Job, Step } from './missions';
import type { Walker } from './actors';
import { Build, col } from './build';
import { solid } from './bodies';
import { FIELD } from './field';
import { somebody } from './people';
import { FOLK } from './missions';
import { keep, save } from './save';
import { clockOf } from './runs';
import { clamp, dist, ease, hash } from './util';

export const TRIAL = { gold: 50, silver: 80, bronze: 240 };
const N = 5, MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 40, 80, 160], MISS = 5;
export const trialBest = () => save.best['trial'] || 0;
export const trialRank = () => { const t = trialBest(); return !t ? 0 : t <= TRIAL.gold ? 3 : t <= TRIAL.silver ? 2 : 1; };
export const trialMedal = () => MEDAL[trialRank()];
const at = (u: number, v: number) => ({ x: FIELD.x0 + u, z: FIELD.z0 + v });
/** Each gate: its middle, which way the sheep go through it, and half its width. */
const GATES = [{ ...at(55, 48), dx: -1, dz: -0.15, w: 4 }, { ...at(29, 40), dx: -0.86, dz: -0.5, w: 3.6 }].map((g) => { const l = Math.hypot(g.dx, g.dz); return { ...g, dx: g.dx / l, dz: g.dz / l }; });
/** The pen, open on the side the sheep come from. */
const PEN = { ...at(12, 19), dx: -0.7, dz: -0.714, half: 4.2, deep: 8 }, START = at(80, 52), DOG = at(60, 62), HAND = at(24, 18);
type Sheep = { t: any; vx: number; vz: number; k: number; in: boolean; hit: number; r: number; bolt: number };

/** Sheepdog trials: you are the dog. Go round behind the sheep and they move away from you, through two gates and into the pen. */
export class Trials {
  on = false; private g: THREE.Group = null; private wait = 0; private yell = 0; private host: Walker = null; private told = 0; readonly x: number; readonly z: number;
  constructor(private G: Game) { const p = at(40, 70); this.x = p.x; this.z = p.z; }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? [{ x: this.x, z: this.z, c: '#2f7d4a', t: 'T' }] : []; }
  near() { const G = this.G; if (!this.open || (G.car && (G.car.flying || G.car.speed > 6)) || G.guards.level > 0 || dist(this.x, this.z, G.px, G.pz) > 7) return null; const b = trialBest(); return { icon: 'flag', short: 'Start', text: `Sheepdog trials${b ? `. Your best: ${clockOf(b)}` : ''}`, go: () => this.start() }; }
  /** Timber hurdles for the gates and the pen, and a rope round the field. */
  private build() {
    const G = this.G, w = G.w, b = new Build(), T = col('#8a6b48'), P = col('#6e5437'), R = col('#e9e5d8'); let id = 0;
    const hurdle = (ax: number, az: number, bx: number, bz: number) => { const L = dist(ax, az, bx, bz), n = Math.max(1, Math.round(L / 2)), yaw = Math.atan2(bx - ax, bz - az); for (let i = 0; i < n; i++) { const X = ax + ((bx - ax) * (i + 0.5)) / n, Z = az + ((bz - az) * (i + 0.5)) / n, y = w.land(X, Z), l = L / n; for (const h of [0.18, 0.42, 0.68, 0.95]) b.box(X, y + h, Z, 0.035, 0.1, l - 0.05, T.clone().multiplyScalar(0.8 + hash(i + id, h * 9) * 0.4), yaw); for (const e of [-1, 1]) b.box(X + Math.sin(yaw) * (l / 2 - 0.05) * e, y - 0.1, Z + Math.cos(yaw) * (l / 2 - 0.05) * e, 0.06, 1.25, 0.08, P, yaw); } w.rail(`trial${id++}`, ax, az, bx, bz, w.land((ax + bx) / 2, (az + bz) / 2), 1.05); };
    for (const g of GATES) for (const s of [-1, 1]) { const nx = -g.dz * s, nz = g.dx * s; hurdle(g.x + nx * g.w, g.z + nz * g.w, g.x + nx * (g.w + 4), g.z + nz * (g.w + 4)); }
    { const { x, z, dx, dz, half: h, deep: d } = PEN, nx = -dz, nz = dx, q = (u: number, v: number): [number, number] => [x + dx * u + nx * v, z + dz * u + nz * v]; for (const s of [-1, 1]) { hurdle(...q(0, h * s), ...q(d, h * s)); hurdle(...q(0, h * s), ...q(-3.6, (h + 2.6) * s)); } hurdle(...q(d, -h), ...q(d, h)); }
    { const c = [[FIELD.x0, FIELD.z0], [FIELD.x1, FIELD.z0], [FIELD.x1, FIELD.z1], [FIELD.x0, FIELD.z1]]; for (let i = 0; i < 4; i++) { const [ax, az] = c[i], [bx, bz] = c[(i + 1) % 4], n = Math.round(dist(ax, az, bx, bz) / 6), yaw = Math.atan2(bx - ax, bz - az); for (let k = 0; k < n; k++) { const X = ax + ((bx - ax) * k) / n, Z = az + ((bz - az) * k) / n, X1 = ax + ((bx - ax) * (k + 1)) / n, Z1 = az + ((bz - az) * (k + 1)) / n, y0 = w.land(X, Z), y1 = w.land(X1, Z1); if (dist(X, Z, this.x, this.z) < 4 || dist(X1, Z1, this.x, this.z) < 4) continue; b.box(X, y0 - 0.2, Z, 0.06, 1.2, 0.06, P); const L = dist(X, Z, X1, Z1); for (let j = 0; j < 4; j++) { const f = (j + 0.5) / 4, sag = 0.13 * 4 * f * (1 - f); b.box(X + (X1 - X) * f, y0 + (y1 - y0) * f + 0.9 - sag, Z + (Z1 - Z) * f, 0.022, 0.022, L / 4 + 0.02, R, yaw); } } } }
    const m = new THREE.Mesh(b.geo(), solid); m.castShadow = m.receiveShadow = true; const g = new THREE.Group(); g.add(m); G.scene.add(g); this.g = g;
  }
  tick(dt: number) {
    this.yell = Math.max(0, this.yell - dt); if ((this.wait -= dt) > 0) return; this.wait = 0.5; const G = this.G, d = dist(this.x, this.z, G.px, G.pz); if (d < 420 && !this.g) this.build(); if (this.g) this.g.visible = d < 480;
    if (d < 90 && this.open && !this.host) { this.host = G.walkers.person({ ...FOLK.mossy }, this.x + 1.6, this.z - 0.6, 0); } else if (this.host && d > 140) { G.walkers.remove(this.host); this.host = null; }
  }
  bark() { if (this.yell > 0.5) return; this.yell = 1.3; this.G.dogs.speak(); }
  start() {
    const G = this.G, w = G.w; if (G.missions.run || G.busy) return; G.busy = true;
    G.fade(() => {
      G.busy = false; if (G.missions.run) return; const M = G.missions, l: Sheep[] = []; let t = 0, ready = 3.2, miss = 0, calm = 0, man: Walker = null, over = 0, bolted = save.easy; const back = { x: this.x, z: this.z + 1.5 };
      const mid = () => { const o = l.filter((s) => !s.in), q = o.length ? o : l; return { x: q.reduce((a, s) => a + s.t.x, 0) / q.length, z: q.reduce((a, s) => a + s.t.z, 0) / q.length }; };
      const target = (k: number) => (k < GATES.length ? GATES[k] : PEN);
      const step: Step = { text: 'Go round behind the sheep', calm: true, stay: true, goal: () => { const o = l.filter((s) => !s.in); if (!o.length) return null; const k = Math.min(...o.map((s) => s.k)), g = target(k); return { x: g.x, z: g.z }; }, way: () => null, marks: () => l.map((s) => ({ x: s.t.x, z: s.t.z, c: '#ffffff', t: '' })),
        start: () => {
          if (G.car) G.leave(true); if (!this.g) this.build(); this.on = true; G.jump(DOG.x, DOG.z, Math.atan2(START.x - DOG.x, START.z - DOG.z)); for (let i = 0; i < N; i++) { const a = i * 2.4, r = 1.1 + i * 0.5, q = M.thing('sheep', START.x + Math.cos(a) * r, START.z + Math.sin(a) * r, a); q.asleep = true; q.pace = 0; q.hop = i * 1.9; l.push({ t: q, vx: 0, vz: 0, k: 0, in: false, hit: 0, r: hash(i, 4), bolt: 0 }); }
          man = M.person({ ...G.me.look }, HAND.x, HAND.z, Math.atan2(START.x - HAND.x, START.z - HAND.z)); man.brain = (p) => { p.b.pace = 0; const c = mid(); p.b.yaw = Math.atan2(c.x - p.b.x, c.z - p.b.z); p.b.pose = over > 0 ? 'cheer' : t % 9 < 2.2 ? 'point' : 'move'; };
          for (let i = 0; i < 4; i++) { const p = at(30 + i * 1.5, 71.2 + (i % 2) * 0.6), q = M.person(somebody(Math.random), p.x, p.z, Math.PI); q.b.pose = i % 2 ? 'cheer' : 'wave'; } G.cut(); G.hud.big('You are the dog!', 'Sheep run from you. Get behind them.', 3);
        },
        end: () => { this.on = false; G.dogs.away(); G.jump(back.x, back.z, Math.PI); G.cut(); },
        tick: (dt) => {
          if (ready > 0) { const was = ready; ready -= dt; G.vx = G.vz = 0; if (Math.ceil(was) !== Math.ceil(ready)) G.sound.play(ready > 0 ? 'tick' : 'go'); return; }
          if (over > 0) { over += dt; for (const s of l) this.penned(s); if (over > 2.2) step.done = true; return; }
          t += dt; M.up = t; const c = mid(), me = G.me, loud = this.yell > 0; let left = 0;
          for (const s of l) {
            if (s.in) { this.penned(s); continue; } left++; const q = s.t, dx = q.x - me.x, dz = q.z - me.z, d = Math.hypot(dx, dz) || 0.01, R = loud ? 15 : 10.5; let fx = 0, fz = 0; const fear = clamp((R - d) / R, 0, 1);
            if (fear > 0) { // away from the dog, together, and a little towards where they ought to go
              const f = (0.35 + fear) * (loud ? 1.3 : 1); fx += (dx / d) * f; fz += (dz / d) * f; const g = target(s.k), pen = s.k >= GATES.length, gx = (pen ? g.x + g.dx * 2.5 : g.x + g.dx * 1.5) - q.x, gz = (pen ? g.z + g.dz * 2.5 : g.z + g.dz * 1.5) - q.z, gd = Math.hypot(gx, gz) || 0.01, right = (gx * dx + gz * dz) / (gd * d); if (right > -0.1) { /* after a while they start to go the right way by themselves */ const k = ((save.easy ? 0.75 : 0.45) + 0.6 * clamp((t - (save.easy ? 45 : 100)) / 80, 0, 1)) * (0.4 + right) * (gd < 14 ? 1.25 : 1); fx += (gx / gd) * k; fz += (gz / gd) * k; }
              fx *= 0.72 + s.r * 0.5; fz *= 0.72 + s.r * 0.5; const cx = c.x - q.x, cz = c.z - q.z, cd = Math.hypot(cx, cz); if (cd > 1.6) { const k = Math.min(0.55, cd * 0.07); fx += (cx / cd) * k; fz += (cz / cd) * k; }
            } else if (Math.hypot(c.x - q.x, c.z - q.z) > 7) { fx += (c.x - q.x) * 0.02; fz += (c.z - q.z) * 0.02; }
            { const a = Math.sin(t * (0.5 + s.r) + s.r * 40) * 3; fx += Math.sin(a) * 0.16 * (fear > 0 ? 1.6 : 0.4); fz += Math.cos(a) * 0.16 * (fear > 0 ? 1.6 : 0.4); }
            if (s.bolt > 0) { s.bolt -= dt; const g = GATES[1], sd = ((q.x - c.x) * -g.dz + (q.z - c.z) * g.dx) > 0 ? 1 : -1; fx = -g.dz * sd * 1.6 - g.dx * 0.3; fz = g.dx * sd * 1.6 - g.dz * 0.3; }
            /* where some have gone in quietly, the last ones follow */ if (l.some((o) => o.in) && s.k >= GATES.length && dist(q.x, q.z, PEN.x, PEN.z) < 7 && (q.x - PEN.x) * PEN.dx + (q.z - PEN.z) * PEN.dz < 1.2) { const gx = PEN.x + PEN.dx * 2.5 - q.x, gz = PEN.z + PEN.dz * 2.5 - q.z, gd = Math.hypot(gx, gz) || 0.01; fx += (gx / gd) * 0.9; fz += (gz / gd) * 0.9; }
            for (const o of l) if (o !== s) { const ox = q.x - o.t.x, oz = q.z - o.t.z, od = Math.hypot(ox, oz) || 0.01; if (od < 1.25) { const k = (1.25 - od) * 1.1; fx += (ox / od) * k; fz += (oz / od) * k; } }
            const e = 5, L = q.x - FIELD.x0, Rr = FIELD.x1 - q.x, T = q.z - FIELD.z0, B = FIELD.z1 - q.z; if (L < e) fx += (e - L) * 0.4; if (Rr < e) fx -= (e - Rr) * 0.4; if (T < e) fz += (e - T) * 0.4; if (B < e) fz -= (e - B) * 0.4;
            const top = s.bolt > 0 ? 5.4 : fear > 0 ? 2.2 + fear * 3.6 + (loud ? 0.8 : 0) : 0.8, m = Math.hypot(fx, fz), k = m > 1 ? top / m : top; s.vx = ease(s.vx, m > 0.12 ? fx * k : 0, 3.2, dt); s.vz = ease(s.vz, m > 0.12 ? fz * k : 0, 3.2, dt); const v = Math.hypot(s.vx, s.vz); this.go(q, v, Math.atan2(s.vx, s.vz)); if (Math.random() < dt * 0.12 * (1 + fear * 3)) G.sound.play('baa', clamp(0.5 - d / 60, 0.05, 0.4), 0.85 + s.r * 0.4);
            if (s.k < GATES.length) { const g = GATES[s.k], u = (q.x - g.x) * g.dx + (q.z - g.z) * g.dz, o = -(q.x - g.x) * g.dz + (q.z - g.z) * g.dx; if (u > 0.2) { const good = Math.abs(o) < g.w + 0.3; if (!good && u < 3) { /* going round the outside: it may still be turned back */ } else { s.k++; if (good) { G.sound.play('coin', 0.5); } else { miss++; G.hud.note(`One missed the gate. ${MISS} seconds added`, 1.8); } } } }
            else { const u = (q.x - PEN.x) * PEN.dx + (q.z - PEN.z) * PEN.dz, o = -(q.x - PEN.x) * PEN.dz + (q.z - PEN.z) * PEN.dx; if (u > 1.1 && u < PEN.deep && Math.abs(o) < PEN.half) { s.in = true; s.hit = l.filter((a) => a.in).length; G.sound.play('ball'); G.hud.note(`<b>${s.hit} of ${N}</b> in the pen`, 1.6); } }
          }
          if (!bolted && l.every((s) => s.k >= 1) && dist(c.x, c.z, GATES[0].x, GATES[0].z) > 5) { bolted = true; const o = l.slice().sort((a, b) => dist(b.t.x, b.t.z, c.x, c.z) - dist(a.t.x, a.t.z, c.x, c.z))[0]; o.bolt = 1.5; G.sound.play('baa', 0.6, 1.2); G.hud.note('One has bolted! Bring it back', 2.4); }
          const k = l.filter((s) => !s.in).reduce((a, s) => Math.min(a, s.k), 9), near = dist(c.x, c.z, me.x, me.z), g = target(Math.min(k, GATES.length)), wrong = near < 14 && ((me.x - c.x) * (g.x - c.x) + (me.z - c.z) * (g.z - c.z)) / (near * (dist(c.x, c.z, g.x, g.z) || 1)) > 0.5; calm = wrong ? calm + dt : 0;
          step.text = calm > 1.2 || near > 16 ? 'Go round behind the sheep' : k === 0 ? 'Drive them through the first gate' : k === 1 ? 'Now the second gate' : `Into the pen  (${N - left} of ${N})`;
          if (!left) { over = 0.01; G.sound.play('win'); G.puffs.confetti(PEN.x + PEN.dx * 4, G.py + 1.5, PEN.z + PEN.dz * 4, 30); step.text = 'All home!'; } else if (t > TRIAL.bronze && !save.easy) step.fail = 'The sheep have gone in for their tea';
        } };
      const job: Job = { id: 'trial', name: 'Sheepdog Trials', icon: '', who: '', look: null, at: [this.x, this.z], pay: 0, hello: [], steps: () => [step] }; M.special(job, () => this.done(t, miss), () => { this.on = false; this.card('Not this time', step.fail || '', 0); });
    });
  }
  /** Walks a sheep on, at its own speed. */
  private go(q: any, v: number, dir: number) { q.pace = v; q.go = v > 0.25 ? 1 : 0; if (v > 0.25) q.dir = dir; }
  private penned(s: Sheep) { const a = s.hit * 1.35 - 4, u = 3 + (s.hit % 3) * 1.7, X = PEN.x + PEN.dx * u - PEN.dz * a, Z = PEN.z + PEN.dz * u + PEN.dx * a, d = dist(X, Z, s.t.x, s.t.z); this.go(s.t, d > 0.5 ? Math.min(2.4, d) : 0, Math.atan2(X - s.t.x, Z - s.t.z)); }
  private done(raw: number, miss: number) {
    const G = this.G, t = Math.round((raw + miss * MISS) * 10) / 10, had = trialRank(), old = trialBest(); if (!old || t < old) save.best['trial'] = t; const m = t <= TRIAL.gold ? 3 : t <= TRIAL.silver ? 2 : 1, win = Math.max(0, PAY[m] - PAY[had]); save.money += win; keep(); G.hud.big('All home!', `${clockOf(t)}${win ? `  +€${win}` : ''}`, 2.4);
    this.card(old && t < old ? 'Your best yet!' : 'That’ll do, dog', `Your time was <b>${clockOf(t)}</b>${miss ? `, with ${miss * MISS} seconds added for ${miss} missed ${miss > 1 ? 'gates' : 'gate'}` : ', and not one missed a gate'}. ${m < 3 ? `${clockOf(m === 2 ? TRIAL.gold : TRIAL.silver)} wins ${m === 2 ? 'gold' : 'silver'}.` : ''}`, m);
  }
  private card(title: string, text: string, m: number) {
    const G = this.G; setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:18dvh;text-align:center">${m ? `<i class="medal ${MEDAL[m]}">${4 - m}</i>` : ''}<h2 style="margin:4px">${title}</h2><p>Sheepdog trials. ${text}</p><div class="row"><button class="go" id="again">Go again</button><button class="bt" id="nah">Walk on</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus(); }, 2300);
  }
}
