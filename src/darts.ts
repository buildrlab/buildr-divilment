import * as THREE from 'three';
import type { Game } from './game';
import type { Job, Step } from './missions';
import { keep, save } from './save';
import { clamp } from './util';

/** Darts in Murray's: three rounds of three. One tap stops the line going across, one more stops the line going up. */
const MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 40, 80, 160], ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const DARTS = [130, 190, 260];
/** The rings, as parts of the radius. The narrow ones are a little wider than on a real board. */
const BULL = 0.055, OUTER = 0.12, T0 = 0.53, T1 = 0.63, D0 = 0.9, SIZE = 0.3;
export const BOARD = { x: 3.55, y: 1.62, z: -4.14 };
export const dartBest = () => save.best['darts'] || 0;
export const dartRank = (n = dartBest()) => DARTS.filter((q) => n >= q).length;
export const dartMedal = () => MEDAL[dartRank()];
/** What a dart is worth, from where it is on the board: x to the right and y up, 1 being the edge. */
export function worth(x: number, y: number): [number, string] {
  const r = Math.hypot(x, y); if (r > 1) return [0, 'Off the board']; if (r < BULL) return [50, 'Bullseye!']; if (r < OUTER) return [25, 'Outer bull']; const a = (Math.atan2(x, y) / (Math.PI * 2) + 1 + 1 / 40) % 1, n = ORDER[Math.floor(a * 20) % 20]; return r > T0 && r < T1 ? [n * 3, `Treble ${n}!`] : r > D0 ? [n * 2, `Double ${n}!`] : [n, String(n)];
}
/** The face of the board, on a square of dark wood. */
export function face() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), M = 512, R = 512 / 1.36, arc = (r0: number, r1: number, a0: number, a1: number, s: string) => { g.beginPath(); g.arc(M, M, r1 * R, a0, a1); g.arc(M, M, r0 * R, a1, a0, true); g.closePath(); g.fillStyle = s; g.fill(); }; g.fillStyle = '#4a2c18'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.10)' : 'rgba(255,200,140,.05)'; g.fillRect(0, (i * 397) % 1024, 1024, 2 + (i % 5)); } g.beginPath(); g.arc(M, M, R * 1.27, 0, 7); g.fillStyle = '#0d0d0c'; g.fill();
  for (let i = 0; i < 20; i++) { const a = ((i - 0.5) / 20) * Math.PI * 2 - Math.PI / 2, b = a + Math.PI / 10, dark = i % 2 === 0; arc(OUTER, D0, a, b, dark ? '#171513' : '#e6d5a8'); arc(T0, T1, a, b, dark ? '#b3232a' : '#1c7a43'); arc(D0, 1, a, b, dark ? '#b3232a' : '#1c7a43'); }
  /* sisal is never one flat colour */ for (let i = 0; i < 9000; i++) { const a = Math.sin(i * 12.9898) * 43758.5, u = (a - Math.floor(a)) * 6.283, q = Math.sin(i * 78.233) * 12543.7, r = Math.sqrt(q - Math.floor(q)) * R; g.fillStyle = i % 2 ? 'rgba(0,0,0,.09)' : 'rgba(255,240,200,.07)'; g.fillRect(M + Math.cos(u) * r, M + Math.sin(u) * r, 3, 3); }
  arc(BULL, OUTER, 0, 6.2832, '#1c7a43'); arc(0, BULL, 0, 6.2832, '#b3232a'); g.strokeStyle = '#c9ccc8'; g.lineWidth = 2.4; for (const r of [BULL, OUTER, T0, T1, D0, 1]) { g.beginPath(); g.arc(M, M, r * R, 0, 7); g.stroke(); } for (let i = 0; i < 20; i++) { const a = ((i - 0.5) / 20) * Math.PI * 2; g.beginPath(); g.moveTo(M + Math.sin(a) * OUTER * R, M - Math.cos(a) * OUTER * R); g.lineTo(M + Math.sin(a) * R, M - Math.cos(a) * R); g.stroke(); }
  g.fillStyle = '#e9e9e2'; g.font = '700 62px "Barlow Condensed", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; ORDER.forEach((n, i) => { const a = (i / 20) * Math.PI * 2; g.fillText(String(n), M + Math.sin(a) * R * 1.135, M - Math.cos(a) * R * 1.135 + 3); }); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export const HALF = SIZE * 1.36;
export class Darts {
  on = false; private tap = false; private set: THREE.Group = null; private darts: THREE.Group[] = []; private across: THREE.Mesh; private up: THREE.Mesh; private want: THREE.Mesh;
  constructor(private G: Game) {}
  grab() { if (!this.on) return; const I = this.G.input; for (const b of ['act', 'jump', 'horn'] as const) { if (I.pressed.has(b)) this.tap = true; I.pressed.delete(b); } I.x = I.y = 0; I.lookX = I.lookY = 0; }
  private build() {
    const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#c8ccd0', roughness: 0.3, metalness: 0.7, emissive: '#3a3c40' }), grip = new THREE.MeshStandardMaterial({ color: '#b98a34', roughness: 0.35, metalness: 0.6, emissive: '#3a2a0c' }), dark = new THREE.MeshStandardMaterial({ color: '#1a1a1c', roughness: 0.6 }), wing = new THREE.MeshStandardMaterial({ color: '#f6f3e8', emissive: '#77746a', roughness: 0.6, side: THREE.DoubleSide });
    for (let i = 0; i < 3; i++) { const d = new THREE.Group(), rod = (a: number, b: number, l: number, z: number, m: THREE.Material) => d.add(new THREE.Mesh(new THREE.CylinderGeometry(a, b, l, 10).rotateX(Math.PI / 2).translate(0, 0, z), m)); /* the point is at nought and the rest stands out into the room */ rod(0.0022, 0.0008, 0.04, 0.014, steel); rod(0.0058, 0.005, 0.055, 0.06, grip); rod(0.003, 0.0035, 0.045, 0.108, dark); for (const a of [0, Math.PI / 2]) d.add(new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.045).rotateY(Math.PI / 2).rotateZ(a + 0.785).translate(0, 0, 0.14), wing)); d.visible = false; d.scale.setScalar(1.5); g.add(d); this.darts.push(d); }
    const line = new THREE.MeshBasicMaterial({ color: '#ffd25e', transparent: true, opacity: 0.95, depthTest: false }); this.across = new THREE.Mesh(new THREE.PlaneGeometry(0.007, HALF * 2), line); this.up = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 0.007), line); this.want = new THREE.Mesh(new THREE.RingGeometry(0.022, 0.029, 28), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false })); for (const m of [this.across, this.up, this.want]) { m.renderOrder = 20; m.visible = false; g.add(m); } this.G.pub.g.add(g); this.set = g; g.position.set(BOARD.x, BOARD.y, BOARD.z + 0.03);
  }
  start() {
    const G = this.G; if (G.missions.run || G.busy || !G.room) return; if (!this.set) this.build(); const $ = (id: string) => document.getElementById(id), el = $('meter'), HUD = $('hud'); let n = 0, total = 0, round = 0, phase = 'x', t = 0, x = 0, y = 0, fx = 0, fy = 0; const rounds: number[] = [], step: Step = { text: '', calm: true, stay: true }, key = () => (G.input.touch ? 'Tap' : 'Press Space');
    const label = () => { $('mscore').innerHTML = `<span class="pts" style="min-width:0;white-space:nowrap">Round ${Math.min(3, rounds.length + 1)}, dart ${Math.min(3, n + 1)} &nbsp; ${total} ${total === 1 ? 'point' : 'points'}</span>`; $('mlabel').textContent = phase === 'x' ? `${key()} to stop the line` : phase === 'y' ? `${key()} to throw` : ''; $('mwind').textContent = ''; }, sweep = (q: number) => Math.sin(q) * 1.08, speed = () => (save.easy ? 1.75 : 2.5);
    const next = () => { phase = 'x'; /* never the same start, so nobody can count it out */ t = Math.random() * 6; this.tap = false; label(); };
    step.start = () => { this.on = true; el.classList.add('on', 'golf', 'darts'); HUD.classList.add('frees', 'arrows'); G.me.x = G.pub.x + BOARD.x - 0.1; G.me.z = G.pub.z - 1.75; G.me.yaw = Math.PI; G.vx = G.vz = 0; G.me.hidden = true; for (const d of this.darts) d.visible = false; next(); G.hud.big('Darts', 'Nine darts. Score all you can', 2); };
    step.end = () => { this.on = false; el.classList.remove('on', 'golf', 'darts'); HUD.classList.remove('frees', 'arrows'); G.still = null; G.me.hidden = false; for (const m of [this.across, this.up, this.want]) m.visible = false; G.camYaw = Math.PI; G.cut(); };
    step.tick = (dt) => {
      const tap = this.tap || G.frees.taken(); this.tap = false; t += dt; G.vx = G.vz = 0; const tall = innerWidth < innerHeight, P = G.pub, far = tall ? 1.75 : 1.2; G.still = { from: new THREE.Vector3(P.x + BOARD.x - (tall ? 0.42 : 0.36), P.y + BOARD.y + 0.2, P.z + BOARD.z + far), to: new THREE.Vector3(P.x + BOARD.x, P.y + BOARD.y + (tall ? 0 : 0.05), P.z + BOARD.z) };
      this.across.visible = phase === 'x' || phase === 'y'; this.up.visible = phase === 'y'; if (phase === 'x') { x = sweep(t * speed()); this.across.position.x = x * SIZE; if (tap) { phase = 'y'; t = Math.random() * 6; G.sound.play('ui'); label(); } }
      else if (phase === 'y') { y = sweep(t * speed()); this.up.position.y = y * SIZE; if (tap) { /* a hand is never quite as steady as an eye */ const s = save.easy ? 0.012 : 0.03; fx = x + (Math.random() - 0.5) * 2 * s; fy = y + (Math.random() - 0.5) * 2 * s; phase = 'fly'; t = 0; this.darts[n].visible = true; G.sound.play('swish'); label(); } }
      else if (phase === 'fly') { const k = clamp(t / 0.2, 0, 1), d = this.darts[n]; d.position.set(fx * SIZE + (1 - k) * 0.12, fy * SIZE - (1 - k) * 0.16 + Math.sin(k * Math.PI) * 0.03, (1 - k) * 1.1); d.rotation.set(-0.1 + (1 - k) * 0.12, 0, k * 2 + n); if (k >= 1) { const [v, w] = worth(fx, fy); round += v; total += v; n++; phase = 'stuck'; t = 0; G.sound.play('bump', v ? 0.35 : 0.7); G.hud.pop(w, v ? `+${v}` : ''); if (v >= 40) G.sound.play('win'); label(); } }
      else if (phase === 'stuck' && t > (n < 3 ? 0.65 : 1.1)) { if (n < 3) next(); else { rounds.push(round); G.missions.event('darts', round); G.hud.big(String(round), ['Not your round', 'Nice arrows', 'Mighty throwing!', 'Savage!'][round >= 100 ? 3 : round >= 60 ? 2 : round >= 26 ? 1 : 0], 1.5); round = 0; n = 0; phase = 'pull'; t = 0; label(); } }
      else if (phase === 'pull' && t > 1.5) { for (const d of this.darts) d.visible = false; if (rounds.length >= 3) step.done = true; else next(); }
    };
    const job: Job = { id: 'race', name: 'Darts in Murray’s', icon: '', who: '', look: null, at: [G.pub.door.x, G.pub.door.z], pay: 0, hello: [], steps: () => [step] }; G.missions.special(job, () => this.done(total, rounds), () => {});
  }
  private done(n: number, rounds: number[]) {
    const G = this.G, had = dartBest(), r = dartRank(n), win = Math.max(0, PAY[r] - PAY[dartRank(had)]); if (n > had) save.best['darts'] = n; save.money += win; keep(); for (const d of this.darts) d.visible = false; if (r) G.sound.play('win');
    const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:12dvh;text-align:center">${r ? `<i class="medal ${MEDAL[r]}">${4 - r}</i>` : ''}<h2 style="margin:4px">${n} points</h2><p>Darts in Murray’s: ${rounds.join(', ')}. ${win ? `You won €${win}. ` : ''}${had && n > had ? 'Your best yet! ' : had > n ? `Your best is ${had}. ` : ''}${r < 3 ? `${DARTS[r]} wins ${MEDAL[r + 1]}.` : ''}</p><div class="row"><button class="go" id="again">Play again</button><button class="bt" id="nah">Done</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus();
  }
}
