import * as THREE from 'three';
import { Build, col } from './build';
import { GLOW, shared } from './surface';
import { clamp, lerp } from './util';

/** A car body as a set of curves along its length: [z, value] from the back to the front. */
export type Loft = { top: number[][]; belt: number; wid: number; roof: number; bot?: number; corner?: number; crown?: number; taper?: number; ends?: number; sides?: number };
type Pen = { side(f: () => void): void; front(f: () => void): void; rear(f: () => void): void; over(f: () => void): void; fill(p: number[][], c: string, rough?: number, lamp?: number, tail?: number): void; line(p: number[][], w: number, c?: string, rough?: number, shut?: boolean): void; round(x: number, y: number, w: number, h: number, r: number, c: string, rough?: number, lamp?: number, tail?: number): void; text(t: string, x: number, y: number, h: number, c: string, font?: string): void };

const curve = (p: number[][], z: number) => { if (z <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (z <= p[i][0]) return lerp(p[i - 1][1], p[i][1], (z - p[i - 1][0]) / Math.max(1e-6, p[i][0] - p[i - 1][0])); return p[p.length - 1][1]; };
const soft = (p: number[][], z: number, r: number) => { let s = 0; for (let i = -3; i <= 3; i++) s += curve(p, z + (i / 3) * r); return s / 7; };

/** Half the body's width at a place on its side, for things fixed to it. */
export function widthAt(o: Loft, L: number, z: number) { const e = o.ends ?? 0.45, k = clamp((Math.abs(z) - (L - e)) / e, 0, 1); return o.wid * (1 - Math.pow(k, 2.6) * (o.taper ?? 0.2)); }
export function loft(o: Loft, L: number, lengthwise = 46) {
  const rows: number[][][] = [], bot = o.bot ?? 0.24;
  const zs: number[] = []; for (let i = 0; i <= lengthwise; i++) { const t = (i / lengthwise) * 2 - 1; zs.push(L * Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.35))); }
  for (const z of zs) {
    const w = widthAt(o, L, z), T = soft(o.top, z, 0.09), end = clamp((Math.abs(z) - (L - 0.2)) / 0.2, 0, 1), b = bot + end * end * 0.07, belt = Math.min(o.belt, T - 0.035), up = T - belt, k = clamp(up / 0.35, 0, 1), tw = lerp(w * 0.93, Math.min(o.roof, w * 0.97), k), rr = Math.min(o.corner ?? 0.14, up * 0.7), cr = (o.crown ?? 0.035) * (1 - end * 0.6), h = belt - b;
    const P = [[0, b], [w * 0.55, b], [w * 0.88, b], [w * 0.955, b + 0.035], [w * 0.985, b + 0.1], [w * 0.998, b + h * 0.35], [w, b + h * 0.58], [w * 0.992, b + h * 0.8], [w * 0.978, belt - 0.045], [w * 0.955, belt - 0.008]]; const g0 = w * 0.94, y0 = belt, y1 = T - rr; for (let i = 0; i < 4; i++) { const t = i / 3; P.push([lerp(g0, tw, t) + Math.sin(t * Math.PI) * 0.018 * k, lerp(y0, y1, t)]); } for (let i = 1; i <= 4; i++) { const a = (i / 4) * Math.PI * 0.5; P.push([tw - rr * (1 - Math.cos(a)) * 1.25, y1 + rr * Math.sin(a)]); } const e = P[P.length - 1]; P.push([e[0] * 0.66, T + cr * 0.6], [e[0] * 0.33, T + cr * 0.92], [0, T + cr]);
    const full = [...P.map(([x, y]) => [x, y, z]), ...P.slice(1, -1).reverse().map(([x, y]) => [-x, y, z])]; rows.push(full);
  }
  const n = rows[0].length, pos: number[] = [], ix: number[] = []; for (const r of rows) for (const p of r) pos.push(...p);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n; ix.push(a, b, c, b, d, c); }
  // the faces at each end, joined on softly so that the corners stay round
  for (const [r, s] of [[0, -1], [rows.length - 1, 1]]) { const R = rows[r], my = (Math.min(...R.map((p) => p[1])) + Math.max(...R.map((p) => p[1]))) / 2; let last = r * n; for (const [q, out] of [[0.93, 0.03], [0.5, 0.05]]) { const o2 = pos.length / 3; for (const p of R) pos.push(p[0] * q, my + (p[1] - my) * q, p[2] + s * out); for (let j = 0; j < n; j++) { const a = last + j, b = last + ((j + 1) % n), c = o2 + j, d = o2 + ((j + 1) % n); if (s > 0) ix.push(a, b, c, b, d, c); else ix.push(a, c, b, b, c, d); } last = o2; } const m = pos.length / 3; pos.push(0, my, R[0][2] + s * 0.055); for (let j = 0; j < n; j++) { const a = last + j, b = last + ((j + 1) % n); if (s > 0) ix.push(a, b, m); else ix.push(a, m, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

/** Paints windows, seams, lamps, grilles and plates on to four flat views of a body, and makes the material that wears them. */
export function livery(len: number, wid: number, hgt: number, wheels: number[][], draw: (p: Pen) => void, glossy = 0.3) {
  const LX = len + 0.3, H = hgt + 0.25, WX = wid + 0.2, N = 1024, s = Math.min(N / LX, N / (2 * WX), N / (2 * H + WX)); const cv = document.createElement('canvas'), mk = document.createElement('canvas'); cv.width = cv.height = N; mk.width = mk.height = N / 2; const a = cv.getContext('2d'), m = mk.getContext('2d'); m.scale(0.5, 0.5);
  m.fillStyle = `rgb(${Math.round(glossy * 255)},0,0)`; m.fillRect(0, 0, N, N); let flip = false; const both = (f: (c: CanvasRenderingContext2D, mask: boolean) => void) => { f(a, false); f(m, true); };
  const view = (ox: number, oy: number, w: number, h: number, sx: number, sy: number, f: () => void) => { both((c) => { c.save(); c.beginPath(); c.rect(ox * s, oy * s, w * s, h * s); c.clip(); c.translate((ox + w / 2) * s, (oy + (sy < 0 ? h : h / 2)) * s); c.scale(s * sx, s * sy); }); f(); both((c) => c.restore()); }; const shade = (rough: number, lamp: number, tail: number) => `rgb(${Math.round(rough * 255)},${Math.round(lamp * 255)},${Math.round(tail * 255)})`;
  const path = (c: CanvasRenderingContext2D, p: number[][]) => { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); };
  const pen: Pen = {
    side: (f) => view(0, 0, LX, H, 1, -1, f), over: (f) => view(0, 2 * H, LX, WX, 1, 1, f), front: (f) => view(0, H, WX, H, 1, -1, f), rear: (f) => { flip = true; view(WX, H, WX, H, 1, -1, f); flip = false; },
    fill: (p, c, r = 0.5, l = 0, t = 0) => both((g, k) => { path(g, p); g.closePath(); g.fillStyle = k ? shade(r, l, t) : c; g.fill(); if (!k) return; }),
    line: (p, w, c = 'rgba(0,0,0,.75)', r = 0.8, shut = false) => both((g, k) => { path(g, p); if (shut) g.closePath(); g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = k ? shade(r, 0, 0) : c; g.stroke(); }),
    round: (x, y, w, h, q, c, r = 0.5, l = 0, t = 0) => both((g, k) => { g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, q); g.fillStyle = k ? shade(r, l, t) : c; g.fill(); }),
    text: (t, x, y, h, c, font = '700 100px Overpass, Arial, sans-serif') => { a.save(); a.translate(x, y); a.scale(h / 100, -h / 100); a.font = font; a.fillStyle = c; a.textAlign = 'center'; a.textBaseline = 'middle'; a.fillText(t, 0, 5); a.restore(); } };
  void flip; draw(pen);
  const T = (c: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.premultiplyAlpha = srgb; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }; const face = T(cv, true), mask = T(mk, false);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 1.5 }); /* sizes are uniforms, so that every vehicle shares one program and meeting a new kind never stops the game */ const wl = [0, 1, 2, 3].map((i) => (wheels[i] ? new THREE.Vector4(...wheels[i], 1) : new THREE.Vector4(0, -9, 0, 0))), bq = new THREE.Vector4(wid / 2 - 0.42, LX / 2, H, WX);
  mat.onBeforeCompile = (q) => { q.uniforms.face = { value: face }; q.uniforms.maskT = { value: mask }; q.uniforms.night = shared.night; q.uniforms.glow = shared.glow; q.uniforms.wl = { value: wl }; q.uniforms.bq = { value: bq }; q.uniforms.bS = { value: s / N }; q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 dye;varying vec3 vP,vNo,vDye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;vNo=normal;vDye=dye;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP,vNo,vDye;uniform sampler2D face,maskT;uniform float night,glow,bS;uniform vec4 wl[4],bq;').replace('#include <map_fragment>', `if(abs(vP.x)>bq.x)for(int i=0;i<4;i++)if(vP.y<wl[i].y+wl[i].z+.3&&distance(vP.zy,wl[i].xy)<wl[i].z)discard;
vec3 nn=normalize(vNo);vec2 st,dx,dy;vec3 px=dFdx(vP),py=dFdy(vP);float S=bS;
if(abs(nn.x)>.6||(abs(nn.x)>.45&&vP.y<.7)){st=vec2(vP.z+bq.y,bq.z-vP.y);dx=vec2(px.z,-px.y);dy=vec2(py.z,-py.y);}
else if(nn.z>.36){st=vec2(vP.x+bq.w*.5,2.*bq.z-vP.y);dx=vec2(px.x,-px.y);dy=vec2(py.x,-py.y);}
else if(nn.z<-.3){st=vec2(-vP.x+bq.w*1.5,2.*bq.z-vP.y);dx=vec2(-px.x,-px.y);dy=vec2(-py.x,-py.y);}
else{st=vec2(vP.z+bq.y,vP.x+2.*bq.z+bq.w*.5);dx=px.zx;dy=py.zx;}
st*=S;st.y=1.-st.y;dx*=S;dy*=S;dx.y=-dx.y;dy.y=-dy.y;vec4 fc=textureGrad(face,st,dx,dy),mk=textureGrad(maskT,st,dx,dy);if(mk.a<.01)mk=vec4(.3,0.,0.,1.);
diffuseColor.rgb=vDye*(1.-fc.a)+fc.rgb;diffuseColor.rgb*=mix(.62,1.,smoothstep(.2,.55,vP.y));if(!gl_FrontFacing){diffuseColor.rgb=vec3(.006);mk=vec4(1.,0.,0.,1.);}`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mk.r;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(1.,.93,.78)*mk.g*(.12+night*3.2)+vec3(1.,.04,.02)*mk.b*(.05+night*1.5);' + GLOW); }; mat.customProgramCacheKey = () => 'body'; return mat;
}

/** Everything else on a vehicle: rubber, chrome and plastic, told apart by how bright they are. */
export const solid = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 1.3 });
solid.onBeforeCompile = (q) => { q.fragmentShader = q.fragmentShader.replace('#include <roughnessmap_fragment>', 'float lm=max(vColor.r,max(vColor.g,vColor.b));float roughnessFactor=mix(.85,.32,smoothstep(.02,.18,lm));').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=(max(vColor.r,max(vColor.g,vColor.b))-min(vColor.r,min(vColor.g,vColor.b))<.06&&lm>.25&&lm<.75)?.75:0.;'); };
export const pane = new THREE.MeshStandardMaterial({ color: '#a9c2c4', transparent: true, opacity: 0.2, roughness: 0.03, metalness: 0, envMapIntensity: 2.4, side: THREE.DoubleSide, depthWrite: false });
const M = new THREE.Matrix4(), RUBBER = col('#141518'), ALLOY = col('#c3c7ca'), DARK = col('#26282b');
/** A pair of wheels: a tyre with round shoulders, a rim with depth and spokes. */
export function wheels(r: number, w: number, track: number, style: 'alloy' | 'steel' | 'truck' | 'tractor' | 'quad', rim = ALLOY) {
  const B = new Build(), tr = style === 'tractor' ? 0.6 : style === 'truck' ? 0.6 : style === 'quad' ? 0.52 : 0.68, h = w / 2;
  for (const s of [-1, 1]) { const x = (track / 2) * s, put = (g: THREE.BufferGeometry, c: THREE.Color) => B.add(g.rotateZ(-Math.PI / 2 * s).translate(x, 0, 0), M, c), V = (p: number[][]) => p.map((q) => new THREE.Vector2(q[0] * r, q[1])), seg = 28;
    put(new THREE.LatheGeometry(V([[tr, -h * 0.9], [0.9, -h], [0.97, -h * 0.86], [1, -h * 0.6], [1, h * 0.6], [0.97, h * 0.86], [0.9, h], [tr + 0.03, h * 0.92], [tr, h * 0.8]]), seg), RUBBER); put(new THREE.LatheGeometry(V([[tr, h * 0.86], [tr - 0.04, h * 0.8], [tr - 0.07, h * 0.3], [0.01, h * 0.15]]), seg), style === 'alloy' ? DARK : rim); if (style === 'alloy') for (let i = 0; i < 10; i++) { const a = (Math.floor(i / 2) / 5) * Math.PI * 2 + (i % 2 ? 0.16 : -0.16), g = new THREE.BoxGeometry(r * 0.075, h * 0.34, r * (tr - 0.1)).translate(0, h * 0.62, r * (tr - 0.1) * 0.55).rotateY(a); put(g, rim); } else if (style !== 'tractor') for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; put(new THREE.CylinderGeometry(r * 0.06, r * 0.06, 0.02, 8).translate(Math.sin(a) * r * tr * 0.62, h * 0.32, Math.cos(a) * r * tr * 0.62), DARK); }
    put(new THREE.LatheGeometry(V([[tr, h * 0.86], [tr - 0.035, h * 0.94], [tr - 0.06, h * 0.86]]), seg), rim); put(new THREE.CylinderGeometry(r * 0.13, r * 0.16, h * 0.5, 14).translate(0, h * 0.5, 0), rim);
    if (style === 'tractor' || style === 'quad') { const n = style === 'quad' ? 14 : 18; for (let i = 0; i < n * 2; i++) { const sd = i % 2 ? 1 : -1, a = (i / (n * 2)) * Math.PI * 2; B.add(new THREE.BoxGeometry(w * 0.56, r * 0.075, r * 0.085).rotateY(sd * 0.62).translate(sd * w * 0.235, r * 1.015, 0).rotateX(a).translate(x, 0, 0), M, RUBBER); } } }
  return B.geo();
}
