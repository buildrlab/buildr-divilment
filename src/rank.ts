import type { Game } from './game';
import { keep, save } from './save';
import { rank as vanRank, topOf } from './traps';
import { COURSES, flightMedal } from './flights';
import { dutyRank, SHIFTS } from './duty';
import { turfRank } from './turf';
import { derbyRank } from './derby';
import { trialRank } from './trials';
import { golfRank } from './golf';
import { dartRank } from './darts';
import { bowlRank } from './bowls';
import { PIECES, tuneBest, tuneRank } from './band';
import { freeBest, freeRank } from './frees';
import { surfBest, surfRank } from './surf';
import { cards, SIGHTS } from './postcards';
import { fishBest, fishRank, WATERS } from './fishing';

/** How much of the whole game is done, from 0 to 100, and what people call somebody who has done that much. */
export const RANKS: [number, string, number][] = [[0, 'Blow-in', 0], [10, 'Local', 200], [25, 'Character', 400], [50, 'Legend', 700], [75, 'King of the West', 1200], [100, 'Pure legend', 3000]];
const M = { bronze: 1, silver: 2, gold: 3 } as Record<string, number>;
export type Tally = { name: string; have: number; of: number; worth: number };
export function tally(G: Game): Tally[] {
  const medals = [...G.runs.list.map((r) => save.best['medal-' + r.id] || 0), ...G.frees.list.map((f) => freeRank(freeBest(f.id))), ...COURSES.map((c) => M[flightMedal(c)] || 0), surfRank(surfBest()), ...SHIFTS.map(dutyRank), turfRank(), derbyRank(), trialRank(), golfRank(), dartRank(), bowlRank(), ...PIECES.map((p) => tuneRank(tuneBest(p.id))), ...WATERS.map((s) => fishRank(fishBest(s.id))), ...G.traps.list.map((s) => vanRank(topOf(s.id)))], jobs = G.missions.jobs;
  return [{ name: 'Jobs', have: jobs.filter((j) => save.done.includes(j.id)).length, of: jobs.length, worth: 40 }, { name: 'Medals', have: medals.reduce((a, b) => a + b, 0), of: medals.length * 3, worth: 31 }, { name: 'Golden sliotars', have: save.balls.length, of: G.balls.length, worth: 9 }, { name: 'Leps', have: save.jumps.length, of: G.land.ramps.length, worth: 8 }, { name: 'Places found', have: G.w.towns.filter((t) => save.towns.includes(t.name)).length, of: G.w.towns.length, worth: 6 }, { name: 'Postcards', have: cards(), of: SIGHTS.length, worth: 6 }];
}
export const percent = (G: Game) => tally(G).reduce((a, t) => a + (Math.min(t.have, t.of) / Math.max(1, t.of)) * t.worth, 0);
export const standing = (p: number) => RANKS.filter((r) => p >= r[0] - 1e-6).length - 1;
export class Rank {
  private t = 3; constructor(private G: Game) {}
  /** Looks now and then whether the player has moved up, and says so once nothing else is going on. */
  tick(dt: number) {
    if ((this.t -= dt) > 0) return; this.t = 2; const G = this.G; /* let the end of a job be read first */ if (G.missions.run) { this.t = 7; return; } if (G.missions.talking || G.busy || G.room) return; const n = standing(percent(G)), was = save.best['rank'] || 0; if (n <= was) return;
    let pay = 0; for (let i = was + 1; i <= n; i++) pay += RANKS[i][2]; save.best['rank'] = n; save.money += pay; keep(); G.sound.play('win'); G.puffs.confetti(G.px, G.py + 2.5, G.pz, 60); G.hud.big(RANKS[n][1], `You moved up!  +€${pay}`, 3);
  }
}
/** What can be bought for the player's own cars. Every step up is felt in whatever they drive. */
export const PARTS: { id: string; name: string; what: string; icon: string }[] = [{ id: 'engine', name: 'Engine', what: 'Quicker off the mark, and a higher top speed', icon: 'fast' }, { id: 'tyres', name: 'Tyres', what: 'Holds the road better in the bends', icon: 'car' }, { id: 'boost', name: 'Boost', what: 'Lasts longer and fills up sooner', icon: 'flag' }, { id: 'body', name: 'Bodywork', what: 'Takes harder knocks', icon: 'gear' }];
export const PRICE = [200, 400, 800], fitted = (id: string) => save.best['up-' + id] || 0;
export function buy(id: string) { const n = fitted(id), c = PRICE[n]; if (c === undefined || save.money < c) return false; save.money -= c; save.best['up-' + id] = n + 1; keep(); return true; }
