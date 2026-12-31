import * as THREE from 'three';
import type { Game } from './game';
import type { Car } from './vehicles';
import type { Job, Step } from './missions';
import type { Walker } from './actors';
import { HIDES } from './horse';
import { somebody } from './people';
import { clockOf } from './runs';
import { keep, save } from './save';
import { clamp, dist, lerp, wrap } from './util';

/** The donkey derby on the strand at Strandhill: out to a barrel and home again, on donkeys that stop whenever they feel like it unless they are bribed with a carrot. */
const LINE: [number, number][] = [[12239, -34394], [12245, -34412], [12253, -34436], [12261, -34464], [12269, -34492], [12276, -34520], [12282, -34546], [12291, -34572], [12302, -34600]];
const WIDE = 8.5, MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 40, 80, 160], C = Object.keys(HIDES);
/** name, how fast, how often it sulks */
const RIVALS: [string, number, number][] = [['Lightning', 1.09, 0.8], ['Sit Down Seán', 1.05, 0.9], ['Mind Your Hat', 1.01, 1.05], ['Slow Paddy', 0.96, 1.25]];
/** Where donkeys stand about: x, z and how many. */
const FIELDS: [number, number, number][] = [[1604, -4452, 1], [150, 196, 1], [2652, -7106, 1], [14730, -37960, 1]];
export const derbyBest = () => save.best['derby'] || 0;
export const derbyRank = () => save.best['derby-medal'] || 0;
export const derbyMedal = () => MEDAL[derbyRank()];

const AT: number[] = [0]; for (let i = 1; i < LINE.length; i++) AT.push(AT[i - 1] + Math.hypot(LINE[i][0] - LINE[i - 1][0], LINE[i][1] - LINE[i - 1][1]));
const LONG = AT[AT.length - 1], TURN = 5, GATE = 13, ALL = LONG * 2 + Math.PI * TURN - GATE;
/** The course from 0 to ALL: up the strand on one side of the middle, round the barrel, and home on the other. */
const mid = (s: number) => { s = clamp(s, -20, LONG); let i = 0; while (i < LINE.length - 2 && AT[i + 1] < s) i++; const k = (s - AT[i]) / (AT[i + 1] - AT[i]), a = LINE[i], b = LINE[i + 1], l = AT[i + 1] - AT[i]; return { x: lerp(a[0], b[0], k), z: lerp(a[1], b[1], k), dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }; };
export const course = (s: number) => {
  if (s <= LONG) { const p = mid(s); return { x: p.x + p.dz * -TURN, z: p.z + p.dx * TURN, dx: p.dx, dz: p.dz }; }
  const e = mid(LONG); if (s < LONG + Math.PI * TURN) { const a = (s - LONG) / TURN, c = Math.cos(a), n = Math.sin(a), rx = -e.dz, rz = e.dx; return { x: e.x + (rx * c + e.dx * n) * TURN, z: e.z + (rz * c + e.dz * n) * TURN, dx: e.dx * c - rx * n, dz: e.dz * c - rz * n }; }
  const p = mid(LONG - (s - LONG - Math.PI * TURN)); return { x: p.x + p.dz * TURN, z: p.z - p.dx * TURN, dx: -p.dx, dz: -p.dz };
};
/** How far round somebody is, looking only near where they were. */
const along = (x: number, z: number, was: number) => { let b = was, bd = 1e9; for (let s = was - 6; s <= was + 14; s += 0.5) { const p = course(clamp(s, 0, ALL + 10)), d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = clamp(s, 0, ALL + 10); } } return { s: b, d: Math.sqrt(bd) }; };

type Mood = { /** until it takes the notion */ next: number; /** ears back: it is about to stop */ warn: number; stuck: number; pats: number };
const calm = (n: number): Mood => ({ next: n, warn: 0, stuck: 0, pats: 0 });
export class Derby {
  private g: THREE.Group = null; private seen = 0; readonly x: number; readonly z: number; private folk: Walker[] = []; private first = ''; private me: Car = null; mood = calm(20); carrots = 0; racing = false; private carrot: { x: number; z: number; o: THREE.Object3D; got: boolean }[] = []; private told = false; /** still chewing: one tap is one carrot */ private fed = 0; private last: Car = null; private field: { s: number; m: Mood; c: Car }[] = [];
  constructor(private G: Game) { const p = mid(-9); this.x = p.x; this.z = p.z; for (let s = -14; s < LONG + 12; s += 11) { const q = mid(s); G.w.greens.push([q.x, q.z, 15]); } }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? [{ x: this.x, z: this.z, c: '#8a6a4a', t: 'E' }] : []; }
  /** Posts and bunting, the barrel to go round, and the line in the sand. */
  private build() {
    const G = this.G, w = G.w, g = new THREE.Group(), white = new THREE.MeshStandardMaterial({ color: '#e8e8e2', roughness: 0.5 }), red = new THREE.MeshStandardMaterial({ color: '#c22a2a', roughness: 0.5 }), rope = new THREE.MeshStandardMaterial({ color: '#cbb98d', roughness: 0.9 });
    const add = (o: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(x, y, z); o.traverse((q) => { q.castShadow = q.receiveShadow = true; }); g.add(o); return o; };
    // stakes and a rope on both sides near the start, where people stand
    for (const sd of [-1, 1]) { const at: THREE.Vector3[] = []; for (let s = -6; s <= 42; s += 6) { const p = mid(s), x = p.x + p.dz * sd * (WIDE + 2.4), z = p.z - p.dx * sd * (WIDE + 2.4), y = w.floor(x, z); if (w.above(x, z) < 0.1) continue; add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.4, 8).translate(0, 0.45, 0), white), x, y, z); at.push(new THREE.Vector3(x, y + 1.05, z)); } const pts: THREE.Vector3[] = []; at.forEach((a, i) => { pts.push(a); if (at[i + 1]) for (const k of [0.25, 0.5, 0.75]) pts.push(a.clone().lerp(at[i + 1], k).add(new THREE.Vector3(0, -0.6 * k * (1 - k), 0))); }); if (pts.length > 2) add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, 0.014, 5), rope), 0, 0, 0); }
    // two poles with a banner between them over the line
    const p = mid(GATE), yaw = Math.atan2(p.dx, p.dz), pole = (sd: number) => { const x = p.x + p.dz * sd * (WIDE + 1.2), z = p.z - p.dx * sd * (WIDE + 1.2), y = w.floor(x, z); for (let i = 0; i < 6; i++) add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.82, 12), i % 2 ? white : red), x, y + 0.3 + i * 0.8, z); return new THREE.Vector3(x, y + 4.5, z); }, a = pole(-1), b = pole(1);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 96; const c = cv.getContext('2d'); c.fillStyle = '#f3efe2'; c.fillRect(0, 0, 1024, 96); c.fillStyle = '#1f5a86'; c.fillRect(0, 0, 1024, 9); c.fillRect(0, 87, 1024, 9); c.font = '700 62px "Barlow Condensed",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('STRANDHILL DONKEY DERBY', 512, 51); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const L = a.distanceTo(b), cloth = new THREE.PlaneGeometry(L, L * 0.094, 40, 3), H = cloth.attributes.position; for (let i = 0; i < H.count; i++) { const u = H.getX(i) / L; H.setY(i, H.getY(i) - 0.45 * (1 - 4 * u * u)); H.setZ(i, Math.sin(u * 19) * 0.05); } cloth.computeVertexNormals(); for (const s of [0, Math.PI]) { const m = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 })); add(m, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); m.rotation.set(0, yaw + s, 0, 'YXZ'); m.rotation.z = Math.atan2(b.y - a.y, L) * (s ? -1 : 1); }
    { const m = new THREE.PlaneGeometry(WIDE * 2, 0.3, 24, 1).rotateX(-Math.PI / 2).rotateY(yaw), q = m.attributes.position; for (let i = 0; i < q.count; i++) q.setY(i, w.floor(p.x + q.getX(i), p.z + q.getZ(i)) + 0.03); const l = new THREE.Mesh(m, white); l.position.set(p.x, 0, p.z); l.receiveShadow = true; g.add(l); }
    // the barrel at the far end, with a flag in it
    { const e = mid(LONG), y = w.floor(e.x, e.z), n: THREE.Vector2[] = []; for (let i = 0; i <= 10; i++) { const k = i / 10; n.push(new THREE.Vector2(0.4 + 0.07 * Math.sin(k * Math.PI), k * 1.15)); } n.push(new THREE.Vector2(0.36, 1.15), new THREE.Vector2(0.36, 1.05), new THREE.Vector2(0, 1.05)); const wood = new THREE.MeshStandardMaterial({ color: '#7d5432', roughness: 0.85 }), iron = new THREE.MeshStandardMaterial({ color: '#4a4744', roughness: 0.6, metalness: 0.6 }); add(new THREE.Mesh(new THREE.LatheGeometry(n, 28), wood), e.x, y - 0.05, e.z); for (const h of [0.12, 0.4, 0.75, 1.03]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.415 + 0.07 * Math.sin((h / 1.15) * Math.PI), 0.415 + 0.07 * Math.sin((h / 1.15) * Math.PI), 0.05, 28, 1, true), iron), e.x, y - 0.03 + h, e.z); add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3, 8), white), e.x, y + 2.2, e.z); const f = new THREE.PlaneGeometry(1, 0.62, 10, 2).translate(0.5, 0, 0), F = f.attributes.position; for (let i = 0; i < F.count; i++) F.setZ(i, Math.sin(F.getX(i) * 6) * 0.07 * F.getX(i)); f.computeVertexNormals(); add(new THREE.Mesh(f, new THREE.MeshStandardMaterial({ color: '#c22a2a', roughness: 0.8, side: THREE.DoubleSide })), e.x, y + 3.35, e.z); w.rail('derby', e.x - 0.3, e.z, e.x + 0.3, e.z, y, 1.1); }
    // carrots, stuck in the sand by the greens
    const cone = new THREE.LatheGeometry([[0, -0.46], [0.02, -0.42], [0.05, -0.2], [0.085, 0.02], [0.095, 0.1], [0.07, 0.15], [0, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)), 14), orange = new THREE.MeshStandardMaterial({ color: '#e2701c', emissive: '#5a2204', roughness: 0.55 }), P: number[] = []; for (let i = 0; i < 16; i++) { const a = i * 2.4, l = 0.24 + 0.1 * Math.sin(i * 5), o = 0.1 + 0.06 * Math.sin(i * 3), x = Math.cos(a), z = Math.sin(a); P.push(-z * 0.014, 0.13, x * 0.014, z * 0.014, 0.13, -x * 0.014, x * o, 0.13 + l, z * o); } const leaf = new THREE.BufferGeometry(); leaf.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); leaf.computeVertexNormals(); const green = new THREE.MeshStandardMaterial({ color: '#4d8a2c', emissive: '#16300a', side: THREE.DoubleSide, roughness: 0.8 });
    for (let i = 0; i < 12; i++) { const s = 26 + (i * (ALL - 50)) / 11, q = course(s), off = [-2.4, 1.9, -0.4, 2.3][i % 4], x = q.x + q.dz * off, z = q.z - q.dx * off, o = new THREE.Group(); o.add(new THREE.Mesh(cone, orange), new THREE.Mesh(leaf, green)); o.scale.setScalar(1.5); o.rotation.z = 0.35; add(o, x, w.floor(x, z) + 0.8, z); this.carrot.push({ x, z, o, got: true }); o.visible = false; }
    G.scene.add(g); this.g = g;
  }
  private stock() {
    const G = this.G, T = G.traffic, put = (x: number, z: number, n: number) => { const d = dist(x, z, G.px, G.pz); if (d > 135 || (d < 25 && G.fresh <= 0) || T.cars.some((q) => q.kind === 'donkey' && dist(q.x, q.z, x, z) < 60)) return; for (let i = 0, k = 0; k < n && i < 40; i++) { const a = i * 2.4 + 0.7, r = 1.5 + i * 0.9, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (G.w.push(X, Z, 1.5, G.w.floor(X, Z)) || G.w.onRoad(X, Z, 1.6) || G.w.above(X, Z) < 0.5 || T.cars.some((q) => dist(q.x, q.z, X, Z) < 3)) continue; const c = T.add('donkey', X, Z, Math.random() * 6.28, C[(Math.abs(Math.round(x / 10)) + k) % 4]); c.parked = true; k++; } };
    const p = mid(-14); put(p.x + 6, p.z + 2, 3); for (const f of FIELDS) put(f[0], f[1], f[2]);
  }
  tick(dt: number) {
    const G = this.G; if (this.racing) for (const q of this.carrot) if (!q.got) { q.o.rotation.y += dt * 2; q.o.position.y = G.w.floor(q.x, q.z) + 0.8 + Math.sin(G.time * 3 + q.x) * 0.08; }
    if ((this.seen -= dt) > 0) return; this.seen = 0.5; const e = mid(LONG / 2), d = dist(e.x, e.z, G.px, G.pz); if (d < 700 && !this.g) this.build(); if (this.g) this.g.visible = d < 800; if (!G.missions.run && !G.room && G.scenery) this.stock();
  }
  near() { const G = this.G; if (!this.open || (G.car && (G.car.flying || G.car.speed > 6 || G.car.fuse > 0)) || G.guards.level > 0 || dist(this.x, this.z, G.px, G.pz) > 8) return null; const b = derbyBest(); return { icon: '🐎', short: 'Derby', text: `Ride in the Donkey Derby${b ? `. Your best: ${clockOf(b)}` : ''}`, go: () => this.start() }; }
  /** What the button on the phone says while on a donkey. */
  get word() { return this.mood.stuck > 0 && !this.carrots ? 'Pat!' : this.racing ? `Carrot ${this.carrots}` : 'Pat'; }
  /** The mind of the donkey the player is on. It says whether it will go. */
  ride(c: Car, dt: number) {
    const G = this.G, m = this.mood, M = c.mount, press = G.input.hit('jump') && (this.fed <= 0 || m.stuck > 0); this.fed -= dt; if (this.last !== c) { this.last = c; if (!this.racing) this.mood = calm(14 + Math.random() * 8); if (!this.told) { this.told = true; setTimeout(() => G.hud.note('Donkeys stop when they feel like it. Keep tapping ' + (G.input.touch ? '<b>Pat</b>' : '<kbd>Space</kbd>') + ' to talk it round.', 6), 1500); } return; }
    const busy = !!G.missions.run && !this.racing; M.ears = clamp(M.ears + (m.warn > 0 || m.stuck > 0 ? 5 : -4) * dt, 0, 1); M.dig = clamp(M.dig + (m.stuck > 0 ? 6 : -5) * dt, 0, 1); if (busy) { m.stuck = m.warn = 0; return; }
    const happy = (n: number, zip: number) => { m.stuck = m.warn = 0; m.pats = 0; m.next = n; c.boost = zip; };
    if (press) {
      if (this.racing && this.carrots > 0) { const good = m.warn > 0; this.carrots--; this.fed = 0.7; happy(good ? 10 : 8, good ? 2.6 : 1.9); G.sound.play('pop', 0.8, 0.8); G.hud.big(good ? 'Good donkey!' : 'Off it goes!', '', 0.9); }
      else if (m.stuck > 0) { m.pats++; G.sound.play('hoof', 0.5, 0.7); if (m.pats >= (save.easy ? 4 : 6)) { happy(this.racing ? 7 : 16 + Math.random() * 12, 0.7); G.hud.big('Good donkey!', '', 0.9); } }
      else if (this.racing && m.warn <= 0) G.hud.note('No carrots left. Ride over one to pick it up.', 2);
    }
    if (m.stuck > 0) { m.stuck += dt; const k = Math.exp(-7 * dt); c.vx *= k; c.vz *= k; if (c.speed < 0.7) c.vx = c.vz = 0; if (m.stuck > 9) happy(12, 0); }
    else if (m.warn > 0) { if ((m.warn -= dt) <= 0) { m.warn = 0; m.stuck = 0.01; m.pats = 0; G.sound.play('bray', 0.9); G.hud.big('Not budging!', this.carrots ? 'Give it a carrot' : `Tap ${G.input.touch ? 'Pat' : 'Space'} to talk it round`, 1.6); } }
    else if (c.speed > 3 && (m.next -= dt) <= 0) { m.warn = save.easy ? 1.7 : 1.2; G.sound.play('snort', 0.7); if (this.racing && this.carrots) G.hud.big('Ears back!', 'Quick, a carrot', 1.2); }
  }
  start() {
    const G = this.G; if (G.missions.run || G.busy) return; G.busy = true;
    G.fade(() => {
      G.busy = false; if (G.missions.run) return; let me: Car = null, wait = 3.4, t = 0, was = 0, place = 5, held = 0, over = 0, away = 0, lost = 0; const M = G.missions, hard = save.easy ? 0.93 : 1, field: { c: Car; name: string; pace: number; s: number; lane: number; m: Mood; sulk: number; n: number }[] = [];
      const lane = (i: number) => (i - 2) * 1.75, first = 2;
      const step: Step = { text: 'The Donkey Derby', calm: true, stay: true, goal: () => { if (G.car !== me) return { x: me.x, z: me.z }; const p = course(Math.min(ALL, was + 40)); return { x: p.x, z: p.z }; }, way: () => { if (G.car !== me) return null; const o: number[] = []; for (let i = 0; i < 12 && was + 4 + i * 5 < ALL + 5; i++) { const p = course(was + 4 + i * 5); o.push(p.x, p.z); } return o; }, marks: () => [...(this.field = field).map((q) => ({ x: q.c.x, z: q.c.z, c: q.c.colour, t: '' })), ...this.carrot.filter((q) => !q.got).map((q) => ({ x: q.x, z: q.z, c: '#e2701c', t: '' }))],
        start: () => {
          if (G.car) G.leave(true); if (!this.g) this.build(); const p = course(first), yaw = Math.atan2(p.dx, p.dz), at = (i: number) => [p.x + p.dz * lane(i), p.z - p.dx * lane(i)], mine = at(2); G.car = null; G.jump(mine[0], mine[1], yaw); for (const c of [...G.traffic.cars]) if (dist(c.x, c.z, p.x, p.z) < 34) G.traffic.drop(c); me = this.me = M.car('donkey', mine[0], mine[1], yaw, C[0]); G.enter(me, true);
          this.racing = this.told = true; M.up = 0; this.fed = 0; this.carrots = 1; this.last = me; this.mood = calm(8); for (const q of this.carrot) { q.got = false; q.o.visible = true; }
          RIVALS.forEach(([name, pace, sulk], i) => { const k = i < 2 ? i : i + 1, q = at(k), c = M.car('donkey', q[0], q[1], yaw, C[[1, 3, 2, 1][i]]); c.driver = { look: { ...somebody(() => 0.09 + i * 0.21), size: 0.9 }, mission: true }; c.ai = { mission: true, brain: () => {} }; field.push({ c, name, pace, s: first, lane: lane(k), m: calm(6 + i * 2.3), sulk, n: 0 }); });
          was = first; this.first = ''; for (let i = 0; i < 10; i++) { const q = mid(4 + i * 3.4), o = WIDE + 3.4 + (i % 3) * 0.5, sd = 1, x = q.x + q.dz * o * sd, z = q.z - q.dx * o * sd, w = M.person(somebody(Math.random), x, z, Math.atan2(-q.dz * sd, q.dx * sd)); w.b.pose = i % 3 ? 'cheer' : 'wave'; this.folk.push(w); } G.cut(); G.hud.big('Donkey Derby', 'Round the barrel and home', 2.4); G.sound.play('bray', 0.8);
        },
        end: () => { this.folk = []; this.racing = false; this.me = null; this.mood = calm(20); for (const q of this.carrot) { q.got = true; q.o.visible = false; } },
        tick: (dt) => {
          if (wait > 0) { const w0 = wait; wait -= dt; me.vx = me.vz = 0; G.stuckT = 0; for (const q of field) q.c.step(dt, 0, 0); if (Math.ceil(w0) !== Math.ceil(wait) && wait < 3) { G.hud.big(wait > 0 ? String(Math.ceil(wait)) : 'They’re off!', '', 0.9); G.sound.play(wait > 0 ? 'tick' : 'go'); } return; }
          t += dt; M.up = t; const a = along(me.x, me.z, was); was = a.s; if (this.mood.stuck > 0) G.stuckT = 0;
          away = G.car === me ? 0 : away + dt; if (away > 30) { step.fail = 'Your donkey went home without you'; return; }
          for (const q of this.carrot) if (!q.got && G.car === me && dist(q.x, q.z, me.x, me.z) < 1.7) { q.got = true; q.o.visible = false; this.carrots++; G.sound.play('coin', 0.7); G.hud.note(`${this.carrots} carrot${this.carrots > 1 ? 's' : ''}`, 1.4); }
          for (const q of field) this.rival(q, dt, was, hard);
          const home = field.filter((q) => q.s >= ALL); if (home.length && !this.first) this.first = home[0].name; over = Math.max(over, home.length); const now = 1 + field.filter((q) => q.s > was).length; held = now === place ? 0 : held + dt; if (held > 0.35) { place = now; held = 0; }
          lost = a.d > WIDE + 4 ? lost + dt : 0; step.text = G.car !== me ? 'Get back up on your donkey' : this.mood.stuck > 0 ? (this.carrots ? `Give it a carrot: ${G.input.touch ? 'tap Carrot' : 'press Space'}` : `Talk it round: keep tapping ${G.input.touch ? 'Pat' : 'Space'}`) : lost > 0.8 ? 'Back to the course' : `You are ${['1st!', '2nd', '3rd', '4th', '5th'][place - 1]}  ·  ${Math.max(0, Math.round((ALL - was) / 5) * 5)} m to go`;
          if (was >= ALL - 0.4) { M.run.place = over + 1; step.done = true; }
        } };
      const job: Job = { id: 'race', name: 'The Donkey Derby', icon: '🐎', who: '', look: null, at: [this.x, this.z], pay: 0, hello: [], steps: () => [step] }; M.special(job, (p) => this.done(p, t), () => this.card('Not this time', step.fail || '', 0));
    });
  }
  /** One of the others. Their donkeys sulk too. */
  private rival(q: { c: Car; pace: number; s: number; lane: number; m: Mood; sulk: number; n: number }, dt: number, mine: number, hard: number) {
    const c = q.c, m = q.m; q.s = along(c.x, c.z, q.s).s; const p = course(Math.min(ALL + 9, q.s + 4)), turning = q.s > LONG - 12 && q.s < LONG + Math.PI * TURN + 4, ln = turning ? q.lane * 0.35 - 0.6 : q.lane, tx = p.x + p.dz * ln, tz = p.z - p.dx * ln, turn = -clamp(wrap(Math.atan2(tx - c.x, tz - c.z) - c.yaw) * 2.6, -1, 1), gap = q.s - mine;
    if (m.stuck > 0) { if ((m.stuck -= dt) <= 0) { m.next = (10 + ((q.n * 37 + q.lane * 11 + 99) % 5)) / q.sulk; q.n++; c.boost = 0.6; } } else if (q.s < ALL && (m.next -= dt) <= 0) { m.stuck = (1.5 + ((q.n * 53 + q.lane * 7 + 77) % 3) * 0.45) * q.sulk; if (dist(c.x, c.z, this.G.px, this.G.pz) < 26) this.G.sound.play('bray', 0.35, 0.9 + q.lane * 0.03); }
    const M = c.mount, st = m.stuck > 0; M.ears = clamp(M.ears + (st || m.next < 0.6 ? 5 : -4) * dt, 0, 1); M.dig = clamp(M.dig + (st ? 6 : -5) * dt, 0, 1); c.go = clamp(q.pace * hard * (1.02 - clamp(gap / 110, -0.17, 0.14)), 0.6, 1.32); if (st) { const k = Math.exp(-7 * dt); c.vx *= k; c.vz *= k; if (c.speed < 0.7) c.vx = c.vz = 0; }
    c.step(dt, st ? 0 : q.s >= ALL + 5 ? -0.4 : 1, st ? 0 : turn); if (q.s >= ALL + 5 && c.v < 0.5) c.vx = c.vz = 0; if (M.beat && dist(c.x, c.z, this.G.px, this.G.pz) < 18) this.G.sound.play('hoof', 0.22, 0.8);
  }
  private done(place: number, t: number) {
    const G = this.G, m = Math.max(0, 4 - place), had = derbyRank(), old = derbyBest(), win = Math.max(0, PAY[m] - PAY[had]); if (!old || t < old) save.best['derby'] = Math.round(t * 10) / 10; if (m > had) save.best['derby-medal'] = m; save.money += win; keep(); G.sound.play(m ? 'win' : 'coin'); if (m) G.puffs.confetti(G.px, G.py + 2, G.pz, m * 30);
    const n = ['', 'You won!', 'Second!', 'Third!', 'Fourth', 'Fifth'][place]; G.hud.big(n, `${clockOf(t)}${win ? `  +€${win}` : ''}`, 2.6); this.card(n, `Your time was <b>${clockOf(t)}</b>. ${place > 1 ? `${this.first} won. Watch the ears: give a carrot when they go back and your donkey never stops.` : old && t < old ? 'Your best yet!' : ''}`, m);
  }
  private card(title: string, text: string, m: number) {
    const G = this.G; setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:18dvh;text-align:center">${m ? `<i class="medal ${MEDAL[m]}">${4 - m}</i>` : ''}<h2 style="margin:4px">${title}</h2><p>The Donkey Derby. ${text}</p><div class="row"><button class="go" id="again">Race again</button><button class="bt" id="nah">Ride on</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus(); }, 2300);
  }
}
