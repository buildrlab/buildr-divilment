import * as THREE from 'three';
import type { Game } from './game';
import { keep, save } from './save';
import { icon } from './icons';
import { clamp, dist } from './util';

/** Points round the side of a hill, any of which will do: from below, its middle is hidden by its own edge. */
const sides = (x: number, z: number, r: number) => (G: Game): [number, number, number][] => [0.35, 0.7, 1].flatMap((k) => Array.from({ length: 12 }, (_, i): [number, number, number] => { const a = (i / 12) * Math.PI * 2, X = x + Math.cos(a) * r * k, Z = z + Math.sin(a) * r * k; return [X, G.w.land(X, Z) + 12, Z]; }));
/** A sight worth a postcard: where its middle is and how high over the ground, how wide it is, and how near and how far it can be taken from. */
export type Sight = { id: string; name: string; hint: string; at?: [number, number]; up?: number; from?: number; far: number; find?: (G: Game) => [number, number, number][]; hour?: [number, number] };
export const SIGHTS: Sight[] = [
  { id: 'spud', name: 'The spud stand', hint: 'On the square in Charlestown', up: 2, from: 4, far: 45, find: (G) => { const p = G.land.spud.position; return [[p.x, p.y + 1.6, p.z]]; } },
  { id: 'plane', name: 'The big plane', hint: 'At Knock airport', at: [-954, 5532], up: 4, from: 14, far: 170 },
  { id: 'band', name: 'The bandstand', hint: 'In the middle of Tubbercurry', at: [4306, -10010], up: 2.6, from: 6, far: 70 },
  { id: 'poet', name: 'The poet', hint: 'By the bridge in Sligo', at: [20851.8, -34311.6], up: 2.6, from: 2.5, far: 40 },
  { id: 'abbey', name: 'The old abbey', hint: 'In the east of Sligo town', at: [21193.4, -34173.6], up: 12, from: 14, far: 130 },
  { id: 'cannon', name: 'The cannon', hint: 'On the front at Strandhill', at: [12131, -34153], up: 1, from: 2.5, far: 30 },
  { id: 'castle', name: 'Ballymote Castle', hint: 'South of Ballymote, open to walk into', from: 8, far: 160, find: (G) => [[-23.2, 20], [17.4, 30.7], [24.6, -8], [-17.3, -20], [-24.6, -1], [25.4, 11]].map(([a, b]) => [17963 + a, G.w.land(17963 + a, -13787 + b) + 11.5, -13787 + b]) },
  { id: 'markree', name: 'Markree Castle', hint: 'East of Collooney', from: 12, far: 200, find: (G) => { const y = G.w.land(21761, -23426); return [[-25.1, 24.4], [-34.8, 7.3], [7.4, -22.2], [44.3, -5.6], [19.9, -0.2], [-2.4, -14.4]].map(([a, b]) => [21761 + a, y + 14, -23426 + b]); } },
  { id: 'metal', name: 'The Metal Man', hint: 'In the water at Rosses Point', at: [14305, -37854], up: 4.6, from: 5, far: 75 },
  { id: 'light', name: 'Blackrock lighthouse', hint: 'Far out in the bay. Take a boat', at: [11573, -38254], up: 21, from: 12, far: 300 },
  { id: 'maeve', name: 'Knocknarea', hint: 'The hill over Strandhill, from below', find: sides(14385, -32837, 700), from: 700, far: 7500 },
  { id: 'bulben', name: 'Benbulben', hint: 'The flat mountain, from Rosses Point or north of Sligo', find: sides(21203, -45015, 1300), from: 1500, far: 11000 },
  { id: 'sheep', name: 'A sheep, up close', hint: 'In any field. Go easy', from: 0.8, far: 9, find: (G) => (G.things.all.sheep || []).filter((t) => !t.gone).map((t) => [t.x, G.w.floor(t.x, t.z) + 0.6, t.z]) },
  { id: 'cow', name: 'A cow, up close', hint: 'In any field', from: 1.2, far: 12, find: (G) => (G.things.all.cow || []).filter((t) => !t.gone).map((t) => [t.x, G.w.floor(t.x, t.z) + 1, t.z]) },
  { id: 'garda', name: 'A garda car', hint: 'They come if you make trouble', from: 3, far: 28, find: (G) => G.traffic.cars.filter((c) => c.kind === 'garda' && c !== G.car).map((c) => [c.x, c.y + 0.8, c.z]) },
  { id: 'pope', name: 'The popemobile', hint: 'At Knock airport', from: 3, far: 30, find: (G) => G.traffic.cars.filter((c) => c.kind === 'pope' && c !== G.car).map((c) => [c.x, c.y + 1.2, c.z]) },
];
export const PAY = 30, taken = (id: string) => (save.best['pc-' + id] ? 1 : 0), cards = () => SIGHTS.reduce((n, s) => n + taken(s.id), 0);

/** The phone's camera: the world stands still while the player looks round, and what is in the picture is put on a postcard. */
export class Camera {
  on = false; private yaw = 0; private pitch = 0; private zoom = 1; private self = false; private back: () => void; private was = 58;
  constructor(private G: Game, private page: HTMLElement) {}
  open(back: () => void) {
    const G = this.G; this.on = true; this.back = back; this.yaw = G.camYaw; this.pitch = 0.04; this.zoom = 1; this.self = false; this.was = G.cam.fov; G.paused = true; document.getElementById('hud').classList.add('off'); this.bare(true); this.view();
  }
  close() { if (!this.on) return; const G = this.G; this.on = false; this.bare(false); G.cam.fov = this.was; G.cam.updateProjectionMatrix(); G.camYaw = this.yaw + (this.self ? Math.PI : 0); this.back(); }
  /** Markers and messages are left out of pictures. */
  private bare(on: boolean) { const G = this.G; for (const i of ['bubbles', 'pop', 'big', 'goal']) document.getElementById(i).style.display = on ? 'none' : ''; for (const o of [(G.missions as any).marksT, G.arrows]) o.visible = !on; }
  private view() {
    const p = this.page, t = this.G.input.touch; p.onclick = null; p.className = 'on snap'; p.innerHTML = `<div class="finder"><i></i><i></i><i></i><i></i></div><b class="sight"></b><button class="x" id="cx" aria-label="Close">${icon('close')}</button><div class="lens"><button class="bt" id="cz" aria-label="Closer">＋</button><button class="bt" id="co" aria-label="Further out">－</button></div><div class="shoot"><button class="bt" id="cs">${this.self ? 'Just the view' : this.G.car ? 'With the car' : 'With you'}</button><button id="cc" aria-label="Take the picture"></button><button class="bt" id="ca">${cards()} of ${SIGHTS.length}</button></div><small class="how">${t ? 'Slide to look around. Pinch to come closer.' : 'Drag to look around. Scroll to come closer. Space takes the picture.'}</small>`;
    const $ = (i: string) => document.getElementById(i), P = new Map<number, [number, number]>(); let gap = 0; const f = p.querySelector('.finder') as HTMLElement;
    f.onpointerdown = (e) => { f.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; };
    f.onpointermove = (e) => { const o = P.get(e.pointerId); if (!o) return; const k = (this.G.cam.fov * Math.PI) / 180 / innerHeight, dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) { this.yaw += dx * k; this.pitch = clamp(this.pitch + dy * k * (this.self ? -1 : 1), this.self ? -0.35 : -1.2, this.self ? 0.9 : 1.2); } else { const [a, b] = [...P.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.closer(g / gap); gap = g; } };
    f.onpointerup = f.onpointercancel = (e) => { P.delete(e.pointerId); gap = 0; }; f.onwheel = (e) => this.closer(e.deltaY < 0 ? 1.12 : 0.89);
    $('cz').onclick = () => this.closer(1.4); $('co').onclick = () => this.closer(0.7); $('cx').onclick = () => this.close(); $('cc').onclick = () => this.snap(); $('ca').onclick = () => this.album();
    $('cs').onclick = () => { this.self = !this.self; this.zoom = 1; if (this.self) { /* turn to where there is room to stand back, if there is a wall in the way */ let best = 0, far = 0; for (const o of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1, 2.6, -2.6, 3.14]) { const d = this.room(this.yaw + Math.PI + o, 3); if (d > far + 0.2) { far = d; best = o; } if (far > 2.4) break; } this.yaw += best; this.wave(); this.yaw += Math.PI; this.pitch = 0.1; } else { this.yaw += Math.PI; this.pitch = 0.04; } this.view(); };
  }
  /** Gives the player a moment to turn round and wave. */
  private wave() { const G = this.G; if (G.car || G.missions.run || G.swim || G.room) return; G.vx = G.vz = 0; G.input.clear(); G.pose('wave', 9); G.paused = false; for (let i = 0; i < 14; i++) G.tick(1 / 30); G.paused = true; G.me.yaw = this.yaw; for (let i = 0; i < 1; i++) { G.paused = false; G.tick(1 / 60); G.paused = true; } this.yaw = G.me.yaw; }
  /** How far back the camera can go from the player before a wall stops it. */
  private room(yaw: number, most: number) { const G = this.G, sx = Math.sin(yaw), sz = Math.cos(yaw); for (let s = 0.35; s < most; s += 0.15) if (G.w.push(G.px - sx * s, G.pz - sz * s, 0.25, G.py + 0.6)) return Math.max(0.2, s - 0.2); return most; }
  private closer(f: number) { this.zoom = clamp(this.zoom * f, 1, 6); }
  /** Puts the camera where the player holds it. */
  aim() {
    const G = this.G, k = G.cam, c = G.car, up = c ? c.S.hgt + 0.45 : 1.62, x = G.px, z = G.pz, y = G.py, tall = innerHeight > innerWidth, sx = Math.sin(this.yaw), sz = Math.cos(this.yaw), cp = Math.cos(this.pitch); k.fov = clamp((tall ? 74 : 58) / (this.self ? 1 : this.zoom), 8, 80);
    if (this.self) { let d = (c ? c.S.len * 0.75 + 2.4 : 2.5) / Math.sqrt(this.zoom); const wall = c ? d : this.room(this.yaw, d), tight = wall < 1.3; if (c) { for (let s = 0.8; s < d; s += 0.2) if (G.w.push(x - sx * cp * s, z - sz * cp * s, 0.25, y + 0.6)) { d = Math.max(1, s - 0.25); break; } } else d = wall; const X = x - sx * cp * d, Z = z - sz * cp * d; k.position.set(X, Math.max(y + (c ? 1.1 : tight ? 2.7 : 1.45) + Math.sin(this.pitch) * d, G.w.floor(X, Z, y + 2) + 0.3), Z); const o = c || tall ? 0 : 0.55; k.lookAt(x - sz * o, y + (c ? 0.9 : 1.32), z + sx * o); }
    else { const r = c ? 0.3 : 0.45; const q = G.w.push(x + sx * r, z + sz * r, 0.2, y + 1) ? 0.15 : r; k.position.set(x + sx * q, y + up, z + sz * q); k.lookAt(k.position.x + sx * cp, k.position.y + Math.sin(this.pitch), k.position.z + sz * cp); }
    k.updateProjectionMatrix(); k.updateMatrixWorld(); const s = this.seen(), el = this.page.querySelector('.sight'); if (el) { const w = s ? (taken(s.id) ? s.name : `${s.name}!`) : ''; if (el.textContent !== w) { el.textContent = w; el.classList.toggle('new', !!s && !taken(s.id)); } }
  }
  /** Which sight is properly in the picture, new ones first. */
  seen(): Sight {
    const G = this.G, k = G.cam, v = new THREE.Vector3(); let old: Sight = null;
    for (const s of SIGHTS) {
      const l: [number, number, number][] = s.find ? s.find(G) : [[s.at[0], G.w.floor(s.at[0], s.at[1]) + s.up, s.at[1]]];
      for (const [x, y, z] of l) { const d = dist(x, z, k.position.x, k.position.z); if (d < s.from || d > s.far) continue; v.set(x, y, z).project(k); if (v.z > 1 || Math.abs(v.x) > 0.62 || Math.abs(v.y) > 0.72 || !this.clear(x, y, z, d)) continue; if (!taken(s.id)) return s; old ||= s; }
    }
    return old;
  }
  /** Nothing stands between the camera and the sight. */
  private clear(x: number, y: number, z: number, d: number) {
    const G = this.G, a = G.cam.position, end = d - Math.min(d * 0.2, d > 1000 ? 700 : 6); let s = 0.5;
    while (s < end) { const t = s / d, X = a.x + (x - a.x) * t, Z = a.z + (z - a.z) * t, Y = a.y + (y - a.y) * t; if (s < 900 && G.w.bricks.at(X, Z)?.some((b) => Y < G.w.top(b) && G.w.inside(b, X, Z))) return false; if (s < d - 14 && G.w.hides(X, Z, Y) && s < 200) return false; if (G.w.land(X, Z) > Y + 0.3) return false; s += s < 200 ? 0.8 : s < 900 ? 3 : 40; }
    return true;
  }
  private snap() {
    const G = this.G; this.aim(); const s = this.seen(), fresh = !!s && !taken(s.id); G.render(); const src = G.gl.domElement, big = Math.min(1, 1800 / Math.max(src.width, src.height)), w = Math.round(src.width * big), h = Math.round(src.height * big), b = Math.round(Math.min(w, h) * 0.035), foot = b * 3.4;
    /* read back in the same breath as it was drawn, before the browser wipes it */ const cv = document.createElement('canvas'); cv.width = w + b * 2; cv.height = h + b + foot; const c = cv.getContext('2d'); c.fillStyle = '#f6f2e7'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(src, b, b, w, h);
    const t = G.w.town(G.px, G.pz), where = s ? s.name : t.d < 40 ? t.t.name : document.getElementById('place').textContent || 'Out the country', size = Math.round(foot * 0.52); c.fillStyle = '#23302a'; c.textBaseline = 'middle'; c.font = `700 ${size}px "Barlow Condensed",sans-serif`; c.fillText(where, b, h + b + foot / 2); c.textAlign = 'right'; c.fillStyle = '#b3482c'; c.font = `600 ${Math.round(size * 0.7)}px "Barlow Condensed",sans-serif`; c.fillText('Greetings from Divilment', w + b, h + b + foot / 2);
    G.sound.play('pop'); if (fresh) { save.best['pc-' + s.id] = 1; G.pay(PAY); keep(); } cv.toBlob((blob) => this.show(blob, s, fresh, where), 'image/jpeg', 0.9);
  }
  private show(blob: Blob, s: Sight, fresh: boolean, where: string) {
    if (!this.on) return; const url = URL.createObjectURL(blob), p = this.page, n = cards(), file = new File([blob], `${where.toLowerCase().replace(/[^a-z]+/g, '-')}.jpg`, { type: 'image/jpeg' }), nav = navigator as any, can = !!nav.canShare?.({ files: [file] });
    /* on a phone, saving a file can swap the game for the bare picture: its own sharing page saves to Photos and comes back */ const phone = this.G.input.touch; p.className = 'on dim snap'; p.innerHTML = `<div class="print"><img alt="Your postcard" src="${url}"><p>${fresh ? `<b>New postcard: ${s.name}!</b> +€${PAY}. That is ${n} of ${SIGHTS.length}.` : s ? `You have ${s.name.replace(/^The /, 'the ').replace(/^A /, 'a ')} already.` : 'A grand picture.'}</p><div class="row"><button class="go" id="pn">Another</button>${can ? `<button class="bt" id="ps">${phone ? 'Share or save' : 'Share'}</button>` : ''}${can && phone ? '' : '<button class="bt" id="pk">Save</button>'}<button class="bt" id="pd">Done</button></div></div>`;
    const $ = (i: string) => document.getElementById(i), done = () => URL.revokeObjectURL(url); if (fresh) this.G.sound.play('win'); $('pn').onclick = () => { done(); this.view(); }; $('pd').onclick = () => { done(); this.close(); }; if (can) $('ps').onclick = () => nav.share({ files: [file] }).catch(() => {}); if ($('pk')) $('pk').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); };
  }
  private album() {
    const p = this.page; p.className = 'on dim'; p.scrollTop = 0; p.innerHTML = `<div class="card"><button class="x" id="ax" aria-label="Close">${icon('close')}</button><h2>Postcards</h2><p>${cards()} of ${SIGHTS.length}. Each new one pays €${PAY}. The name shows at the top when a sight is in the picture.</p>${SIGHTS.map((s) => `<div class="job"><s>${icon(taken(s.id) ? 'tick' : 'camera')}</s><span>${s.name}<small>${s.hint}</small></span></div>`).join('')}</div>`; document.getElementById('ax').onclick = () => this.view();
  }
  /** Space takes the picture, Escape goes back. */
  key(e: KeyboardEvent) { if (!this.on) return; const shot = document.getElementById('cc'); if (e.code === 'Space' && shot) { e.preventDefault(); e.stopPropagation(); this.snap(); } else if (e.code === 'Escape') { e.stopPropagation(); if (shot) this.close(); else this.view(); } }
}
