import { Bits, Blaze, char, dentAt } from './damage';
import * as THREE from 'three';
import type { Game } from './game';
import type { Walker } from './actors';
import { SHOUT } from './actors';
import { Look, GARDA } from './people';
import { Car } from './vehicles';
import { save, keep } from './save';
import { hash, clamp, dist, easeAngle, pick, wrap } from './util';
import { fitted } from './rank';

export type Arm = 'fists' | 'hurl' | 'shovel' | 'rake' | 'fork' | 'gun';
/** reach in metres, harm out of 100, seconds a swing takes, how far they are knocked back. */
export const ARMS: Record<Arm, { name: string; reach: number; harm: number; time: number; push: number }> = {
  fists: { name: 'Fists', reach: 1.5, harm: 22, time: 0.36, push: 2 }, hurl: { name: 'Hurley', reach: 2.1, harm: 45, time: 0.42, push: 4 }, shovel: { name: 'Shovel', reach: 2.2, harm: 60, time: 0.58, push: 5.5 },
  rake: { name: 'Rake', reach: 2.7, harm: 40, time: 0.52, push: 3.5 }, fork: { name: 'Pitchfork', reach: 2.6, harm: 52, time: 0.55, push: 4 }, gun: { name: 'Shotgun', reach: 38, harm: 95, time: 0.42, push: 7 },
};
export const ORDER: Arm[] = ['fists', 'hurl', 'shovel', 'rake', 'fork', 'gun'];
type Drop = { arm: Arm | 'shells'; x: number; z: number; y: number; t: number };
const OW = ['Me knee!', 'I give up!', 'What was that for?', 'You divil!', 'Right in the lunch!', 'I felt that!'], RUN = ['Run!', 'Get the guards!', 'Mother of God!', 'He has lost it!', 'Not today!', 'Leg it!'];

/** Weapons, fights and vehicles on fire. People go down, lie there a while, and get up again. */
export class Arms {
  arm: Arm = 'hurl'; loaded = 2; reload = 0; cool = 0; hp = 100; private calm = 9; private due: { t: number; f: () => void }[] = []; drops: Drop[] = []; aim: { x: number; y: number; z: number; foe: boolean } = null; private aimT = 0; private meshes: Record<string, THREE.InstancedMesh> = {}; private flash: THREE.PointLight; private lawT = 0; private look = 0; private heat = 0; bits: Bits; blaze: Blaze;
  constructor(public G: Game) {
    if (!save.arms.length) save.arms = ['fists', 'hurl']; this.arm = save.arms.includes(save.arm) ? (save.arm as Arm) : 'hurl'; this.flash = new THREE.PointLight('#ffcf8a', 0, 14, 1.6); G.scene.add(this.flash); this.bits = new Bits(G); this.blaze = new Blaze(G.scene);
    const put = (arm: Drop['arm'], x: number, z: number) => { const k = G.missions.kerb(x, z, 1.4); this.drops.push({ arm, x: k.x, z: k.z, y: G.w.floor(k.x, k.z), t: 0 }); };
    put('shovel', 34, -62); put('gun', -52, -8); put('rake', 74, 20); put('fork', -64, 92); put('shells', 118, -52);
    G.w.towns.slice(0, 10).forEach((t, i) => { if (t.name === 'Charlestown') return; const r = Math.min(150, t.r * 0.4); (['shells', 'shovel', 'gun', 'rake', 'fork'] as Drop['arm'][]).slice(0, t.name === 'Sligo' ? 5 : 3).forEach((a, j) => put(a, t.x + Math.cos(i * 2 + j * 1.9) * r, t.z + Math.sin(i * 2 + j * 1.9) * r)); });
    const mt = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide }); for (const a of [...ORDER.slice(1), 'shells'] as const) { const m = new THREE.InstancedMesh(G.people.hats[a].geometry, mt, 8); m.frustumCulled = false; m.castShadow = true; m.count = 0; this.meshes[a] = m; G.scene.add(m); }
  }
  has(a: Arm) { return save.arms.includes(a); }
  give(a: Arm, shells = 0) { const fresh = !this.has(a); if (fresh) save.arms.push(a); save.shells = Math.min(60, save.shells + shells); this.take(a); keep(); return fresh; }
  take(a: Arm) { this.arm = a; save.arm = a; keep(); this.G.sound.play('ready', 0.6); }
  next() { const l = ORDER.filter((a) => this.has(a)); this.take(l[(l.indexOf(this.arm) + 1) % l.length]); this.G.hud.note(`<b>${ARMS[this.arm].name}</b>`, 1.2); }

  /** Can this person be hit at all? People with jobs for you, and children, always get out of the way. */
  private fair(p: Walker) { return !p.still && !(p.down > 0) && !(p.b.look.size < 0.9) && (!p.keep || !!p.foe) && !/boy|girl/.test(p.b.look.model); }
  private clear(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { const n = Math.ceil(dist(x0, z0, x1, z1) / 0.8); for (let i = 1; i < n; i++) { const k = i / n; if (this.G.w.push(x0 + (x1 - x0) * k, z0 + (z1 - z0) * k, 0.05, y0 + (y1 - y0) * k)) return false; } return true; }
  /** The thing the player most likely means: what is in front, foes before anybody else. */
  private find(range: number, cone: number) {
    const G = this.G, b = G.me, ways = [G.camYaw, b.yaw]; let best: any = null, bs = 1e9; const see = (x: number, y: number, z: number, o: any, bonus: number) => { const d = dist(x, z, b.x, b.z); if (d > range || d < 0.05) return; const a = Math.atan2(x - b.x, z - b.z), e = Math.min(...ways.map((w) => Math.abs(wrap(a - w)))); if (e > cone && d > 1.6) return; const s = e + (d / range) * 0.5 - bonus; if (s < bs && this.clear(b.x, b.y + 1.4, b.z, x, y, z)) { bs = s; best = { ...o, x, y, z, d }; } };
    for (const p of G.walkers.list) if (this.fair(p)) see(p.b.x, p.b.y + 1.1, p.b.z, { p }, p.foe ? 0.9 : 0.1); for (const t of G.missions.targets()) see(t.x, t.y, t.z, { t }, 0.8); if (this.arm === 'gun') for (const c of G.traffic.cars) if (c !== G.car) see(c.x, c.y + 0.7, c.z, { c }, c.kind === 'garda' ? 0.15 : 0); return best;
  }
  /** The attack button. Gives back false when a hurley has nobody near it, so that the sliotar is pucked instead. */
  attack(): boolean {
    const G = this.G, A = ARMS[this.arm], b = G.me; if (this.cool > 0 || G.swim) return true;
    if (this.arm === 'gun') {
      if (this.reload > 0) return true; if (!this.loaded) { if (!save.shells) { G.sound.play('empty'); G.hud.note('No cartridges left. Look for the red boxes.', 2); this.cool = 0.4; } else this.fill(); return true; }
      const t = this.find(A.reach, 0.5); const a = t ? Math.atan2(t.x - b.x, t.z - b.z) : G.camYaw; b.yaw = a; this.aimT = 0.9; this.cool = A.time; this.loaded--; this.shoot(b.x, b.y, b.z, a, t ? t.y : b.y + 1.2, t ? t.d : 20, null); if (!this.loaded && save.shells) this.due.push({ t: 0.35, f: () => this.fill() }); return true;
    }
    const t = this.find(A.reach + 1.1, 1.1), c = t ? null : this.carAt(b.x, b.z, G.camYaw, A.reach); if (!t && !c && this.arm === 'hurl') return false; if (t) { b.yaw = Math.atan2(t.x - b.x, t.z - b.z); const far = Math.min(1.4, Math.max(0, t.d - 1.1)); G.vx += Math.sin(b.yaw) * far * 6; G.vz += Math.cos(b.yaw) * far * 6; } this.cool = A.time + 0.06; G.puckT = A.time; G.puckLen = A.time; G.sound.play('swish'); this.due.push({ t: A.time * 0.42, f: () => this.strike(b.x, b.y, b.z, b.yaw, this.arm, null) }); return true;
  }
  private fill() { if (this.reload > 0 || this.loaded === 2 || !save.shells) return; this.reload = 0.9; this.G.sound.play('reload'); }
  private carAt(x: number, z: number, yaw: number, reach: number) { return this.G.traffic.cars.find((c) => { const X = x + Math.sin(yaw) * reach * 0.6, Z = z + Math.cos(yaw) * reach * 0.6, dx = X - c.x, dz = Z - c.z, f = Math.sin(c.yaw), g = Math.cos(c.yaw); return Math.abs(dx * f + dz * g) < c.S.len / 2 + 0.4 && Math.abs(dx * g - dz * f) < c.S.wid / 2 + 0.4; }); }
  /** A swing lands. `who` is the person swinging, or nobody when it is the player. */
  private strike(x: number, y: number, z: number, yaw: number, arm: Arm, who: Walker) {
    const G = this.G, A = ARMS[arm], hits = (X: number, Z: number) => { const d = dist(X, Z, x, z); return d < A.reach + 0.4 && (d < 0.7 || Math.abs(wrap(Math.atan2(X - x, Z - z) - yaw)) < 0.95); };
    if (who) { if (!G.car && hits(G.me.x, G.me.z) && Math.abs(G.py - y) < 2) { G.sound.play('thwack'); this.harm(A.harm * 0.24); G.vx += Math.sin(yaw) * 4; G.vz += Math.cos(yaw) * 4; } return; }
    let n = 0; for (const p of G.walkers.list) if (this.fair(p) && Math.abs(p.b.y - y) < 1.6 && hits(p.b.x, p.b.z)) { this.hurt(p, A.harm, Math.sin(yaw), Math.cos(yaw), A.push); n++; if (n > 1) break; }
    if (n) { G.sound.play('thwack', 1, arm === 'shovel' ? 0.7 : 1); if (arm === 'shovel') G.sound.play('clang', 0.5, 0.7); G.jolt(0.16); G.holdT = 0.07; G.puffs.burst(x + Math.sin(yaw) * 1.1, y + 1.25, z + Math.cos(yaw) * 1.1, 6, [0.92, 0.9, 0.84, 0.55], { size: 0.16, sp: 3, life: 0.28 }); this.alarm(x, z, 20); this.law(0.5); return; }
    for (const t of G.missions.targets()) if (hits(t.x, t.z)) { G.missions.event('struck', t); G.sound.play('pop'); return; } const c = this.carAt(x, z, yaw, A.reach); if (c) { c.shot = true; this.dent(c, A.harm * 0.16, { x: x + Math.sin(yaw), z: z + Math.cos(yaw), dx: Math.sin(yaw), dz: Math.cos(yaw), hard: A.harm * 0.12, up: 0.35 + Math.random() * 0.4, wide: 0.42 }); G.sound.play('clang', 0.8); this.G.puffs.burst(x + Math.sin(yaw) * 1.4, y + 1, z + Math.cos(yaw) * 1.4, 5, [1, 0.8, 0.4, 1], { size: 0.08, sp: 4, life: 0.3 }); G.jolt(0.1); if (c.driver) this.bolt(c); this.law(0.25); return; }
    for (const k in G.things.all) for (const t of G.things.all[k]) if (!t.loose && !t.gone && hits(t.x, t.z)) { this.knock(t, k, yaw, 6); return; }
  }
  private knock(t: any, k: string, yaw: number, v: number) { t.loose = true; t.vx = Math.sin(yaw) * v; t.vz = Math.cos(yaw) * v; t.vy = 4; t.spin = 6; this.G.sound.play(k === 'lamp' || k === 'bin' ? 'clang' : k === 'sheep' ? 'baa' : k === 'cow' ? 'moo' : 'bump'); this.G.missions.event('knock', t); }
  /** One barrel. */
  private shoot(x: number, y: number, z: number, yaw: number, ty: number, td: number, who: Walker) {
    const G = this.G, sx = Math.sin(yaw), sz = Math.cos(yaw), mx = x + sx * 1.15, my = y + 1.42, mz = z + sz * 1.15; G.sound.play('shot', who ? clamp(1 - dist(x, z, G.px, G.pz) / 90, 0.15, 0.9) : 1); this.flash.position.set(mx, my, mz); this.flash.intensity = 60; G.puffs.add(mx, my, mz, sx * 3, 0, sz * 3, [1, 0.86, 0.5, 1.2], 0.5, 0.06, 0, 4); for (let i = 0; i < 5; i++) G.puffs.add(mx, my, mz, sx * (2 + i) + Math.random() - 0.5, 0.3 + Math.random() * 0.4, sz * (2 + i) + Math.random() - 0.5, [0.75, 0.75, 0.75, 0.5], 0.3, 0.8, 0, 1.4);
    if (who) { const d = dist(x, z, G.px, G.pz), v = G.car ? G.car.speed : Math.hypot(G.vx, G.vz), k = clamp(1.05 - d / 34 - v * 0.035, 0.1, 0.9); if (Math.random() < k && this.clear(x, my, z, G.px, G.py + 1.2, G.pz)) { if (G.car) this.dent(G.car, 9); this.harm(G.car ? 5 : 15 * clamp(1.2 - d / 40, 0.4, 1)); } return; }
    G.jolt(0.2); G.vx -= sx * 2.2; G.vz -= sz * 2.2; const rise = (ty - my) / Math.max(1, td), R = ARMS.gun.reach; let end = R; for (let s = 1; s < R; s += 0.7) if (G.w.push(x + sx * s, z + sz * s, 0.05, my + rise * s) || my + rise * s < G.w.floor(x + sx * s, z + sz * s, my + 1)) { end = s; break; } let hit = false;
    const off = (X: number, Z: number) => { const u = (X - x) * sx + (Z - z) * sz; return { u, v: Math.abs((X - x) * sz - (Z - z) * sx) }; };
    for (const p of [...G.walkers.list]) { if (!this.fair(p)) continue; const q = off(p.b.x, p.b.z); if (q.u > 0 && q.u < end + 0.8 && q.v < 0.45 + q.u * 0.055 && Math.abs(p.b.y + 1 - (my + rise * q.u)) < 1.5) { this.hurt(p, ARMS.gun.harm * clamp(1.35 - q.u / 34, 0.35, 1.2), sx, sz, ARMS.gun.push * clamp(1.3 - q.u / 26, 0.3, 1)); hit = true; } }
    for (const c of [...G.traffic.cars]) { if (c === G.car) continue; const q = off(c.x, c.z); if (q.u > 0 && q.u < end + 2 && q.v < c.S.wid * 0.7 + q.u * 0.03 && Math.abs(c.y + 0.8 - (my + rise * q.u)) < 1.6) { c.shot = true; { const k = clamp(1.3 - q.u / 36, 0.3, 1); this.dent(c, 34 * k, { x: c.x - sx * c.S.wid * 0.5 + (Math.random() - 0.5) * sz * 1.6, z: c.z - sz * c.S.wid * 0.5 - (Math.random() - 0.5) * sx * 1.6, dx: sx, dz: sz, hard: 6 * k, up: clamp((my + rise * q.u - c.y) / c.S.hgt, 0.3, 0.8), wide: 0.5 }); } G.sound.play('clang', 0.6, 1.3); G.puffs.burst(c.x - sx * c.S.wid * 0.5, c.y + 0.8, c.z - sz * c.S.wid * 0.5, 9, [1, 0.8, 0.45, 1], { size: 0.08, sp: 6, life: 0.35 }); this.bolt(c); hit = true; } }
    for (const t of [...G.missions.targets()]) { const q = off(t.x, t.z); if (q.u > 0 && q.u < end + 1 && q.v < t.r + 0.3 + q.u * 0.04 && Math.abs(t.y - (my + rise * q.u)) < t.r + 1) { G.missions.event('struck', t); G.sound.play('pop'); hit = true; } } for (const k in G.things.all) for (const t of G.things.all[k]) if (!t.loose && !t.gone) { const q = off(t.x, t.z); if (q.u > 0 && q.u < end && q.v < 0.4 + q.u * 0.04) this.knock(t, k, yaw, 8); }
    if (!hit && end < R) G.puffs.burst(x + sx * (end - 0.2), my + rise * end, z + sz * (end - 0.2), 7, [0.75, 0.72, 0.66, 0.8], { size: 0.25, sp: 2, life: 0.5 }); this.alarm(x, z, 55); this.law(hit ? 0.8 : 0.45);
  }
  private law(v: number) { if (this.G.onLaw) this.G.guards.add(v); }
  /** Everybody near hears it and runs. */
  alarm(x: number, z: number, r: number) { let said = 0; for (const p of this.G.walkers.list) if (!p.foe && !p.still && !p.keep && !(p.down > 0) && dist(p.b.x, p.b.z, x, z) < r) { p.flee = 5 + Math.random() * 5; p.stop = 0; if (said < 2 && p.say <= 0) { said++; p.say = 6; this.G.bubble(p, pick(RUN)); this.G.sound.play('hey', 0.5, 0.8 + Math.random() * 0.6); } } for (const c of this.G.traffic.cars) if (c.driver && c.ai?.e && dist(c.x, c.z, x, z) < r) this.bolt(c); }
  private bolt(c: Car) { if (c.ai?.e && c.driver) { c.ai.want = 2.3; c.ai.honk = -20; } }
  hurt(p: Walker, harm: number, dx: number, dz: number, push: number) {
    const G = this.G; p.hp = (p.hp ?? 100) - harm; const out = p.hp <= 0; p.vx = dx * push; p.vz = dz * push; p.b.yaw = Math.atan2(-dx, -dz); G.puffs.burst(p.b.x, p.b.y + 1.2, p.b.z, 5, [0.8, 0.77, 0.7, 0.6], { size: 0.25, sp: 2, life: 0.4 }); if (out || push > 5) { p.down = out ? (p.foe ? 60 : 9 + Math.random() * 4) : 2.6; p.b.pose = 'down'; p.b.t = 0; if (out) p.hp = p.foe ? 0 : 70; } else { p.stagger = 0.45; p.b.pose = 'hit'; p.b.t = 0; }
    if (p.say <= 1 || out) { p.say = 4; G.bubble(p, pick(Math.random() < 0.7 ? OW : SHOUT), 2.2); } G.sound.play('oof', 0.8, (/blouse|nana|bride|lass/.test(p.b.look.model) ? 1.5 : 0.9) + Math.random() * 0.2); if (out && p.foe) { G.missions.event('beaten', p); if (!p.law) G.pay(5); } if (!p.foe) { p.flee = 9; if (!out && !p.keep && Math.random() < 0.18 && !/nana|bride/.test(p.b.look.model)) this.rouse(p, 'fists', 14); }
  }
  /** Turns somebody into an opponent. */
  rouse(p: Walker, arm: Arm, temper = 1e9) { p.foe = { arm, wait: 0.8 + Math.random(), temper }; p.hp = Math.max(p.hp ?? 100, 60); p.flee = 0; p.b.arm = arm; p.b.hurley = arm !== 'fists'; }
  foe(look: Look, x: number, z: number, yaw: number, arm: Arm, hp = 100) { const p = this.G.walkers.person(look, x, z, yaw); p.hp = hp; this.rouse(p, arm); p.hp = hp; return p; }
  /** Moves somebody who is down, running or fighting. Gives back false when they are doing none of those. */
  person(p: Walker, dt: number, d: number): boolean {
    const G = this.G, w = G.w, b = p.b; const slide = (f: number) => { b.x += p.vx * dt; b.z += p.vz * dt; const k = Math.exp(-f * dt); p.vx *= k; p.vz *= k; }; const land = () => { const q = w.push(b.x, b.z, 0.35); if (q) { b.x += q.x; b.z += q.z; } b.y = w.floor(b.x, b.z, b.y + 1); }; const go = (yaw: number, sp: number) => { b.yaw = easeAngle(b.yaw, yaw, 9, dt); b.pace += (sp - b.pace) * Math.min(1, dt * 7); b.x += Math.sin(b.yaw) * b.pace * dt; b.z += Math.cos(b.yaw) * b.pace * dt; b.step += b.pace * dt * 2.9; if (b.pose !== 'puck') b.pose = 'move'; land(); };
    if (p.down > 0) { p.down -= dt; b.pose = 'down'; b.pace = 0; b.up = clamp(p.down / 0.8, 0, 1); slide(4); land(); if (p.down <= 0) { b.pose = 'move'; b.up = undefined; if (p.foe && p.hp <= 0) p.down = 60; else if (!p.foe) this.home(p); } return true; }
    if (p.stagger > 0) { p.stagger -= dt; slide(5); land(); b.pace = 0; if (p.stagger <= 0) b.pose = 'move'; return true; }
    if (p.foe) { const F = p.foe; F.temper -= dt; if (F.temper <= 0) { p.foe = null; b.arm = undefined; b.hurley = false; this.home(p); return true; } F.wait -= dt; const a = Math.atan2(G.px - b.x, G.pz - b.z), gun = F.arm === 'gun', near = gun ? 15 : ARMS[F.arm].reach * 0.72; if (F.swing > 0) { F.swing -= dt; b.t = 1 - F.swing / 0.5; b.pace = 0; b.yaw = easeAngle(b.yaw, a, 6, dt); if (F.swing <= 0) b.pose = 'move'; return true; } b.aim = gun && d < 24; if (p.law && !gun) { go(a, d > 1.1 ? 5.4 : 0); return true; }
      if (d > 45 && !p.law) { b.pace = 0; b.y = w.floor(b.x, b.z, b.y + 1); b.yaw = easeAngle(b.yaw, a, 3, dt); return true; } const seen = !gun || (d < 26 && this.clear(b.x, b.y + 1.4, b.z, G.px, G.py + 1.2, G.pz)); go(a, d > near || !seen ? (gun ? 3 : 4.6) : 0); if (d < near + 0.4 + (gun ? 9 : 0) && seen && F.wait <= 0 && !G.busy) { F.wait = (gun ? 2.4 : 1.15) + Math.random() * 0.9; if (gun) { b.yaw = a; this.shoot(b.x, b.y, b.z, a, G.py + 1.2, d, p); } else { F.swing = 0.5; b.pose = 'puck'; b.t = 0; G.sound.play('swish', 0.6); this.due.push({ t: 0.24, f: () => { if (!(p.down > 0) && !(p.stagger > 0)) this.strike(b.x, b.y, b.z, b.yaw, F.arm, p); } }); } } return true; }
    if (p.flee > 0) { p.flee -= dt; go(Math.atan2(b.x - G.px, b.z - G.pz) + Math.sin(b.t * 0.9 + b.step) * 0.35, 5.2); if (p.flee <= 0) this.home(p); return true; } return false;
  }
  private home(p: Walker) { const b = p.b, n = this.G.w.nearest(b.x, b.z, 60, (e) => e.town > 0 && e.cls < 8); b.pose = 'move'; if (n && !p.keep) { p.e = n.e; p.s = n.s; p.side = (b.x - n.x) * n.dz - (b.z - n.z) * n.dx > 0 ? 1 : -1; } }

  // ---- the player's own health
  harm(n: number) { const G = this.G; if (G.busy || this.hp <= 0) return; this.hp -= n * (save.easy ? 0.7 : 1); this.calm = 0; G.hud.hurt(); G.jolt(0.18); if (this.hp <= 0) { this.hp = 0; G.knockedOut(); } }

  // ---- vehicles
  /** Damage to a vehicle. One that a job needs is never lost, and the Popemobile is bulletproof. */
  dent(c: Car, n: number, at?: { x: number; z: number; dx: number; dz: number; hard: number; up?: number; wide?: number }) {
    if (c.kind === 'pope' || c.mount) return; if (at) { dentAt(c, at.x, at.z, at.dx, at.dz, at.hard, at.up, at.wide); if (dist(c.x, c.z, this.G.px, this.G.pz) < 70) this.bits.smash(at.x, c.y + c.S.hgt * (at.up ?? 0.42), at.z, c.vx, c.vz, at.hard, c.colour); }
    if (c.burnt) return; if (c === this.G.car) n *= 1 - 0.2 * fitted('body'); c.hp = (c.hp ?? 100) - (n * 1500) / Math.max(1100, c.S.mass * 1000 || 1500); if ((this.G.missions.made.includes(c) && !c.prey) || (c === this.G.car && this.G.missions.run?.own)) c.hp = Math.max(c.hp, 35);
    if (c.hp < 30 && !c.flat && at && at.hard > 9) c.flat = 0.7; if (c.hp <= 0) { c.hp = 0; if (c.fire <= 0) this.light(c); }
  }
  /** Sets a vehicle alight. It starts under the bonnet, and there is time to get out and away before the tank goes. */
  light(c: Car, from = 0.04) { if (c.fire > 0 || c.burnt || c.kind === 'pope' || c.kind === 'boat' || c.mount) return; const G = this.G; c.fire = from; G.sound.play('whoosh', 0.5); if (c === G.car) G.hud.big('Fire!', 'Get out before it blows', 2); else if (c.driver) this.bail(c); this.alarm(c.x, c.z, 16); }
  /** How long a fire takes to reach the tank, in seconds. */
  private burning(c: Car, dt: number) {
    const G = this.G, d = dist(c.x, c.z, G.px, G.pz), T = G.car, hose = T && T.kind === 'fire' && T !== c && d < 17 && T.speed < 4;
    if (hose) { c.fire = Math.max(0, c.fire - dt * 0.3); c.burnt = c.burnt ? Math.max(0.1, c.burnt - dt * 9) : 0; const f = Math.random(); for (let i = 0; i < 2; i++) { const k = Math.random(); G.puffs.add(T.x + (c.x - T.x) * k, T.y + 3 + Math.sin(k * 3.1) * 1.6 - k * 1.8, T.z + (c.z - T.z) * k, (c.x - T.x) * 0.8, -1, (c.z - T.z) * 0.8, [0.86, 0.93, 1, 0.6], 0.35 + f * 0.3, 0.4, 3, 1.2); } if (c.fire <= 0 && !c.burnt) { c.hp = Math.max(c.hp, 12); c.steam = 6; if (!c.keep || c.shot === false) G.pay(15, 'Fire out!'); } if (c.fire <= 0) { char(c, c.burnt ? 1 : 0.35, 0); return; } }
    if (c.fire > 0) { c.fire += dt / 9; c.fuse = Math.max(0.01, (1 - c.fire) * 9); char(c, clamp(c.fire * 0.75, 0, 0.7), c.fire * 0.6); this.blaze.car(c, c.fire, G); if (c === G.car && c.fire > 0.3) this.harm(dt * 9); if (c.fire >= 1) { this.boom(c); return; } }
    else if (c.burnt > 0) { c.burnt -= dt; const k = clamp((c.burnt - 48) / 60, 0, 1); if (k > 0) this.blaze.car(c, 0.25 + k * 0.75, G); else if (d < 200) this.blaze.smoke(c.x, c.y + 0.9, c.z, 6, hash(c.id, 7), clamp(c.burnt / 40, 0, 0.5)); char(c, 1, clamp((c.burnt - 55) / 55, 0, 1)); if (c.burnt <= 0 || (c.burnt < 60 && d > 150)) { if (c !== G.car) G.traffic.drop(c); return; } if (k <= 0) return; }
    // the heat of it, on whoever and whatever stands close
    if (!G.car && !G.room && d < c.S.len / 2 + 0.9 && Math.abs(G.py - c.y) < 3) this.harm(dt * 16);
    if ((this.heat -= dt) <= 0) { this.heat = 0.5; for (const o of G.traffic.cars) { if (o === c || o.burnt || o.fire > 0) continue; const q = dist(o.x, o.z, c.x, c.z) - (o.S.len + c.S.len) * 0.36; if (q < 1.6) { this.dent(o, 5); char(o, clamp(0.3 - q * 0.1, 0, 0.3), 0); } } for (const p of G.walkers.list) if (!p.foe && !p.still && !p.keep && !(p.down > 0) && dist(p.b.x, p.b.z, c.x, c.z) < 7) p.flee = Math.max(p.flee || 0, 4); }
  }
  private bail(c: Car) { const G = this.G, D = c.driver; if (!D?.look) return; c.driver = null; c.ai = null; if (D.look === GARDA) G.guards.cars = G.guards.cars.filter((q) => q !== c); const s = c.yaw + Math.PI / 2, p = G.walkers.person(D.look, c.x + Math.sin(s) * (c.S.wid / 2 + 1), c.z + Math.cos(s) * (c.S.wid / 2 + 1), c.yaw); p.keep = false; p.flee = 8; G.bubble(p, pick(RUN)); }
  boom(c: Car) {
    const G = this.G, x = c.x, y = c.y + 0.8, z = c.z, d = dist(x, z, G.px, G.pz); c.fuse = 0; c.fire = 0; c.burnt = 110; c.vy = 6; c.air = 0.01; for (let k = 0; k < 5; k++) { const a = Math.random() * 6.28; dentAt(c, x + Math.cos(a) * 2, z + Math.sin(a) * 2, -Math.cos(a) * 0.4 + 0.01, -Math.sin(a), 8 + Math.random() * 9, 0.35 + Math.random() * 0.5); } c.scorch(); this.bits.blast(x, c.y, z, c.colour); if (c.driver && c !== G.car) this.bail(c); G.sound.play('boom', clamp(1.1 - d / 160, 0.1, 1)); this.flash.position.set(x, y + 1.5, z); this.flash.intensity = 400; for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, q = Math.random() * 7; G.puffs.add(x, y, z, Math.cos(a) * q, 2 + Math.random() * 7, Math.sin(a) * q, [1, 0.35 + Math.random() * 0.45, 0.08, 1], 1.2 + Math.random(), 0.45 + Math.random() * 0.3, 0, 4); } for (let i = 0; i < 18; i++) G.puffs.add(x, y + 1, z, (Math.random() - 0.5) * 4, 2 + Math.random() * 4, (Math.random() - 0.5) * 4, [0.12, 0.11, 0.1, 0.85], 1.6, 2.4, -0.4, 2.2);
    if (d < 70) G.jolt(0.6 * (1 - d / 70)); for (const p of [...G.walkers.list]) { const q = dist(p.b.x, p.b.z, x, z); if (q < 9 && this.fair(p)) this.hurt(p, 130 * (1 - q / 11), (p.b.x - x) / (q || 1), (p.b.z - z) / (q || 1), 9); } for (const o of [...G.traffic.cars]) { const q = dist(o.x, o.z, x, z); if (o === c || q > 9) continue; o.vx += ((o.x - x) / (q || 1)) * 7; o.vz += ((o.z - z) / (q || 1)) * 7; if (o.ai?.e) o.ai.stuck = 2; this.dent(o, 75 * (1 - q / 12), { x: o.x + ((x - o.x) / (q || 1)) * 2, z: o.z + ((z - o.z) / (q || 1)) * 2, dx: o.x - x, dz: o.z - z, hard: 13 * (1 - q / 11) }); }
    if (c === G.car) this.harm(300); else if (d < 9) this.harm(75 * (1 - d / 10)); G.missions.event('boom', c); this.alarm(x, z, 70); if (c.shot) this.law(1);
  }

  /** Gardaí get out of the car and come after you on foot. From three stars on they are armed. */
  private onFoot(dt: number) {
    const G = this.G, L = G.guards; for (const p of [...L.walkers]) if (!G.walkers.list.includes(p) || L.level < 1 || dist(p.b.x, p.b.z, G.px, G.pz) > 75) { L.walkers = L.walkers.filter((q) => q !== p); if (G.walkers.list.includes(p)) { p.foe = null; p.keep = false; p.b.aim = false; p.b.hurley = false; this.home(p); } }
    if ((this.lawT -= dt) > 0 || L.level < 1 || G.car || G.busy) return; this.lawT = 1; const up = L.walkers.filter((p) => !(p.down > 0)).length; if (up >= Math.min(5, L.level + 1)) return; const c = L.cars.find((q) => dist(q.x, q.z, G.px, G.pz) < 24 && q.speed < 3); if (!c) return; const s = c.yaw + Math.PI / 2, p = this.foe(GARDA, c.x + Math.sin(s) * (c.S.wid / 2 + 0.9), c.z + Math.cos(s) * (c.S.wid / 2 + 0.9), c.yaw, L.level >= 3 ? 'gun' : 'fists', 90); p.law = true; L.walkers.push(p); G.sound.play('door', 0.6); G.bubble(p, pick(L.level >= 3 ? ['Armed gardaí! Drop it!', 'Put down the weapon!'] : ['Stop right there!', 'Come here, you!', 'A word, please!']));
  }

  tick(dt: number) {
    const G = this.G, b = G.me; this.cool = Math.max(0, this.cool - dt); this.calm += dt; this.flash.intensity *= Math.exp(-dt * 22); this.aimT = Math.max(0, this.aimT - dt); if (this.calm > 5 && this.hp > 0) this.hp = Math.min(100, this.hp + dt * 9); for (const q of [...this.due]) if ((q.t -= dt) <= 0) { this.due.splice(this.due.indexOf(q), 1); q.f(); }
    if (this.reload > 0 && (this.reload -= dt) <= 0) { const n = Math.min(2 - this.loaded, save.shells); this.loaded += n; save.shells -= n; keep(); }
    b.arm = this.arm; b.aim = this.arm === 'gun' && this.aimT > 0; this.onFoot(dt); if ((this.look -= dt) <= 0) { this.look = 0.1; const t = !G.car && !G.room && !G.busy && this.arm === 'gun' ? this.find(ARMS.gun.reach, 0.5) : null; this.aim = t ? { x: t.x, y: t.y, z: t.z, foe: !!t.p?.foe || !!t.t } : null; }
    this.blaze.begin(); for (const c of [...G.traffic.cars]) {
      if (c.fire > 0 || c.burnt > 0) this.burning(c, dt); else if (c.steam > 0) { c.steam -= dt; this.blaze.smoke(c.x, c.y + 0.8, c.z, 6, hash(c.id, 3), clamp(c.steam / 4, 0, 0.8), 0, true); }
      else if (c.hp < 55 && c.modelled && dist(c.x, c.z, G.px, G.pz) < 160) { /* steam from the radiator, then thin dark smoke */ const n = (c.kind === 'bus' ? -0.44 : 0.4) * c.S.len; this.blaze.smoke(c.x + Math.sin(c.yaw) * n, c.y + c.S.hgt * 0.5, c.z + Math.cos(c.yaw) * n, 2.2 + (55 - c.hp) * 0.05, hash(c.id, 3), clamp((58 - c.hp) / 45, 0.12, 0.75) * clamp(1.4 - c.speed / 22, 0.25, 1), 0, c.hp > 24); }
    }
    this.blaze.end(G.cam.position); this.bits.tick(dt); { const n = this.blaze.near; if (n.k > 0 && n.d < 90 && this.flash.intensity < 30) { this.flash.position.set(n.x, n.y, n.z); this.flash.intensity = (3 + n.k * 11) * (0.82 + 0.18 * Math.sin(G.time * 17) * Math.sin(G.time * 7.3)); } }
    // lying about, to be picked up
    const n: Record<string, number> = {}; for (const q of this.drops) { if (q.t > 0) { q.t -= dt; continue; } const d = dist(q.x, q.z, G.px, G.pz); if (d > 130) continue; if (d < 1.7 && !G.car && !G.busy && !G.room) { q.t = 50; G.sound.play('ready'); const key = G.input.touch ? 'Tap the weapon button to use it, and the arrows to change.' : '<kbd>F</kbd> or click to use it. <kbd>Q</kbd> to change.'; if (q.arm === 'shells') { save.shells = Math.min(60, save.shells + 12); keep(); G.hud.note('12 cartridges', 2); } else { const fresh = this.give(q.arm, q.arm === 'gun' ? 10 : 0); G.hud.note(`<b>${ARMS[q.arm].name}</b>${fresh ? ' &nbsp;' + key : ''}`, fresh ? 4.5 : 1.8); } continue; } const i = n[q.arm] || 0, m = this.meshes[q.arm]; if (i >= 8) continue; n[q.arm] = i + 1; E.set(q.arm === 'shells' ? 0 : 0.35, G.time * 0.9, 0); M.compose(V.set(q.x, q.y + (q.arm === 'shells' ? 0.7 : q.arm === 'gun' ? 0.95 : 1.15), q.z), Q.setFromEuler(E), S.setScalar(1)); m.setMatrixAt(i, M); }
    for (const k in this.meshes) { this.meshes[k].count = n[k] || 0; this.meshes[k].instanceMatrix.needsUpdate = true; }
  }
  /** What the map shows. */
  marks() { return this.drops.filter((q) => q.t <= 0 && dist(q.x, q.z, this.G.px, this.G.pz) < 200); }
}
const M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), S = new THREE.Vector3();
