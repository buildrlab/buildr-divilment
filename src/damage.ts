import * as THREE from 'three';
import type { Car } from './vehicles';
import type { Game } from './game';
import { fleetGlass, hurtCoat, hurtGlass, isCoat, Wounds } from './fleet';
import { col } from './build';
import { shared } from './surface';
import { clamp, dist, hash } from './util';

/** How many dents one vehicle can carry. After that the nearest one gets deeper. */
export const DENTS = 8;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();

/** Gives a vehicle surfaces of its own, which can be dented, cracked and burnt without marking every other car of that colour. */
function open(c: Car): Wounds {
  if (c.wounds) return c.wounds;
  const w: Wounds = (c.wounds = { at: { value: Array.from({ length: DENTS }, () => new THREE.Vector4(0, -99, 0, 0.01)) }, push: { value: Array.from({ length: DENTS }, () => new THREE.Vector4()) }, char: { value: 0 }, heat: { value: 0 }, n: 0 });
  c.tip.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return; if (isCoat(m.material)) m.material = hurtCoat(m.material, w); else if (m.material === fleetGlass) m.material = hurtGlass(w); });
  return w;
}
/** Bends the bodywork where something struck it. x and z are in the world, and (dx, dz) is the way the blow pushed. */
export function dentAt(c: Car, x: number, z: number, dx: number, dz: number, hard: number, up = 0.38, wide = 0) {
  if (!c.modelled || hard <= 0) return; const w = open(c), cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), X = x - c.x, Z = z - c.z, l = Math.hypot(dx, dz) || 1, hw = c.S.wid / 2, hl = c.S.len / 2;
  let lx = clamp(X * cs - Z * sn, -hw, hw), lz = clamp(X * sn + Z * cs, -hl, hl); const px = (dx * cs - dz * sn) / l, pz = (dx * sn + dz * cs) / l;
  // out to the skin of the car, on the side the blow came from
  if (Math.abs(px) * hl > Math.abs(pz) * hw) lx = -Math.sign(px) * hw; else lz = -Math.sign(pz) * hl;
  const ly = c.S.hgt * up, deep = clamp(hard * 0.021, 0.03, 0.42), r = wide || clamp(0.5 + hard * 0.035, 0.5, 1.15); let i = -1, bd = 0.5;
  for (let k = 0; k < w.n; k++) { const q = w.at.value[k], d = Math.hypot(q.x - lx, (q.y - ly) * 0.6, q.z - lz); if (d < bd || (w.n >= DENTS && (i < 0 || d < bd))) { bd = d; i = k; } }
  if (i < 0) { i = w.n++; w.at.value[i].set(lx, ly, lz, r); w.push.value[i].set(px, -0.12, pz, deep); }
  else { const a = w.at.value[i], p = w.push.value[i]; a.w = Math.min(1.3, Math.max(a.w, r) + 0.06); p.w = Math.min(0.46, p.w + deep * 0.55); }
}
/** Burns the paint off, from 0 to 1, with embers still glowing under it by `heat`. */
export function char(c: Car, much: number, heat: number) { if (!c.modelled) return; const w = open(c); w.char.value = Math.max(w.char.value, much); w.heat.value = heat; }

type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; b: number; va: number; vb: number; s: number; t: number; rest: number };
/** What flies off: crumbs of glass, broken trim, body panels and tyres. They stay on the road for a while. */
export class Bits {
  private kinds: { m: THREE.InstancedMesh; l: Bit[]; i: number; rest: number; life: number }[] = [];
  constructor(private G: Game) {
    const make = (g: THREE.BufferGeometry, m: THREE.Material, n: number, rest: number, life: number) => { const q = new THREE.InstancedMesh(g, m, n); q.frustumCulled = false; q.castShadow = rest > 0.02; q.receiveShadow = true; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < n; i++) { q.setMatrixAt(i, M.makeScale(0, 0, 0)); q.setColorAt(i, C.set('#ffffff')); } q.count = 0; G.scene.add(q); this.kinds.push({ m: q, l: [], i: 0, rest, life }); };
    make(new THREE.TetrahedronGeometry(0.03), new THREE.MeshStandardMaterial({ color: '#cfe0df', roughness: 0.08, metalness: 0.1, envMapIntensity: 1.8 }), 160, 0.012, 45);
    make(new THREE.BoxGeometry(0.26, 0.02, 0.05), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 }), 40, 0.03, 60);
    { const g = new THREE.PlaneGeometry(1.25, 0.95, 6, 5).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, 0.05 * Math.cos(p.getX(i) * 2.2) + (hash(i, 5) - 0.5) * 0.09); g.computeVertexNormals(); make(g, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, metalness: 0.35, side: THREE.DoubleSide }), 10, 0.07, 110); }
    make(new THREE.TorusGeometry(0.24, 0.095, 8, 20).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#141415', roughness: 0.95 }), 8, 0.1, 110);
  }
  private add(k: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, c: THREE.ColorRepresentation) {
    const K = this.kinds[k], i = K.i; K.i = (i + 1) % K.m.instanceMatrix.count; const R = () => (Math.random() - 0.5) * 16; K.l[i] = { x, y, z, vx, vy, vz, a: R(), b: R(), va: R(), vb: R(), s, t: K.life, rest: K.rest * s }; K.m.setColorAt(i, C.set(c)); K.m.instanceColor.needsUpdate = true; K.m.count = Math.max(K.m.count, i + 1);
  }
  /** Glass and trim from a blow. */
  smash(x: number, y: number, z: number, vx: number, vz: number, hard: number, paint = '#222') {
    const r = (q: number) => (Math.random() - 0.5) * q; for (let i = 0; i < Math.min(34, hard * 2.2); i++) this.add(0, x + r(0.7), y + r(0.5), z + r(0.7), vx * 0.4 + r(5), 1 + Math.random() * 2.6, vz * 0.4 + r(5), 0.6 + Math.random() * 1.1, '#ffffff');
    for (let i = 0; i < Math.min(5, (hard - 6) * 0.45); i++) this.add(1, x + r(0.8), y - 0.1, z + r(0.8), vx * 0.5 + r(4), 1 + Math.random() * 2, vz * 0.5 + r(4), 0.5 + Math.random() * 0.8, Math.random() < 0.7 ? '#17181a' : Math.random() < 0.3 ? '#7a1712' : paint);
  }
  /** A vehicle goes up: panels and tyres come down all round it. */
  blast(x: number, y: number, z: number, paint: string) {
    this.smash(x, y + 0.6, z, 0, 0, 15, paint); for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28, q = 2.5 + Math.random() * 6; this.add(i < 3 ? 2 : 3, x, y + 1, z, Math.cos(a) * q, 7 + Math.random() * 7, Math.sin(a) * q, i < 3 ? 0.6 + Math.random() * 0.5 : 1, i < 3 ? C.set(paint).lerp(col('#14110f'), 0.75).getHex() : '#ffffff'); }
  }
  tick(dt: number) {
    const w = this.G.w; for (const K of this.kinds) { let on = false; for (let i = 0; i < K.l.length; i++) { const b = K.l[i]; if (!b || b.t <= 0) continue; b.t -= dt; const still = b.vx === 0 && b.vy === 0 && b.t > 1; if (still) continue; on = true;
      if (b.vx || b.vy || b.vz) { b.vy -= 17 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.a += b.va * dt; b.b += b.vb * dt; const h = w.floor(b.x, b.z, b.y + 0.6) + b.rest; if (b.y < h) { b.y = h; if (b.vy < -2.2) { b.vy *= -0.32; b.vx *= 0.6; b.vz *= 0.6; b.va *= 0.6; b.vb *= 0.5; } else { b.vx = b.vy = b.vz = 0; b.b = Math.round(b.b / Math.PI) * Math.PI; b.a = 0; } } }
      K.m.setMatrixAt(i, M.compose(V.set(b.x, b.y, b.z), Q.setFromEuler(E.set(b.b, b.va, b.a)), S.setScalar(b.t <= 0 ? 0 : b.s * Math.min(1, b.t)))); } if (on) K.m.instanceMatrix.needsUpdate = true; }
  }
}

const FLAMES = 90;
/** Fire and the smoke over it. Every tongue of flame and every bank of smoke is one flat card that turns to the camera, with the burning drawn on it. */
export class Blaze {
  private n = 0; private a = new Float32Array(FLAMES * 4); private b = new Float32Array(FLAMES * 4); private m: THREE.Mesh; private g = new THREE.InstancedBufferGeometry(); /** the fire nearest the player, for its light */ near = { x: 0, y: 0, z: 0, k: 0, d: 1e9 };
  constructor(scene: THREE.Scene) {
    const g = this.g; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [n, d] of [['at', this.a], ['how', this.b]] as [string, Float32Array][]) { const q = new THREE.InstancedBufferAttribute(d, 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); } g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { time: shared.time, night: shared.night }, vertexShader: `attribute vec4 at,how;uniform float time;varying vec2 q;varying vec4 h;varying float dep;
void main(){q=vec2(position.x+.5,position.y);h=how;float smoke=step(.5,how.w);vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));float H=at.w,W=H*mix(.95,.55,smoke);
vec3 p=at.xyz+r*position.x*W*mix(1.,.45+1.1*position.y,smoke)+vec3(0.,position.y*H,0.);
p.xz+=smoke*vec2(.34,.16)*position.y*position.y*H;vec4 v=viewMatrix*vec4(p,1.);v.z+=.5*(1.-smoke);dep=-v.z;gl_Position=projectionMatrix*v;}`, fragmentShader: `uniform float time,night;varying vec2 q;varying vec4 h;varying float dep;
float r2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(r2(i),r2(i+vec2(1,0)),f.x),mix(r2(i+vec2(0,1)),r2(i+1.),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<OCT;i++){s+=a*n2(p);p=p*2.03+vec2(17.3,9.1);a*=.5;}return s;}
void main(){float x=q.x*2.-1.,y=q.y;vec4 o;
if(h.w<.5){float t=time*1.5+h.x*31.;vec2 p=vec2(q.x*2.6+h.x*17.,y*2.1-t);float w=fb(p*1.25+vec2(fb(p*.9+3.)*.7,fb(p*1.9)*.9));
float e=x+(w-.5)*1.25*y+sin(t*2.1+y*5.)*.07*y;float bod=1.-abs(e)/(.95*pow(max(0.,1.-y),.7)*(.6+.4*smoothstep(0.,.25,y))+.001);
float f=clamp(bod*.95+(w-.5)*2.7-y*.62+.06,0.,1.)*smoothstep(0.,.07,y);f*=h.y;
vec3 c=mix(vec3(.32,.02,.002),vec3(1.15,.24,.015),smoothstep(.04,.45,f));c=mix(c,vec3(1.75,.78,.16),smoothstep(.45,1.,f));float a=smoothstep(.02,.34,f)*.8;o=vec4(c*a,a*.62);}
else{float t=time*.42+h.x*9.;vec2 p=vec2(x*1.25+h.x*7.,y*3.4-t);float w=fb(p+fb(p*1.3+t*.3)*1.1);float ed=1.-abs(x)*(1.02+.12*sin(y*7.-t*3.));
float a=smoothstep(.06,.62,ed*1.05+(w-.52)*1.35)*smoothstep(0.,.1,y)*smoothstep(1.,.45,y)*h.y;float lit=.35+.65*smoothstep(.3,.75,w+x*.16);vec3 c=mix(vec3(.016,.015,.014),vec3(.17,.165,.16),lit*(.25+.75*y))*mix(1.,.12,night);
c=mix(c,vec3(.42,.42,.42)*mix(1.,.12,night)*lit,h.z>9.?1.:0.);c+=vec3(.5,.13,.02)*pow(1.-y,14.)*min(h.z,1.)*w;o=vec4(c*a,a*.93);}
if(o.a<.004)discard;gl_FragColor=o;
#include <colorspace_fragment>
}` }); m.defines = { OCT: matchMedia('(pointer:coarse)').matches ? 3 : 4 }; this.m = new THREE.Mesh(g, m); this.m.frustumCulled = false; this.m.renderOrder = 4; scene.add(this.m);
  }
  begin() { this.n = 0; this.near.d = 1e9; this.near.k = 0; }
  /** One tongue of flame, standing at a spot. */
  flame(x: number, y: number, z: number, size: number, seed: number, k = 1) { this.put(x, y, z, size, seed, k, 0, 0); }
  /** A bank of smoke going up. `glow` is the fire under it; white is steam. */
  smoke(x: number, y: number, z: number, size: number, seed: number, k: number, glow = 0, white = false) { this.put(x, y, z, size, seed, k, white ? 10 : glow, 1); }
  private put(x: number, y: number, z: number, size: number, seed: number, k: number, g: number, t: number) { if (this.n >= FLAMES || k < 0.02) return; const i = this.n++ * 4; this.a.set([x, y, z, size], i); this.b.set([seed, k, g, t], i); }
  end(eye: THREE.Vector3) {
    // far ones first, so that they lie behind the near ones
    const n = this.n, ix = Array.from({ length: n }, (_, i) => i), d = ix.map((i) => dist(this.a[i * 4], this.a[i * 4 + 2], eye.x, eye.z) + (this.b[i * 4 + 3] ? 0.8 : 0)); ix.sort((p, q) => d[q] - d[p]); const A = this.a.slice(0, n * 4), B = this.b.slice(0, n * 4); ix.forEach((i, k) => { for (let j = 0; j < 4; j++) { this.a[k * 4 + j] = A[i * 4 + j]; this.b[k * 4 + j] = B[i * 4 + j]; } });
    this.g.instanceCount = n; this.m.visible = n > 0; if (n) for (const k of ['at', 'how']) (this.g.attributes as any)[k].needsUpdate = true;
  }
  /** A vehicle on fire. `k` runs from a lick under the bonnet to the whole car. */
  car(c: Car, k: number, G: Game, smoke = 1) {
    const s = Math.sin(c.yaw), o = Math.cos(c.yaw), l = c.S.len, w = c.S.wid, h = c.S.hgt, d = dist(c.x, c.z, G.px, G.pz); if (d > 260) return; const nose = c.kind === 'bus' ? -0.42 : 0.34, at = (u: number, v: number): [number, number] => [c.x + s * u * l + o * v * w, c.z + o * u * l - s * v * w], T = G.time;
    const n = Math.round((d > 90 ? 4 : 5) + k * (d > 90 ? 3 : 11)); for (let i = 0; i < n; i++) { const r = hash(c.id, i), q = hash(c.id, i + 40), far = i / n, u = nose - Math.sign(nose) * far * k * 0.75 + (r - 0.5) * 0.14, v = (q - 0.5) * 0.72, beat = 0.75 + 0.25 * Math.sin(T * (5 + r * 6) + i * 2.1), in_ = Math.abs(u) < 0.2, [x, z] = at(u, v); this.flame(x, c.y + h * (in_ ? 0.42 : 0.4) + q * 0.12, z, (0.75 + k * 1.75) * (0.6 + r * 0.7) * beat * (in_ ? 1.15 : 1), r + (i % 7), clamp(k * 3 - far * 1.2, 0.25, 1.15)); }
    const [x, z] = at(nose * (1 - k * 0.8), 0); if (smoke > 0) { this.smoke(x, c.y + h * 0.7, z, 5 + k * 13, hash(c.id, 7), clamp(0.45 + k, 0, 1) * smoke, k); if (k > 0.4) this.smoke(x + 0.4, c.y + h, z - 0.3, 4 + k * 9, hash(c.id, 8) + 3, k * 0.8 * smoke, k); }
    if (d < this.near.d) this.near = { x, y: c.y + h + 0.5, z, k, d };
  }
}
