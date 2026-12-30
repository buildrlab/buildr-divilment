import * as THREE from 'three';
import type { Game } from './game';
import type { Job, Step } from './missions';
import { FROM, GREEN, HOLES, lie } from './links';
import { keep, save } from './save';
import { clamp, dist, hash } from './util';

/** Golf with a hurley: three short holes, and the same two taps as a free, one to aim and one to strike. */
const MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 40, 80, 160], SWEET = 0.72, R = 0.022, MOST = 8;
export const GOLF = [11, 8, 6];
export const golfBest = () => save.best['golf'] || 0;
export const golfRank = (n = golfBest()) => (n ? GOLF.filter((q) => n <= q).length : 0);
export const golfMedal = () => MEDAL[golfRank()];
type Ball = { x: number; y: number; z: number; vx: number; vy: number; vz: number; air: boolean; n: number };

export class Golf {
  on = false; private tap = false; private el: HTMLElement; private ball: THREE.Mesh; private course: THREE.Group = null; private flags: THREE.Mesh[] = []; readonly x = FROM.x; readonly z = FROM.z;
  constructor(private G: Game) {
    this.el = document.getElementById('meter'); this.el.addEventListener('pointerdown', () => { if (this.on) this.tap = true; });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(R * 1.7, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, emissive: '#6a6a66' })); this.ball.castShadow = true; this.ball.visible = false; G.scene.add(this.ball);
  }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? [{ x: this.x, z: this.z, c: '#3c8f3a', t: 'G' }] : []; }
  near() { const G = this.G; if (!this.open || (G.car && (G.car.flying || G.car.speed > 7 || G.car.fuse > 0)) || G.guards.level > 0 || dist(this.x, this.z, G.px, G.pz) > 9) return null; const b = golfBest(); return { icon: 'flag', short: 'Golf', text: `Play three holes${b ? `. Your best: ${b} strokes` : ''}`, go: () => this.start() }; }
  /** Greens, tees, sand, the holes and their flags. */
  private build() {
    const G = this.G, w = G.w, g = new THREE.Group(), disc = (cx: number, cz: number, r: number, up: number, mat: THREE.Material, wob: number, dip = 0) => { const P: number[] = [], U: number[] = [], ix: number[] = [], A = 48, B = 7; for (let j = 0; j <= B; j++) for (let i = 0; i < A; i++) { const a = (i / A) * 6.2832, e = 1 + wob * (Math.sin(a * 3 + cx) * 0.5 + Math.sin(a * 5 + cz) * 0.3), q = (j / B) * r * e, x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q; P.push(x, w.land(x, z) + up - dip * (1 - (j / B) ** 2), z); U.push(x / 4, z / 4); if (j < B) { const k = j * A + i, n = j * A + ((i + 1) % A); ix.push(k, n, k + A, n, n + A, k + A); } } const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); m.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); m.setIndex(ix); m.computeVertexNormals(); const M = new THREE.Mesh(m, mat); M.receiveShadow = true; g.add(M); };
    const sheet = (f: (x: number, y: number) => number[], bias: number) => { const c = document.createElement('canvas'); c.width = c.height = 256; const q = c.getContext('2d'), d = q.createImageData(256, 256); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const v = f(x, y), i = (y * 256 + x) * 4; d.data[i] = v[0]; d.data[i + 1] = v[1]; d.data[i + 2] = v[2]; d.data[i + 3] = 255; } q.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: bias, polygonOffsetUnits: bias }); };
    const cut = sheet((x, y) => { const s = x < 128 ? 1.07 : 0.93, n = s * (0.9 + 0.2 * hash(x, y)); return [84 * n, 122 * n, 50 * n]; }, -4), tee = sheet((x, y) => { const n = 0.86 + 0.26 * hash(x, y); return [80 * n, 112 * n, 46 * n]; }, -4), sand = sheet((x, y) => { const n = 0.9 + 0.12 * hash(x, y) + 0.05 * Math.sin((y + Math.sin(x * 0.0491) * 6) * 0.59); return [214 * n, 196 * n, 156 * n]; }, -5), fringe = sheet((x, y) => { const n = 0.8 + 0.34 * hash(x, y); return [74 * n, 104 * n, 42 * n]; }, -3), dark = new THREE.MeshBasicMaterial({ color: '#0b0c0a', polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    const white = new THREE.MeshStandardMaterial({ color: '#f1efe6', roughness: 0.6 }), red = new THREE.MeshStandardMaterial({ color: '#c3202a', emissive: '#5a0c12', roughness: 0.8, side: THREE.DoubleSide });
    HOLES.forEach((h) => {
      const [px, pz] = h.pin, [tx, tz] = h.tee, a = Math.atan2(px - tx, pz - tz); disc(px, pz, GREEN + 1.6, 0.02, fringe, 0.08); disc(px, pz, GREEN, 0.03, cut, 0.06); disc(tx, tz, 3, 0.03, tee, 0.05); for (const [x, z, r] of h.sand) disc(x, z, r, 0.035, sand, 0.22); disc(px, pz, 0.12, 0.034, dark, 0);
      for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), white), x = tx + Math.cos(a) * s * 2, z = tz - Math.sin(a) * s * 2; m.position.set(x, w.land(x, z) + 0.1, z); m.castShadow = true; g.add(m); }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.3, 8).translate(0, 1.15, 0), white), f = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.42, 8, 2).translate(0.35, 2.05, 0), red); pole.position.set(px, w.land(px, pz), pz); f.position.copy(pole.position); pole.castShadow = f.castShadow = true; g.add(pole, f); this.flags.push(f);
    }); G.scene.add(g); this.course = g;
  }
  private wait = 0;
  tick(dt: number) { if ((this.wait -= dt) > 0 && !this.on) return; this.wait = this.course?.visible ? 0 : 0.6; const G = this.G, d = dist(14760, -38840, G.px, G.pz); if (d < 620 && !this.course) this.build(); if (!this.course) return; this.course.visible = d < 700; if (d < 700) for (const f of this.flags) { f.rotation.y = 0.5 + Math.sin(G.time * 0.6) * 0.15; const p = f.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9 - G.time * 9) * 0.09 * p.getX(i)); p.needsUpdate = true; } }
  grab() { if (!this.on) return; const I = this.G.input; for (const b of ['act', 'jump', 'horn'] as const) { if (I.pressed.has(b)) this.tap = true; I.pressed.delete(b); } I.x = I.y = 0; I.lookX = I.lookY = 0; }
  /** One step of the ball: through the air, then bouncing and running over whatever lies there. */
  private move(b: Ball, dt: number, wx: number, wz: number) {
    const w = this.G.w; if (b.air) { b.vy -= 9.81 * dt; b.vx += wx * dt; b.vz += wz * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const h = w.land(b.x, b.z) + R; if (b.y < h) { b.y = h; const l = lie(b.x, b.z), k = l === 'sand' ? 0.05 : l === 'green' ? 0.3 : 0.26; b.n++; b.vx *= l === 'sand' ? 0.15 : 0.5; b.vz *= l === 'sand' ? 0.15 : 0.5; b.vy = -b.vy * k; if (b.vy < 0.7) { b.vy = 0; b.air = false; } } return true; }
    const v = Math.hypot(b.vx, b.vz), l = lie(b.x, b.z), rub = l === 'green' ? 1.15 : l === 'sand' ? 12 : l === 'tee' ? 1.8 : 3, e = 0.6, sx = (w.land(b.x + e, b.z) - w.land(b.x - e, b.z)) / (2 * e), sz = (w.land(b.x, b.z + e) - w.land(b.x, b.z - e)) / (2 * e); if (v < 0.09) { b.vx = b.vz = 0; return false; } const k = Math.max(0, v - rub * dt) / v; b.vx = b.vx * k - sx * 5.2 * dt; b.vz = b.vz * k - sz * 5.2 * dt; b.x += b.vx * dt; b.z += b.vz * dt; b.y = w.land(b.x, b.z) + R; return true;
  }
  /** How a stroke would finish: where it stops. */
  private roll(x: number, z: number, a: number, s: number, tilt: number, wx: number, wz: number) { const b: Ball = { x, y: this.G.w.land(x, z) + R, z, vx: Math.sin(a) * s * Math.cos(tilt), vy: s * Math.sin(tilt), vz: Math.cos(a) * s * Math.cos(tilt), air: tilt > 0, n: 0 }; for (let i = 0; i < 900 && this.move(b, 1 / 40, wx, wz); i++); return b; }
  start() {
    const G = this.G; if (G.missions.run || G.busy) return; G.busy = true;
    G.fade(() => {
      G.busy = false; if (G.missions.run) return; if (G.car) { G.car.vx = G.car.vz = 0; G.leave(true); } if (!this.course) this.build(); const w = G.w, $ = (id: string) => document.getElementById(id), HUD = $('hud'), back = { x: this.x + 1.5, z: this.z };
      let hole = 0, strokes = 0, total = 0, phase = '', t = 0, aim = 0, pow = 0, face = 0, tilt = 0, need = 0, D = 0, off = 0, wide = 0, span = 0.2, wx = 0, wz = 0, wind = 0, ends = 0; const card: number[] = [], b: Ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, air: false, n: 0 }, step: Step = { text: '', calm: true, stay: true };
      const score = () => { $('mscore').innerHTML = `<span class="pts" style="min-width:0;white-space:nowrap">Hole ${hole + 1} of 3 &nbsp; ${total + strokes} ${total + strokes === 1 ? 'stroke' : 'strokes'}</span>`; };
      const bar = (a: number, c: number) => { $('mgood').style.left = `${a * 100}%`; $('mgood').style.width = `${(c - a) * 100}%`; };
      const label = () => { const key = G.input.touch ? 'Tap' : 'Press Space', putt = tilt === 0; $('mlabel').textContent = phase === 'aim' ? `${key} to aim` : phase === 'power' ? `${key} to ${putt ? 'putt' : 'strike'}` : ''; $('mwind').textContent = phase === 'fly' || phase === 'rest' ? '' : `${Math.round(D) || 1} ${Math.round(D) > 1 ? 'metres' : 'metre'} to the hole${wind && !putt ? `, wind ${wind > 0 ? '→' : '←'}` : ''}`; if (phase === 'aim') bar(clamp((off - wide) / span / 2 + 0.5, 0, 1), clamp((off + wide) / span / 2 + 0.5, 0, 1)); else if (phase === 'power') bar(SWEET - (putt ? 0.07 : 0.08), SWEET + (putt ? 0.12 : 0.08)); $('mbox').classList.toggle('fly', phase === 'fly'); };
      /** Stands up to the ball and works out the stroke that would finish at the hole; the green on the bar is that stroke. */
      const set = () => {
        const [px, pz] = HOLES[hole].pin; D = dist(b.x, b.z, px, pz); face = Math.atan2(px - b.x, pz - b.z); const l = lie(b.x, b.z), putt = l === 'green' && D < GREEN * 2; tilt = putt ? 0 : l === 'sand' ? 0.95 : D > 45 ? 0.8 : 0.72; wind = putt ? 0 : [0.5, -0.8, 1][hole] * (save.easy ? 0.8 : 1.4); wx = -Math.cos(face) * wind; wz = Math.sin(face) * wind;
        off = 0; need = 5; for (let r = 0; r < 3; r++) { let lo = 0.3, hi = putt ? 9 : 48; const over = putt ? 0.35 : 0; for (let i = 0; i < 15; i++) { need = (lo + hi) / 2; const e = this.roll(b.x, b.z, face - off, need, tilt, wx, wz), go = (e.x - b.x) * Math.sin(face) + (e.z - b.z) * Math.cos(face); if (go < D + over) lo = need; else hi = need; } const e = this.roll(b.x, b.z, face - off, need, tilt, wx, wz), side = -(e.x - b.x) * Math.cos(face) + (e.z - b.z) * Math.sin(face); /* side is to the right */ off -= Math.atan2(side, Math.max(D, 1)); }
        span = putt ? 0.16 : 0.2; off = clamp(off, -span * 0.8, span * 0.8); wide = putt ? Math.max(0.018, Math.atan2(save.easy ? 0.3 : 0.17, D)) : 0.035; phase = 'aim'; t = 0; this.tap = false; ends = 0; G.me.x = b.x + Math.cos(face) * 0.72 - Math.sin(face) * 0.2; G.me.z = b.z - Math.sin(face) * 0.72 - Math.cos(face) * 0.2; G.me.y = w.floor(G.me.x, G.me.z); G.me.yaw = face; G.camYaw = face; G.camPitch = putt ? 0.27 : 0.15; G.reach = 4.7; G.gaze = new THREE.Vector3(b.x, b.y + 0.9, b.z); G.cut(); this.ball.position.set(b.x, b.y + R, b.z); this.ball.visible = true; score(); label();
      };
      const tee = () => { const h = HOLES[hole]; [b.x, b.z] = h.tee; b.y = w.land(b.x, b.z) + R; strokes = 0; set(); phase = 'show'; label(); $('mbox').classList.add('fly'); this.ball.visible = false; const [px, pz] = h.pin; G.reach = 8; G.gaze = new THREE.Vector3(px, w.land(px, pz) + 1.4, pz); G.camYaw = face + 0.5; G.camPitch = 0.3; G.cut(); G.hud.big(`Hole ${hole + 1}`, `${Math.round(D)} metres to this flag`, 2.2); };
      const holed = () => { ends = 0.01; card.push(strokes); total += strokes; strokes = 0; this.ball.visible = false; G.sound.play('win'); G.puffs.confetti(b.x, b.y + 0.6, b.z, 26); };
      step.start = () => { this.on = true; this.el.classList.add('on', 'golf'); HUD.classList.add('frees'); G.dogs.away(); tee(); G.cut(); };
      step.end = () => { this.on = false; this.el.classList.remove('on', 'golf'); HUD.classList.remove('frees'); this.ball.visible = false; G.gaze = null; G.jump(back.x, back.z, 0); G.cut(); };
      step.tick = (dt) => {
        const tap = this.tap; this.tap = false; t += dt; G.vx = G.vz = 0; const slow = save.easy ? 1 : 1.3; if (phase === 'show') { G.camYaw -= dt * 0.2; if (t > 2.4 || (tap && t > 0.3)) set(); return; } if (phase === 'aim' || phase === 'power') { G.me.x = b.x + Math.cos(face) * 0.72 - Math.sin(face) * 0.2; G.me.z = b.z - Math.sin(face) * 0.72 - Math.cos(face) * 0.2; G.camYaw = face; }
        if (phase === 'aim') { const m = Math.sin(t * 1.9 * slow); $('mmark').style.left = `${(m + 1) * 50}%`; G.me.yaw = face - m * span; if (tap && t > 0.25) { aim = m * span; /* near enough is good enough on the easy setting */ if (Math.abs(aim - off) < wide) aim = off + (aim - off) * (save.easy ? 0.35 : 0.6); phase = 'power'; t = 0; G.sound.play('ui'); label(); } }
        else if (phase === 'power') { const c = (t * 0.7 * slow) % 2, m = c < 1 ? c : 2 - c; $('mmark').style.left = `${m * 100}%`; if (tap && t > 0.12) { pow = m; const e = pow - SWEET; if (e > -0.08 && e < (tilt ? 0.08 : 0.12)) pow = SWEET + e * (save.easy ? 0.3 : 0.6); phase = 'fly'; t = -0.17; strokes++; score(); label(); G.puckT = G.puckLen = 0.42; G.me.hurley = true; G.sound.play('swish'); } }
        else if (ends > 0) { ends += dt; if (ends > 2.3) { hole++; if (hole >= HOLES.length) step.done = true; else tee(); } }
        else if (phase === 'fly') {
          if (t < 0) return; if (t - dt < 0) { G.sound.play('puck', tilt ? 1 : 0.4); const a = face - aim, s = need * Math.sqrt(clamp(pow / SWEET, 0.06, 1.4)); b.vx = Math.sin(a) * s * Math.cos(tilt); b.vy = s * Math.sin(tilt); b.vz = Math.cos(a) * s * Math.cos(tilt); b.air = tilt > 0; b.n = 0; }
          const [px, pz] = HOLES[hole].pin; let going = true; const n = Math.max(1, Math.round(dt * 90)), was = b.n; for (let i = 0; i < n && going; i++) { going = this.move(b, dt / n, wx, wz); const v = Math.hypot(b.vx, b.vz); if (!b.air && dist(b.x, b.z, px, pz) < (save.easy ? 0.26 : 0.15) && v < 2.9) { holed(); G.hud.big(card[card.length - 1] === 1 ? 'Hole in one!' : card[card.length - 1] === 2 ? 'Birdie!' : card[card.length - 1] === 3 ? 'Par!' : 'In the hole!', `${card[card.length - 1]} ${card[card.length - 1] === 1 ? 'stroke' : 'strokes'}`, 2); return; } }
          if (b.n > was) G.sound.play('ball', 0.3); this.ball.position.set(b.x, b.y + R, b.z); if (b.air) G.puffs.add(b.x, b.y, b.z, 0, 0, 0, [1, 1, 1, 0.55], 0.1, 0.16, 0, 0.9);
          if (tilt && t > 0.55) { G.reach = 8; G.gaze.lerp(this.ball.position, Math.min(1, dt * 6)); }
          const lost = w.tide(b.x, b.z) > w.land(b.x, b.z) + 0.05 || w.onRoad(b.x, b.z, 0) || t > 22; if (going && !lost) return; if (lost) { G.hud.big('Lost ball', 'Play it again from the tee', 1.6); strokes++; [b.x, b.z] = HOLES[hole].tee; } b.vx = b.vy = b.vz = 0; b.air = false; b.y = w.land(b.x, b.z) + R;
          if (strokes >= MOST) { G.hud.big('Pick it up', 'On to the next', 1.8); holed(); return; } phase = 'rest'; t = 0;
        }
        else if (t > 0.8) set();
      };
      const job: Job = { id: 'race', name: 'Golf at Rosses Point', icon: '', who: '', look: null, at: [this.x, this.z], pay: 0, hello: [], steps: () => [step] }; G.missions.special(job, () => this.done(card), () => {});
    });
  }
  private done(card: number[]) {
    const G = this.G, n = card.reduce((a, c) => a + c, 0), had = golfBest(), r = golfRank(n), win = Math.max(0, PAY[r] - PAY[golfRank(had)]); if (!had || n < had) save.best['golf'] = n; save.money += win; keep(); G.hud.big(`${n} strokes`, r ? `${MEDAL[r][0].toUpperCase() + MEDAL[r].slice(1)} medal${win ? `  +€${win}` : ''}` : `${GOLF[0]} or fewer wins a medal`, 2.4);
    setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:14dvh;text-align:center">${r ? `<i class="medal ${MEDAL[r]}">${4 - r}</i>` : ''}<h2 style="margin:4px">${n} strokes</h2><p>Golf at Rosses Point: ${card.join(', ')}. ${had && n < had ? 'Your best yet! ' : had && had < n ? `Your best is ${had}. ` : ''}${r < 3 ? `${GOLF[r]} wins ${MEDAL[r + 1]}.` : ''}</p><div class="row"><button class="go" id="again">Play again</button><button class="bt" id="nah">Done</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus(); }, 2300);
  }
}
