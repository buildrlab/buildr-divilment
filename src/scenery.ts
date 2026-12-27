import * as THREE from 'three';
import { World, Building, Edge } from './data';
import { Build, col } from './build';
import { clamp, hash, lerp, rng, smooth } from './util';
import { ROW, rowV, wallTexture, signTexture, grain, SHOPS, board } from './paint';

export const CH = 200;
const FA = 0.32, FC = Math.cos(FA), FS = Math.sin(FA), FU = 92, FV = 74;
type Chunk = { i: number; j: number; g: THREE.Group; props: Prop[] };
export type Prop = { t: string; x: number; y: number; z: number; r: number; s: number; id: number };
export const shared = { night: { value: 0 }, time: { value: 0 }, wet: { value: 0 } };

const WALLS = ['#f4efe2', '#f7f3ea', '#efe6cf', '#e9d9b8', '#f3e3c3', '#dfe6e4', '#eae4dc', '#f0dcd0', '#dcd8cc'].map(col);
const BRIGHT = ['#e8574a', '#f2b33d', '#3f8fc4', '#5aa86a', '#e87fa0', '#8a6fc0', '#f08a3c', '#3aa39a', '#f4e3b0', '#c9443f', '#6bb7d8', '#f6f1e4', '#d9c24a', '#7d9b4e'].map(col);
const ROOFS = ['#5b626b', '#4d545e', '#666a6f', '#6b5a52', '#555d63'].map(col), SHEDS = ['#a9b6bd', '#8fa7a0', '#b9b2a3', '#7f94a8', '#a45f52'].map(col);
const GREY = col('#a9a59c'), WHITE = col('#ffffff'), TAR = col('#50535a'), PATH = col('#aaa69d'), LINE = col('#f4f1e6'), YEL = col('#e9b92f'), CHIM = col('#a86b55');

export class Scenery {
  root = new THREE.Group(); chunks = new Map<string, Chunk>(); queue: [number, number][] = []; mats: Record<string, THREE.Material>; far: THREE.Mesh; hole = { value: new THREE.Vector4(0, 0, 0, 0) };
  water: THREE.Mesh; onChunk: (c: Chunk, on: boolean) => void = () => {}; radius = 3; seen = new Set<string>(); edgesIn = new Map<string, Edge[]>(); bIn = new Map<string, Building[]>();
  trees: THREE.BufferGeometry[]; taken = new Set<number>();
  constructor(public w: World, scene: THREE.Scene) {
    scene.add(this.root); const wt = wallTexture(), gr = grain(256), so = grain(256, true);
    const walls = new THREE.MeshLambertMaterial({ map: wt, vertexColors: true });
    walls.onBeforeCompile = (s) => {
      s.uniforms.night = shared.night; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float night;varying vec3 vW;float glassy;').replace('#include <map_fragment>', 'vec4 tx=texture2D(map,vMapUv);glassy=1.-smoothstep(.12,.3,tx.a);float tint=smoothstep(.6,.9,tx.a);diffuseColor.rgb*=tx.rgb;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb*=mix(vec3(1.),vColor.rgb,tint);diffuseColor.a=1.;')
        .replace('#include <emissivemap_fragment>', 'float lit=step(.42,fract(sin(dot(floor(vec3(vMapUv.x*4.,vW.y/2.9,floor(vW.x/9.+vW.z/9.))),vec3(12.9,78.2,37.7)))*43758.5));totalEmissiveRadiance+=vec3(1.,.72,.34)*glassy*lit*night*.95;');
    };
    const road = new THREE.MeshLambertMaterial({ vertexColors: true, map: gr, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    road.onBeforeCompile = (s) => { s.uniforms.wet = shared.wet; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float wet;').replace('#include <map_fragment>', 'float gg=texture2D(map,vMapUv).r;diffuseColor.rgb*=(.72+gg*.56)*(1.-.28*wet);'); };
    const ground = this.groundMat(gr, so, false), farm = this.groundMat(gr, so, true);
    this.mats = { walls, road, ground, farm, sign: new THREE.MeshLambertMaterial({ map: signTexture(), emissive: '#ffffff', emissiveIntensity: 0.12 }), nature: new THREE.MeshLambertMaterial({ vertexColors: true }) };
    (this.mats.sign as THREE.MeshLambertMaterial).emissiveMap = (this.mats.sign as THREE.MeshLambertMaterial).map;
    this.sway(this.mats.nature as any);
    this.trees = this.makeTrees(); this.index(); this.far = this.makeFar(); this.root.add(this.far); this.water = this.makeWater(); this.root.add(this.water); this.signs(scene);
  }
  private sway(m: THREE.MeshLambertMaterial) { m.onBeforeCompile = (s) => { s.uniforms.time = shared.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xz+=uv.x*vec2(sin(time*1.3+position.x*.2+position.z*.13),cos(time*1.1+position.z*.2))*.16;'); }; }
  private index() {
    for (const e of this.w.edges) { const s = new Set<string>(); for (let i = 0; i < e.pts.length; i += 2) s.add(Math.floor(e.pts[i] / CH) + ',' + Math.floor(e.pts[i + 1] / CH)); for (const k of s) { const l = this.edgesIn.get(k); if (l) l.push(e); else this.edgesIn.set(k, [e]); } }
    for (const b of this.w.buildings) { const k = Math.floor(b.cx / CH) + ',' + Math.floor(b.cz / CH); const l = this.bIn.get(k); if (l) l.push(b); else this.bIn.set(k, [b]); this.w.tops.set(b.i, this.w.land(b.cx, b.cz) + this.shape(b).H + 1.5); }
  }
  private groundMat(gr: THREE.Texture, so: THREE.Texture, far: boolean) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { gr: { value: gr }, so: { value: so }, hole: this.hole, wet: shared.wet });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float fld;varying float vF;varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=fld;vW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D gr,so;uniform vec4 hole;uniform float wet;varying float vF;varying vec3 vW;
float hs(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*91.7);}`).replace('#include <color_fragment>', `#include <color_fragment>
${far ? 'if(vW.x>hole.x&&vW.x<hole.z&&vW.z>hole.y&&vW.z<hole.w)discard;' : ''}
float u=vW.x*${FC.toFixed(5)}+vW.z*${FS.toFixed(5)},v=-vW.x*${FS.toFixed(5)}+vW.z*${FC.toFixed(5)};
float r=floor(v/${FV}.);float cu=u/${FU}.+mod(r,2.)*.5;float k=hs(vec2(floor(cu)+300.,r+300.));float e=min(min(fract(cu),1.-fract(cu))*${FU}.,min(fract(v/${FV}.),1.-fract(v/${FV}.))*${FV}.);
vec3 tint=k<.2?vec3(1.18,1.1,.72):k<.4?vec3(.86,1.,.8):k<.55?vec3(1.05,1.12,.86):k<.65?vec3(1.3,1.06,.62):k<.8?vec3(.94,1.06,.95):vec3(1.);
${far ? 'tint*=1.-.38*(1.-smoothstep(2.,5.,e));' : ''}
if(k<.12)tint*=.93+.1*sin(u*2.4);
diffuseColor.rgb*=mix(vec3(1.),tint,vF);
float g1=texture2D(so,vW.xz*.013).r+texture2D(so,vW.xz*.0021).r;diffuseColor.rgb*=.62+g1*.38;
${far ? '' : 'float g2=texture2D(gr,vW.xz*.22).r;diffuseColor.rgb*=.80+g2*.40;'}diffuseColor.rgb*=1.-.14*wet;`);
    }; m.customProgramCacheKey = () => (far ? 'far' : 'near'); return m;
  }
  /** Colour of the ground at a place, and how much it shows the pattern of fields. */
  private tint(x: number, z: number, y: number, slope: number, out: THREE.Color) {
    const w = this.w, t = w.town(x, z); let f = 1; const n = hash(Math.floor(x / 30), Math.floor(z / 30));
    out.setRGB(0.115, 0.25, 0.04); if (t.d < 0) { out.setRGB(0.125, 0.245, 0.05); f = 0; }
    const bog = smooth(55, 130, y); if (bog) { out.lerp(_c.setRGB(0.17, 0.145, 0.05), bog * (0.75 + n * 0.25)); f *= 1 - bog; }
    const rock = smooth(0.5, 0.95, slope); if (rock) { out.lerp(_c.setRGB(0.26, 0.255, 0.22), rock); f *= 1 - rock; }
    if (y < 2.4) { const sandy = x < 3300 && z < -8800, s = sandy ? 1 - smooth(1.5, 2.4, y) : 1 - smooth(0.4, 1.25, y); out.lerp(sandy ? _c.setRGB(0.62, 0.49, 0.28) : _c.setRGB(0.17, 0.15, 0.08), s); f *= 1 - s; }
    if (y < 0.2) out.multiplyScalar(0.6); return f;
  }
  private slope(i: number, j: number, s = 1) { const w = this.w; return Math.hypot(w.cell(i + s, j) - w.cell(i - s, j), w.cell(i, j + s) - w.cell(i, j - s)) / (2 * s * w.c); }
  private makeFar() {
    const w = this.w, S = 6, nx = Math.floor((w.nx - 1) / S), nz = Math.floor((w.nz - 1) / S), P = new Float32Array((nx + 1) * (nz + 1) * 3), C = new Float32Array(P.length), F = new Float32Array(P.length / 3), ix: number[] = []; const c = new THREE.Color();
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const o = j * (nx + 1) + i, x = w.x0 + i * S * w.c, z = w.z0 + j * S * w.c, y = w.cell(i * S, j * S); P.set([x, y - (y < 0.5 ? 3 : 0.8), z], o * 3); F[o] = this.tint(x, z, y, this.slope(i * S, j * S, 2), c); if (w.town(x, z).d < -60) c.lerp(_c.setRGB(0.26, 0.26, 0.23), 0.35); C.set([c.r, c.g, c.b], o * 3); if (i < nx && j < nz) ix.push(o, o + nx + 1, o + 1, o + 1, o + nx + 1, o + nx + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('fld', new THREE.BufferAttribute(F, 1)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, this.mats.farm); m.frustumCulled = false; return m;
  }
  private makeWater() {
    const m = new THREE.ShaderMaterial({ fog: true, transparent: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { sky: { value: col('#bfe0f2') }, deep: { value: col('#14506b') }, sun: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, bright: { value: 1 } }]),
      vertexShader: 'varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: `uniform vec3 sky,deep,sun;uniform float time,bright;varying vec3 vW;
#include <common>
#include <fog_pars_fragment>
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float wv(vec2 p){return ns(p*.12+time*.22)*1.6+ns(p*.37-time*.31)*.6+ns(p*1.1+vec2(time*.6,-time*.4))*.22;}
void main(){vec2 p=vW.xz;float d=distance(cameraPosition,vW);float e=.35+d*.004;float a=wv(p);vec3 n=normalize(vec3(a-wv(p+vec2(e,0)),e*2.6+d*.01,a-wv(p+vec2(0,e))));
vec3 v=normalize(cameraPosition-vW);float fr=.06+.94*pow(1.-max(dot(n,v),0.),4.);vec3 c=mix(deep*(.75+.25*a)*bright,sky,clamp(fr,0.,1.)*.85);
float sp=pow(max(dot(reflect(-normalize(sun),n),v),0.),90.);c+=vec3(1.,.95,.8)*sp*.9*bright;float cr=smoothstep(1.72,1.95,a)*(1.-smoothstep(60.,500.,d));c=mix(c,vec3(.95)*bright,cr*.5);
gl_FragColor=vec4(c,.93);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
}` }); (m.uniforms as any).time = shared.time; const q = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 24, 24).rotateX(-Math.PI / 2), m); q.position.y = 0.05; q.frustumCulled = false; q.renderOrder = 1; return q;
  }
  private makeTrees() {
    const T: THREE.BufferGeometry[] = []; const blob = (x: number, y: number, z: number, r: number, sy = 0.85) => { const g = new THREE.IcosahedronGeometry(r, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const h = 0.86 + 0.28 * hash(Math.round(p.getX(i) * 9), Math.round(p.getY(i) * 9 + p.getZ(i) * 31)); p.setXYZ(i, p.getX(i) * h + x, p.getY(i) * h * sy + y, p.getZ(i) * h + z); } g.computeVertexNormals(); return g; };
    for (let k = 0; k < 4; k++) { const b = new Build(), id = new THREE.Matrix4(), tr = col('#6a5340'); b.add(new THREE.CylinderGeometry(0.14, 0.26, 3, 5).translate(0, 1.5, 0), id, tr); const base = [col('#4e8a35'), col('#5f9a3a'), col('#3f7738'), col('#7d9f3c')][k]; const r = rng(k + 5);
      if (k === 2) for (let i = 0; i < 4; i++) b.add(new THREE.ConeGeometry(1.9 - i * 0.4, 2.2, 7).translate(0, 2.2 + i * 1.35, 0), id, (x, y) => base.clone().multiplyScalar(0.62 + y * 0.07));
      else for (let i = 0; i < 4; i++) { const a = (i / 3) * 6.28 + r(), q = i === 3 ? 0 : 1.05; const o = base.clone().offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.05); b.add(blob(Math.cos(a) * q, 3.3 + (i === 3 ? 1.2 : r() * 0.7), Math.sin(a) * q, 1.35 + r() * 0.5), id, (x, y) => o.clone().multiplyScalar(0.55 + clamp((y - 2) / 4, 0, 1) * 0.6)); }
      for (let i = 0; i < b.count; i++) b.u[i * 2] = clamp((b.p[i * 3 + 1] - 1.5) / 4, 0, 1); T.push(b.geo()); }
    return T;
  }
  /** How a building stands: height of its walls, and its best-fitting rectangle. */
  shapes = new Map<number, any>();
  shape(b: Building) {
    const q = this.shapes.get(b.i); if (q) return q; const p = b.p, n = p.length; let best = { a: 1e12, c: 1, s: 0, u0: 0, u1: 0, v0: 0, v1: 0 };
    for (let i = 0; i < n; i += 2) { const dx = p[(i + 2) % n] - p[i], dz = p[(i + 3) % n] - p[i + 1], L = Math.hypot(dx, dz); if (L < 0.5) continue; const c = dx / L, s = dz / L; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let k = 0; k < n; k += 2) { const u = p[k] * c + p[k + 1] * s, v = -p[k] * s + p[k + 1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } const a = (u1 - u0) * (v1 - v0); if (a < best.a) best = { a, c, s, u0, u1, v0, v1 }; }
    if (best.u1 - best.u0 < best.v1 - best.v0) { const { c, s, u0, u1, v0, v1 } = best; best = { a: best.a, c: -s, s: c, u0: v0, u1: v1, v0: -u1, v1: -u0 }; }
    const r = hash(b.i, 7), town = this.w.town(b.cx, b.cz).t?.name === 'Sligo'; let fl = b.floors || (b.kind === 1 ? (r < 0.62 ? 2 : r < (town ? 0.97 : 0.8) ? (town ? 3 : 2) : 1) : b.kind === 0 ? (b.area > 135 && r < 0.6 ? 1 : 2) : 1); if (b.kind === 4) fl = 1; fl = clamp(fl, 1, 7);
    let H = b.kind === 2 ? (b.area > 3000 ? 8 : 6) + r * 1.5 : b.kind === 3 ? 7 + Math.min(4, b.area / 200) : b.kind === 4 ? 2.5 : 0.3 + fl * 2.9; if (b.kind === 2 && b.floors > 1) H = b.floors * 3;
    const o = { ...best, H, fl, fill: b.area / best.a, town }; this.shapes.set(b.i, o); return o;
  }
  /** Which walls face a road. */
  private front(b: Building, x: number, z: number, nx: number, nz: number) { for (const d of [3, 6, 10, 15]) if (this.w.onRoad(x + nx * d, z + nz * d, 0.5)) return true; return false; }

  private building(b: Building, B: Build, S: Build, ox: number, oz: number, props: Prop[]) {
    const w = this.w, q = this.shape(b), p = b.p, n = p.length, r = rng(b.i * 7 + 3); let y0 = 1e9, y1 = -1e9; for (let i = 0; i < n; i += 2) { const h = w.land(p[i], p[i + 1]); y0 = Math.min(y0, h); y1 = Math.max(y1, h); } y0 -= 0.4; const base = y1; const H = q.H;
    const wall = b.kind === 1 ? BRIGHT[(b.i * 5 + (r() * 3 | 0)) % BRIGHT.length].clone().lerp(WALLS[b.i % WALLS.length], hash(b.i, 21) < 0.45 ? 0.8 : 0.22) : b.kind === 2 ? SHEDS[r() * SHEDS.length | 0].clone() : b.kind === 3 ? col('#b7b1a4') : WALLS[r() * WALLS.length | 0].clone(); wall.multiplyScalar(0.92 + r() * 0.1); const roof = b.kind === 2 ? SHEDS[r() * 5 | 0].clone().multiplyScalar(0.8) : ROOFS[r() * ROOFS.length | 0]; const trim = BRIGHT[r() * BRIGHT.length | 0];
    let name = -1;
    for (let i = 0; i < n; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[(i + 2) % n], bz = p[(i + 3) % n], L = Math.hypot(bx - ax, bz - az); if (L < 0.2) continue; const nx = (bz - az) / L, nz = -(bx - ax) / L; const f = this.front(b, (ax + bx) / 2, (az + bz) / 2, nx, nz);
      const A = [bx - ox, 0, bz - oz], C = [ax - ox, 0, az - oz]; const at = (P: number[], y: number) => [P[0], y, P[2]]; const bays = Math.max(1, Math.round(L / 3.2)); const u0 = (r() * 4 | 0) / 4; const strip = (row: number, a: number, h: number, c: THREE.Color, c2 = c) => { const v = rowV(row); const plain = L < 2.2 && row !== ROW.shed ? rowV(ROW.plain) : v; B.quad(at(A, a), at(C, a), at(C, h), at(A, h), c, [u0, plain[0], u0 + (row === ROW.shed || row === ROW.plain ? L / 12.8 : bays / 4), plain[1]], c2); };
      const dark = wall.clone().multiplyScalar(0.72);
      if (b.kind === 2) { strip(ROW.plain, y0, base + 1, dark); strip(ROW.shed, base + 1, base + H, wall); }
      else if (b.kind === 3) strip(ROW.church, y0, base + H, wall.clone().multiplyScalar(0.8), wall);
      else if (b.kind === 4) strip(ROW.plain, y0, base + H, dark, wall);
      else { if (base - y0 > 0.45) strip(ROW.plain, y0, base, dark); const g = base + 3; strip(b.kind === 1 && f ? ROW.shop : f ? ROW.house : (L > 4 ? ROW.up : ROW.plain), base, g, b.kind === 1 && f ? trim : wall.clone().multiplyScalar(0.9), b.kind === 1 && f ? trim : wall); for (let k = 1; k < q.fl; k++) strip(ROW.up, base + 3 + (k - 1) * 2.9, base + 3 + k * 2.9, wall); if (H + base > base + 3 + (q.fl - 1) * 2.9 + 0.05) strip(ROW.plain, base + 3 + (q.fl - 1) * 2.9, base + H, wall);
        if (b.kind === 1 && f && L > 4) { name = name < 0 ? (b.i * 13) % SHOPS.length : name; const W = Math.min(L * 0.92, 6.4), h = W / 8, tx = (bx - ax) / L, tz = (bz - az) / L, mx = (ax + bx) / 2 + nx * 0.12 - ox, mz = (az + bz) / 2 + nz * 0.12 - oz, y = base + 2.42; const cu = (name % 2) / 2, cv = 1 - ((name >> 1) + 1) / 32; S.quad([mx + tx * W / 2, y, mz + tz * W / 2], [mx - tx * W / 2, y, mz - tz * W / 2], [mx - tx * W / 2, y + h, mz - tz * W / 2], [mx + tx * W / 2, y + h, mz + tz * W / 2], WHITE, [cu, cv, cu + 0.5, cv + 1 / 32]);
          if (r() < 0.35) { const aw = trim.clone().multiplyScalar(1.1), a0 = base + 2.4, d = 1.3; B.quad([mx + tx * W / 2 + nx * d, a0 - 0.55, mz + tz * W / 2 + nz * d], [mx - tx * W / 2 + nx * d, a0 - 0.55, mz - tz * W / 2 + nz * d], [mx - tx * W / 2, a0, mz - tz * W / 2], [mx + tx * W / 2, a0, mz + tz * W / 2], aw, [0, rowV(ROW.shed)[0], W / 12, rowV(ROW.shed)[1]]); } } }
    }
    const { c, s, u0, u1, v0, v1 } = q; const V = (u: number, v: number, y: number) => [u * c - v * s - ox, y, u * s + v * c - oz]; const top = base + H, sv = rowV(b.kind === 2 ? ROW.shed : ROW.slate);
    if (q.fill > 0.74 && b.area < 2600) {
      const o = b.kind === 2 ? 0.1 : 0.32, W = (v1 - v0) / 2, rise = b.kind === 2 ? Math.min(2.5, W * 0.25) : b.kind === 3 ? W * 1.05 : Math.min(W * 0.72, 4.2), vm = (v0 + v1) / 2, k = rise / W, e = top - o * k, L = (u1 - u0) / 12.8;
      B.quad(V(u1 + o, v0 - o, e), V(u0 - o, v0 - o, e), V(u0 - o, vm, top + rise), V(u1 + o, vm, top + rise), roof, [0, sv[0], L, sv[1]]); B.quad(V(u0 - o, v1 + o, e), V(u1 + o, v1 + o, e), V(u1 + o, vm, top + rise), V(u0 - o, vm, top + rise), roof, [0, sv[0], L, sv[1]]);
      const pv = rowV(ROW.plain); for (const [u, f] of [[u0, 1], [u1, -1]]) { const a = V(u, v0, top), d = V(u, v1, top), m = V(u, vm, top + rise), nx = -c * f, nz = -s * f; const i = B.v(a[0], a[1], a[2], nx, 0, nz, wall, 0, pv[0]); B.v(d[0], d[1], d[2], nx, 0, nz, wall, 0.3, pv[0]); B.v(m[0], m[1], m[2], nx, 0, nz, wall, 0.15, pv[1]); if (f > 0) B.tri(i, i + 1, i + 2); else B.tri(i, i + 2, i + 1); }
      if (b.kind < 2) for (const u of b.kind === 1 || r() < 0.6 ? [u0 + 0.5, u1 - 0.5] : [u0 + 0.5]) { const m = V(u, vm, 0); B.box(m[0], top + rise - 0.7, m[2], 0.7, 1.6, 1, r() < 0.5 ? CHIM : wall, -Math.atan2(s, c), 1, [0, pv[0], 0.05, pv[1]]); }
      if (b.kind === 3 && b.area > 260) { const m = V(u0 + 2.4, vm, 0), t = clamp(b.area / 160, 3.6, 7), h = H + rise + 3 + t; const cv = rowV(ROW.stone); B.box(m[0], y0, m[2], t, base - y0 + h, t, wall, -Math.atan2(s, c), 1, [0, cv[0], 0.4, cv[1]]); B.box(m[0], base + h, m[2], t * 0.96, t * 2.3, t * 0.96, roof, -Math.atan2(s, c), 0.02, [0, sv[0], 0.3, sv[1]]); }
    } else {
      const pts: THREE.Vector2[] = []; for (let i = 0; i < n; i += 2) pts.push(new THREE.Vector2(p[i], p[i + 1])); const pv = rowV(ROW.plain); let cone = b.kind !== 2 && b.area < 420; if (cone && !w.inside(b, b.cx, b.cz)) cone = false; const rc = roof.clone();
      if (cone) { const rise = Math.min(3, Math.sqrt(b.area) * 0.2); for (let i = 0; i < pts.length; i++) { const a = pts[i], d = pts[(i + 1) % pts.length]; const A = [d.x - ox, top, d.y - oz], D = [a.x - ox, top, a.y - oz], M = [b.cx - ox, top + rise, b.cz - oz]; B.quad(A, D, M, M, rc, [0, sv[0], a.distanceTo(d) / 12.8, sv[1]]); } }
      else { const o = B.count; for (const a of pts) B.v(a.x - ox, top, a.y - oz, 0, 1, 0, rc, (a.x * 0.03) % 1, pv[0] + 0.02); for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) { const [i, j, k] = t; const cr = (pts[j].x - pts[i].x) * (pts[k].y - pts[i].y) - (pts[j].y - pts[i].y) * (pts[k].x - pts[i].x); if (cr > 0) B.tri(o + i, o + k, o + j); else B.tri(o + i, o + j, o + k); }
        if (b.kind === 2) for (let i = 0; i < 3 && b.area > 900; i++) { const u = lerp(u0, u1, 0.2 + r() * 0.6), v = lerp(v0, v1, 0.2 + r() * 0.6), m = V(u, v, 0); if (w.inside(b, m[0] + ox, m[2] + oz)) B.box(m[0], top, m[2], 3, 1.3, 2.4, GREY, r(), 1, [0, pv[0], 0.1, pv[1]]); } }
    }
  }

  private roadsOf(edges: Edge[], R: Build, W: Build, ox: number, oz: number, i0: number, j0: number, N: Build, props: Prop[]) {
    const w = this.w, mine = (x: number, z: number) => Math.floor(x / CH) === i0 && Math.floor(z / CH) === j0; const up = 0.09;
    const disc = (x: number, z: number, y: number, r: number, c: THREE.Color, lift: number) => { const o = R.v(x - ox, y + lift, z - oz, 0, 1, 0, c, x * 0.2, z * 0.2); const n = 10; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; R.v(px - ox, Math.max(y, w.land(px, pz)) + lift, pz - oz, 0, 1, 0, c, px * 0.2, pz * 0.2); if (i) R.tri(o, o + i + 1, o + i); } };
    for (const e of edges) {
      const p = e.pts, n = p.length / 2, N2: [number, number][] = [];
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); const dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1], L = Math.hypot(dx, dz) || 1; let m = 1; if (i && i < n - 1) { const qx = p[i * 2] - p[a * 2], qz = p[i * 2 + 1] - p[a * 2 + 1], M = Math.hypot(qx, qz) || 1; m = 1 / Math.max(0.6, (qx * dx + qz * dz) / M / L); } N2.push([(-dz / L) * m, (dx / L) * m]); }
      const town = e.town >= 0 && w.towns[e.town].name !== 'Knock Airport', walk = town && e.cls !== 8 ? 1.7 : 0;
      const Y = (i: number, s: number, h: number) => { const x = p[i * 2] + N2[i][0] * s, z = p[i * 2 + 1] + N2[i][1] * s; const y = e.ys[i] > w.land(p[i * 2], p[i * 2 + 1]) + 0.3 ? e.ys[i] : Math.max(w.land(x, z), lerp(e.ys[i], w.land(x, z), 0.6)); return [x - ox, y + h, z - oz]; };
      const strip = (s0: number, s1: number, lift: number, c: THREE.Color, k: number) => { const a = Y(k, s0, lift), b = Y(k, s1, lift), d = Y(k + 1, s0, lift), f = Y(k + 1, s1, lift); const g = (q: number[]) => R.v(q[0], q[1], q[2], 0, 1, 0, c, (q[0] + ox) * 0.2, (q[2] + oz) * 0.2); const i = g(a); g(b); g(d); g(f); R.tri(i, i + 1, i + 2); R.tri(i + 1, i + 3, i + 2); };
      const half = e.w / 2, tar = e.cls === 7 ? col('#9d8f80') : e.cls === 9 ? col('#5d6066') : TAR;
      for (let k = 0; k + 1 < n; k++) {
        const mx = (p[k * 2] + p[k * 2 + 2]) / 2, mz = (p[k * 2 + 1] + p[k * 2 + 3]) / 2; if (!mine(mx, mz)) continue;
        if (walk) strip(-half - walk, half + walk, up, PATH, k); else strip(-half - 0.9, half + 0.9, up - 0.02, col('#7d7a5c'), k);
        strip(-half, half, up + 0.05, tar, k);
        const s = e.at[k], near = Math.min(s, e.len - s - 1); if (near > 7 && e.cls <= 4 && !e.oneway && (k & 1 || e.cls <= 1) && e.w > 6.5) strip(-0.09, 0.09, up + 0.09, LINE, k);
        if (e.cls <= 1 && near > 5 && !town) { strip(half - 0.55, half - 0.4, up + 0.09, YEL, k); strip(-half + 0.4, -half + 0.55, up + 0.09, YEL, k); }
        // bridge sides
        const yy = (e.ys[k] + e.ys[k + 1]) / 2; if (yy > w.land(mx, mz) + 0.6) { const st = col('#a39e90'), v = rowV(ROW.stone); for (const s of [-1, 1]) { const o = half + (walk || 0.9); const a = Y(k, s * o, -1.3), b = Y(k + 1, s * o, -1.3), A = Y(k, s * o, 1.05), D = Y(k + 1, s * o, 1.05), a2 = Y(k, s * (o + 0.35), -1.3), b2 = Y(k + 1, s * (o + 0.35), -1.3), A2 = Y(k, s * (o + 0.35), 1.05), D2 = Y(k + 1, s * (o + 0.35), 1.05); const uv = [0, v[0], 0.6, v[1]]; if (s > 0) { W.quad(a, b, D, A, st, uv); W.quad(b2, a2, A2, D2, st, uv); W.quad(A, D, D2, A2, st, uv); } else { W.quad(b, a, A, D, st, uv); W.quad(a2, b2, D2, A2, st, uv); W.quad(D, A, A2, D2, st, uv); } } }
      }
      for (const [i, q] of [[0, e.a], [n - 1, e.b]]) if (e.cls !== 9 && mine(p[i * 2], p[i * 2 + 1])) { if (walk) disc(p[i * 2], p[i * 2 + 1], e.ys[i], half + walk, PATH, up); disc(p[i * 2], p[i * 2 + 1], e.ys[i], half, tar, up + 0.05); }
      // street lamps in town, walls and hedges in the country
      const r = rng(e.i + 77);
      if (town && e.cls < 8) for (let s = 12, k = 0; s < e.len - 6; s += 34, k++) { const q = w.point(e, s), sd = k % 2 ? 1 : -1, x = q.x - q.dz * sd * (half + 1.2), z = q.z + q.dx * sd * (half + 1.2); if (mine(x, z) && !w.onRoad(x, z, 0.4) && !w.push(x, z, 0.4)) props.push({ t: 'lamp', x, y: w.floor(x, z), z, r: Math.atan2(q.dx, q.dz) + (sd > 0 ? Math.PI / 2 : -Math.PI / 2) , s: 1, id: e.i * 100 + k }); const t = r(); if (t < 0.4) { const kind = t < 0.14 ? 'bin' : t < 0.2 ? 'post' : t < 0.3 ? 'cone' : 'pot'; const s2 = s + 9; if (s2 < e.len - 4) { const c = w.point(e, s2), X = c.x + c.dz * sd * (half + 1.15), Z = c.z - c.dx * sd * (half + 1.15); if (mine(X, Z) && !w.onRoad(X, Z, 0.3) && !w.push(X, Z, 0.4)) props.push({ t: kind, x: X, y: w.floor(X, Z), z: Z, r: t * 30, s: 1, id: e.i * 100 + k + 50 }); } } }
      if (e.town < 0) for (const sd of [-1, 1]) { const o = half + 3.2; for (let k = 0; k + 1 < n; k++) { if (hash(e.i * 31 + sd, k >> 3) < 0.12) continue; const a = Y(k, sd * o, 0), b = Y(k + 1, sd * o, 0), x = (a[0] + b[0]) / 2 + ox, z = (a[2] + b[2]) / 2 + oz; if (!mine(x, z) || w.onRoad(x, z, 1.2) || w.land(x, z) < 1.3) continue; this.fence(N, a, b, hash(e.i * 17 + sd, k >> 4) < 0.55, k * 13 + e.i, ox, oz); } }
    }
  }
  /** One length of dry stone wall or hedge, solid to anybody who meets it. */
  private fence(N: Build, a: number[], b: number[], stone: boolean, seed: number, ox: number, oz: number) {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < 0.4) return; const nx = -(b[2] - a[2]) / L, nz = (b[0] - a[0]) / L; const h0 = stone ? 0.95 + hash(seed, 1) * 0.25 : 1.5 + hash(seed, 1) * 0.9, h1 = stone ? 0.95 + hash(seed + 1, 1) * 0.25 : 1.5 + hash(seed + 1, 1) * 0.9, w = stone ? 0.3 : 0.75, t = stone ? 0.75 : 0.62; const lo = stone ? _g.setRGB(0.4, 0.4, 0.37).clone() : _g.setRGB(0.13, 0.25, 0.09).clone(), hi = stone ? col('#a5a396').multiplyScalar(0.85 + hash(seed, 5) * 0.3) : _g.setRGB(0.24, 0.43, 0.14).multiplyScalar(0.85 + hash(seed, 5) * 0.35).clone();
    const q = (p: number[], s: number, y: number) => [p[0] + nx * s, p[1] + y, p[2] + nz * s]; N.quad(q(a, w, -0.3), q(b, w, -0.3), q(b, w * t, h1), q(a, w * t, h0), lo, [0, 0, 0, 0], hi); N.quad(q(b, -w, -0.3), q(a, -w, -0.3), q(a, -w * t, h0), q(b, -w * t, h1), lo, [0, 0, 0, 0], hi); N.quad(q(a, w * t, h0), q(b, w * t, h1), q(b, -w * t, h1), q(a, -w * t, h0), hi, [0, 0, 0, 0]);
    this.solid.push([(a[0] + b[0]) / 2 + ox, (a[2] + b[2]) / 2 + oz, Math.max(0.6, L / 2 - 0.2), a[0] + ox, a[2] + oz, b[0] + ox, b[2] + oz, stone ? 1 : 2]);
  }
  private solid: number[][] = []; private treeAt: number[][] = [];

  private nature(i0: number, j0: number, N: Build, ox: number, oz: number, props: Prop[]) {
    const w = this.w, r = rng(i0 * 7919 + j0 * 104729), cx = ox + CH / 2, cz = oz + CH / 2; const town = w.town(cx, cz); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0);
    const tree = (x: number, z: number, s: number) => { const y = w.land(x, z); if (y < 1.6 || w.onRoad(x, z, 3.2) || w.push(x, z, 2.2)) return; const k = y > 45 ? 2 : r() * 4 | 0; const g = this.trees[k]; M.compose(new THREE.Vector3(x - ox, y - 0.15, z - oz), Q.setFromAxisAngle(U, r() * 6.28), new THREE.Vector3(s, s * (0.9 + r() * 0.3), s)); const o = N.count, C = g.attributes.color, uv = g.attributes.uv; const sh = 0.85 + r() * 0.3; let i = 0; N.add(g, M, () => { _c.setRGB(C.getX(i) * sh, C.getY(i) * sh, C.getZ(i) * sh); i++; return _c; }); for (let k = 0; k < uv.count; k++) N.u[(o + k) * 2] = uv.getX(k); this.treeAt.push([x, z, 0.45]); };
    if (town.d < 0) { for (let k = 0; k < (town.t.name === 'Knock Airport' ? 0 : 16); k++) { const x = ox + r() * CH, z = oz + r() * CH; tree(x, z, 0.8 + r() * 0.5); } }
    // field edges
    const cs = [[ox, oz], [ox + CH, oz], [ox, oz + CH], [ox + CH, oz + CH]].map(([x, z]) => [x * FC + z * FS, -x * FS + z * FC]); const v0 = Math.floor(Math.min(...cs.map((c) => c[1])) / FV), v1 = Math.ceil(Math.max(...cs.map((c) => c[1])) / FV), u0 = Math.min(...cs.map((c) => c[0])), u1 = Math.max(...cs.map((c) => c[0]));
    const at = (u: number, v: number) => [u * FC - v * FS, u * FS + v * FC]; const ok = (x: number, z: number) => { if (Math.floor(x / CH) !== i0 || Math.floor(z / CH) !== j0) return false; const y = w.land(x, z); return y > 2.6 && y < 105 && w.town(x, z).d > 10 && !w.onRoad(x, z, 8) && !w.push(x, z, 3) && Math.abs(w.land(x + 4, z) - y) < 2.4 && Math.abs(w.land(x, z + 4) - y) < 2.4; };
    const line = (ua: number, va: number, ub: number, vb: number, id: number) => { const stone = hash(id, 3) < 0.5, L = Math.hypot(ub - ua, vb - va), n = Math.round(L / 6), gate = 2 + (hash(id, 4) * (n - 4) | 0); for (let k = 0; k < n; k++) { if (Math.abs(k - gate) < 1) continue; const p = at(lerp(ua, ub, k / n), lerp(va, vb, k / n)), q = at(lerp(ua, ub, (k + 1) / n), lerp(va, vb, (k + 1) / n)); const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2; if (!ok(x, z)) continue; this.fence(N, [p[0] - ox, w.land(p[0], p[1]), p[1] - oz], [q[0] - ox, w.land(q[0], q[1]), q[1] - oz], stone, id * 7 + k, ox, oz); if (hash(id * 3 + k, 9) < (stone ? 0.05 : 0.16)) tree(x, z, 0.9 + hash(k, id) * 0.7); } };
    for (let j = v0 - 1; j <= v1; j++) { const sh = ((j % 2) + 2) % 2 * 0.5; for (let i = Math.floor(u0 / FU) - 1; i <= Math.ceil(u1 / FU) + 1; i++) { const a = (i - sh) * FU; line(a, j * FV, a + FU, j * FV, i * 1009 + j * 31); line(a, j * FV, a, (j + 1) * FV, i * 1013 + j * 37 + 5);
        // animals, bales and clumps live in the middle of a field
        const c = at(a + FU / 2, (j + 0.5) * FV), k = hash(i + 40, j + 90); if (Math.floor(c[0] / CH) !== i0 || Math.floor(c[1] / CH) !== j0) continue; const y = w.land(c[0], c[1]); if (y < 2.6 || w.town(c[0], c[1]).d < 40 || w.onRoad(c[0], c[1], 12)) continue;
        if (y < 100) { const kind = k < 0.34 ? 'sheep' : k < 0.5 ? 'cow' : k < 0.62 ? 'bale' : ''; if (kind) for (let q = 0; q < (kind === 'sheep' ? 7 : 5); q++) { const X = c[0] + (r() - 0.5) * 50, Z = c[1] + (r() - 0.5) * 40; if (!w.onRoad(X, Z, 6) && !w.push(X, Z, 1.5) && w.land(X, Z) > 1.5) props.push({ t: kind, x: X, y: w.land(X, Z), z: Z, r: r() * 6.28, s: 0.9 + r() * 0.2, id: (i * 1009 + j * 31) * 10 + q }); } else if (k > 0.86) for (let q = 0; q < 9; q++) tree(c[0] + (r() - 0.5) * 44, c[1] + (r() - 0.5) * 36, 1 + r() * 0.6); }
        else for (let q = 0; q < 5; q++) { const X = c[0] + (r() - 0.5) * 80, Z = c[1] + (r() - 0.5) * 70, s = 0.6 + r() * 1.8; const g = new THREE.DodecahedronGeometry(s, 0); N.add(g, M.compose(new THREE.Vector3(X - ox, w.land(X, Z) + s * 0.1, Z - oz), Q.setFromAxisAngle(U, r() * 6), new THREE.Vector3(1.3, 0.7, 1)), col('#8d8b82')); }
      } }
  }

  private make(i: number, j: number): Chunk {
    const w = this.w, ox = i * CH, oz = j * CH, key = i + ',' + j, g = new THREE.Group(); g.position.set(ox, 0, oz); const props: Prop[] = []; this.solid = []; this.treeAt = [];
    const n = CH / w.c, P: number[] = [], C: number[] = [], F: number[] = [], Nn: number[] = [], ix: number[] = [], c = new THREE.Color(), i0 = Math.round((ox - w.x0) / w.c), j0 = Math.round((oz - w.z0) / w.c);
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) { const I = i0 + a, J = j0 + b, y = w.cell(I, J), x = ox + a * w.c, z = oz + b * w.c; P.push(a * w.c, y, b * w.c); const gx = (w.cell(I - 1, J) - w.cell(I + 1, J)) / (2 * w.c), gz = (w.cell(I, J - 1) - w.cell(I, J + 1)) / (2 * w.c), L = Math.hypot(gx, 1, gz); Nn.push(gx / L, 1 / L, gz / L); F.push(this.tint(x, z, y, Math.hypot(gx, gz), c)); const l = w.bricks.at(x, z); if (l && y > 1) { let d = 99; for (const q of l) if (q.kind === 1 || q.kind === 2) d = Math.min(d, Math.hypot(q.cx - x, q.cz - z) - q.r); if (d < 9) c.lerp(_c.setRGB(0.27, 0.265, 0.24), 1 - smooth(2, 9, d)); } C.push(c.r, c.g, c.b); if (a < n && b < n) { const o = b * (n + 1) + a; ix.push(o, o + n + 1, o + 1, o + 1, o + n + 1, o + n + 2); } }
    const T = new THREE.BufferGeometry(); T.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); T.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); T.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); T.setAttribute('fld', new THREE.Float32BufferAttribute(F, 1)); T.setIndex(ix); T.computeBoundingSphere(); const add = (geo: THREE.BufferGeometry, m: THREE.Material, cast: boolean) => { const q = new THREE.Mesh(geo, m); q.castShadow = cast; q.receiveShadow = true; q.matrixAutoUpdate = false; g.add(q); }; add(T, this.mats.ground, false);
    const R = new Build(), W = new Build(), S = new Build(), N = new Build(); for (const b of this.bIn.get(key) || []) if (!this.taken.has(b.i)) this.building(b, W, S, ox, oz, props); this.roadsOf(this.edgesIn.get(key) || [], R, W, ox, oz, i, j, N, props); this.nature(i, j, N, ox, oz, props);
    if (R.count) add(R.geo(), this.mats.road, false); if (W.count) add(W.geo(), this.mats.walls, true); if (S.count) add(S.geo(), this.mats.sign, false); if (N.count) add(N.geo(), this.mats.nature, true);
    if (!this.seen.has(key)) { this.seen.add(key); for (const s of this.solid) { const L = Math.hypot(s[5] - s[3], s[6] - s[4]), k = Math.max(1, Math.round(L / 1.4)); for (let q = 0; q < k; q++) { const x = lerp(s[3], s[5], (q + 0.5) / k), z = lerp(s[4], s[6], (q + 0.5) / k); w.posts.add(x - 3, z - 3, x + 3, z + 3, { x, z, r: 0.72, soft: s[7] }); } } for (const t of this.treeAt) w.posts.add(t[0] - 3, t[1] - 3, t[0] + 3, t[1] + 3, { x: t[0], z: t[1], r: t[2], tree: true }); }
    g.updateMatrixWorld(true); this.root.add(g); return { i, j, g, props };
  }
  /** Keeps the ground built round the player. `all` builds everything at once, for the start and for jumps. */
  update(x: number, z: number, all = false, ahead = { x: 0, z: 0 }) {
    const R = this.radius, ci = Math.floor((x + ahead.x) / CH), cj = Math.floor((z + ahead.z) / CH);
    for (const [k, c] of this.chunks) if (Math.max(Math.abs(c.i - ci), Math.abs(c.j - cj)) > R + 1) { this.root.remove(c.g); for (const m of c.g.children) (m as THREE.Mesh).geometry.dispose(); this.chunks.delete(k); this.onChunk(c, false); }
    let best: [number, number] = null, bd = 1e9; const px = x / CH - 0.5, pz = z / CH - 0.5;
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) { if (this.chunks.has(i + ',' + j)) continue; if (all) { const c = this.make(i, j); this.chunks.set(i + ',' + j, c); this.onChunk(c, true); } else { const d = Math.hypot(i - px, j - pz); if (d < bd) { bd = d; best = [i, j]; } } }
    if (best) { const c = this.make(...best); this.chunks.set(best.join(','), c); this.onChunk(c, true); }
    // the far land shows only where the near land isn't built yet
    let r = 0; outer: for (r = 0; r <= R + 1; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r && !this.chunks.has(ci + i + ',' + (cj + j))) break outer; r--; if (r < 0) this.hole.value.set(0, 0, 0, 0); else this.hole.value.set((ci - r) * CH, (cj - r) * CH, (ci + r + 1) * CH, (cj + r + 1) * CH);
    this.water.position.x = Math.round(x / 200) * 200; this.water.position.z = Math.round(z / 200) * 200; return !best;
  }
  /** Name boards where each main road enters a town, in Irish and English as on real Irish roads. */
  private signs(scene: THREE.Scene) {
    const ga: Record<string, string> = { 'Knock Airport': 'Aerfort Chnoc Mhuire', Charlestown: 'Baile Chathail', Curry: 'An Choraidh', Tubbercurry: 'Tobar an Choire', Ballinacarrow: 'Baile na Cora', Collooney: 'Cúil Mhuine', Ballysadare: 'Baile Easa Dara', Sligo: 'Sligeach', Strandhill: 'An Leathros', 'Rosses Point': 'An Ros' };
    const post = new THREE.CylinderGeometry(0.05, 0.05, 2.2), pm = new THREE.MeshLambertMaterial({ color: '#8b9095' }), G = new THREE.PlaneGeometry(2.6, 1.3); const mats: Record<string, THREE.Material> = {};
    for (const e of this.w.edges) { if (e.town >= 0 || e.cls > 2) continue; for (const [node, s] of [[e.a, 6], [e.b, e.len - 6]]) { const [x, z] = this.w.nodes[node], q = this.w.towns.find((t) => Math.abs(Math.hypot(x - t.x, z - t.z) - t.r) < 25); if (!q) continue; const p = this.w.point(e, clamp(s, 0, e.len)); let dx = q.x - p.x, dz = q.z - p.z; const f = Math.sign(dx * p.dx + dz * p.dz) || 1; dx = p.dx * f; dz = p.dz * f; const X = p.x + dz * (e.w / 2 + 1.7), Z = p.z - dx * (e.w / 2 + 1.7), g = new THREE.Group(); g.position.set(X, this.w.land(X, Z), Z); g.rotation.y = Math.atan2(-dx, -dz); const m = (mats[q.name] ||= new THREE.MeshLambertMaterial({ map: board([{ t: ga[q.name] || '', s: 40, c: '#ffffff', f: 'italic' }, { t: q.name.toUpperCase(), s: 52, c: '#ffffff' }], 512, 256, q.name === 'Knock Airport' ? '#1d4fa0' : '#0b6b3a'), side: THREE.DoubleSide })); const b = new THREE.Mesh(G, m); b.position.y = 2; g.add(b); for (const o of [-0.9, 0.9]) { const c = new THREE.Mesh(post, pm); c.position.set(o, 1, -0.06); g.add(c); } scene.add(g); } }
  }
}
const _c = new THREE.Color(), _g = new THREE.Color();
