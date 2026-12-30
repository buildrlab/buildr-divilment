import type { Game } from './game';
import type { Car, Kind } from './vehicles';
import type { Walker } from './actors';
import { chase, ROUGH, service, visit, type Job, type Step } from './missions';
import { GARDA, somebody, type Look } from './people';
import { keep, save } from './save';
import { clamp, dist, pick } from './util';
import { fare, roofSign, type Sort } from './hackney';

/** Work with no end but the clock: one call after another, each a little time won back. The best is how many were answered. */
interface Shift { id: string; name: string; kind: Kind; at: [number, number]; call: string }
export const SHIFTS: Shift[] = [
  { id: 'garda-c', name: 'Garda patrol in Charlestown', kind: 'garda', at: [150, 95], call: 'cars stopped' },
  { id: 'garda-s', name: 'Garda patrol in Sligo', kind: 'garda', at: [21060, -34420], call: 'cars stopped' },
  { id: 'fire-t', name: 'Fire crew in Tubbercurry', kind: 'fire', at: [4250, -9880], call: 'fires out' },
  { id: 'fire-s', name: 'Fire crew in Sligo', kind: 'fire', at: [20560, -34420], call: 'fires out' },
  { id: 'post-c', name: 'Parcels in Charlestown', kind: 'van', at: [-110, 60], call: 'parcels brought' },
  { id: 'post-s', name: 'Parcels in Strandhill', kind: 'van', at: [12420, -34160], call: 'parcels brought' },
  { id: 'taxi-t', name: 'Hackney in Tubbercurry', kind: 'saloon', at: [4390, -10060], call: 'fares brought' },
  { id: 'taxi-s', name: 'Hackney in Sligo', kind: 'saloon', at: [20880, -34120], call: 'fares brought' },
];
const MEDAL = ['', 'bronze', 'silver', 'gold'], PAY = [0, 40, 80, 150], EACH: Partial<Record<Kind, number>> = { garda: 15, fire: 12, van: 6, saloon: 6 };
export const DUTY_NEED: Partial<Record<Kind, [number, number, number]>> = { garda: [2, 5, 9], fire: [2, 5, 9], van: [4, 8, 13], saloon: [3, 7, 12] };
const DOOR = ['Lovely, my new wellies!', 'Is it the drum kit? Hide it!', 'I ordered this in March!', 'That is for next door. I will mind it.', 'At last, my rubber duck!', 'You are very good. Mind the dog!'];
export const dutyBest = (id: string) => save.best['duty-' + id] ?? -1;
export const dutyRank = (s: Shift) => DUTY_NEED[s.kind].filter((n) => dutyBest(s.id) >= n).length;
export const dutyMedal = (s: Shift) => MEDAL[dutyRank(s)];

export class Duty {
  list: (Shift & { x: number; z: number; yaw: number; who: Walker })[] = [];
  constructor(private G: Game) {}
  /** Stands somebody at the kerb where each kind of work begins. */
  private ready() { if (!this.list.length) this.list = SHIFTS.map((s) => ({ ...s, ...this.G.missions.kerb(s.at[0], s.at[1]), who: null })); return this.list; }
  get open() { return save.done.includes('chips'); }
  marks() { return this.open ? this.ready().map((c) => ({ x: c.x, z: c.z, c: '#3f6fd0', t: 'D' })) : []; }
  private look(s: Shift): Look { return s.kind === 'garda' ? GARDA : s.kind === 'fire' ? { ...somebody(() => 0.31), top: '#c9a227' } as Look : { ...somebody(() => 0.62), top: '#1f7a4a' } as Look; }
  tick() {
    if (!this.open) return; const G = this.G; for (const s of this.ready()) { const d = dist(s.x, s.z, G.px, G.pz), on = !G.missions.run && !G.room && d < 130; if (on && !s.who) { s.who = G.walkers.person(this.look(s), s.x, s.z, s.yaw); s.who.b.pose = 'wave'; } else if (s.who && (d > 160 || G.missions.run)) { G.walkers.remove(s.who); s.who = null; } }
  }
  near() { const G = this.G; if (!this.open || (G.car && (G.car.flying || G.car.speed > 6 || G.car.fuse > 0)) || G.guards.level > 0) return null; for (const s of this.ready()) if (dist(s.x, s.z, G.px, G.pz) < (G.car ? 6 : 4)) { const b = dutyBest(s.id); return { icon: G.car ? 'flag' : '🕑', short: 'Start', text: `Start a shift: ${s.name}${b >= 0 ? `. Your best: ${b}` : ''}`, go: () => this.start(s) }; } return null; }
  start(s: this['list'][0]) {
    const G = this.G; if (G.missions.run || G.busy) return; G.busy = true;
    G.fade(() => {
      G.busy = false; if (G.missions.run) return; if (G.car) G.leave(true); const w = G.w, M = G.missions, n = w.nearest(s.x, s.z, 200, (e) => e.cls < 7 && !e.oneway) || w.nearest(s.x, s.z, 200, (e) => e.cls < 8), o = n.e.w / 4, yaw = Math.atan2(n.dx, n.dz); let c: Car = null, sub: Step = null, left = 90, count = 0, away = 0, gap = 0, turn = 0, tip = 0, last: Car[] = [];
      const far = (a: number, d: number, from: { x: number; z: number }): [number, number] | null => { const q = w.nearest(from.x + Math.sin(a) * d, from.z + Math.cos(a) * d, 260, (e) => e.cls < 7); return q && w.route(from.x, from.z, q.x, q.z) ? [q.x, q.z] : null; };
      const kerbs = (lo: number, hi: number) => { for (let i = 0; i < 24; i++) { const a = Math.random() * 6.283, d = lo + Math.random() * (hi - lo), q = far(a, d, s); if (!q) continue; const k = M.kerb(q[0], q[1], 1.7), e = w.nearest(k.x, k.z, 9, (r) => r.cls < 7); if (e && dist(k.x, k.z, G.px, G.pz) > lo * 0.6 && !w.built(k.x, k.z, 0.7)) return k; } return M.kerb(s.x + 60, s.z, 1.7); };
      const next = () => {
        for (const q of last) { q.keep = false; q.parked = true; } turn++;
        if (s.kind === 'garda') { const a = Math.random() * 6.283, f = { x: G.px, z: G.pz }, from = far(a, 90, f) || [n.x + n.dx * 60, n.z + n.dz * 60] as [number, number], way = [0, 1.7, 3.3, 5].map((k) => far(a + k, 420, s)).filter((q) => q); sub = chase(G, from, way.length ? way : [[s.x, s.z]], count < 3 ? 1 : 2, 'Stop the stolen car', { kind: pick(['hatch', 'saloon', 'jeep'] as Kind[]), pace: 0.6 + Math.min(0.16, count * 0.03), thief: pick(ROUGH), say: ['Ah, you got me!', 'I was only minding it!', 'Mammy will kill me!'] }); }
        else if (s.kind === 'fire') sub = service(G, [kerbs(90, 230)], 1.8, 'Put out the fire', () => c, { fire: true, verb: 'Hosing! Stay there…' });
        else if (s.kind === 'saloon') { /* a fare that is easy to reach: not far round by road, and not behind you */ const trip = (A: any, B: any, yaw: number | null) => { const r = w.route(A.x, A.z, B.x, B.z); if (!r) return 1e9; let L = 0; for (let i = 2; i < r.length; i += 2) L += dist(r[i], r[i + 1], r[i - 2], r[i - 1]); if (yaw !== null && r.length > 3) { let k = 2; while (k + 3 < r.length && dist(r[k], r[k + 1], A.x, A.z) < 8) k += 2; L += 110 * (1 - Math.cos(Math.atan2(r[k] - A.x, r[k + 1] - A.z) - yaw)); } return L; }, best = (n: number, f: () => any, v: (q: any) => number) => { let o = f(), m = v(o); for (let i = 1; i < n; i++) { const q = f(), k = v(q); if (k < m) { m = k; o = q; } } return o; };
          const me = { x: G.px, z: G.pz }, a = best(6, () => kerbs(40, 240), (q) => trip(me, q, G.car ? G.car.yaw : null) + (dist(q.x, q.z, me.x, me.z) < 40 ? 400 : 0)), b = best(6, () => kerbs(60, 300), (q) => { const L = trip(a, q, null); return Math.abs(L - 230) + 60 * L / (dist(a.x, a.z, q.x, q.z) + 1); }); tip = 0; sub = fare(G, () => c, a, b, (['late', 'wild', 'eggs'] as Sort[])[turn % 3], (v) => (tip = v)); }
        else { const k = kerbs(90, 260); sub = visit(G, [{ x: k.x, z: k.z, look: somebody(Math.random), say: DOOR[turn % DOOR.length] }], () => 'Bring the parcel round', { r: 11, stop: true, need: () => c }); }
        const had = M.made.length; sub.start?.(); last = M.made.slice(had);
      };
      const step: Step = { text: 'Get ready', calm: true, stay: true, goal: () => (sub ? sub.goal?.() : null), marks: () => sub?.marks?.() || [], targets: () => sub?.targets?.() || [], event: (e, ...a) => sub?.event?.(e, ...a), way: () => sub?.way?.() || null, end: () => sub?.end?.(),
        start: () => { G.jump(n.x + n.dz * o, n.z - n.dx * o, yaw); c = M.car(s.kind, n.x + n.dz * o, n.z - n.dx * o, yaw, s.kind === 'saloon' ? '#d9dad6' : undefined); G.enter(c, true); c.siren = s.kind !== 'van' && s.kind !== 'saloon'; if (s.kind === 'saloon') roofSign(c); G.cut(); next(); G.hud.big('On duty', 'Each call wins you more time', 2.2); },
        tick: (dt) => {
          left -= dt; M.up = Math.max(0, left); if (left < 10 && Math.ceil(left + dt) !== Math.ceil(left)) G.sound.play('tick'); if (left <= 0) { step.done = true; return; }
          if (c.fuse > 0 || c.burnt > 0) { step.done = true; return; } away = G.car === c ? 0 : away + dt; if (away > 25) { step.done = true; return; }
          if (gap > 0) { if ((gap -= dt) <= 0) next(); return; }
          if (!sub) return; sub.tick?.(dt); step.text = s.kind === 'saloon' ? sub.text : `${sub.text}  ·  ${count}`;
          if (sub.fail) { sub.end?.(); sub = null; gap = 0.6; step.text = 'That one got away'; return; }
          if (sub.done) { sub.end?.(); sub = null; count++; const win = Math.round((s.kind === 'garda' ? 42 : s.kind === 'fire' ? 40 : s.kind === 'saloon' ? 46 : 22) * Math.pow(0.95, count)); left = clamp(left + win, 0, 180); const got = EACH[s.kind] + tip; save.money += got; G.sound.play('coin'); G.hud.note(`<b>${count}</b> so far. +${win} seconds, +€${got}${tip ? ' with the tip' : ''}`, 2.4); step.text = 'Another call is coming in'; gap = 1.3; }
        } };
      const job: Job = { id: 'race', name: s.name, icon: '🕑', who: '', look: null, at: [s.x, s.z], pay: 0, hello: [], steps: () => [step] };
      M.special(job, () => this.done(s, count), () => this.done(s, count));
    });
  }
  private done(s: Shift, n: number) {
    const G = this.G, was = dutyBest(s.id), need = DUTY_NEED[s.kind], r = need.filter((q) => n >= q).length, win = Math.max(0, PAY[r] - PAY[was < 0 ? 0 : dutyRank(s)]); if (n > was) save.best['duty-' + s.id] = n; save.money += win; keep(); G.sound.play(r ? 'win' : 'coin'); const call = n === 1 ? s.call.replace('s ', ' ') : s.call; G.hud.big('Shift over', `${n} ${call}${win ? `  +€${win}` : ''}`, 2.4);
    setTimeout(() => { if (G.missions.run || G.missions.talking || G.paused) return; const q = document.getElementById('page'); q.className = 'on dim'; q.innerHTML = `<div class="card" style="max-width:420px;margin-top:18dvh;text-align:center">${r ? `<i class="medal ${MEDAL[r]}">${4 - r}</i>` : ''}<h2 style="margin:4px">${n} ${call}</h2><p>${s.name}. ${r < 3 ? `${need[r]} wins ${MEDAL[r + 1]}. ` : ''}${was >= 0 ? (n > was ? 'Your best yet!' : `Your best is ${was}.`) : ''}</p><div class="row"><button class="go" id="again">Another shift</button><button class="bt" id="nah">Done</button></div></div>`; G.paused = true; const shut = () => { q.className = ''; q.innerHTML = ''; G.paused = false; G.input.clear(); }; document.getElementById('again').onclick = () => { shut(); this.start(this.ready().find((t) => t.id === s.id)); }; document.getElementById('nah').onclick = shut; document.getElementById('again').focus(); }, 2500);
  }
}
