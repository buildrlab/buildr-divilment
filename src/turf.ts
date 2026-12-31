import * as THREE from 'three';
import type { Game } from './game';
import type { Car } from './vehicles';
import type { Job, Step } from './missions';
import type { Walker } from './actors';
import { COATS } from './horse';
import { somebody } from './people';
import { clockOf } from './runs';
import { keep, save } from './save';
import { along, ROUND, spot } from './track';
import { clamp, dist, wrap } from './util';

/** Sligo Racecourse: rails, brush fences and a race once round, and ponies standing about the country for anybody to ride. */
const START = 30, FENCES = [0.09, 0.2, 0.31, 0.43, 0.54, 0.65, 0.77, 0.88], MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 50, 100, 200];
const RIVALS: [string, number][] = [['Bog Rocket', 1], ['Nana’s Fancy', 0.975], ['Mighty Mutton', 0.95], ['Soggy Biscuit', 0.915]];
/** Where ponies stand: x, z and how many. */
const FIELDS: [number, number, number][] = [[12215, -34225, 2], [1560, -4420, 2], [190, 170, 1], [14700, -37990, 1], [4180, -10160, 1]];
export const turfBest = () => save.best['turf'] || 0;
export const turfRank = () => save.best['turf-medal'] || 0;
export const turfMedal = () => MEDAL[turfRank()];
const C = Object.keys(COATS);

export class Turf {
  private g: THREE.Group = null; private seen = 0; readonly x: number; readonly z: number; private folk: Walker[] = []; private first = '';
  constructor(private G: Game) { const p = spot(START - 14); this.x = p.x; this.z = p.z; }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? [{ x: this.x, z: this.z, c: '#7a4a24', t: 'H' }] : []; }
  /** The white rails on both sides, eight fences of birch, and the winning post. */
  private build() {
    const G = this.G, w = G.w, g = new THREE.Group(), white = new THREE.MeshStandardMaterial({ color: '#eceeec', roughness: 0.45 }), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), A = new THREE.Vector3(), B = new THREE.Vector3(), U = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3();
    const n = Math.round(ROUND / 4), posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 7).translate(0, 0.5, 0), white, n * 2), bars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 8).translate(0, 0.5, 0), white, n * 2); let k = 0;
    for (const sd of [-1, 1]) { const at = (i: number) => { const p = spot((i / n) * ROUND), x = p.x + p.dz * p.w * sd, z = p.z - p.dx * p.w * sd; return [x, w.floor(x, z), z]; }; for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1); A.set(a[0], a[1] + 1.12, a[2]); B.set(b[0], b[1] + 1.12, b[2]).sub(A); const l = B.length(); posts.setMatrixAt(k, M.makeTranslation(a[0], a[1], a[2])); bars.setMatrixAt(k++, M.compose(A, Q.setFromUnitVectors(U, B.normalize()), S.set(1, l, 1))); w.rail(`turf${sd}:${i}`, a[0], a[2], b[0], b[2], Math.min(a[1], b[1]), 1.12); } }
    posts.castShadow = bars.castShadow = true; g.add(posts, bars);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d'); c.fillStyle = '#2a2a18'; c.fillRect(0, 0, 256, 128); for (let i = 0; i < 2600; i++) { const x = Math.random() * 256, y = Math.random() * 128, l = 14 + Math.random() * 40, v = Math.random(); c.strokeStyle = v < 0.55 ? `rgb(${50 + v * 60},${58 + v * 70},${28 + v * 20})` : `rgb(${70 + v * 40},${52 + v * 32},${34 + v * 14})`; c.lineWidth = 0.7 + Math.random(); c.beginPath(); c.moveTo(x, y + l); c.lineTo(x + (Math.random() - 0.5) * 9, y); c.stroke(); } const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const birch = new THREE.MeshStandardMaterial({ map: t, roughness: 1 }), board = new THREE.MeshStandardMaterial({ color: '#d8621a', roughness: 0.6 });
    FENCES.forEach((f, i) => { const p = spot(f * ROUND), a = [p.x + p.dz * p.w, p.z - p.dx * p.w], b = [p.x - p.dz * p.w, p.z + p.dx * p.w], m = 8; for (let q = 0; q < m; q++) { const P = (u: number) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], s = P(q / m), e = P((q + 1) / m), ya = w.floor(s[0], s[1]), yb = w.floor(e[0], e[1]), L = dist(s[0], s[1], e[0], e[1]), yaw = Math.atan2(e[0] - s[0], e[1] - s[1]); const put = (geo: THREE.BufferGeometry, mat: THREE.Material, up: number, off: number) => { const o = new THREE.Mesh(geo, mat); o.position.set((s[0] + e[0]) / 2 - p.dx * off, (ya + yb) / 2 + up, (s[1] + e[1]) / 2 - p.dz * off); o.rotation.set(0, yaw, 0, 'YXZ'); o.rotation.x = -Math.atan2(yb - ya, L); o.castShadow = o.receiveShadow = true; g.add(o); };
      const G1 = new THREE.BoxGeometry(0.62, 1, L + 0.02, 1, 2, 10), H = G1.attributes.position, T = G1.attributes.uv; for (let j = 0; j < H.count; j++) { const y = H.getY(j), top = y > 0.4; H.setX(j, H.getX(j) * (top ? 0.55 : 1)); if (top) H.setY(j, y + Math.sin(H.getZ(j) * 9 + q) * 0.025); T.setXY(j, H.getZ(j) / 1.6 + H.getX(j), y + 0.5); } G1.computeVertexNormals(); put(G1, birch, 0.4, 0); put(new THREE.BoxGeometry(0.07, 0.26, L + 0.02), board, 0.13, 0.4); put(new THREE.CylinderGeometry(0.055, 0.055, L + 0.02, 10).rotateX(Math.PI / 2), white, 0.36, 0.42); w.rail(`turf-f${i}:${q}`, s[0], s[1], e[0], e[1], Math.min(ya, yb), 0.92); } });
    { const p = spot(START), r = new THREE.MeshStandardMaterial({ color: '#c0202a', roughness: 0.5 }); for (const sd of [-1, 1]) { const x = p.x + p.dz * (p.w + 0.5) * sd, z = p.z - p.dx * (p.w + 0.5) * sd, y = w.floor(x, z); for (let i = 0; i < 6; i++) { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 14), i % 2 ? white : r); o.position.set(x, y + 0.3 + i * 0.8, z); o.castShadow = true; g.add(o); } const d = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 32).rotateX(Math.PI / 2), r), e = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.075, 32).rotateX(Math.PI / 2), white); d.position.set(x, y + 5.2, z); e.position.copy(d.position); d.rotation.y = e.rotation.y = Math.atan2(p.dx, p.dz); d.castShadow = true; g.add(d, e); } const l = new THREE.Mesh(new THREE.BoxGeometry(p.w * 2, 0.02, 0.35), white); l.position.set(p.x, w.floor(p.x, p.z) + 0.03, p.z); l.rotation.y = Math.atan2(p.dx, p.dz); l.receiveShadow = true; g.add(l); }
    G.scene.add(g); this.g = g;
  }
  /** Ponies wait where they belong, whenever somebody comes near. */
  private stock() {
    const G = this.G, T = G.traffic, put = (x: number, z: number, n: number) => { const d = dist(x, z, G.px, G.pz); if (d > 135 || (d < 25 && G.fresh <= 0) || T.cars.some((q) => q.kind === 'horse' && dist(q.x, q.z, x, z) < 60)) return; for (let i = 0, k = 0; k < n && i < 40; i++) { const a = i * 2.4 + 0.7, r = 1.5 + i * 0.9, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (G.w.push(X, Z, 1.5, G.w.floor(X, Z)) || G.w.onRoad(X, Z, 1.6) || G.w.above(X, Z) < 0.5 || T.cars.some((q) => dist(q.x, q.z, X, Z) < 3.4)) continue; const c = T.add('horse', X, Z, Math.random() * 6.28, C[(Math.abs(Math.round(x / 10)) + k) % 3]); c.parked = true; k++; } };
    const p = spot(START - 32); put(p.x - p.dz * p.w * 0.5, p.z + p.dx * p.w * 0.5, 2); for (const f of FIELDS) put(f[0], f[1], f[2]);
  }
  tick(dt: number) {
    const G = this.G; for (const c of G.traffic.cars) if (c.mount && c !== G.car && !c.driver && c.speed < 0.06 && c.air <= 0 && dist(c.x, c.z, G.px, G.pz) < 90) c.mount.pose(dt, 0, false, 0, 0, false);
    if ((this.seen -= dt) > 0) return; this.seen = 0.5; const d = dist(22040, -33300, G.px, G.pz); if (d < 1000 && !this.g) this.build(); if (this.g) this.g.visible = d < 1100; if (!G.missions.run && !G.room) this.stock();
  }
  near() { const G = this.G; if (!this.open || (G.car && (G.car.flying || G.car.speed > 6 || G.car.fuse > 0)) || G.guards.level > 0 || dist(this.x, this.z, G.px, G.pz) > 9) return null; const b = turfBest(); return { icon: '🐎', short: 'Race', text: `Ride in the Sligo Races${b ? `. Your best: ${clockOf(b)}` : ''}`, go: () => this.start() }; }
  start() {
    const G = this.G; if (G.missions.run || G.busy) return; G.busy = true;
    G.fade(() => {
      G.busy = false; if (G.missions.run) return; let me: Car = null, wait = 3.4, t = 0, got = 0, was = 0, place = 5, held = 0, over = 0, away = 0, lost = 0; const M = G.missions, hard = (save.easy ? 0.95 : 1) + (turfRank() === 3 ? 0.02 : 0), field: { c: Car; name: string; pace: number; s: number; got: number; lane: number; clean: number }[] = [];
      const lane = (i: number) => (i - 2) * 2.7, first = START - 4;
      const step: Step = { text: 'Sligo Races', calm: true, stay: true, goal: () => { if (G.car !== me) return { x: me.x, z: me.z }; const p = spot(was + 60); return got > ROUND - 60 ? { x: spot(START).x, z: spot(START).z } : { x: p.x, z: p.z }; }, way: () => { if (G.car !== me) return null; const o: number[] = []; for (let i = 0; i < 14; i++) { const p = spot(was + 6 + i * 8); o.push(p.x, p.z); } return o; }, marks: () => field.map((q) => ({ x: q.c.x, z: q.c.z, c: q.c.colour, t: '' })),
        start: () => {
          if (G.car && !G.car.mount) G.leave(true); if (!this.g) this.build(); const p = spot(first), yaw = Math.atan2(p.dx, p.dz), at = (i: number) => [p.x + p.dz * lane(i), p.z - p.dx * lane(i)]; const mine = at(2), col = G.car?.mount ? G.car.colour : C[0]; G.car = null; G.jump(mine[0], mine[1], yaw); for (const c of [...G.traffic.cars]) if (dist(c.x, c.z, p.x, p.z) < 60) G.traffic.drop(c); me = M.car('horse', mine[0], mine[1], yaw, col); G.enter(me, true);
          RIVALS.forEach(([name, pace], i) => { const k = i < 2 ? i : i + 1, q = at(k), c = M.car('horse', q[0], q[1], yaw, C[[1, 2, 3, 0][i]]); c.driver = { look: { ...somebody(() => 0.13 + i * 0.23), size: 0.92 }, mission: true }; c.ai = { mission: true, brain: () => {} }; field.push({ c, name, pace, s: first, got: 0, lane: lane(k), clean: 0.45 - i * 0.09 }); });
          M.up = 0; was = first; this.first = ''; const f = spot(START + 2); for (let i = 0; i < 7; i++) { const q = spot(START - 8 + i * 2.6), o = q.w + 1.6 + (i % 2) * 0.8, w = M.person(somebody(Math.random), q.x + q.dz * o, q.z - q.dx * o, Math.atan2(-q.dz, q.dx)); w.b.pose = i % 3 ? 'cheer' : 'wave'; this.folk.push(w); } void f; G.cut(); G.hud.big('Sligo Races', 'Once round, eight fences', 2.4);
        },
        end: () => { this.folk = []; },
        tick: (dt) => {
          if (wait > 0) { const w0 = wait; wait -= dt; me.vx = me.vz = 0; G.stuckT = 0; for (const q of field) q.c.step(dt, 0, 0); if (Math.ceil(w0) !== Math.ceil(wait) && wait < 3) { G.hud.big(wait > 0 ? String(Math.ceil(wait)) : 'They’re off!', '', 0.9); G.sound.play(wait > 0 ? 'tick' : 'go'); } return; }
          t += dt; M.up = t; const a = along(me.x, me.z, was), d = wrap(((a.s - was) / ROUND) * Math.PI * 2) / (Math.PI * 2) * ROUND; if (Math.abs(d) < 60) { got += d; was = a.s; }
          away = G.car === me ? 0 : away + dt; if (away > 30) { step.fail = 'Your pony went home without you'; return; }
          for (const q of field) this.ride(q, dt, got, hard);
          const goal = ROUND + START - first; const home = field.filter((q) => q.got >= goal); if (home.length && !this.first) this.first = home[0].name; over = Math.max(over, home.length); const now = 1 + field.filter((q) => q.got > got).length; held = now === place ? 0 : held + dt; if (held > 0.35) { place = now; held = 0; }
          lost = a.d > spot(a.s).w + 3 ? lost + dt : 0; step.text = G.car !== me ? 'Get back up on your pony' : lost > 0.6 ? 'Leap back in over the rails' : d < -0.02 && me.speed > 3 ? 'Turn round! You are going the wrong way' : `You are ${['1st!', '2nd', '3rd', '4th', '5th'][place - 1]}  ·  ${Math.max(0, Math.round((goal - got) / 10) * 10)} m to go`;
          if (got >= goal) { M.run.place = over + 1; step.done = true; }
        } };
      const job: Job = { id: 'race', name: 'Sligo Races', icon: '🐎', who: '', look: null, at: [this.x, this.z], pay: 0, hello: [], steps: () => [step] }; M.special(job, (p) => this.done(p, t), () => this.card('Not this time', step.fail || '', 0));
    });
  }
  /** One of the others: keeps to its own line, leaps every fence, and never gets too far from the player to be a race. */
  private ride(q: { c: Car; pace: number; s: number; got: number; lane: number; clean: number }, dt: number, mine: number, hard: number) {
    const c = q.c, a = along(c.x, c.z, q.s), d = wrap(((a.s - q.s) / ROUND) * Math.PI * 2) / (Math.PI * 2) * ROUND; q.got += d; q.s = a.s; const p = spot(a.s + 7 + c.v * 0.6), ln = clamp(q.lane, -p.w + 2.5, p.w - 2.5), tx = p.x + p.dz * ln, tz = p.z - p.dx * ln, turn = -clamp(wrap(Math.atan2(tx - c.x, tz - c.z) - c.yaw) * 2.6, -1, 1), gap = q.got - mine;
    c.go = clamp(q.pace * hard * (1.035 - clamp(gap / 200, -0.12, 0.13)), 0.6, 1.2); c.step(dt, 1, turn);
    if (c.air <= 0 && c.v > 3) { const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), good = Math.sin(q.s * 12.9 + q.pace * 78) * 0.5 + 0.5 < q.clean, far = 1.4 + c.v * (good ? 0.27 : 0.14); for (let s = 1.3; s < far; s += 0.4) { const x = c.x + fx * s, z = c.z + fz * s; if (this.G.w.low(x, z, this.G.w.floor(x, z, c.y + 0.6))) { if (c.leap()) { if (good) c.boost = 1.1; else { c.vx *= 0.88; c.vz *= 0.88; } } break; } } }
    if (c.mount.beat && dist(c.x, c.z, this.G.px, this.G.pz) < 22) this.G.sound.play('hoof', 0.3, 0.8);
  }
  private done(place: number, t: number) {
    const G = this.G, m = Math.max(0, 4 - place), had = turfRank(), old = turfBest(), win = Math.max(0, PAY[m] - PAY[had]); if (!old || t < old) save.best['turf'] = Math.round(t * 10) / 10; if (m > had) save.best['turf-medal'] = m; save.money += win; keep(); G.sound.play(m ? 'win' : 'coin'); if (m) G.puffs.confetti(G.px, G.py + 2, G.pz, m * 30);
    const n = ['', 'You won!', 'Second!', 'Third!', 'Fourth', 'Fifth'][place]; G.hud.big(n, `${clockOf(t)}${win ? `  +€${win}` : ''}`, 2.6); this.card(n, `Your time was <b>${clockOf(t)}</b>. ${place > 1 ? `${this.first} won. Tap ${G.input.touch ? 'Leap' : 'Space'} yourself just before a fence for a burst of speed.` : old && t < old ? 'Your best yet!' : ''}`, m);
  }
  private card(title: string, text: string, m: number) {
    const G = this.G; setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:18dvh;text-align:center">${m ? `<i class="medal ${MEDAL[m]}">${4 - m}</i>` : ''}<h2 style="margin:4px">${title}</h2><p>Sligo Races. ${text}</p><div class="row"><button class="go" id="again">Race again</button><button class="bt" id="nah">Ride on</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus(); }, 2300);
  }
}
