import type { Game } from './game';
import { clamp, dist } from './util';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const CLS = ['#ffe08a', '#ffe08a', '#fff3c9', '#ffffff', '#ffffff', '#ffffff', '#f0ead8', '#e6d9c0', '#e0ddd0', '#9aa0a8'];
/** Everything written over the picture, and the little map. */
export class Hud {
  hud = $('hud'); mini = $<HTMLCanvasElement>('mini'); g: CanvasRenderingContext2D; bub = $('bubbles'); list: { el: HTMLDivElement; at: any; t: number }[] = []; private bigT = 0; private tuneT = 0; private last: Record<string, string> = {}; private mapT = 0; dpr = Math.min(2, devicePixelRatio || 1); private hintT = 0; private forced = '';
  constructor(public G: Game) { this.g = this.mini.getContext('2d'); this.size(); }
  size() { const s = this.mini.clientWidth || 140; this.mini.width = this.mini.height = Math.max(100, s) * this.dpr; }
  set(id: string, v: string, prop: 'textContent' | 'innerHTML' = 'textContent') { if (this.last[id] !== v) { this.last[id] = v; $(id)[prop] = v; } }
  cls(id: string, c: string, on: boolean) { const k = id + '.' + c, v = on ? '1' : '0'; if (this.last[k] !== v) { this.last[k] = v; $(id).classList.toggle(c, on); } }
  big(h: string, p = '', t = 2.8) { $('big').querySelector('h2').textContent = h; $('big').querySelector('p').textContent = p; this.cls('big', 'on', true); this.bigT = t; }
  goal(t: string) { this.set('goalt', t); this.cls('goal', 'on', !!t); }
  clock(s: number | null) { this.set('clock', s === null ? '' : `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`); this.cls('clock', 'low', s !== null && s < 10); }
  note(html: string, t = 3) { this.forced = html; this.hintT = t; }
  tune(n: string, st: string) { $('tune').innerHTML = `<b>${st}</b>${n}`; this.cls('tune', 'on', true); this.tuneT = 3.5; }
  bubble(at: any, text: string, t = 2.8) { const old = this.list.find((b) => b.at === at); if (old) { old.el.remove(); this.list = this.list.filter((b) => b !== old); } if (this.list.length > 3) { this.list.shift().el.remove(); } const el = document.createElement('div'); el.textContent = text; el.style.opacity = '0'; this.bub.append(el); this.list.push({ el, at, t }); }
  tick(dt: number) {
    const G = this.G; if (this.bigT > 0 && (this.bigT -= dt) <= 0) this.cls('big', 'on', false); if (this.tuneT > 0 && (this.tuneT -= dt) <= 0) this.cls('tune', 'on', false);
    for (const b of [...this.list]) { b.t -= dt; const q = b.at.b || b.at, up = b.at.b ? 2.05 * (b.at.b.look.size ?? 1) : (b.at.S?.hgt ?? 1.8) + 0.7; const p = G.screen(q.x, q.y + up, q.z); if (b.t <= 0) { b.el.remove(); this.list = this.list.filter((o) => o !== b); continue; } if (!p || p.d > 60) { b.el.style.opacity = '0'; continue; } b.el.style.opacity = String(clamp(b.t * 4, 0, 1)); b.el.style.transform = `translate(${clamp(p.x, 90, innerWidth - 90)}px,${clamp(p.y, 60, innerHeight - 40)}px) translate(-50%,-110%)`; }
    this.set('money', '€' + G.save.money); this.set('balls', String(G.save.balls.length)); const car = G.car; this.cls('speed', 'on', !!car && !G.busy); if (car) { this.set('kmh', String(Math.round(Math.abs(car.speed) * 3.3))); const w = Math.round(G.fuel * 100) + '%'; if (this.last.fuel !== w) { this.last.fuel = w; ($('boost').firstElementChild as HTMLElement).style.width = w; } }
    this.cls('hud', 'say', !!G.missions.talking); const lv = G.guards.level; this.cls('stars', 'on', lv > 0); this.cls('stars', 'hide', G.guards.hide > 0.5); let s = ''; for (let i = 0; i < 5; i++) s += `<i class="${i < lv ? 'l' : ''}">★</i>`; this.set('stars', s, 'innerHTML'); const ct = G.guards.catching; this.cls('arrest', 'on', ct > 0.3 && lv > 0); if (ct > 0) ($('arrest').firstElementChild as HTMLElement).style.transform = `scaleX(${clamp(ct / 2.4, 0, 1)})`;
    this.hintT -= dt; const h = this.hintT > 0 ? this.forced : G.prompt; this.set('hint', h, 'innerHTML'); this.cls('hint', 'on', !!h && !G.busy);
    if (G.input.touch) { const c = !!car, near = G.near; const put = (id: string, i: string, t: string) => { const el = $(id); const k = i + t; if (this.last[id] !== k) { this.last[id] = k; el.children[0].textContent = i; el.children[1].textContent = t; } }; put('bj', c ? (car.kind === 'plane' ? '⬆' : '🔥') : '⤴', c ? (car.kind === 'plane' ? 'Climb' : 'Boost') : 'Jump'); put('bh', c ? '📯' : '🏑', c ? 'Horn' : 'Puck'); put('ba', c ? '🚪' : near?.icon || '🚗', c ? 'Get out' : near?.short || ''); this.cls('ba', 'dim', !c && !near); this.cls('ba', 'go', !c && !!near); }
    if ((this.mapT -= dt) <= 0) { this.mapT = G.phone ? 0.1 : 0.05; this.map(); }
  }
  private map() {
    const G = this.G, c = this.g, S = this.mini.width, R = S / 2, w = G.w, sp = G.car ? G.car.speed : 0, range = 115 + sp * 3.4 + (G.car?.flying ? 260 : 0), k = R / range, yaw = G.camYaw; const co = Math.cos(yaw), si = Math.sin(yaw); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#93c26e'; c.fillRect(0, 0, S, S); c.setTransform(-co * k, -si * k * -1 * -1, 0, 0, R, R);
    // up on the map is the way the camera looks
    const T = (x: number, z: number) => { const dx = x - G.px, dz = z - G.pz; return [R - (dx * co - dz * si) * k, R - (dx * si + dz * co) * k]; }; c.setTransform(1, 0, 0, 1, 0, 0);
    const st = 24; c.fillStyle = '#6fb4d8'; const cells = Math.ceil(range / st) + 1; const bx = Math.round(G.px / st) * st, bz = Math.round(G.pz / st) * st; if (range < 330) for (let i = -cells; i <= cells; i++) for (let j = -cells; j <= cells; j++) { const x = bx + i * st, z = bz + j * st; if (w.land(x, z) < 0) { const p = T(x, z); c.beginPath(); c.arc(p[0], p[1], st * k * 0.78, 0, 7); c.fill(); } }
    const seen = new Set(); const es: any[] = []; const reach = Math.ceil((range * 1.1) / 200); const ci = Math.floor(G.px / 200), cj = Math.floor(G.pz / 200); for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) for (const e of G.scenery.edgesIn.get(i + ',' + j) || []) if (!seen.has(e)) { seen.add(e); es.push(e); }
    c.lineCap = c.lineJoin = 'round'; const trace = (p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) { const q = T(p[i], p[i + 1]); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); } c.stroke(); }; for (const e of es) { c.strokeStyle = '#6d7a63'; c.lineWidth = Math.max(3 * this.dpr, (e.w + 3) * k); trace(e.pts); } for (const e of es) { c.strokeStyle = CLS[e.cls]; c.lineWidth = Math.max(1.8 * this.dpr, e.w * k); trace(e.pts); }
    if (G.path) { c.strokeStyle = '#ff5a1e'; c.lineWidth = 4 * this.dpr; trace([G.px, G.pz, ...G.path.slice(G.pathI * 2)]); }
    const dot = (x: number, z: number, col: string, r: number, t = '', edge = false) => { let p = T(x, z); const dx = p[0] - R, dy = p[1] - R, d = Math.hypot(dx, dy), m = R - 11 * this.dpr; if (d > m) { if (!edge) return; p = [R + (dx / d) * m, R + (dy / d) * m]; } c.fillStyle = '#fff'; c.beginPath(); c.arc(p[0], p[1], (r + 1.6) * this.dpr, 0, 7); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(p[0], p[1], r * this.dpr, 0, 7); c.fill(); if (t) { c.fillStyle = '#fff'; c.font = `bold ${r * 1.7 * this.dpr}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, p[0], p[1] + this.dpr * 0.6); } };
    for (const b of G.nearBalls) dot(b.x, b.z, '#ffc61a', 2.6); for (const m of G.missions.marks()) dot(m.x, m.z, m.c, 7.5, m.t, m.edge); for (const q of G.guards.cars) dot(q.x, q.z, Math.floor(G.time * 4) % 2 ? '#1d50ff' : '#e8322a', 5, '', true); if (G.target) dot(G.target.x, G.target.z, '#ff5a1e', 7, '★', true);
    const yw = (G.car ? G.car.yaw : G.me.yaw) - yaw; c.save(); c.translate(R, R); c.rotate(-yw); c.fillStyle = '#14231b'; c.beginPath(); const u = this.dpr; c.moveTo(0, -11 * u); c.lineTo(8 * u, 8 * u); c.lineTo(0, 4 * u); c.lineTo(-8 * u, 8 * u); c.fill(); c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(0, -7 * u); c.lineTo(4.6 * u, 5 * u); c.lineTo(0, 2 * u); c.lineTo(-4.6 * u, 5 * u); c.fill(); c.restore();
  }
}
export { dist };
