import type { Game } from './game';
import { save } from './save';
import { dist } from './util';
/** Leads somebody new to the first job: how to walk, where to go and what to press, each until it has been done. */
export class Lead {
  private x = 0; private z = 0; private gone = 0; private on = false; private set = false; private begun = false;
  constructor(private G: Game) {}
  tick() {
    const G = this.G, M = G.missions; if (save.done.length || M.run || G.room) { if (this.on && !M.run) G.hud.goal(''); this.on = false; return; } if (M.talking || G.busy) return; const j = M.jobs[0], p = M.people.get(j.id); if (!p) return; const d = dist(p.b.x, p.b.z, G.px, G.pz);
    if (d > 160) { if (this.on) G.hud.goal(''); this.on = false; return; } if (!this.begun) { this.begun = true; this.x = G.px; this.z = G.pz; } else { this.gone += Math.min(1, dist(this.x, this.z, G.px, G.pz)); this.x = G.px; this.z = G.pz; }
    if (!this.on) { this.on = true; G.hud.goal(`Go and talk to ${j.who}`); } if (!this.set && !G.target) { this.set = true; G.setTarget(p.b.x, p.b.z); }
    const t = G.input.touch, thumb = save.lefty ? 'right' : 'left'; if (this.gone < 4 && !G.car) G.hud.note(t ? `Slide your ${thumb} thumb to walk` : G.input.pad ? 'Left stick to walk' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrow keys to walk', 0.4); else if (d < 3.6) G.hud.note(t ? `Tap <b>Talk</b> to meet ${j.who}` : `<kbd>${G.input.pad ? 'Y' : 'E'}</kbd> Talk to ${j.who}`, 0.4); else G.hud.note('Follow the gold arrows', 0.4);
  }
}
