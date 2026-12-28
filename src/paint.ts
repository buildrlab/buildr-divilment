import * as THREE from 'three';
/** Every picture in the game is drawn here at start-up: nothing is downloaded. */
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })] as const; };
export const ROW = { up: 0, house: 1, shop: 2, shed: 3, church: 4, plain: 5, slate: 6, stone: 7 };
export const ROWS = 8;
/** v range of a row, kept a little inside so rows never bleed into each other. */
export const rowV = (r: number) => [1 - (r + 1) / ROWS + 0.004, 1 - r / ROWS - 0.004];

/** Walls and roofs. The second picture says how much of each spot takes the house's own colour, and where the glass is. */
export function wallTexture() {
  const S = 1024, B = 256, R = 128; const [c, g] = canvas(S, S), [m, k] = canvas(S, S);
  g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); k.fillStyle = '#fff'; k.fillRect(0, 0, S, S);
  const both = (x: number, y: number, w: number, h: number, a: string, mask: number) => { g.fillStyle = a; g.fillRect(x, y, w, h); k.fillStyle = `rgb(${mask},${mask},${mask})`; k.fillRect(x, y, w, h); };
  const glass = (x: number, y: number, w: number, h: number) => { const q = g.createLinearGradient(x, y, x + w * 0.4, y + h); q.addColorStop(0, '#9fc3d6'); q.addColorStop(0.45, '#5f8297'); q.addColorStop(1, '#31485a'); both(x, y, w, h, '#000', 0); g.fillStyle = q; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.moveTo(x + w * 0.1, y + h); g.lineTo(x + w * 0.5, y); g.lineTo(x + w * 0.72, y); g.lineTo(x + w * 0.32, y + h); g.fill(); };
  const speckle = (y: number, h: number, a: number, n: number) => { for (let i = 0; i < n; i++) { g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`; g.fillRect(Math.random() * S, y + Math.random() * h, 2 + Math.random() * 5, 1 + Math.random() * 3); } };
  for (const r of [0, 1, 2, 5]) speckle(r * R, R, 0.045, 1500);
  const sash = (x: number, y: number, w: number, h: number) => { both(x - 11, y - 11, w + 22, h + 24, '#f6f4ee', 128); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 13, y + h + 13, w + 26, 4); both(x - 15, y + h + 5, w + 30, 8, '#e4e0d6', 128); glass(x, y, w, h); both(x, y + h / 2 - 3, w, 6, '#f6f4ee', 128); both(x + w / 2 - 2, y, 4, h, '#f6f4ee', 128); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y, w, 4); };
  for (let i = 0; i < 4; i++) sash(i * B + 92, 28, 72, 74);
  for (let i = 0; i < 4; i++) { // ground floor of a house, one door in every two bays
    const x = i * B, y = R; if (i % 2) { both(x + 86, y + 12, 84, 116, '#f3f0e8', 128); const d = ['#a62b2b', '#1f5c3a'][i >> 1]; both(x + 95, y + 34, 66, 94, d, 128); glass(x + 95, y + 18, 66, 13); g.fillStyle = 'rgba(0,0,0,.22)'; for (const [a, b] of [[104, 44], [134, 44], [104, 88], [134, 88]]) g.fillRect(x + a, y + b, 20, 32); g.fillStyle = '#ffd76a'; g.fillRect(x + 150, y + 80, 6, 6); } else sash(x + 78, y + 30, 100, 68);
    g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, y + 118, B, 10);
  }
  for (let i = 0; i < 4; i++) { // shop front
    const x = i * B, y = R * 2; both(x, y, B, 10, '#fff', 255); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y + 34, B, 5); for (const q of [6, 122, 238]) { g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x + q, y + 40, 12, 88); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + q + 12, y + 40, 3, 88); }
    glass(x + 24, y + 44, 92, 60); if (i % 2) { both(x + 146, y + 42, 78, 86, '#3a2c22', 128); glass(x + 156, y + 50, 58, 60); } else glass(x + 142, y + 44, 90, 60);
    // something in the window
    const cs = ['#e85d4a', '#f7c548', '#5bbf7a', '#e8e0d0', '#7aa7e0']; for (let j = 0; j < 7; j++) { g.fillStyle = cs[(i * 3 + j) % 5]; const h = 8 + ((j * 7 + i * 5) % 14); g.fillRect(x + 30 + j * 12, y + 102 - h, 9, h); if (!(i % 2)) g.fillRect(x + 148 + j * 11, y + 102 - h * 0.8, 8, h * 0.8); }
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y + 106, B, 22);
  }
  for (let x = 0; x < S; x += 16) { const y = R * 3; g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(x, y, 5, R); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x + 6, y, 4, R); }
  for (const i of [0, 2]) glass(i * B + 40, R * 3 + 18, 176, 22);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 40; x++) { const v = 205 + Math.random() * 50; for (const o of [4, 7]) { g.fillStyle = `rgb(${v},${v},${v - 6})`; g.fillRect(x * 26 + (y % 2) * 13 + 1, R * o + y * 16 + 1, 24, 14); } }
  for (let i = 0; i < 4; i++) { const x = i * B + 128, y = R * 4 + 112; for (const [w, a, mk] of [[34, '#e9e4d6', 128], [25, '#35507a', 0]] as any) { for (const [q, st] of [[g, a], [k, `rgb(${mk},${mk},${mk})`]] as any) { q.fillStyle = st; q.beginPath(); q.moveTo(x - w, y); q.lineTo(x - w, y - 58); q.quadraticCurveTo(x - w, y - 96, x, y - 108 + (34 - w)); q.quadraticCurveTo(x + w, y - 96, x + w, y - 58); q.lineTo(x + w, y); q.fill(); } } const cc = ['#e6b93d', '#c94f4f', '#5fae74', '#7fb4e6']; for (let j = 0; j < 12; j++) { g.fillStyle = cc[(j + i) % 4]; g.fillRect(x - 18 + (j % 3) * 13, y - 62 + Math.floor(j / 3) * 15, 10, 11); } }
  for (let y = 0; y < 10; y++) for (let x = 0; x < 34; x++) { const v = 170 + Math.random() * 70; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(x * 31 + (y % 2) * 15, R * 6 + y * 12.8, 30, 12); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x * 31 + (y % 2) * 15, R * 6 + y * 12.8 + 11, 31, 2); }
  const a = g.getImageData(0, 0, S, S), b = k.getImageData(0, 0, S, S).data; const o = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, j = ((S - 1 - y) * S + x) * 4; o[j] = a.data[i]; o[j + 1] = a.data[i + 1]; o[j + 2] = a.data[i + 2]; o[j + 3] = b[i]; }
  const t = new THREE.DataTexture(o, S, S); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export const SHOPS = ["Bridie's Chipper", 'The Snug', 'Mossy Books', "Tully's Toys", 'Brack & Butter', 'The Wet Hen', 'Spuds & Co', "Nana Kay's Buns", 'Fierce Mild', 'Wellies Galore', "Dan's Hardware", 'The Loose Sheep', 'Grand So', 'Curly Whirls', 'Hats by Attracta', 'The Tin Whistle', 'Turf & Toast', 'Pawsome Pets', 'Sweet Divilment', 'Bikes for Tykes', 'Fishy Business', "Molly's Dollies", 'The Soggy Biscuit', 'Jam Factory', 'Puddle Jumpers', "Packie's Pizza", 'Ice Cream Dream', 'The Cosy Goat', 'Stitch in Time', "Teddy's Barbers", 'Odd Socks', 'The Big Drum', 'Bouncy Castles', 'Eggs Eggs Eggs', 'Comics & Crisps', 'The Happy Heron', 'Kite Corner', 'Slippers Ltd', 'Giddy Goat Cafe', 'Wind & Wool', "Biddy's Buttons", 'Rock Shop', 'Magic Beans', 'The Yellow Door', 'Sliotar World', "Seamus's Shoes", 'Bee Happy', 'Trad & Bones', 'Soup of the Day', 'The Bold Boy', 'Rainy Day Games', 'Marbles', 'The Full Irish', 'Gooseberry', 'Sandwich HQ', "Una's Umbrellas", 'Cloud Nine', 'Tractor Parts', 'Fierce Hungry', 'Bubbles', 'Hop & Skip', 'Red Lemonade', 'The Lucky Duck', 'Sure Look'];
/** What a place in Charlestown is, with the colours of its board and its letters. */
export const TRADES = [['BAR', '#10261c', '#e2c270'], ['BAR & LOUNGE', '#0d0c0b', '#d9b04c'], ['BAR & OFF LICENCE', '#1d2b22', '#ecdfb8'], ['PHARMACY', '#f1f3ef', '#1d6b45'], ['HARDWARE', '#1f3f77', '#ffffff'], ['BARBER', '#f2f2ee', '#1b1e24'], ['HAIR STUDIO', '#2e2631', '#eadfe2'], ['CAFE', '#e9e2cf', '#25322c'], ['BOUTIQUE', '#f1ede6', '#26262b'], ['TAKE AWAY', '#8e241c', '#ffe9b0'], ['CHIPS & PIZZA', '#a3231d', '#ffffff'], ['FOOD STORE', '#17583a', '#ffffff'], ['RESTAURANT', '#33261d', '#ecd9ae'], ['POST OFFICE', '#1d6b45', '#ffffff'], ['PROPERTY', '#1d3040', '#ffffff'], ['CAKES', '#f3e3e6', '#7c3a50'], ['SEWING', '#4b3862', '#f3eefa'], ['FLOORS & DOORS', '#46301f', '#f3e6d2'], ['SHOP', '#e9e8e3', '#3c3f45']] as const;
/** Rows of signs in the picture, two to a row. */ export const SIGN_ROWS = 48;
/** The place of a sign in the picture. */ export const signAt = (n: number) => [(n % 2) / 2, 1 - ((n >> 1) + 1) / SIGN_ROWS];
/** All the shop signs in one picture: the invented names, then a town's own. */
export function signTexture(own: [string, string, string][]) {
  const W = 1024, H = SIGN_ROWS * 64, [c, g] = canvas(W, H); const bg = ['#14532d', '#7f1d1d', '#1e3a8a', '#111827', '#92400e', '#5b21b6', '#0f766e', '#fef3c7'], fg = ['#fde68a', '#fff7ed', '#ffffff', '#fbbf24', '#fff3d6', '#fde68a', '#ffffff', '#7c2d12'];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  SHOPS.forEach((s, i) => { const x = (i % 2) * 512, y = (i >> 1) * 64, k = (i * 5) % 8; g.fillStyle = bg[k]; g.fillRect(x, y, 512, 64); g.strokeStyle = fg[k]; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, 500, 52); g.fillStyle = fg[k]; let q = 40; do { g.font = `${i % 3 ? 'bold' : 'italic bold'} ${q}px Georgia, serif`; q -= 2; } while (g.measureText(s).width > 470); g.fillText(s, x + 256, y + 34); });
  own.forEach(([s, back, ink], i) => { const j = SHOPS.length + i, x = (j % 2) * 512, y = (j >> 1) * 64; g.fillStyle = back; g.fillRect(x, y, 512, 64); g.fillStyle = ink; let q = 48; do { g.font = `bold ${q}px Georgia, serif`; q -= 2; } while (g.measureText(s).width > 476); g.fillText(s, x + 256, y + 34); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Soft grey noise that repeats, for grass and tarmac close up. */
export function grain(size = 256, soft = false) {
  const [c, g] = canvas(size, size); g.fillStyle = '#808080'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 26; i++) { const v = Math.random() * 255 | 0, x = Math.random() * size, y = Math.random() * size, r = soft ? 3 + Math.random() * 14 : 1 + Math.random() * 1.5, h = soft ? r : r * (1 + Math.random() * 3); g.fillStyle = `rgba(${v},${v},${v},${soft ? 0.05 : 0.3})`; for (const ox of [0, -size]) for (const oy of [0, -size]) g.fillRect(x + ox, y + oy, r, h); }
  if (soft) { // stretch it to the full range, or the patches it draws on the land are too faint to see
    const im = g.getImageData(0, 0, size, size), d = im.data; let m = 0, q = 0; const n = size * size; for (let i = 0; i < n; i++) m += d[i * 4]; m /= n; for (let i = 0; i < n; i++) q += (d[i * 4] - m) ** 2; const k = 44 / (Math.sqrt(q / n) || 1); for (let i = 0; i < n; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.max(0, Math.min(255, 128 + (d[i * 4] - m) * k)); g.putImageData(im, 0, 0); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
/** A board with words: town signs, mission signs, number plates. */
export function board(lines: { t: string; s: number; c: string; f?: string }[], w: number, h: number, bg: string, edge = '#fff') {
  const [c, g] = canvas(w, h); g.fillStyle = edge; g.beginPath(); g.roundRect(0, 0, w, h, 16); g.fill(); g.fillStyle = bg; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 12); g.fill(); g.textAlign = 'center'; g.textBaseline = 'middle'; const tot = lines.reduce((a, l) => a + l.s * 1.15, 0); let y = (h - tot) / 2;
  for (const l of lines) { let s = l.s; do { g.font = `${l.f || 'bold'} ${s}px Arial, sans-serif`; s -= 2; } while (g.measureText(l.t).width > w - 30 && s > 8); g.fillStyle = l.c; g.fillText(l.t, w / 2, y + l.s * 0.6); y += l.s * 1.15; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
