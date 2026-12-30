import * as THREE from 'three';
import type { Game } from './game';
import type { Job, Step } from './missions';
import { keep, save } from './save';
import { clamp, dist, ease, wrap } from './util';

/** Surfing at Strandhill: three waves. Catch one, steer along it, and jump off the top of it. */
const SPOT = { x: 12192, z: -34306 }, OUT = 84, TRIM = 0.67, WAVES = 3, NEED = [300, 500, 700], PAY = [0, 40, 80, 150], MEDAL = ['', 'bronze', 'silver', 'gold'];
export const surfBest = () => save.best['surf-strand'] ?? -1;
export const surfRank = (n: number) => NEED.filter((q) => n >= q).length;
export const surfMedal = () => MEDAL[surfRank(surfBest())];
export const SURF_NEED = NEED;

/** One board, lying flat with its nose towards +z. */
function plank() {
  const N = 28, M = 8, P: number[] = [], C: number[] = [], I: number[] = [], L = 2.15, W = 0.29, red = new THREE.Color('#c8372c'), white = new THREE.Color('#f1efe6');
  const half = (t: number) => W * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 0.94) / (t < 0.47 ? 0.94 : 1.06), t < 0.47 ? 2.8 : 2.1)), 0.62);
  for (const top of [1, -1]) { const o = P.length / 3; for (let i = 0; i <= N; i++) { const t = i / N, w = half(t), z = (t - 0.5) * L, rise = 0.16 * Math.pow(Math.max(0, t - 0.55) / 0.45, 2) + 0.03 * Math.pow(Math.max(0, 0.2 - t) / 0.2, 2); for (let j = 0; j <= M; j++) { const u = (j / M) * 2 - 1, th = 0.032 * Math.sqrt(Math.max(0, 1 - u * u * u * u)) * Math.min(1, w * 9); P.push(u * w, rise + th * top, z); const s = top > 0 && Math.abs(u) > 0.6 && Math.abs(u) < 0.82 ? red : white; C.push(s.r, s.g, s.b); } } for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = o + i * (M + 1) + j, b = a + M + 1; if (top > 0) I.push(a, b, a + 1, a + 1, b, b + 1); else I.push(a, a + 1, b, a + 1, b + 1, b); } }
  const f = P.length / 3; P.push(0, -0.02, -0.98, 0, -0.02, -0.76, 0, -0.24, -1.0); for (let i = 0; i < 3; i++) C.push(0.12, 0.13, 0.15); I.push(f, f + 1, f + 2, f, f + 2, f + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const F = new THREE.Vector3(), U = new THREE.Vector3(), R = new THREE.Vector3(), M4 = new THREE.Matrix4();
export class Surf {
  on = false; spot = SPOT; private steer = 0; private hop = false; private board: THREE.Mesh; private rack = new THREE.Group();
  constructor(private G: Game) {
    const g = plank(), tint = (c: string) => new THREE.MeshStandardMaterial({ color: c, vertexColors: true, roughness: 0.28, metalness: 0 }); this.board = new THREE.Mesh(g, tint('#ffffff')); this.board.castShadow = true; this.board.visible = false; G.scene.add(this.board);
    ['#ffffff', '#f2c14e', '#6fb7c9', '#e88a5a'].forEach((c, i) => { const m = new THREE.Mesh(g, tint(c)), x = SPOT.x + 3 + i * 0.85, z = SPOT.z + 3 + (i % 2) * 0.25; m.position.set(x, G.w.land(x, z) + 0.92, z); m.rotation.set(-Math.PI / 2 + 0.13, 0, 0.12 * (i - 1.5)); m.castShadow = true; this.rack.add(m); }); this.rack.visible = false; G.scene.add(this.rack);
  }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? [{ x: SPOT.x, z: SPOT.z, c: '#2a86b8', t: 'W' }] : []; }
  near() { const G = this.G; if (!this.open || (G.car && (G.car.flying || G.car.speed > 7 || G.car.fuse > 0)) || dist(SPOT.x, SPOT.z, G.px, G.pz) > 11) return null; const b = surfBest(); return { icon: '🌊', short: 'Surf', text: `Go surfing${b >= 0 ? `. Your best: ${b}` : ''}`, go: () => this.start() }; }
  tick() { this.rack.visible = dist(SPOT.x, SPOT.z, this.G.px, this.G.pz) < 260; }
  /** Takes the stick and the jump button for the board. */
  grab() { if (!this.on) return; const I = this.G.input; this.steer = I.x; this.hop = false; for (const b of ['act', 'jump', 'horn'] as const) { if (I.pressed.has(b)) this.hop = true; I.pressed.delete(b); } I.x = I.y = 0; I.lookX = I.lookY = 0; }
  private show(v: boolean) { this.on = v; const m = document.getElementById('meter'), W = this.G.scenery.waves; m.classList.toggle('on', v); m.classList.toggle('surf', v); m.classList.remove('ride'); document.getElementById('hud').classList.toggle('frees', v); document.getElementById('hud').classList.remove('surfing'); W.want = v ? 1.5 : 1; if (!v) { this.board.visible = false; document.getElementById('mlabel').textContent = ''; } }
  start() {
    const G = this.G, W = G.scenery.waves, w = G.w; if (G.missions.run) return; if (G.car) { G.car.vx = G.car.vz = 0; G.leave(true); }
    const $ = (id: string) => document.getElementById(id), step: Step = { text: '', calm: true, stay: true }, b = G.me, slack = save.easy ? 1 : 1.35;
    let n = 0, total = 0, got = 0, phase = '', t = 0, x = 0, z = 0, psi = 0, q = 0, K = 0, side = 0, vy = 0, up = 0, spin = 0, y = 0, base = 0, lean = 0, told = false; const each: number[] = [];
    const score = () => { $('mscore').innerHTML = `<b class="pts">${total + Math.round(got)}</b>` + Array.from({ length: WAVES }, (_, i) => `<i class="${i < each.length ? 'yes' : i === n ? 'now' : ''}"></i>`).join(''); };
    /** Which way is straight in to the beach. */
    const inward = () => { const e = 16, a = W.feel(x + e, z).s - W.feel(x - e, z).s, c = W.feel(x, z + e).s - W.feel(x, z - e).s; return Math.atan2(-a, -c); };
    const out = () => { [x, z] = [SPOT.x, SPOT.z]; W.update(x, z); for (let i = 0; i < 80 && W.feel(x, z).s < OUT; i++) { const a = inward(); x -= Math.sin(a) * 2; z -= Math.cos(a) * 2; if (i % 20 === 19) W.update(x, z); } };
    const wait = () => { phase = 'wait'; t = 0; got = 0; psi = q = up = lean = 0; out(); base = inward(); G.camYaw = base; G.camPitch = 0.3; G.cut(); $('meter').classList.remove('ride'); $('hud').classList.remove('surfing'); $('mgood').style.left = '34%'; $('mgood').style.width = '22%'; $('mlabel').textContent = `${G.input.touch ? 'Tap' : 'Press Space'} when the wave lifts you`; score(); };
    const finish = (big: string, small: string) => { phase = 'over'; t = 0; $('meter').classList.add('ride'); $('mlabel').textContent = ''; total += Math.round(got); each.push(Math.round(got)); got = 0; score(); G.hud.big(big, small, 1.8); };
    const spill = (big: string) => { G.puffs.water(x, 0.1, z, 50, 1.2); G.sound.play('splash'); finish(big, each.length < WAVES - 1 ? 'Here comes another one' : ''); };
    const trick = (name: string, pts: number) => { got += pts; score(); G.sound.play('coin', 0.7); G.hud.big(name, `+${pts}`, 1); };
    step.start = () => { this.show(true); wait(); };
    step.end = () => { this.show(false); b.x = SPOT.x; b.z = SPOT.z; b.y = w.floor(b.x, b.z); b.pose = 'move'; b.tilt = 0; G.camPitch = 0.24; G.cut(); };
    step.tick = (dt) => {
      const tap = (G.frees.taken() || this.hop) && t > 0.3, st = this.steer; this.hop = false; t += dt; const f0 = W.feel(x, z), yawIn = inward(); base += wrap(yawIn - base) * Math.min(1, dt * 1.6);
      if (phase === 'wait') {
        const u = W.phase(x, z, f0.s), f = u - Math.floor(u); $('mmark').style.left = `${f * 100}%`; y = W.height(x, z); psi = 0;
        if (tap) { if (f > 0.31 && f < 0.6) { phase = 'ride'; t = 0; K = Math.floor(u); q = 0.35; psi = 0.01; side = 0; $('meter').classList.add('ride'); $('hud').classList.add('surfing'); $('mlabel').textContent = ''; G.sound.play('splash', 0.6); G.hud.big('You’re up!', told ? '' : `Steer along the wave. ${G.input.touch ? 'Tap jump' : 'Press Space'} near the top.`, told ? 1 : 2.6); told = true; } else G.hud.big(f < 0.35 ? 'Too soon' : 'Too late', 'Wait for the green', 1); }
      } else if (phase === 'ride' || phase === 'air') {
        psi = clamp(psi + st * 2.3 * dt, -1.45, 1.45); if (Math.abs(st) < 0.1) psi = ease(psi, (psi < 0 ? -1 : 1) * TRIM, save.easy ? 0.9 : 0.45, dt); lean = ease(lean, st, 7, dt); const k = Math.abs(Math.sin(psi));
        const d = 8.6 * Math.sin(psi) * dt, a = base; x += -Math.cos(a) * d; z += Math.sin(a) * d; got += Math.abs(d) * 0.9;
        if (phase === 'ride') {
          q += (k - 0.62) * 1.05 * slack * dt; const now = psi > 0.45 ? 1 : psi < -0.45 ? -1 : 0; if (now && side && now !== side) trick('Cutback!', 20); if (now) side = now;
          if (tap && q > 0.45 || q > 1.02 && k > 0.8 && save.easy) { phase = 'air'; vy = 5.4 + q * 1.1; up = 0.01; spin = 0; G.sound.play('jump', 0.7); G.puffs.water(x, y, z, 16, 0.7); }
          else if (q > 1.08) return finish('Over the back', 'Turn for the beach when you get high up');
          else if (q < -0.75) return spill('Too far in front');
        } else {
          vy -= 9.4 * dt; up += vy * dt; spin += (st * 6.4 + (Math.abs(st) < 0.1 ? 0 : 0)) * dt; q = ease(q, 0.42, 2.2, dt);
          if (up <= 0) { const full = Math.round(Math.abs(spin) / (Math.PI * 2)), rest = Math.abs(wrap(spin)); up = 0; G.puffs.water(x, y, z, 24, 0.8); G.sound.play('splash', 0.7); if (rest > (save.easy ? 1.7 : 1.15)) return spill('Wipeout!'); phase = 'ride'; trick(full ? `${full * 360}!` : 'Lovely air!', 25 + full * 40); }
        }
        /* keep to the same wave: slide in or out until this is the right place on its face */ const want = K + 0.38 + 0.115 * clamp(q, -0.8, 1.06); for (let i = 0; i < 4; i++) { const e = want - W.phase(x, z, W.feel(x, z).s); const m = clamp(e * 28, -2.5, 2.5); x -= Math.sin(base) * m; z -= Math.cos(base) * m; }
        const s = W.feel(x, z).s; y = W.height(x, z); score(); if (phase === 'ride' && Math.random() < dt * 50) { const h = base - psi; G.puffs.add(x - Math.sin(h) * 0.8, y + 0.1, z - Math.cos(h) * 0.8, (Math.random() - 0.5) * 2 - Math.sin(h) * 2, 1.2 + Math.abs(st) * 2.4, (Math.random() - 0.5) * 2 - Math.cos(h) * 2, [0.93, 0.96, 0.97, 0.6], 0.16 + Math.abs(st) * 0.14, 0.6, 0.4, 6); }
        if (s < 13 && phase === 'ride') { got += 20; return finish('All the way in!', '+20'); }
        const swellHere = W.feel(x, z).c; if (swellHere < 0.35) return finish('End of the wave', '');
      } else if (phase === 'over') { y = W.height(x, z); if (t > 2.1) { n++; if (n >= WAVES) { step.done = true; return; } wait(); } }
      /* the board, and the one standing on it */
      const prone = phase === 'wait' || phase === 'over', h = base - psi + (phase === 'air' ? -spin : 0), e = 0.8, sx = Math.sin(h), sz = Math.cos(h), ahead = phase === 'air' ? clamp(vy * 0.06, -0.3, 0.3) : (W.height(x + sx * e, z + sz * e) - W.height(x - sx * e, z - sz * e)) / (2 * e), over = lean * 0.42 + (phase === 'air' ? 0 : (W.height(x + sz * e, z - sx * e) - W.height(x - sz * e, z + sx * e)) / (2 * e) * 0.5);
      F.set(sx, clamp(ahead, -0.7, 0.7), sz).normalize(); R.set(sz, 0, -sx); U.crossVectors(F, R).normalize(); U.addScaledVector(R, -over).normalize(); R.crossVectors(U, F).normalize(); U.crossVectors(F, R); M4.makeBasis(R, U, F); this.board.quaternion.setFromRotationMatrix(M4); const Y = y + up + 0.05; this.board.position.set(x, Y, z); this.board.visible = true;
      b.x = x; b.z = z; b.y = Y + (prone ? 0.12 : 0.03); b.yaw = prone ? h : h + Math.PI * 0.42; b.pose = prone ? 'swim' : 'surf'; b.t += 0; b.pace = 0; b.hurley = false; b.tilt = 0; G.vx = G.vz = 0; G.swim = false; (G as any).vy = 0; G.camYaw = base - psi * 0.55; G.camPitch = ease(G.camPitch, prone ? 0.3 : 0.36, 3, dt);
    };
    const job: Job = { id: 'race', name: 'Surfing at Strandhill', icon: '', who: '', look: null, at: [SPOT.x, SPOT.z], pay: 0, hello: [], steps: () => [step] };
    G.missions.special(job, () => this.done(total), () => {});
  }
  private done(n: number) {
    const G = this.G, had = surfBest(), r = surfRank(n), win = Math.max(0, PAY[r] - PAY[surfRank(had)]); if (n > had) save.best['surf-strand'] = n; save.money += win; keep(); if (r) { G.sound.play('win'); G.puffs.confetti(G.px, G.py + 2.5, G.pz, r * 24); }
    G.hud.big(`${n} points`, r ? `${MEDAL[r][0].toUpperCase() + MEDAL[r].slice(1)} medal${win ? `  +€${win}` : ''}` : `${NEED[0]} wins you a medal`, 2.4);
    setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused || G.car) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:18dvh;text-align:center">${r ? `<i class="medal ${MEDAL[r]}">${4 - r}</i>` : ''}<h2 style="margin:4px">${n} points</h2><p>${r < 3 ? `${NEED[r]} wins ${MEDAL[r + 1]}. ` : ''}${n > had && had >= 0 ? 'Your best yet!' : had > n ? `Your best is ${had}.` : ''}</p><div class="row"><button class="go" id="again">Three more waves</button><button class="bt" id="nah">Done</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus(); }, 2300);
  }
}
