import * as THREE from 'three';
import { World, Building, Edge } from './data';
import { Build, col } from './build';
import { clamp, hash, lerp, rng, smooth } from './util';
import { signTexture, grain, SHOPS, board } from './paint';
import { L, ON, leafMaterial, shared, surface, tex } from './surface';

export const CH = 200;
const FA = 0.32, FC = Math.cos(FA), FS = Math.sin(FA), FU = 92, FV = 74;
const HS = 'float hs(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*91.7);}';
/** Every field has its own green. */
const FIELD = `float u=vW.x*${FC.toFixed(5)}+vW.z*${FS.toFixed(5)},v=-vW.x*${FS.toFixed(5)}+vW.z*${FC.toFixed(5)};
float r=floor(v/${FV}.);float cu=u/${FU}.+mod(r,2.)*.5;float k=hs(vec2(floor(cu)+300.,r+300.));float e=min(min(fract(cu),1.-fract(cu))*${FU}.,min(fract(v/${FV}.),1.-fract(v/${FV}.))*${FV}.);
vec3 tint=k<.2?vec3(1.22,1.06,.8):k<.4?vec3(.82,.94,.82):k<.55?vec3(1.05,1.1,.9):k<.65?vec3(1.55,1.12,.85):k<.8?vec3(.9,1.02,.95):vec3(1.);`;
type Chunk = { i: number; j: number; g: THREE.Group; props: Prop[] };
export type Prop = { t: string; x: number; y: number; z: number; r: number; s: number; id: number };
export { shared };

const WALLS = ['#d9d4c7', '#e2ddd0', '#cfc6b2', '#c9b994', '#d6c7a2', '#c2c9c7', '#cdc8bf', '#d2beb0', '#b9b6ab', '#dcdad4'].map(col);
const BRIGHT = ['#8c3b33', '#c39a43', '#4d7290', '#6d8a62', '#b58480', '#6b5f7d', '#b06d3b', '#4c7a77', '#dcd0ae', '#74302d', '#8aa8b7', '#ddd7c8', '#aa9a57', '#5f7048'].map(col);
/** Colours for shop fronts and doors. */
const TRIM = ['#1f3b2c', '#5a1c1c', '#1c2c47', '#23262a', '#6b4a21', '#3d2a4a', '#17494a', '#7a2a1d', '#2f4f6e', '#d6ceb8'].map(col);
/** In the picture stack, half grey leaves a photograph as it is. */
const AS = col('#ffffff').multiplyScalar(0.5), as = (k: number, r = 1, g = 1, b = 1) => new THREE.Color(0.5 * k * r, 0.5 * k * g, 0.5 * k * b);
const SHEDS = ['#8f9a9e', '#6f8079', '#9a958a', '#5f7183', '#7c4a40', '#4d5f52'].map(col), WHITE = col('#ffffff'), LINE = col('#c9c7bd'), YEL = col('#c79320'), ZEBRA = col('#dddbd2'), PAVE = as(0.6, 1.03, 1, 0.96), KERB = as(0.82, 1.02, 1, 0.97), KERB2 = as(0.6, 1.02, 1, 0.97), LID = col('#2b2a28'), TOP = 0.26, GUTTER = col('#2a2c2e'), FASCIA = col('#d6d4cd');

export class Scenery {
  root = new THREE.Group(); chunks = new Map<string, Chunk>(); queue: [number, number][] = []; mats: Record<string, THREE.Material>; far: THREE.Mesh; hole = { value: new THREE.Vector4(0, 0, 0, 0) }; /** an open drain: from x, to x, z, half its width */ trench = { value: new THREE.Vector4(0, 0, 0, 0) };
  water: THREE.Mesh; onChunk: (c: Chunk, on: boolean) => void = () => {}; radius = 3; seen = new Set<string>(); edgesIn = new Map<string, Edge[]>(); bIn = new Map<string, Building[]>();
  trees: { wood: Build; leaf: Build }[]; taken = new Set<number>();
  constructor(public w: World, scene: THREE.Scene) {
    scene.add(this.root); const gr = grain(256), so = grain(256, true); const ground = this.groundMat(gr, so, false), farm = this.groundMat(gr, so, true);
    this.mats = { walls: surface('wall'), road: surface('road'), ground, farm, sign: new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.04 }), nature: surface('nature'), leaves: leafMaterial() };
    (this.mats.sign as THREE.MeshStandardMaterial).emissiveMap = (this.mats.sign as THREE.MeshStandardMaterial).map;
    this.trees = this.makeTrees(); this.index(); this.far = this.makeFar(); this.root.add(this.far); this.water = this.makeWater(); this.root.add(this.water); this.signs(scene);
  }
  private index() {
    for (const e of this.w.edges) { const s = new Set<string>(); for (let i = 0; i < e.pts.length; i += 2) s.add(Math.floor(e.pts[i] / CH) + ',' + Math.floor(e.pts[i + 1] / CH)); for (const k of s) { const l = this.edgesIn.get(k); if (l) l.push(e); else this.edgesIn.set(k, [e]); } }
    for (const b of this.w.buildings) { const k = Math.floor(b.cx / CH) + ',' + Math.floor(b.cz / CH); const l = this.bIn.get(k); if (l) l.push(b); else this.bIn.set(k, [b]); this.w.tops.set(b.i, this.w.land(b.cx, b.cz) + this.shape(b).H + 1.5); }
  }
  private groundMat(gr: THREE.Texture, so: THREE.Texture, far: boolean) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { cols: { value: tex.colour }, slps: { value: tex.slope }, gr: { value: gr }, so: { value: so }, hole: this.hole, trench: this.trench, wet: shared.wet });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float fld;varying float vF;varying vec3 vW;' + (far ? '' : 'attribute float yd;varying float vY;')).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (far ? '' : 'vY=yd;') + 'vF=fld;vW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform mediump sampler2DArray cols,slps;uniform sampler2D gr,so;uniform vec4 hole,trench;vec3 G_n;uniform float wet;varying float vF;varying vec3 vW;${far ? '' : 'varying float vY;'}
${HS}`).replace('#include <color_fragment>', `#include <color_fragment>
${far ? 'if(vW.x>hole.x&&vW.x<hole.z&&vW.z>hole.y&&vW.z<hole.w)discard;' : 'if(vW.x>trench.x&&vW.x<trench.y&&abs(vW.z-trench.z)<trench.w)discard;'}
${FIELD}
${far ? 'tint*=1.-.38*(1.-smoothstep(2.,5.,e));' : ''}
if(k<.12)tint*=.93+.1*sin(u*2.4);
diffuseColor.rgb*=mix(vec3(1.),tint,vF);
float g1=texture2D(so,vW.xz*.013).r+texture2D(so,vW.xz*.0021).r;diffuseColor.rgb*=.62+g1*.38;
${far ? 'diffuseColor.rgb*=.94;' : `{float dd=distance(vW,cameraPosition);vec3 b0=vColor.rgb;float sandy=smoothstep(.26,.42,b0.r),moor=smoothstep(.95,1.2,b0.r/b0.g)*(1.-sandy),stony=smoothstep(.72,.9,b0.b/b0.g)*(1.-sandy);
vec2 q=vW.xz;float yard=smoothstep(.42,.5,vY+(texture2D(gr,q*.05).r-.5)*.16);vec3 near=texture(cols,vec3(q/2.4,${L.grass}.)).rgb/vec3(.045,.10,.03),wide=texture(cols,vec3(q.yx/11.,${L.grass}.)).rgb/vec3(.045,.10,.03);vec3 gd=mix(mix(near,wide,.45),wide,smoothstep(14.,60.,dd));
vec3 rg=texture(cols,vec3(q/3.6,${L.rough}.)).rgb/.12,sd=texture(cols,vec3(q/3.,${L.sand}.)).rgb/.42,rk=texture(cols,vec3(q/5.,${L.rock}.)).rgb/.16;
float worn=smoothstep(.56,.72,texture2D(so,q*.031).r*.6+texture2D(gr,q*.07).r*.4);
vec3 d=mix(gd,rg,max(moor,worn*.55));d=mix(d,rk,stony);d=mix(d,sd,sandy);diffuseColor.rgb*=mix(mix(vec3(1.),d,.85),vec3(.94),smoothstep(110.,330.,dd));if(yard>.001){vec3 fl=mix(texture(cols,vec3(q/3.4,${L.lane}.)).rgb,textureLod(cols,vec3(q/3.4,${L.lane}.),7.).rgb,.35)*1.05;fl*=.8+.4*texture2D(so,q*.021).r;diffuseColor.rgb=mix(diffuseColor.rgb,fl,yard);}
float ly=yard>.5?${L.lane}.:sandy>.5?${L.sand}.:stony>.5?${L.rock}.:moor>.5?${L.rough}.:${L.grass}.;vec2 k=(texture(slps,vec3(q/2.6,ly)).xy*2.-1.)*(1.-smoothstep(20.,70.,dd));G_n=vec3(k.x,0.,k.y)*.8;}`}diffuseColor.rgb*=1.-.2*wet;`);
      if (!far) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(G_n,0.)).xyz);');
    }; m.customProgramCacheKey = () => (far ? 'far' : 'near'); return m;
  }
  /** Colour of the ground at a place, and how much it shows the pattern of fields. */
  private tint(x: number, z: number, y: number, slope: number, out: THREE.Color) {
    const w = this.w, t = w.town(x, z); let f = 1; const n = hash(Math.floor(x / 30), Math.floor(z / 30));
    out.setRGB(0.072, 0.128, 0.034); if (t.d < 0) { out.setRGB(0.068, 0.122, 0.035); f = 0; }
    const bog = smooth(55, 130, y); if (bog) { out.lerp(_c.setRGB(0.13, 0.108, 0.05), bog * (0.75 + n * 0.25)); f *= 1 - bog; }
    const rock = smooth(0.5, 0.95, slope); if (rock) { out.lerp(_c.setRGB(0.2, 0.2, 0.18), rock); f *= 1 - rock; }
    if (y < 2.4) { const sandy = x < 3300 && z < -8800, s = sandy ? 1 - smooth(1.5, 2.4, y) : 1 - smooth(0.4, 1.25, y); out.lerp(sandy ? _c.setRGB(0.46, 0.38, 0.26) : _c.setRGB(0.17, 0.15, 0.08), s); f *= 1 - s; }
    if (y < 0.2) out.multiplyScalar(0.6); return f;
  }
  /** How tall the grass stands at a place, and its colour. None on sand, rock, yards or lawns that are mown short. */
  lawn(x: number, z: number, c: THREE.Color) { const w = this.w, y = w.land(x, z); const f = this.tint(x, z, y, Math.hypot(w.land(x + 3, z) - w.land(x - 3, z), w.land(x, z + 3) - w.land(x, z - 3)) / 6, c); let k = c.r > 0.26 || c.b > c.g * 0.72 ? 0 : f > 0.5 ? 1 : c.r > c.g ? 1.25 : 0; const l = w.bricks.at(x, z); if (k && l) for (const q of l) if ((q.kind === 1 || q.kind === 2) && Math.hypot(q.cx - x, q.cz - z) - q.r < 7) k = 0; return f > 0.5 ? k : -k; }
  static field = FIELD.replace('hs(', 'hG(');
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
  /** Four kinds of tree: trunk and boughs, with leaves on cut-out cards set all round the crown. */
  private makeTrees() {
    const T: { wood: Build; leaf: Build }[] = [], I = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < 4; k++) {
      const wood = new Build().of(L.bark), leaf = new Build(), r = rng(k + 5), fir = k === 2, tall = [6.4, 7.6, 8.5, 5.2][k], wide = [2.5, 2.3, 1.9, 2.4][k], lo = fir ? 0.9 : tall * 0.34;
      const rod = (a: number[], b: number[], ra: number, rb: number, n: number) => { const A = new THREE.Vector3(...a as [number, number, number]), D = new THREE.Vector3(...b as [number, number, number]).sub(A), g = new THREE.CylinderGeometry(rb, ra, D.length(), n, 1, true).translate(0, D.length() / 2, 0), m = I.clone().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, D.clone().normalize())).setPosition(A), o = wood.count; wood.add(g, m, as(1)); const U = g.attributes.uv; for (let i = 0; i < U.count; i++) { wood.u[(o + i) * 2] = U.getX(i) * 1.1; wood.u[(o + i) * 2 + 1] = U.getY(i) * D.length(); } };
      rod([0, 0, 0], [0.1, tall * (fir ? 0.94 : 0.62), 0.05], 0.2 + tall * 0.012, fir ? 0.03 : 0.1, 7); if (!fir) for (let i = 0; i < 5; i++) { const a = i * 1.257 + r(), h = tall * (0.3 + r() * 0.18); rod([0.04, h, 0.02], [Math.cos(a) * wide * 0.62, h + tall * (0.2 + r() * 0.16), Math.sin(a) * wide * 0.62], 0.085, 0.03, 4); }
      const mid = (lo + tall) / 2, half = (tall - lo) / 2, n = fir ? 44 : 40; for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, a = i * 2.39996 + r() * 0.6; let x: number, y: number, z: number, s: number; if (fir) { y = lerp(lo, tall, Math.pow(t, 0.85)); const q = wide * (1 - t * 0.94) * 0.62; x = Math.cos(a) * q; z = Math.sin(a) * q; s = 1.5 * (1.12 - t * 0.75); } else { const v = 1 - 2 * t, q = Math.sqrt(1 - v * v), k2 = 0.72 + r() * 0.24; x = Math.cos(a) * q * wide * k2; z = Math.sin(a) * q * wide * k2; y = mid + v * half * k2; s = 1.75 + r() * 0.55; }
        const nx = x / wide, ny = (y - mid) / half * 0.8 + 0.35, nz = z / wide, l = Math.hypot(nx, ny, nz) || 1, yaw = a + (r() - 0.5) * 1.6, tip = fir ? 0.75 + r() * 0.3 : (r() - 0.35) * 1.5; const rt = [Math.sin(yaw), 0, -Math.cos(yaw)], uq = [-Math.cos(yaw) * Math.sin(tip), Math.cos(tip), -Math.sin(yaw) * Math.sin(tip)]; const deep = fir ? 0.6 + t * 0.35 : 0.55 + clamp(ny * 0.5 + 0.35, 0, 1) * 0.55, c = fir ? as(deep, 0.62, 0.86, 0.85) : as(deep, [1, 0.85, 1, 1.18][k], [1, 0.95, 1, 1][k], 0.9); const o = leaf.count, side = fir || r() < 0.5 ? 0.5 : 0, flip = r() < 0.5; leaf.of(0, 0, 0, clamp((y - lo * 0.7) / tall, 0, 1));
        for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = (u - 0.5) * s, q = (v - 0.5) * s; leaf.v(x + rt[0] * p + uq[0] * q, y + uq[1] * q, z + rt[2] * p + uq[2] * q, nx / l, ny / l, nz / l, c, side + (flip ? 1 - u : u) * 0.5, v); } leaf.tri(o, o + 1, o + 2); leaf.tri(o, o + 2, o + 3); }
      T.push({ wood, leaf });
    }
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
    const w = this.w, q = this.shape(b), p = b.p, n = p.length, r = rng(b.i * 7 + 3); let y0 = 1e9, y1 = -1e9; for (let i = 0; i < n; i += 2) { const h = w.land(p[i], p[i + 1]); y0 = Math.min(y0, h); y1 = Math.max(y1, h); } y0 -= 0.4; let fy = -1e9; for (let i = 0; i < n; i += 2) { const ax = p[i], az = p[i + 1], bx = p[(i + 2) % n], bz = p[(i + 3) % n], l = Math.hypot(bx - ax, bz - az); if (l > 2.4 && this.front(b, (ax + bx) / 2, (az + bz) / 2, (bz - az) / l, -(bx - ax) / l)) fy = Math.max(fy, w.land((ax + bx) / 2, (az + bz) / 2) + 0.18); } const base = b.kind > 1 || fy < -1e8 ? y1 + 0.12 : Math.min(y1 + 0.12, fy + 0.1), H = q.H, sd = hash(b.i, 5), m = hash(b.i, 33), trim = TRIM[(b.i * 7) % TRIM.length];
    // what it is built of
    const shop = b.kind === 1, tin = b.kind === 2 && b.floors < 2; const ly = b.kind === 3 ? L.stone : b.kind === 4 ? (m < 0.5 ? L.wall : L.dash) : tin ? L.steel : shop ? (m < 0.76 ? L.render : m < 0.88 ? L.brick : L.stone) : m < 0.5 ? L.render : m < 0.82 ? L.dash : m < 0.91 ? L.brick : L.stone; const own = ly === L.render || ly === L.dash || ly === L.steel;
    const wall = own ? (shop && hash(b.i, 21) > 0.4 ? BRIGHT[(b.i * 5 + ((r() * 3) | 0)) % BRIGHT.length].clone() : tin ? SHEDS[(r() * SHEDS.length) | 0].clone() : WALLS[(r() * WALLS.length) | 0].clone()).multiplyScalar(0.84 + r() * 0.12) : as(0.9 + r() * 0.2, ly === L.stone ? 1.03 : 1, 1, 0.97); const foot = own ? wall.clone().multiplyScalar(0.5) : wall.clone().multiplyScalar(0.8), dye = shop ? trim : own ? wall : WALLS[b.i % WALLS.length]; let name = -1;
    for (let i = 0; i < n; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[(i + 2) % n], bz = p[(i + 3) % n], Ln = Math.hypot(bx - ax, bz - az); if (Ln < 0.2) continue; const nx = (bz - az) / Ln, nz = -(bx - ax) / Ln, f = this.front(b, (ax + bx) / 2, (az + bz) / 2, nx, nz); const A = [bx - ox, 0, bz - oz], C = [ax - ox, 0, az - oz], at = (P: number[], y: number) => [P[0], y, P[2]]; const bays = Math.max(1, Math.round(Ln / (tin ? 5 : b.kind === 3 ? 3.4 : 3.1))), bay = Ln / bays;
      const strip = (on: number, a: number, h: number, c: THREE.Color, layer: number = ly, wd = bay) => { B.of(layer, on, wd, sd); B.quad(at(A, a), at(C, a), at(C, h), at(A, h), c, [0, 0, Ln, h - a]); }; const wide = Ln > 2.1;
      if (base - y0 > 0.02) strip(ON.none, y0, base, foot, ly === L.steel ? L.slab : ly);
      if (tin) strip(wide ? ON.shed : ON.ribs, base, base + H, wall);
      else if (b.kind === 2) for (let k = 0; k < b.floors; k++) strip(wide ? ON.office : ON.none, base + k * 3, base + (k + 1) * 3, wall);
      else if (b.kind === 3) strip(wide ? ON.church : ON.none, base, base + H, wall);
      else if (b.kind === 4) strip(ON.none, base, base + H, wall);
      else { const front = shop && f && wide; strip(front ? ON.shop : wide ? (f ? ON.house : Ln > 4 ? ON.window : ON.none) : ON.none, base, base + 3, front ? trim : wall, front ? L.render : ly); for (let k = 1; k < q.fl; k++) strip(wide ? ON.window : ON.none, base + 3 + (k - 1) * 2.9, base + 3 + k * 2.9, wall); const done = 3 + (q.fl - 1) * 2.9; if (H > done + 0.05) strip(ON.none, base + done, base + H, wall);
        if (!front && f && wide) { const o = 0.03; B.of(ly === L.stone || ly === L.brick ? L.slab : ly); B.quad([A[0] + nx * o, base - 0.02, A[2] + nz * o], [C[0] + nx * o, base - 0.02, C[2] + nz * o], [C[0] + nx * o, base + 0.32, C[2] + nz * o], [A[0] + nx * o, base + 0.32, A[2] + nz * o], own ? trim.clone().lerp(foot, 0.55) : as(0.8), [0, 0, 0.01, 0.34]); }
        if (f && Ln > 5) { const t = 0.12 / Ln, X = lerp(ax, bx, t) + nx * 0.07 - ox, Z = lerp(az, bz, t) + nz * 0.07 - oz; B.of(L.render).block(X, base, Z, 0.08, H - 0.1, 0.08, r() < 0.5 ? GUTTER : FASCIA, -Math.atan2(bz - az, bx - ax)); }
        if (front && Ln > 3.4) { name = name < 0 ? (b.i * 13) % SHOPS.length : name; const tx = (bx - ax) / Ln, tz = (bz - az) / Ln, turn = -Math.atan2(tz, tx), y = base + 2.4, mid = [(ax + bx) / 2 - ox, 0, (az + bz) / 2 - oz]; B.of(L.render); B.block(mid[0] + nx * 0.07, y, mid[2] + nz * 0.07, Ln - 0.05, 0.6, 0.16, trim, turn); B.block(mid[0] + nx * 0.14, y + 0.58, mid[2] + nz * 0.14, Ln + 0.06, 0.1, 0.34, trim.clone().multiplyScalar(0.85), turn);
          const W = Math.min(Ln * 0.86, 4.6), h = W / 8, mx = mid[0] + nx * 0.165, mz = mid[2] + nz * 0.165, cu = (name % 2) / 2, cv = 1 - ((name >> 1) + 1) / 32, sy = y + 0.3 - h / 2; S.quad([mx + (tx * W) / 2, sy, mz + (tz * W) / 2], [mx - (tx * W) / 2, sy, mz - (tz * W) / 2], [mx - (tx * W) / 2, sy + h, mz - (tz * W) / 2], [mx + (tx * W) / 2, sy + h, mz + (tz * W) / 2], WHITE, [cu, cv, cu + 0.5, cv + 1 / 32]); } }
    }
    const { c, s, u0, u1, v0, v1 } = q, V = (u: number, v: number, y: number) => [u * c - v * s - ox, y, u * s + v * c - oz], top = base + H, turn = -Math.atan2(s, c), roofL = tin ? L.steel : L.slate, roof = tin ? SHEDS[(r() * 6) | 0].clone().multiplyScalar(0.7) : r() < 0.72 ? as(0.9 + r() * 0.35) : as(1.25, 1.35, 1.05, 0.9);
    if (q.fill > 0.74 && b.area < 2600) {
      const o = tin ? 0.1 : 0.3, W = (v1 - v0) / 2, rise = tin ? Math.min(2.5, W * 0.25) : b.kind === 3 ? W * 1.05 : Math.min(W * 0.72, 4.2), vm = (v0 + v1) / 2, k = rise / W, e = top - o * k, Lr = u1 - u0 + 2 * o, sl = Math.hypot(W + o, rise + o * k), e2 = b.kind < 2 ? 0.12 : o; B.of(roofL, tin ? ON.ribs : ON.none);
      B.quad(V(u1 + e2, v0 - o, e), V(u0 - e2, v0 - o, e), V(u0 - e2, vm, top + rise), V(u1 + e2, vm, top + rise), roof, [0, 0, Lr, sl]); B.quad(V(u0 - e2, v1 + o, e), V(u1 + e2, v1 + o, e), V(u1 + e2, vm, top + rise), V(u0 - e2, vm, top + rise), roof, [0, 0, Lr, sl]);
      // the underside of the eaves, a board and a gutter along them, and tiles on the ridge
      if (b.kind !== 4) { B.of(L.render); const um = (u0 + u1) / 2; for (const [v, d] of [[v0 - o, 1], [v1 + o, -1]]) { const m2 = V(um, v + d * 0.02, 0); B.block(m2[0], e - 0.17, m2[2], Lr - 0.2, 0.18, 0.05, FASCIA, turn); const g = V(um, v - d * 0.06, 0); B.block(g[0], e - 0.1, g[2], Lr - 0.16, 0.1, 0.11, GUTTER, turn); const a = V(u0, v + d * o, e - 0.16), b2 = V(u1, v + d * o, e - 0.16), a2 = V(u0, v, e - 0.16), b3 = V(u1, v, e - 0.16); if (d > 0) B.quad(a, b2, b3, a2, FASCIA); else B.quad(b2, a, a2, b3, FASCIA); } if (!tin) { const rm = V(um, vm, 0); B.of(L.slab).block(rm[0], top + rise - 0.07, rm[2], Lr - 0.3, 0.14, 0.24, as(0.35), turn, 0.8); } }
      for (const [u, f] of [[u0, 1], [u1, -1]]) { B.of(ly, tin ? ON.ribs : ON.none); const a = V(u, v0, top), d = V(u, v1, top), m2 = V(u, vm, top + rise), nx = -c * f, nz = -s * f; const i = B.v(a[0], a[1], a[2], nx, 0, nz, wall, 0, 0); B.v(d[0], d[1], d[2], nx, 0, nz, wall, W * 2, 0); B.v(m2[0], m2[1], m2[2], nx, 0, nz, wall, W, rise); if (f > 0) B.tri(i, i + 1, i + 2); else B.tri(i, i + 2, i + 1); }
      if (b.kind < 2) for (const u of shop || r() < 0.6 ? [u0 + 0.5, u1 - 0.5] : [u0 + 0.5]) { const m2 = V(u, vm, 0), br = r() < 0.45, cc = br ? as(0.9) : own ? wall : as(0.95); B.of(br ? L.brick : own ? L.dash : ly).block(m2[0], top + rise - 0.8, m2[2], 0.62, 1.75, 1.15, cc, turn); B.of(L.slab).block(m2[0], top + rise + 0.95, m2[2], 0.76, 0.1, 1.28, as(0.9), turn); for (const z of [-0.3, 0.3]) { const P = V(u, vm + z, 0); B.of(L.render).block(P[0], top + rise + 1.05, P[2], 0.2, 0.42, 0.2, col('#8a4a30'), turn + 0.4, 0.82); } }
      if (b.kind === 3 && b.area > 260) { const m2 = V(u0 + 2.4, vm, 0), t = clamp(b.area / 160, 3.6, 7), h = H + rise + 3 + t; B.of(ly).block(m2[0], y0, m2[2], t, base - y0 + h, t, wall, turn); B.of(L.slab).block(m2[0], base + h - 0.1, m2[2], t + 0.4, 0.35, t + 0.4, as(0.85), turn); B.of(L.slate).block(m2[0], base + h + 0.2, m2[2], t * 0.96, t * 2.3, t * 0.96, roof, turn, 0.02); }
    } else {
      const pts: THREE.Vector2[] = []; for (let i = 0; i < n; i += 2) pts.push(new THREE.Vector2(p[i], p[i + 1])); let cone = b.kind !== 2 && b.area < 420; if (cone && !w.inside(b, b.cx, b.cz)) cone = false; B.of(roofL, tin ? ON.ribs : ON.none);
      if (cone) { const rise = Math.min(3, Math.sqrt(b.area) * 0.2); for (let i = 0; i < pts.length; i++) { const a = pts[i], d = pts[(i + 1) % pts.length], A = [d.x - ox, top, d.y - oz], D = [a.x - ox, top, a.y - oz], M = [b.cx - ox, top + rise, b.cz - oz], l = a.distanceTo(d); B.quad(A, D, M, M, roof, [0, 0, l, Math.hypot(b.cx - a.x, b.cz - a.y)]); } }
      else { B.of(L.gravel); const rc = as(0.7), o = B.count; for (const a of pts) B.v(a.x - ox, top - 0.05, a.y - oz, 0, 1, 0, rc, a.x, a.y); for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) { const [i, j, k] = t; const cr = (pts[j].x - pts[i].x) * (pts[k].y - pts[i].y) - (pts[j].y - pts[i].y) * (pts[k].x - pts[i].x); if (cr > 0) B.tri(o + i, o + k, o + j); else B.tri(o + i, o + j, o + k); }
        B.of(L.slab); for (let i = 0; i < pts.length; i++) { const a = pts[i], d = pts[(i + 1) % pts.length], l = a.distanceTo(d); if (l > 0.6) B.block((a.x + d.x) / 2 - ox, top - 0.25, (a.y + d.y) / 2 - oz, l + 0.1, 0.5, 0.3, as(1), -Math.atan2(d.y - a.y, d.x - a.x)); }
        if (b.kind === 2) for (let i = 0; i < 3 && b.area > 900; i++) { const u = lerp(u0, u1, 0.2 + r() * 0.6), v = lerp(v0, v1, 0.2 + r() * 0.6), m2 = V(u, v, 0); if (w.inside(b, m2[0] + ox, m2[2] + oz)) B.of(L.steel, ON.ribs).block(m2[0], top, m2[2], 3, 1.3, 2.4, SHEDS[0], r()); } }
    }
  }

  private roadsOf(edges: Edge[], R: Build, W: Build, ox: number, oz: number, i0: number, j0: number, N: Build, props: Prop[]) {
    const w = this.w, mine = (x: number, z: number) => Math.floor(x / CH) === i0 && Math.floor(z / CH) === j0; const up = 0.09;
    const disc = (x: number, z: number, y: number, r: number, c: THREE.Color, lift: number, ly: number) => { R.of(ly); const o = R.v(x - ox, y + lift, z - oz, 0, 1, 0, c, x, z); const n = 18; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; R.v(px - ox, Math.max(y, w.land(px, pz)) + lift, pz - oz, 0, 1, 0, c, px, pz); if (i) R.tri(o, o + i + 1, o + i); } };
    for (const e of edges) {
      const p = e.pts, n = p.length / 2, N2: [number, number][] = [];
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); const dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1], L = Math.hypot(dx, dz) || 1; let m = 1; if (i && i < n - 1) { const qx = p[i * 2] - p[a * 2], qz = p[i * 2 + 1] - p[a * 2 + 1], M = Math.hypot(qx, qz) || 1; m = 1 / Math.max(0.6, (qx * dx + qz * dz) / M / L); } N2.push([(-dz / L) * m, (dx / L) * m]); }
      const town = e.town >= 0 && w.towns[e.town].name !== 'Knock Airport', walk = e.walk;
      const Y = (i: number, s: number, h: number) => { const x = p[i * 2] + N2[i][0] * s, z = p[i * 2 + 1] + N2[i][1] * s; const y = e.ys[i] > w.land(p[i * 2], p[i * 2 + 1]) + 0.3 ? e.ys[i] : Math.max(w.land(x, z), lerp(e.ys[i], w.land(x, z), 0.6)); return [x - ox, y + h, z - oz]; };
      const strip = (s0: number, s1: number, lift: number, c: THREE.Color, k: number) => { const a = Y(k, s0, lift), b = Y(k, s1, lift), d = Y(k + 1, s0, lift), f = Y(k + 1, s1, lift); const g = (q: number[]) => R.v(q[0], q[1], q[2], 0, 1, 0, c, q[0] + ox, q[2] + oz); const i = g(a); g(b); g(d); g(f); R.tri(i, i + 1, i + 2); R.tri(i + 1, i + 3, i + 2); };
      const port = !town && e.town >= 0, half = e.w / 2, tl = e.cls === 7 && !town ? L.gravel : e.cls === 9 ? L.slab : e.cls <= 3 || town || port ? L.tar : L.lane, tar = e.cls === 9 ? as(0.42) : e.cls === 7 && !town ? as(1.05, 1.08, 1, 0.88) : as(town ? 0.92 + hash(e.i, 41) * 0.16 : 1);
      const others = (x: number, z: number, pad: number) => { const l = w.roads.at(x, z); if (l) for (const q of l) { if (q.e === e || q.e.cls === 9) continue; const dx = q.bx - q.ax, dz = q.bz - q.az, t = clamp(((x - q.ax) * dx + (z - q.az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), m = q.e.w / 2 + pad; if ((q.ax + dx * t - x) ** 2 + (q.az + dz * t - z) ** 2 < m * m) return true; } return false; };
      const mix3 = (a: number[], b: number[], t: number) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], free = (q: number[]) => !others(q[0] + ox, q[2] + oz, -0.12), flat = (a: number[], b: number[], c: number[], d: number[], cl: THREE.Color) => { const g = (q: number[]) => R.v(q[0], q[1], q[2], 0, 1, 0, cl, q[0] + ox, q[2] + oz), i = g(a); g(b); g(c); g(d); const s = (b[0] - a[0]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[0] - a[0]); if (s < 0) { R.tri(i, i + 1, i + 2); R.tri(i, i + 2, i + 3); } else { R.tri(i, i + 2, i + 1); R.tri(i, i + 3, i + 2); } };
      /** A length of footpath: paving, a kerbstone and its face, ending where another road comes in. */
      const pave = (a: number[], b: number[], c: number[], d: number[]) => { const cut = (p: number[], q: number[]) => { const f0 = free(p), f1 = free(q); if (f0 && f1) return [0, 1]; if (!f0 && !f1) return null; let lo = 0, hi = 1; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (free(mix3(p, q, m)) === f0) lo = m; else hi = m; } return f0 ? [0, lo] : [hi, 1]; }; const I = cut(a, b), O = cut(d, c); if (!I || !O) return; const A = mix3(a, b, I[0]), B = mix3(a, b, I[1]), C = mix3(d, c, O[1]), D = mix3(d, c, O[0]), k = 0.16 / walk, A2 = mix3(A, D, k), B2 = mix3(B, C, k); R.of(L.path); flat(A2, B2, C, D, PAVE); R.of(L.slab); flat(A, B, B2, A2, KERB); const nx = A[0] - D[0], nz = A[2] - D[2], l = Math.hypot(nx, nz) || 1, len = Math.hypot(B[0] - A[0], B[2] - A[2]); if (len < 0.02) return; const g = (q: number[], h: number, u: number, v: number) => R.v(q[0], q[1] - h, q[2], nx / l, 0, nz / l, KERB2, u, v), i = g(A, 0, 0, 0.2); g(B, 0, len, 0.2); g(B, 0.2, len, 0); g(A, 0.2, 0, 0); const e1 = [B[0] - A[0], B[2] - A[2]]; if (e1[0] * nz - e1[1] * nx < 0) { R.tri(i, i + 1, i + 2); R.tri(i, i + 2, i + 3); } else { R.tri(i, i + 2, i + 1); R.tri(i, i + 3, i + 2); } };
      const cap = (i: number) => { const N = 20, x0 = p[i * 2], z0 = p[i * 2 + 1], base = w.land(x0, z0), deck = e.ys[i] > base + 0.3; const at = (a: number, r: number) => { const x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r; return [x - ox, (deck ? e.ys[i] : Math.max(w.land(x, z), lerp(e.ys[i], w.land(x, z), 0.6))) + TOP, z - oz]; }; const j = i ? i - 1 : 1, ux = p[j * 2] - x0, uz = p[j * 2 + 1] - z0; for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2, b = ((k + 1) / N) * Math.PI * 2, m = (a + b) / 2; if (Math.cos(m) * ux + Math.sin(m) * uz > 0.12 * Math.hypot(ux, uz)) continue; pave(at(a, half), at(b, half), at(b, half + walk), at(a, half + walk)); } };
      const start = (end: boolean) => { let s = 0; while (s < Math.min(24, e.len / 2)) { const q = w.point(e, end ? e.len - s : s); if (!others(q.x, q.z, 0.05)) break; s += 0.5; } return s; }, s0 = start(false), s1 = e.len - start(true);
      /** Paint between two distances along the road, from one side of the middle line to the other. */
      const mark = (sa: number, sb: number, oa: number, ob: number, c: THREE.Color) => { const P = w.point(e, sa), Q = w.point(e, sb); if (!mine((P.x + Q.x) / 2, (P.z + Q.z) / 2)) return; const g = (q: any, o: number) => { const x = q.x - q.dz * o, z = q.z + q.dx * o, l = w.land(x, z); return [x - ox, (q.y > w.land(q.x, q.z) + 0.3 ? q.y : Math.max(l, lerp(q.y, l, 0.6))) + up + 0.075, z - oz]; }; R.of(L.tar, ON.paint); flat(g(P, oa), g(Q, oa), g(Q, ob), g(P, ob), c); };
      for (let k = 0; k + 1 < n; k++) {
        const mx = (p[k * 2] + p[k * 2 + 2]) / 2, mz = (p[k * 2 + 1] + p[k * 2 + 3]) / 2; if (!mine(mx, mz)) continue;
        if (walk) { const L_ = Math.hypot(p[k * 2 + 2] - p[k * 2], p[k * 2 + 3] - p[k * 2 + 1]), m = Math.max(1, Math.ceil(L_ / 2.4)); for (const sd of [-1, 1]) { const a = Y(k, sd * half, TOP), b = Y(k + 1, sd * half, TOP), c = Y(k + 1, sd * (half + walk), TOP), d = Y(k, sd * (half + walk), TOP); for (let i = 0; i < m; i++) pave(mix3(a, b, i / m), mix3(a, b, (i + 1) / m), mix3(d, c, (i + 1) / m), mix3(d, c, i / m)); } } else if (e.cls !== 9 || !others(mx, mz, 1)) { R.of(L.gravel); strip(-half - 0.55, half + 0.55, up - 0.02, as(0.5, 1.02, 1, 0.75), k); }
        if (e.cls === 9 && others(mx, mz, 1)) continue; R.of(tl); strip(-half, half, up + 0.05, tar, k); R.of(L.tar, ON.paint);
        const s = e.at[k], near = Math.min(s, e.len - s - 1); 
        if (walk && e.cls <= 5 && e.w > 5.5 && hash(e.i, 71) < (e.cls <= 3 ? 0.75 : 0.4) && s > s0 + 1.5 && e.at[k + 1] < s1 - 1.5) for (const sd of [-1, 1]) for (const o of [0.22, 0.42]) { const x = mx - 0, q = Y(k, sd * (half - o), 0); void x; if (!others(q[0] + ox, q[2] + oz, 1)) strip(sd > 0 ? half - o - 0.09 : -half + o, sd > 0 ? half - o : -half + o + 0.09, up + 0.065, YEL, k); }
        if (e.cls <= 1 && near > 5 && !town) { strip(half - 0.55, half - 0.4, up + 0.09, YEL, k); strip(-half + 0.4, -half + 0.55, up + 0.09, YEL, k); }
        // bridge sides
        const yy = (e.ys[k] + e.ys[k + 1]) / 2; if (yy > w.land(mx, mz) + 0.6) { const st = as(1); W.of(L.stone); for (const s of [-1, 1]) { const o = half + (walk || 0.9); const a = Y(k, s * o, -1.3), b = Y(k + 1, s * o, -1.3), A = Y(k, s * o, 1.05), D = Y(k + 1, s * o, 1.05), a2 = Y(k, s * (o + 0.35), -1.3), b2 = Y(k + 1, s * (o + 0.35), -1.3), A2 = Y(k, s * (o + 0.35), 1.05), D2 = Y(k + 1, s * (o + 0.35), 1.05); const uv = [0, 0, Math.hypot(b[0] - a[0], b[2] - a[2]), 2.35]; if (s > 0) { W.quad(a, b, D, A, st, uv); W.quad(b2, a2, A2, D2, st, uv); W.quad(A, D, D2, A2, st, uv); } else { W.quad(b, a, A, D, st, uv); W.quad(a2, b2, D2, A2, st, uv); W.quad(D, A, A2, D2, st, uv); } } }
      }
      for (const [i, q] of [[0, e.a], [n - 1, e.b]]) if (e.cls !== 9 && mine(p[i * 2], p[i * 2 + 1])) { if (walk) cap(i); disc(p[i * 2], p[i * 2 + 1], e.ys[i], half, tar, up + 0.05, tl); }
      if (e.w > 5.8 && e.cls <= 5 && !port) {
        if (!e.oneway) { const on = town ? 2 : 3, gap = town ? 3 : 5; for (let s = s0 + 3; s + on < s1 - 3; s += on + gap) mark(s, s + on, -0.06, 0.06, LINE); }
        // a line to stop at, on the left of a road that meets a bigger one
        for (const [end, s, node] of [[false, s0, e.a], [true, s1, e.b]] as [boolean, number, number][]) { const reach = end ? e.len - s : s; if (reach < 2 || s1 - s0 < 12) continue; void node; const a = end ? s - 1.1 : s + 0.7, l = end ? -1 : 1; mark(a, a + 0.35, l * 0.15, l * (half - 0.35), LINE); }
        if (walk && e.cls <= 4 && s1 - s0 > 46 && hash(e.i, 72) < 0.6) { const m = (hash(e.i, 73) < 0.5 ? s0 + 9 : s1 - 12); for (let o = -half + 0.35; o < half - 0.5; o += 1) mark(m, m + 2.6, o, o + 0.5, ZEBRA); }
      }
      if (walk && e.cls <= 6) for (let s = s0 + 6 + hash(e.i, 74) * 14; s < s1 - 4; s += 27) { const q = w.point(e, s), o = (hash(e.i, s | 0) - 0.5) * half, x = q.x - q.dz * o, z = q.z + q.dx * o; if (!mine(x, z)) continue; R.of(L.steel); const y = (Math.max(w.land(x, z), q.y)) + up + 0.075, i = R.v(x - ox, y, z - oz, 0, 1, 0, LID, x, z); for (let a = 0; a <= 12; a++) { const A = (a / 12) * Math.PI * 2, X = x + Math.cos(A) * 0.32, Z = z + Math.sin(A) * 0.32; R.v(X - ox, y, Z - oz, 0, 1, 0, LID, X, Z); if (a) R.tri(i, i + a + 1, i + a); } }
      // street lamps in town, walls and hedges in the country
      const r = rng(e.i + 77);
      if (town && e.cls < 8) for (let s = 12, k = 0; s < e.len - 6; s += 34, k++) { const q = w.point(e, s), sd = k % 2 ? 1 : -1, x = q.x - q.dz * sd * (half + 1.2), z = q.z + q.dx * sd * (half + 1.2); if (mine(x, z) && !w.onRoad(x, z, 0.4) && !w.push(x, z, 0.4)) props.push({ t: 'lamp', x, y: w.floor(x, z), z, r: Math.atan2(q.dx, q.dz) + (sd > 0 ? Math.PI / 2 : -Math.PI / 2) , s: 1, id: e.i * 100 + k }); const t = r(); if (t < 0.4) { const kind = t < 0.14 ? 'bin' : t < 0.2 ? 'post' : t < 0.3 ? 'cone' : 'pot'; const s2 = s + 9; if (s2 < e.len - 4) { const c = w.point(e, s2), X = c.x + c.dz * sd * (half + 1.15), Z = c.z - c.dx * sd * (half + 1.15); if (mine(X, Z) && !w.onRoad(X, Z, 0.3) && !w.push(X, Z, 0.4)) props.push({ t: kind, x: X, y: w.floor(X, Z), z: Z, r: t * 30, s: 1, id: e.i * 100 + k + 50 }); } } }
      if (e.town < 0) for (const sd of [-1, 1]) { const o = half + 3.2; for (let k = 0; k + 1 < n; k++) { if (hash(e.i * 31 + sd, k >> 3) < 0.12) continue; const a = Y(k, sd * o, 0), b = Y(k + 1, sd * o, 0), x = (a[0] + b[0]) / 2 + ox, z = (a[2] + b[2]) / 2 + oz; if (!mine(x, z) || w.onRoad(x, z, 1.2) || w.land(x, z) < 1.3) continue; this.fence(N, a, b, hash(e.i * 17 + sd, k >> 4) < 0.55, k * 13 + e.i, ox, oz); } }
    }
  }
  /** One length of dry stone wall or hedge, solid to anybody who meets it. */
  private fence(N: Build, a: number[], b: number[], stone: boolean, seed: number, ox: number, oz: number) {
    const L_ = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L_ < 0.4) return; const nx = -(b[2] - a[2]) / L_, nz = (b[0] - a[0]) / L_; const h0 = stone ? 0.95 + hash(seed, 1) * 0.25 : 1.5 + hash(seed, 1) * 0.9, h1 = stone ? 0.95 + hash(seed + 1, 1) * 0.25 : 1.5 + hash(seed + 1, 1) * 0.9, w = stone ? 0.3 : 0.75, t = stone ? 0.75 : 0.62; const g = 0.85 + hash(seed, 5) * 0.3, lo = stone ? as(0.62 * g) : as(0.6 * g), hi = stone ? as(1.05 * g, 1, 1, 0.96) : as(1.25 * g); N.of(stone ? L.wall : L.hedge); const du = hash(seed, 8) * 9, uv = [du, 0, du + L_, h0 + 0.3];
    const q = (p: number[], s: number, y: number) => [p[0] + nx * s, p[1] + y, p[2] + nz * s]; N.quad(q(a, w, -0.3), q(b, w, -0.3), q(b, w * t, h1), q(a, w * t, h0), lo, uv, hi); N.quad(q(b, -w, -0.3), q(a, -w, -0.3), q(a, -w * t, h0), q(b, -w * t, h1), lo, uv, hi); N.quad(q(a, w * t, h0), q(b, w * t, h1), q(b, -w * t, h1), q(a, -w * t, h0), hi, [du, 0, du + L_, w * 2]);
    if (!stone) for (let k = 0; k < Math.max(1, Math.round(L_ / 1.5)); k++) { const t = (k + 0.5) / Math.max(1, Math.round(L_ / 1.5)), x = lerp(a[0], b[0], t), y = lerp(a[1] + h0, b[1] + h1, t), z = lerp(a[2], b[2], t), c = as(1.1 * g, 0.95, 1, 0.9), s = 1.25 + hash(seed + k, 6) * 0.7; for (const sd of [-1, 1]) { const o = this.leaf.count, d = sd * w * 0.62, yy = y - 0.35 - hash(seed + k, sd + 7) * 0.5, tx = -nz, tz = nx, uo = hash(seed + k, sd) < 0.5 ? 0 : 0.5; this.leaf.of(0, 0, 0, 0.25); for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) this.leaf.v(x + nx * d * (1.25 - v * 0.6) - tx * (u - 0.5) * s, yy + v * s * 0.95 - 0.2, z + nz * d * (1.25 - v * 0.6) - tz * (u - 0.5) * s, nx * sd * 0.6, 0.75, nz * sd * 0.6, c, uo + u * 0.5, v); this.leaf.tri(o, o + 1, o + 2); this.leaf.tri(o, o + 2, o + 3); } }
    this.solid.push([(a[0] + b[0]) / 2 + ox, (a[2] + b[2]) / 2 + oz, Math.max(0.6, L_ / 2 - 0.2), a[0] + ox, a[2] + oz, b[0] + ox, b[2] + oz, stone ? 1 : 2]);
  }
  private solid: number[][] = []; private leaf = new Build(); private treeAt: number[][] = [];

  private nature(i0: number, j0: number, N: Build, ox: number, oz: number, props: Prop[]) {
    const w = this.w, r = rng(i0 * 7919 + j0 * 104729), cx = ox + CH / 2, cz = oz + CH / 2; const town = w.town(cx, cz); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0);
    const tree = (x: number, z: number, s: number) => { const y = w.land(x, z); if (y < 1.6 || w.kept(x, z) || w.onRoad(x, z, 3.2) || w.push(x, z, 2.2)) return; const k = y > 45 ? 2 : r() * 4 | 0; const g = this.trees[k], a = r() * 6.28, ca = Math.cos(a) * s, sa = Math.sin(a) * s, sy = s * (0.9 + r() * 0.3), sh = 0.8 + r() * 0.4, X = x - ox, Y = y - 0.15, Z = z - oz; for (const [T, D] of [[g.wood, N], [g.leaf, this.leaf]] as const) { const o = D.count; for (let i = 0; i < T.count; i++) { const j = i * 3; D.p.push(X + T.p[j] * ca + T.p[j + 2] * sa, Y + T.p[j + 1] * sy, Z - T.p[j] * sa + T.p[j + 2] * ca); D.n.push((T.n[j] * ca + T.n[j + 2] * sa) / s, T.n[j + 1], (-T.n[j] * sa + T.n[j + 2] * ca) / s); D.c.push(T.c[j] * sh, T.c[j + 1] * sh, T.c[j + 2] * sh); D.u.push(T.u[i * 2], T.u[i * 2 + 1]); D.f.push(T.f[i * 4], T.f[i * 4 + 1], T.f[i * 4 + 2], T.f[i * 4 + 3]); } for (const i of T.ix) D.ix.push(o + i); } this.treeAt.push([x, z, 0.45]); };
    if (town.d < 0) { for (let k = 0; k < (town.t.name === 'Knock Airport' ? 0 : 16); k++) { const x = ox + r() * CH, z = oz + r() * CH; tree(x, z, 0.8 + r() * 0.5); } }
    // field edges
    const cs = [[ox, oz], [ox + CH, oz], [ox, oz + CH], [ox + CH, oz + CH]].map(([x, z]) => [x * FC + z * FS, -x * FS + z * FC]); const v0 = Math.floor(Math.min(...cs.map((c) => c[1])) / FV), v1 = Math.ceil(Math.max(...cs.map((c) => c[1])) / FV), u0 = Math.min(...cs.map((c) => c[0])), u1 = Math.max(...cs.map((c) => c[0]));
    const at = (u: number, v: number) => [u * FC - v * FS, u * FS + v * FC]; const ok = (x: number, z: number) => { if (Math.floor(x / CH) !== i0 || Math.floor(z / CH) !== j0) return false; const y = w.land(x, z); return y > 2.6 && y < 105 && !w.kept(x, z) && w.town(x, z).d > 10 && !w.onRoad(x, z, 8) && !w.push(x, z, 3) && Math.abs(w.land(x + 4, z) - y) < 2.4 && Math.abs(w.land(x, z + 4) - y) < 2.4; };
    const line = (ua: number, va: number, ub: number, vb: number, id: number) => { const stone = hash(id, 3) < 0.5, L = Math.hypot(ub - ua, vb - va), n = Math.round(L / 6), gate = 2 + (hash(id, 4) * (n - 4) | 0); for (let k = 0; k < n; k++) { if (Math.abs(k - gate) < 1) continue; const p = at(lerp(ua, ub, k / n), lerp(va, vb, k / n)), q = at(lerp(ua, ub, (k + 1) / n), lerp(va, vb, (k + 1) / n)); const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2; if (!ok(x, z)) continue; this.fence(N, [p[0] - ox, w.land(p[0], p[1]), p[1] - oz], [q[0] - ox, w.land(q[0], q[1]), q[1] - oz], stone, id * 7 + k, ox, oz); if (hash(id * 3 + k, 9) < (stone ? 0.05 : 0.16)) tree(x, z, 0.9 + hash(k, id) * 0.7); } };
    for (let j = v0 - 1; j <= v1; j++) { const sh = ((j % 2) + 2) % 2 * 0.5; for (let i = Math.floor(u0 / FU) - 1; i <= Math.ceil(u1 / FU) + 1; i++) { const a = (i - sh) * FU; line(a, j * FV, a + FU, j * FV, i * 1009 + j * 31); line(a, j * FV, a, (j + 1) * FV, i * 1013 + j * 37 + 5);
        // animals, bales and clumps live in the middle of a field
        const c = at(a + FU / 2, (j + 0.5) * FV), k = hash(i + 40, j + 90); if (Math.floor(c[0] / CH) !== i0 || Math.floor(c[1] / CH) !== j0) continue; const y = w.land(c[0], c[1]); if (y < 2.6 || w.kept(c[0], c[1]) || w.town(c[0], c[1]).d < 40 || w.onRoad(c[0], c[1], 12)) continue;
        if (y < 100) { const kind = k < 0.34 ? 'sheep' : k < 0.5 ? 'cow' : k < 0.62 ? 'bale' : ''; if (kind) for (let q = 0; q < (kind === 'sheep' ? 7 : 5); q++) { const X = c[0] + (r() - 0.5) * 50, Z = c[1] + (r() - 0.5) * 40; if (!w.kept(X, Z) && !w.onRoad(X, Z, 6) && !w.push(X, Z, 1.5) && w.land(X, Z) > 1.5) props.push({ t: kind, x: X, y: w.land(X, Z), z: Z, r: r() * 6.28, s: 0.9 + r() * 0.2, id: (i * 1009 + j * 31) * 10 + q }); } else if (k > 0.86) for (let q = 0; q < 9; q++) tree(c[0] + (r() - 0.5) * 44, c[1] + (r() - 0.5) * 36, 1 + r() * 0.6); }
        else for (let q = 0; q < 5; q++) { const X = c[0] + (r() - 0.5) * 80, Z = c[1] + (r() - 0.5) * 70, s = 0.6 + r() * 1.8; const g = new THREE.IcosahedronGeometry(s, 1); { const q2 = g.attributes.position; for (let i = 0; i < q2.count; i++) { const h = 0.78 + 0.4 * hash(Math.round(q2.getX(i) * 7 + q), Math.round(q2.getY(i) * 7 + q2.getZ(i) * 13)); q2.setXYZ(i, q2.getX(i) * h, q2.getY(i) * h, q2.getZ(i) * h); } g.computeVertexNormals(); } N.of(L.rock); N.add(g, M.compose(new THREE.Vector3(X - ox, w.land(X, Z) + s * 0.1, Z - oz), Q.setFromAxisAngle(U, r() * 6), new THREE.Vector3(1.3, 0.7, 1)), as(1.3)); }
      } }
  }

  private make(i: number, j: number): Chunk {
    const w = this.w, ox = i * CH, oz = j * CH, key = i + ',' + j, g = new THREE.Group(); g.position.set(ox, 0, oz); const props: Prop[] = []; this.solid = []; this.treeAt = []; this.leaf = new Build();
    const n = CH / w.c, P: number[] = [], C: number[] = [], F: number[] = [], Yd: number[] = [], Nn: number[] = [], ix: number[] = [], c = new THREE.Color(), i0 = Math.round((ox - w.x0) / w.c), j0 = Math.round((oz - w.z0) / w.c);
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) { const I = i0 + a, J = j0 + b, y = w.cell(I, J), x = ox + a * w.c, z = oz + b * w.c; P.push(a * w.c, y, b * w.c); const gx = (w.cell(I - 1, J) - w.cell(I + 1, J)) / (2 * w.c), gz = (w.cell(I, J - 1) - w.cell(I, J + 1)) / (2 * w.c), L = Math.hypot(gx, 1, gz); Nn.push(gx / L, 1 / L, gz / L); F.push(this.tint(x, z, y, Math.hypot(gx, gz), c)); let yd = 0; const l = w.bricks.at(x, z); if (l && y > 1) { let d = 99; for (const q of l) if (q.kind === 1 || q.kind === 2) d = Math.min(d, Math.hypot(q.cx - x, q.cz - z) - q.r); yd = 1 - smooth(1, 9, d); } Yd.push(yd); C.push(c.r, c.g, c.b); if (a < n && b < n) { const o = b * (n + 1) + a; ix.push(o, o + n + 1, o + 1, o + 1, o + n + 1, o + n + 2); } }
    const T = new THREE.BufferGeometry(); T.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); T.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); T.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); T.setAttribute('fld', new THREE.Float32BufferAttribute(F, 1)); T.setAttribute('yd', new THREE.Float32BufferAttribute(Yd, 1)); T.setIndex(ix); T.computeBoundingSphere(); const add = (geo: THREE.BufferGeometry, m: THREE.Material, cast: boolean) => { const q = new THREE.Mesh(geo, m); q.castShadow = cast; q.receiveShadow = true; q.matrixAutoUpdate = false; g.add(q); }; add(T, this.mats.ground, false);
    const R = new Build(), W = new Build(), S = new Build(), N = new Build(); for (const b of this.bIn.get(key) || []) if (!this.taken.has(b.i)) this.building(b, W, S, ox, oz, props); this.roadsOf(this.edgesIn.get(key) || [], R, W, ox, oz, i, j, N, props); this.nature(i, j, N, ox, oz, props);
    if (R.count) add(R.geo(), this.mats.road, false); if (W.count) add(W.geo(), this.mats.walls, true); if (S.count) add(S.geo(), this.mats.sign, false); if (N.count) add(N.geo(), this.mats.nature, true); if (this.leaf.count) add(this.leaf.geo(), this.mats.leaves, true);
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
