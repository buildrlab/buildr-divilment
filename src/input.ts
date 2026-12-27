import { clamp } from './util';
export type Btn = 'act' | 'jump' | 'horn' | 'slide' | 'map' | 'pause' | 'radio' | 'cam';
/** Keys, fingers and gamepads, all turned into the same few numbers. */
export class Input {
  x = 0; y = 0; lookX = 0; lookY = 0; down = new Set<Btn>(); pressed = new Set<Btn>(); touch = false; pad = false; keys = new Set<string>(); looked = 0; used = false;
  private stick: { id: number; x: number; y: number } = null; private look: { id: number; x: number; y: number } = null; private sx = 0; private sy = 0; private held = new Map<number, Btn>(); private padWas = new Set<Btn>(); private mouse = false;
  onFirst: () => void = () => {}; on: (b: Btn) => void = () => {};
  constructor(public view: HTMLElement, public ring: HTMLElement, public knob: HTMLElement) {
    const K: Record<string, Btn> = { KeyE: 'act', Enter: 'act', Space: 'jump', KeyF: 'horn', KeyH: 'horn', ShiftLeft: 'slide', ShiftRight: 'slide', KeyM: 'map', Escape: 'pause', KeyP: 'pause', KeyR: 'radio', KeyC: 'cam' };
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement)?.tagName === 'INPUT') return; if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); if (e.repeat) return; this.touch = false; this.first(); this.keys.add(e.code); const b = K[e.code]; if (b) { if (b === 'act' && document.activeElement instanceof HTMLButtonElement && e.code === 'Enter') return; this.press(b); } });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); const b = K[e.code]; if (b) this.down.delete(b); this.first(); }); addEventListener('blur', () => this.clear()); document.addEventListener('visibilitychange', () => this.clear());
    // Fingers are followed by their own number, so a second finger never steals or drops the first.
    const start = (e: TouchEvent) => { this.touch = true; this.lost(e); for (const t of e.changedTouches as any) { const el = (t.target as HTMLElement).closest?.('[data-b]') as HTMLElement; if (el) { this.held.set(t.identifier, el.dataset.b as Btn); el.classList.add('dn'); this.press(el.dataset.b as Btn); } else if (t.clientX < innerWidth * 0.5 && !this.stick) { this.stick = { id: t.identifier, x: clamp(t.clientX, 62, innerWidth), y: clamp(t.clientY, 62, innerHeight - 62) }; this.show(t.clientX, t.clientY); } else if (!this.look) this.look = { id: t.identifier, x: t.clientX, y: t.clientY }; } e.preventDefault(); };
    const move = (e: TouchEvent) => { for (const t of e.changedTouches as any) { if (this.stick?.id === t.identifier) this.show(t.clientX, t.clientY); else if (this.look?.id === t.identifier) { this.lookX += (t.clientX - this.look.x) * 0.006; this.lookY += (t.clientY - this.look.y) * 0.004; this.looked = 2; this.look.x = t.clientX; this.look.y = t.clientY; } } e.preventDefault(); };
    const end = (e: TouchEvent) => { this.first(); for (const t of e.changedTouches as any) { if (this.stick?.id === t.identifier) { this.stick = null; this.sx = this.sy = 0; this.ring.classList.remove('on'); } if (this.look?.id === t.identifier) this.look = null; const b = this.held.get(t.identifier); if (b) this.free(t.identifier, b); }
      this.lost(e); e.preventDefault(); };
    view.addEventListener('touchstart', start, { passive: false }); view.addEventListener('touchmove', move, { passive: false }); view.addEventListener('touchend', end, { passive: false }); view.addEventListener('touchcancel', end, { passive: false });
    view.addEventListener('mousedown', (e) => { this.first(); const el = (e.target as HTMLElement).closest('[data-b]') as HTMLElement; if (el) { const b = el.dataset.b as Btn; this.press(b); const up = () => { this.down.delete(b); removeEventListener('mouseup', up); }; addEventListener('mouseup', up); } else this.mouse = true; }); addEventListener('mouseup', () => (this.mouse = false)); addEventListener('mousemove', (e) => { if (this.mouse) { this.lookX += e.movementX * 0.005; this.lookY += e.movementY * 0.004; this.looked = 2; } }); view.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault(), { passive: false } as any);
  }
  /** Lets go of any finger the phone forgot to tell us was lifted, so nothing stays stuck down. */
  private lost(e: TouchEvent) { const live = new Set(Array.from(e.touches).map((t) => t.identifier)); if (this.stick && !live.has(this.stick.id)) { this.stick = null; this.sx = this.sy = 0; this.ring.classList.remove('on'); } if (this.look && !live.has(this.look.id)) this.look = null; for (const [id, b] of this.held) if (!live.has(id)) this.free(id, b); }
  private free(id: number, b: Btn) { this.held.delete(id); if (![...this.held.values()].includes(b)) this.down.delete(b); document.querySelectorAll(`[data-b="${b}"]`).forEach((q) => q.classList.remove('dn')); }
  first() { this.used = true; this.onFirst(); }
  private press(b: Btn) { this.down.add(b); this.pressed.add(b); this.on(b); }
  private show(x: number, y: number) { const s = this.stick, R = 52; let dx = x - s.x, dy = y - s.y; const d = Math.hypot(dx, dy); if (d > R * 1.5) { s.x += dx * (1 - (R * 1.5) / d); s.y += dy * (1 - (R * 1.5) / d); } const q = Math.min(1, d / R); dx = d ? dx / d : 0; dy = d ? dy / d : 0; const k = q < 0.14 ? 0 : (q - 0.14) / 0.86; this.sx = dx * k; this.sy = -dy * k; this.ring.classList.add('on'); this.ring.style.transform = `translate(${s.x - 62}px,${s.y - 62}px)`; this.knob.style.transform = `translate(${dx * q * R}px,${dy * q * R}px)`; }
  clear() { this.keys.clear(); this.down.clear(); this.stick = this.look = null; this.held.clear(); this.sx = this.sy = 0; this.ring.classList.remove('on'); document.querySelectorAll('.dn').forEach((q) => q.classList.remove('dn')); }
  read(dt: number) {
    const k = this.keys, a = (...c: string[]) => (c.some((q) => k.has(q)) ? 1 : 0); let x = a('ArrowRight', 'KeyD') - a('ArrowLeft', 'KeyA') + this.sx, y = a('ArrowUp', 'KeyW') - a('ArrowDown', 'KeyS') + this.sy; const g = navigator.getGamepads?.().find((q) => q && q.connected && q.buttons.length > 9);
    if (g) { const z = (v: number) => (Math.abs(v) < 0.16 ? 0 : v); const gx = z(g.axes[0]), gy = -z(g.axes[1]), tr = (g.buttons[7]?.value || 0) - (g.buttons[6]?.value || 0); if (gx || gy || tr) { this.pad = true; } x += gx; y += Math.abs(tr) > 0.05 ? tr : gy; this.lookX += z(g.axes[2]) * dt * 2.6; this.lookY += z(g.axes[3]) * dt * 1.6; if (z(g.axes[2])) this.looked = 2; const M: [number, Btn][] = [[0, 'jump'], [1, 'slide'], [2, 'horn'], [3, 'act'], [9, 'pause'], [8, 'map'], [12, 'radio']]; for (const [i, b] of M) { const d = g.buttons[i]?.pressed; if (d && !this.padWas.has(b)) { this.padWas.add(b); this.press(b); } else if (!d && this.padWas.has(b)) { this.padWas.delete(b); this.down.delete(b); } } }
    this.x = clamp(x, -1, 1); this.y = clamp(y, -1, 1); this.looked = Math.max(0, this.looked - dt);
  }
  hit(b: Btn) { return this.pressed.has(b); }
  done() { this.pressed.clear(); this.lookX = this.lookY = 0; }
}
