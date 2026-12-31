import type { Game } from './game';
import { keep, save } from './save';
import { hash } from './util';
/** Three small dares a day, the same three for everybody, drawn from the date. */
type Dare = { id: string; text: string; of: number; /** what it counts, in the words shown beside the bar */ unit?: string; on?: (n: string, a: any[], G: Game) => number; tick?: (G: Game, dt: number) => number };
const ride = (G: Game, ok: (k: string) => boolean, dt: number) => (G.car && ok(G.car.kind) ? (G.car.speed * dt) / 1000 : 0);
const LIST: Dare[] = [
  { id: 'tricks', text: 'Do 8 tricks in a car', of: 8, on: (n) => (n === 'trick' ? 1 : 0) },
  { id: 'chain', text: 'Do 3 tricks in a row', of: 3, on: (n, a, G) => (n === 'trick' ? -G.chain : 0) },
  { id: 'tractor', text: 'Drive a tractor for 2 km', of: 2, unit: 'km', tick: (G, dt) => ride(G, (k) => k === 'tractor', dt) },
  { id: 'pony', text: 'Ride a pony or a donkey for 1 km', of: 1, unit: 'km', tick: (G, dt) => ride(G, (k) => k === 'horse' || k === 'donkey', dt) },
  { id: 'fences', text: 'Leap 4 walls or hedges on a pony', of: 4, on: (n) => (n === 'leap' ? 1 : 0) },
  { id: 'hedges', text: 'Drive through 12 fences or hedges', of: 12, on: (n, a) => (n === 'smash' ? a[0] : 0) },
  { id: 'far', text: 'Drive 8 km in anything', of: 8, unit: 'km', tick: (G, dt) => ride(G, (k) => k !== 'plane' && k !== 'boat', dt) },
  { id: 'fast', text: 'Reach 140 km/h on the road', of: 140, unit: 'km/h', tick: (G) => (G.car && !['plane', 'boat'].includes(G.car.kind) ? -Math.floor(G.car.speed * 3.3) : 0) },
  { id: 'air', text: 'Stay in the air for a second and a half in a car', of: 1.5, unit: 's', on: (n, a) => (n === 'jump' ? -a[1] : 0) },
  { id: 'horn', text: 'Blow the horn 10 times', of: 10, on: (n) => (n === 'horn' ? 1 : 0) },
  { id: 'cars', text: 'Try 4 different vehicles', of: 4, on: (n, a, G) => { if (n !== 'enter') return 0; const s = G.dares.tried; s.add(a[0].kind); return -s.size; } },
  { id: 'walk', text: 'Walk or run 600 metres', of: 600, unit: 'm', tick: (G, dt) => (G.car || G.room || G.busy ? 0 : Math.hypot(G.vx, G.vz) * dt) },
  { id: 'darts', text: 'Score 60 or more with three darts in Murray’s', of: 60, on: (n, a) => (n === 'darts' ? -a[0] : 0) },
  { id: 'lift', text: 'Help somebody who waves at you', of: 1, on: (n) => (n === 'helped' ? 1 : 0) },
];
export const PRIZE = 60, ALL = 150;
const day = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
/** Days in a row are counted on the calendar, so the end of a month doesn't break them. */
const number = (d: number) => Math.round(Date.UTC(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100) / 864e5);
export const choose = (d: number) => { const l = [...LIST], o: Dare[] = []; for (let i = 0; i < 3; i++) o.push(l.splice(Math.floor(hash(d % 9973, i * 31 + 7) * l.length) % l.length, 1)[0]); return o; };
export class Dares {
  tried = new Set<string>(); private list: Dare[] = []; private for_ = 0; private dirty = 0; private look = 0;
  constructor(private G: Game) { this.turn(); }
  /** A new day, a new three. */
  private turn() { const d = day(); if (this.for_ === d) return; this.for_ = d; this.list = choose(d); this.tried.clear(); const b = save.best; if (b['dare-day'] !== d) { if (b['dare-all'] && number(d) - number(b['dare-all']) > 1) b['dare-run'] = 0; b['dare-day'] = d; for (let i = 0; i < 3; i++) b['dare-' + i] = 0; } }
  get open() { return save.done.length > 0; }
  get today() { this.turn(); return this.list.map((d, i) => ({ text: d.text, unit: d.unit || '', of: d.of, have: Math.min(d.of, save.best['dare-' + i] || 0), done: (save.best['dare-' + i] || 0) >= d.of })); }
  get streak() { return save.best['dare-run'] || 0; }
  /** Below nought means "the best so far", above it "add this much". */
  private add(i: number, v: number) {
    if (!v || !Number.isFinite(v)) return; const d = this.list[i], k = 'dare-' + i, was = save.best[k] || 0; if (was >= d.of) return; const now = Math.min(d.of, v < 0 ? Math.max(was, -v) : was + v); if (now === was) return; save.best[k] = now; if (now < d.of) { this.dirty = 1; return; }
    const G = this.G, all = this.list.every((q, j) => (save.best['dare-' + j] || 0) >= q.of); save.money += PRIZE + (all ? ALL : 0); if (all) { save.best['dare-run'] = (save.best['dare-run'] || 0) + 1; save.best['dare-all'] = this.for_; } keep(); G.sound.play(all ? 'win' : 'coin'); if (all) G.hud.big('All three dares!', `+€${PRIZE + ALL}${this.streak > 1 ? `  ${this.streak} days in a row` : ''}`, 3); else G.hud.note(`<b>Dare done! +€${PRIZE}</b> ${d.text}`, 5);
  }
  event(n: string, a: any[]) { if (!this.open) return; this.list.forEach((d, i) => { if (d.on) this.add(i, d.on(n, a, this.G)); }); }
  tick(dt: number) { if (!this.open) return; if ((this.look -= dt) <= 0) { this.look = 20; this.turn(); if (this.dirty) { this.dirty = 0; keep(); } } this.list.forEach((d, i) => { if (d.tick) this.add(i, d.tick(this.G, dt)); }); }
}
