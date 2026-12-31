import * as THREE from 'three';
import type { Edge } from './data';
import type { Game } from './game';
import type { Job, Step } from './missions';
import { keep, save } from './save';
import { clamp, dist, hash } from './util';

/** Road bowling: an iron ball thrown down a bog road near Curry, from one end to the other in as few throws as it takes. Once it is rolling, leaning left or right spins it round the bends. */
const MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 40, 80, 160], SWEET = 0.72, R = 0.029, MOST = 14, HARD = 16.1;
export const BOWLS = [8, 6, 5];
export const bowlBest = () => save.best['bowls'] || 0;
export const bowlRank = (n = bowlBest()) => (n ? BOWLS.filter((q) => n <= q).length : 0);
export const bowlMedal = () => MEDAL[bowlRank()];
type Bowl = { x: number; y: number; z: number; vx: number; vy: number; vz: number; air: boolean; n: number };

export class Bowls {
  on = false; lean = 0; private tap = false; private hold = 0; private el: HTMLElement; private ball: THREE.Mesh; private things: THREE.Group = null; private sop: THREE.Mesh; readonly x = 2172; readonly z = -4301; private e: Edge = null; private s0 = 0; private s1 = 0;
  constructor(private G: Game) {
    this.el = document.getElementById('meter'); const side = (ev: PointerEvent) => (ev.clientX < innerWidth / 2 ? -1 : 1);
    this.el.addEventListener('pointerdown', (ev) => { if (!this.on) return; this.tap = true; this.hold = side(ev); }); this.el.addEventListener('pointermove', (ev) => { if (this.on && this.hold) this.hold = side(ev); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave'] as const) this.el.addEventListener(k, () => { this.hold = 0; });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(R * 2, 18, 12), new THREE.MeshStandardMaterial({ color: '#3a3d42', roughness: 0.34, metalness: 0.85 })); this.ball.castShadow = true; this.ball.visible = false; G.scene.add(this.ball);
    { /* the sop: a fistful of grass laid on the road to aim at */ const P: number[] = []; for (let i = 0; i < 60; i++) { const a = hash(i, 1) * 6.28, r = 0.16 * hash(i, 2), l = 0.14 + 0.16 * hash(i, 3), t = hash(i, 4) * 6.28, x = Math.cos(a) * r, z = Math.sin(a) * r; P.push(x - Math.sin(t) * 0.012, 0.01, z + Math.cos(t) * 0.012, x + Math.sin(t) * 0.012, 0.01, z - Math.cos(t) * 0.012, x + Math.cos(t) * l, 0.05 + 0.13 * hash(i, 5), z + Math.sin(t) * l); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); this.sop = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#8fae3e', emissive: '#2c3a0c', roughness: 0.9, side: THREE.DoubleSide })); this.sop.scale.set(2.6, 2.2, 2.6); this.sop.castShadow = true; this.sop.visible = false; G.scene.add(this.sop); }
  }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? [{ x: this.x, z: this.z, c: '#5b6a78', t: 'L' }] : []; }
  near() { const G = this.G; if (!this.open || (G.car && (G.car.flying || G.car.speed > 7 || G.car.fuse > 0)) || G.guards.level > 0 || dist(this.x, this.z, G.px, G.pz) > 9) return null; const b = bowlBest(); return { icon: 'flag', short: 'Bowl', text: `Go road bowling${b ? `. Your best: ${b} throws` : ''}`, go: () => this.start() }; }
  private lay() {
    const G = this.G, w = G.w, n = w.nearest(this.x, this.z, 30, (e) => e.cls === 4 && e.len > 400); if (!n) return false; this.e = n.e; const g = new THREE.Group(); this.s0 = 14; this.s1 = n.e.len - 22;
    for (const [s, dark] of [[this.s0, 0], [this.s1, 1]]) { const p = w.point(n.e, s), hw = n.e.w / 2 - 0.15, P: number[] = [], C: number[] = [], N = 18, rows = dark ? 2 : 1; for (let r = 0; r < rows; r++) for (let i = 0; i < N; i++) { const a = -hw + (i / N) * hw * 2, b = -hw + ((i + 1) / N) * hw * 2, u = r * 0.24, v = u + 0.24, c = dark && (i + r) % 2 ? 0.03 : 0.74, at = (o: number, l: number) => { const x = p.x - p.dz * o + p.dx * l, z = p.z + p.dx * o + p.dz * l; return [x, w.floor(x, z) + 0.045, z]; }; const q = [at(a, u), at(b, u), at(b, v), at(a, v)]; for (const k of [0, 1, 2, 0, 2, 3]) { P.push(...q[k]); C.push(c, c, c); } }
      const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); m.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); m.computeVertexNormals(); const M = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); M.receiveShadow = true; g.add(M);
      if (dark) for (const sd of [-1, 1]) { const o = sd * (hw + 0.55), x = p.x - p.dz * o, z = p.z + p.dx * o, pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.4, 8).translate(0, 1.2, 0), new THREE.MeshStandardMaterial({ color: '#e9e6da', roughness: 0.6 })), f = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5).translate(0.42, 2.1, 0), new THREE.MeshStandardMaterial({ color: sd < 0 ? '#1f7a3d' : '#c3202a', emissive: sd < 0 ? '#0d3a1b' : '#5a0c12', side: THREE.DoubleSide, roughness: 0.8 })); pole.position.set(x, w.land(x, z), z); f.position.copy(pole.position); f.rotation.y = Math.atan2(p.dx, p.dz) + 0.25; pole.castShadow = f.castShadow = true; g.add(pole, f); } }
    G.scene.add(g); this.things = g; return true;
  }
  private wait = 0;
  tick(dt: number) { if ((this.wait -= dt) > 0) return; this.wait = 1; const d = dist(2420, -4270, this.G.px, this.G.pz); if (d < 600 && !this.things) this.lay(); if (this.things) this.things.visible = d < 700; }
  grab() { if (!this.on) return; const I = this.G.input; this.lean = clamp(I.x + this.hold, -1, 1); for (const b of ['act', 'jump', 'horn'] as const) { if (I.pressed.has(b)) this.tap = true; I.pressed.delete(b); } I.x = I.y = 0; I.lookX = I.lookY = 0; }
  /** Where a place lies along the road and across it: right is more than nothing. */
  private across(x: number, z: number) { const s = this.G.w.along(this.e, x, z), p = this.G.w.point(this.e, s); return { s, o: -(x - p.x) * p.dz + (z - p.z) * p.dx, p }; }
  private move(b: Bowl, dt: number, spin: number) {
    const w = this.G.w; if (b.air) { b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const h = w.floor(b.x, b.z) + R * 2; if (b.y < h) { b.y = h; b.n++; b.vx *= 0.94; b.vz *= 0.94; b.vy = -b.vy * 0.34; if (b.vy < 0.55) { b.vy = 0; b.air = false; } } return true; }
    const v = Math.hypot(b.vx, b.vz), q = this.across(b.x, b.z), out = Math.abs(q.o) - this.e.w / 2, e = 1.2; if (v < 0.12) return false;
    /* the ditch turns it back, and takes most of its speed */ if (out > 0.75) { const nx = -q.p.dz * Math.sign(q.o), nz = q.p.dx * Math.sign(q.o), k = b.vx * nx + b.vz * nz; if (k > 0) { b.vx = (b.vx - nx * k * 1.25) * 0.72; b.vz = (b.vz - nz * k * 1.25) * 0.72; } }
    const rub = out > 0 ? 6.5 : 0.95 + v * 0.018, sx = (w.floor(b.x + e, b.z) - w.floor(b.x - e, b.z)) / (2 * e), sz = (w.floor(b.x, b.z + e) - w.floor(b.x, b.z - e)) / (2 * e), k = Math.max(0, v - rub * dt) / v, bite = out > 0 ? 0 : spin * Math.min(1, v / 4) * dt; const vx = b.vx, vz = b.vz;
    b.vx = vx * k - clamp(sx, -0.2, 0.2) * 5 * dt - (vz / v) * bite; b.vz = vz * k - clamp(sz, -0.2, 0.2) * 5 * dt + (vx / v) * bite; b.x += b.vx * dt; b.z += b.vz * dt; b.y = w.floor(b.x, b.z) + R * 2; return true;
  }
  private away(x: number, z: number, a: number, s: number): Bowl { return { x: x + Math.sin(a) * 0.5, y: this.G.w.floor(x, z) + 0.62, z: z + Math.cos(a) * 0.5, vx: Math.sin(a) * s, vy: s * 0.13, vz: Math.cos(a) * s, air: true, n: 0 }; }
  start() {
    const G = this.G; if (G.missions.run || G.busy) return; if (!this.things && !this.lay()) return; G.busy = true;
    G.fade(() => {
      G.busy = false; if (G.missions.run) return; if (G.car) { G.car.vx = G.car.vz = 0; G.leave(true); } const w = G.w, E = this.e, $ = (id: string) => document.getElementById(id), HUD = $('hud');
      let phase = 'show', t = 0, at = this.s0, x = 0, z = 0, face = 0, best = 0, aim = 0, pow = 0, throws = 0, off = 0, last = 0, roll = 0, ends = 0, look = 0; const wide = save.easy ? 0.05 : 0.03, span = 0.24, step: Step = { text: '', calm: true, stay: true }, ax = new THREE.Vector3(); let b: Bowl = null;
      const left = () => Math.max(0, Math.round(this.s1 - at)), score = () => { $('mscore').innerHTML = `<span class="pts" style="min-width:0;white-space:nowrap">${throws} ${throws === 1 ? 'throw' : 'throws'} &nbsp; ${left()} m to go</span>`; };
      const bar = (a: number, c: number) => { $('mgood').style.left = `${clamp(a, 0, 1) * 100}%`; $('mgood').style.width = `${(clamp(c, 0, 1) - clamp(a, 0, 1)) * 100}%`; };
      const label = () => { const touch = G.input.touch, key = touch ? 'Tap' : 'Press Space'; $('mlabel').textContent = phase === 'aim' ? `${key} to aim` : phase === 'power' ? `${key} to throw` : phase === 'roll' ? (touch ? 'Hold a side of the screen to spin it' : 'A and D, or the arrows, spin it') : ''; $('mwind').textContent = phase === 'aim' ? 'The tuft of grass is the line to take' : ''; if (phase === 'aim') bar((off - wide) / span / 2 + 0.5, (off + wide) / span / 2 + 0.5); else if (phase === 'power') bar(SWEET - 0.08, SWEET + 0.08); $('mbox').classList.toggle('fly', phase === 'swing' || phase === 'rest'); this.el.classList.toggle('rolling', phase === 'roll'); };
      const stand = () => { G.me.x = x; G.me.z = z; G.me.y = w.floor(x, z); };
      /** Steps up to the mark, and finds the line that would run furthest with no spin. */
      const set = () => {
        const p = w.point(E, at); x = p.x; z = p.z; face = Math.atan2(p.dx, p.dz); let top = -1; for (let i = -9; i <= 9; i++) { const a = face - i * 0.02, q = this.away(x, z, a, HARD); let far = at; for (let k = 0; k < 420 && this.move(q, 1 / 24, 0); k++) if (k % 12 === 0) { const s = this.across(q.x, q.z); far = s.s; if (Math.abs(s.o) > E.w / 2) break; } if (far - Math.abs(i) * 0.15 > top) { top = far - Math.abs(i) * 0.15; off = i * 0.02; } }
        best = face - off; phase = 'aim'; t = 0; this.tap = false; this.ball.visible = true; const d = Math.min(15, this.s1 - at + 2), sx = x + Math.sin(best) * d, sz = z + Math.cos(best) * d; this.sop.position.set(sx, w.floor(sx, sz) + 0.03, sz); this.sop.visible = true; stand(); G.me.yaw = face; G.camYaw = face; G.camPitch = 0.16; G.reach = 4.6; G.gaze = new THREE.Vector3(x + Math.sin(face) * 0.6 - Math.cos(face) * 0.75, G.me.y + 1.2, z + Math.cos(face) * 0.6 + Math.sin(face) * 0.75); G.cut(); score(); label();
      };
      /** The bowl in the hand, through the swing of the arm. `k` runs from 0 to 1 and it leaves the hand at 0.72. */
      const inHand = (k: number) => { const th = k < 0.45 ? -2 * Math.sin((k / 0.45) * 1.57) : -2 + (Math.min(1, (k - 0.45) / 0.3)) ** 1.5 * 2.9, yaw = G.me.yaw, r = 0.62, f = Math.sin(th) * r + 0.05; this.ball.position.set(x - Math.cos(yaw) * 0.25 + Math.sin(yaw) * f, G.me.y + 1.36 - Math.cos(th) * r - 0.25 * k, z + Math.sin(yaw) * 0.25 + Math.cos(yaw) * f); G.me.pose = 'bowl'; G.me.t = k; G.poseT = 0.2; };
      const finish = () => { ends = 0.01; phase = 'over'; label(); G.sound.play('win'); G.puffs.confetti(b.x, b.y + 0.6, b.z, 30); G.hud.big(throws <= BOWLS[2] ? 'What a score!' : 'Over the line!', `${throws} throws`, 2); };
      step.start = () => { this.on = true; this.hold = 0; this.el.classList.add('on', 'golf', 'bowls'); HUD.classList.add('frees'); G.dogs.away(); const p = w.point(E, this.s1); const q = w.point(E, this.s1 - 17); /* you wait at the finish while it is shown, so that the road there is built */ G.jump(q.x, q.z, 0); G.reach = 10; G.gaze = new THREE.Vector3(p.x, w.floor(p.x, p.z) + 3.4, p.z); G.camYaw = Math.atan2(p.dx, p.dz) + 0.35; G.camPitch = 0.24; this.ball.visible = false; score(); label(); $('mbox').classList.add('fly'); G.cut(); G.hud.big('Road bowling', `${left()} metres to these flags, in as few throws as you can`, 2.6); };
      step.end = () => { this.on = false; this.lean = this.hold = 0; this.el.classList.remove('on', 'golf', 'bowls', 'rolling'); HUD.classList.remove('frees'); this.ball.visible = this.sop.visible = false; G.gaze = null; G.poseT = 0; G.me.pose = 'move'; G.jump(this.x + 1.2, this.z, 1.6); G.cut(); };
      step.tick = (dt) => {
        const tap = this.tap; this.tap = false; t += dt; G.vx = G.vz = 0; G.me.hurley = false; const slow = save.easy ? 1 : 1.3;
        if (phase === 'show') { G.camYaw -= dt * 0.12; if (t > 2.9 || (tap && t > 0.3)) { G.jump(w.point(E, at).x, w.point(E, at).z, 0); set(); } return; }
        if (phase === 'aim') { stand(); const m = Math.sin(t * 1.9 * slow); $('mmark').style.left = `${(m + 1) * 50}%`; G.me.yaw = face - m * span; inHand(0); G.camYaw = face; if (tap && t > 0.25) { aim = m * span; if (Math.abs(aim - off) < wide) aim = off + (aim - off) * (save.easy ? 0.3 : 0.6); phase = 'power'; t = 0; G.sound.play('ui'); label(); } }
        else if (phase === 'power') { stand(); G.me.yaw = face - aim; inHand(0); const c = (t * 0.7 * slow) % 2, m = c < 1 ? c : 2 - c; $('mmark').style.left = `${m * 100}%`; if (tap && t > 0.12) { pow = m; const e = pow - SWEET; if (Math.abs(e) < 0.08) pow = SWEET + e * (save.easy ? 0.3 : 0.6); phase = 'swing'; t = 0; throws++; label(); } }
        else if (phase === 'swing') { stand(); const k = t / 0.62; inHand(k); if (k > 0.35 && (t - dt) / 0.62 <= 0.35) G.sound.play('swish'); if (k > 0.72) { /* thrown too hard, it slips off the fingers */ const slip = pow > SWEET + 0.09 ? (Math.random() < 0.5 ? -1 : 1) * (pow - SWEET) * 0.42 : 0; b = this.away(x, z, face - aim + slip, HARD * Math.sqrt(clamp(pow / SWEET, 0.12, 1.3))); phase = 'roll'; look = face; t = 0; last = 0; label(); } }
        else if (phase === 'roll') {
          if (t < 0.25) inHand(0.74 + t); else if (t < 0.6) { G.me.pose = 'bowl'; G.me.t = 1; G.poseT = 0.1; } const n = Math.max(1, Math.round(dt * 60)), hit = b.n; let going = true; for (let i = 0; i < n && going; i++) going = this.move(b, dt / n, this.lean * (save.easy ? 1.9 : 1.35)); const v = Math.hypot(b.vx, b.vz); if (b.n > hit) { G.sound.play('ball', 0.55); G.puffs.add(b.x, b.y, b.z, 0, 0.4, 0, [0.5, 0.47, 0.42, 0.5], 0.12, 0.4, 0, 0.5); }
          this.ball.position.set(b.x, b.y, b.z); roll = (v * dt) / (R * 2); if (v > 0.1) this.ball.rotateOnWorldAxis(ax.set(b.vz / v, 0, -b.vx / v), roll); const q = this.across(b.x, b.z); at = clamp(q.s, this.s0, this.s1); if (Math.abs(q.o) > E.w / 2 && !b.air && (last -= dt) < 0) { last = 0.12; G.puffs.add(b.x, b.y, b.z, 0, 0.8, 0, [0.34, 0.4, 0.16, 0.6], 0.1, 0.35, 0, 0.6); }
          if (t > 0.35) { const want = v > 1 ? Math.atan2(b.vx, b.vz) : look; look += Math.atan2(Math.sin(want - look), Math.cos(want - look)) * Math.min(1, dt * 3.2); G.camYaw = look; G.camPitch = 0.2; G.reach += (3.4 - G.reach) * Math.min(1, dt * 3); G.gaze.lerp(ax.set(b.x, b.y + 0.5, b.z), Math.min(1, dt * 9)); } score();
          if (q.s >= this.s1) return finish(); if (going && t < 26) return; phase = 'rest'; t = 0; label(); if (throws >= MOST) { ends = 0.01; phase = 'over'; G.hud.big('Time for tea', 'That will do for today', 2); }
        }
        else if (phase === 'over') { ends += dt; const v = b ? Math.hypot(b.vx, b.vz) : 0; if (v > 0.2) { this.move(b, dt, 0); this.ball.position.set(b.x, b.y, b.z); } if (ends > 2.3) step.done = true; }
        else if (phase === 'rest' && t > 0.7) set();
      };
      const job: Job = { id: 'race', name: 'Road bowling at Curry', icon: '', who: '', look: null, at: [this.x, this.z], pay: 0, hello: [], steps: () => [step] }; G.missions.special(job, () => this.done(throws, at >= this.s1), () => {});
    });
  }
  private done(n: number, over: boolean) {
    const G = this.G, had = bowlBest(), r = over ? bowlRank(n) : 0, win = Math.max(0, PAY[r] - PAY[bowlRank(had)]); if (over && (!had || n < had)) save.best['bowls'] = n; save.money += win; keep(); if (over) G.hud.big(`${n} throws`, r ? `${MEDAL[r][0].toUpperCase() + MEDAL[r].slice(1)} medal${win ? `  +€${win}` : ''}` : `${BOWLS[0]} or fewer wins a medal`, 2.4);
    setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:14dvh;text-align:center">${r ? `<i class="medal ${MEDAL[r]}">${4 - r}</i>` : ''}<h2 style="margin:4px">${over ? `${n} throws` : 'Not over the line yet'}</h2><p>Road bowling at Curry. ${over && had && n < had ? 'Your best yet! ' : over && had && had < n ? `Your best is ${had}. ` : ''}${r < 3 ? `${BOWLS[r]} throws wins ${MEDAL[r + 1]}.` : ''} Spin the bowl round the bends to keep it on the road.</p><div class="row"><button class="go" id="again">Play again</button><button class="bt" id="nah">Done</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus(); }, 2300);
  }
}
