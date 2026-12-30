import * as THREE from 'three';
import type { Game } from './game';
import type { Car } from './vehicles';
import type { Step } from './missions';
import type { Walker } from './actors';
import { somebody, type Look } from './people';
import { clamp, dist, pick } from './util';

/** Three sorts of people hire a hackney: one is late, one has something that must not be shaken, and one wants a bit of divilment. */
export type Sort = 'late' | 'eggs' | 'wild';
type Spot = { x: number; z: number; yaw?: number };
const HAIL: Record<Sort, string[]> = {
  late: ['The bus is gone! Quick as you can!', 'I am late for Mass! Drive on!', 'The chipper shuts in a minute!', 'My train! Foot down, please!'],
  eggs: ['Easy now. I have six eggs on my knee.', 'Mind the bumps! There are six eggs in the bag.', 'Go gently. These eggs are for the show.'],
  wild: ['My mother drives slower than the hearse. Give it a lash!', 'Is this the one that does the leps?', 'I will pay extra for divilment!'],
};
const OUT = ['Ow! Me head!', 'Did you get that licence in a cracker?', 'Mind the paint!', 'I felt that one!'], WHEE = ['Wahey!', 'Again! Again!', 'Do not tell my mother!', 'Good man yourself!', 'Ha ha! More!'];
const THANKS = { good: ['Best driver in the county!', 'You are a star! Keep the change!', 'I will be telling everyone about you!'], fair: ['Grand job. Thanks very much.', 'That will do nicely.', 'Safe home now.'], poor: ['I will walk next time.', 'I think I left my stomach on the last bend.', 'Well. We are here, anyway.'] };

/** One fare: stop for them, bring them where they are going, and be paid by how they liked it. */
export function fare(G: Game, car: () => Car, from: Spot, to: Spot, sort: Sort, paid: (tip: number) => void): Step {
  const M = G.missions, look: Look = somebody(Math.random); let w: Walker = null, aboard = false, t = 0, wait = 0, quiet = 0, eggs = 6, safe = 0, fun = 0, turn = Math.floor(Math.random() * 9);
  const way = dist(from.x, from.z, to.x, to.z), par = 9 + way / 9.5, who = () => ({ b: { x: car().x, y: car().y - 0.5, z: car().z, look } });
  const says = (l: string[]) => { if (quiet > 0) return; quiet = 2.6; G.bubble(who(), l[turn++ % l.length], 2.4); };
  const crack = (n: number) => { if (sort !== 'eggs' || !aboard || eggs <= 0 || t < safe) return; /* one knock, not every scrape of it */ safe = t + 1.5; eggs = Math.max(0, eggs - n); G.sound.play('pop', 0.6); quiet = 0; says(eggs ? ['There goes one!', 'Me eggs!', 'I heard a crack!'] : ['Omelette it is, so.']); };
  const s: Step = { text: 'Pick up your passenger', calm: true, stay: true,
    start: () => { w = M.person(look, from.x, from.z, from.yaw || 0); w.b.pose = 'wave'; },
    goal: () => (G.car !== car() ? { x: car().x, z: car().z } : aboard ? { x: to.x, z: to.z } : { x: from.x, z: from.z }),
    marks: () => [aboard ? { x: to.x, z: to.z, c: '#ff8a1e', t: '' } : { x: from.x, z: from.z, c: '#ffd34d', t: '' }],
    event: (e, a, h) => { if (!aboard) return; const hit = e === 'wall' ? h : e === 'bump' ? h : 0; if (hit > 3) { crack(hit > 9 ? 2 : 1); if (sort === 'late') says(OUT); if (sort === 'wild') says(WHEE); } if (e === 'trick') { fun += a; if (sort === 'wild') says(WHEE); else if (/slide|lep|air|hedge|spin/i.test(String(h))) crack(1); } },
    end: () => { car().rider = null; if (w && !aboard) w.keep = false; },
    tick: (dt) => {
      const c = car(); quiet -= dt; if (G.car !== c) { s.text = 'Get back in your hackney'; return; } const near = dist(c.x, c.z, aboard ? to.x : from.x, aboard ? to.z : from.z) < 12;
      if (!aboard) { s.text = near && c.speed > 3 ? 'Slow down and stop!' : 'Pick up your passenger'; if (!near) return; w.b.yaw = Math.atan2(c.x - w.b.x, c.z - w.b.z); if (c.speed > 3) return; /* over to the door, and in */ wait += dt; const d = dist(w.b.x, w.b.z, c.x, c.z); w.b.pose = 'move'; if (d > c.S.wid / 2 + 0.9 && wait < 3) { w.b.pace = 3.4; w.b.x += Math.sin(w.b.yaw) * 3.4 * dt; w.b.z += Math.cos(w.b.yaw) * 3.4 * dt; return; } aboard = true; G.walkers.remove(w); w = null; c.rider = { look }; G.sound.play('door'); quiet = 0; says(HAIL[sort]); quiet = 3.2; return; }
      t += dt; const l = Math.ceil(par - t); s.text = near ? 'Slow down and stop!' : sort === 'late' ? (l > 0 ? `Hurry! ${l} seconds for a tip` : 'Late, but keep going') : sort === 'eggs' ? `Go gently: ${eggs} eggs left` : `Do tricks for a tip: €${Math.min(20, Math.round(fun))}`;
      if (!near || c.speed > 3) return; const tip = sort === 'late' ? clamp(Math.round((par - t) * 0.9) + 4, 0, 18) : sort === 'eggs' ? eggs * 3 : Math.min(20, Math.round(fun)), k = tip >= 12 ? 'good' : tip >= 5 ? 'fair' : 'poor';
      const a = c.yaw + Math.PI / 2, sd = (to.x - c.x) * Math.sin(a) + (to.z - c.z) * Math.cos(a) > 0 ? 1 : -1; w = M.person(look, c.x + Math.sin(a) * sd * (c.S.wid / 2 + 0.8), c.z + Math.cos(a) * sd * (c.S.wid / 2 + 0.8), a * 1); w.b.yaw = Math.atan2(c.x - w.b.x, c.z - w.b.z); w.b.pose = k === 'poor' ? 'move' : k === 'good' ? 'cheer' : 'wave'; c.rider = null; G.sound.play('door'); G.bubble(w, pick(THANKS[k]), 3); if (k === 'good') G.puffs.confetti(w.b.x, w.b.y + 1.8, w.b.z, 16); paid(tip); s.done = true;
    } };
  return s;
}

let plate: THREE.Material[] = null;
/** The lit sign on the roof. */
export function roofSign(c: Car) {
  if (!plate) { const k = document.createElement('canvas'); k.width = 256; k.height = 72; const g = k.getContext('2d'); g.fillStyle = '#f4f1e4'; g.fillRect(0, 0, 256, 72); g.fillStyle = '#17365f'; g.fillRect(0, 60, 256, 12); g.fillStyle = '#15171a'; g.font = '700 50px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TAXI', 128, 33); const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const face = new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.35, roughness: 0.4 }), side = new THREE.MeshStandardMaterial({ color: '#f0ede0', emissive: '#f0ede0', emissiveIntensity: 0.25, roughness: 0.4 }), foot = new THREE.MeshStandardMaterial({ color: '#1a1b1d', roughness: 0.7 }); plate = [side, side, side, foot, face, face]; }
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.17, 0.16), plate); m.position.set(0, c.S.hgt + 0.09, -0.1); m.castShadow = true; c.g.add(m);
}
