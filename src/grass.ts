import { onTrack } from './track';
import { inField } from './field';
import { inLinks, lie } from './links';
import * as THREE from 'three';
import { hash } from './util';
import { shared, tex } from './surface';
import type { World } from './data';

/** Blades of grass standing round the player: a patch of tufts that is re-laid a row at a time as they move. */
export class Grass {
  mesh: THREE.Mesh; private at: Float32Array; private tone: Float32Array; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private ci = 1e9; private cj = 1e9; private n: number; private eye = { value: new THREE.Vector3() };
  constructor(private w: World, scene: THREE.Scene, private reach: number, private gap: number, private look: (x: number, z: number, c: THREE.Color) => number, tint: string, private far = false) {
    const n = (this.n = Math.ceil((reach * 2) / gap)), N = n * n, g = new THREE.InstancedBufferGeometry(), P: number[] = [], U: number[] = [], ix: number[] = []; this.at = new Float32Array(N * 4); this.tone = new Float32Array(N * 4);
    for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3, c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5, o = k * 4; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push((u - 0.5) * 2 * c, v, (u - 0.5) * 2 * s); U.push((0.004 + u * 0.992 + k) / 3, v); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(ix); g.setAttribute('iAt', (this.a = new THREE.InstancedBufferAttribute(this.at, 4))); g.setAttribute('iTone', (this.b = new THREE.InstancedBufferAttribute(this.tone, 4))); g.instanceCount = N;
    const m = new THREE.MeshLambertMaterial({ map: tex.sward, alphaTest: far ? 0.2 : 0.36, alphaToCoverage: true, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => { s.uniforms.time = shared.time; s.uniforms.eye = this.eye; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iAt,iTone;uniform float time;uniform vec3 eye;varying vec3 vTone;varying float vUp,vLow;float hG(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*91.7);}').replace('#include <begin_vertex>', `float yw=fract(iAt.w)*40.,cy=cos(yw),sy=sin(yw),/* every tuft stops at a distance of its own, so the grass thins out and never ends in a ring */rk=hG(iAt.xz*3.1+7.),re=${reach.toFixed(1)}*mix(${far ? '.6' : '.34'},.86,rk),far=1.-smoothstep(re,re+${(reach * 0.12).toFixed(1)},distance(iAt.xz,eye.xz));float sz=iTone.w*far;vec3 transformed=vec3(position.x*cy+position.z*sy,0.,position.z*cy-position.x*sy)*(.34+.7*sz)*step(.02,sz);transformed.y=position.y*sz*.33-.02;/* a lawn is cut, not squashed: short grass shows only the foot of each blade */vMapUv.y*=clamp(.3+sz*.8,.3,1.)*.5;/* in long grass some tufts carry seed heads, buttercups and clover, or a dock */{float pk=hG(iAt.xz*1.7+3.),pn=floor(vMapUv.x*3.);if(sz>.5&&pk<.42&&pn==floor(hG(iAt.zx+5.)*2.999)){float pc=pk<.27?0.:pk<.395?1.:2.;vMapUv.x+=(pc-pn)/3.;vMapUv.y+=.5;}}vUp=position.y;vec2 gust=vec2(sin(time*1.7+iAt.x*.35+iAt.z*.2),cos(time*1.3+iAt.z*.4))+.5*sin(time*4.+iAt.zx*2.3);transformed.xz+=gust*.045*position.y*sz;transformed+=iAt.xyz;vTone=iTone.rgb;{vec3 vW=iAt.xyz;float vF=step(1.,iAt.w);${tint}vTone*=mix(vec3(1.),tint,vF);}{float low=1.-smoothstep(.3,.75,sz);vLow=low;vTone*=1.+.1*low;vUp=mix(vUp,.45+.3*vUp,low);}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTone;varying float vUp,vLow;').replace('#include <map_fragment>', `vec4 T=texture2D(map,vMapUv);{vec2 z=fwidth(vMapUv)*vec2(textureSize(map,0));T.a*=1.+max(0.,log2(max(z.x,z.y)))*.45;}diffuseColor=vec4(mix(mix(vec3(1.),min(T.rgb/vec3(.058,.0958,.0128),vec3(3.)),.55-.3*vLow)*vTone*(${far ? '.78+.36*vUp' : '.52+.68*vUp'}),T.rgb*.9,smoothstep(.015,.07,max(T.b-.045,T.r-T.g*1.02))),T.a);`).replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };
    m.customProgramCacheKey = () => 'grass' + reach + far; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; scene.add(this.mesh);
  }
  private lay(i: number, j: number) {
    const n = this.n, o = ((((j % n) + n) % n) * n + (((i % n) + n) % n)) * 4, x = (i + hash(i, j)) * this.gap, z = (j + hash(j, i + 9)) * this.gap, w = this.w, y = w.land(x, z); let k = 0, fld = 0;
    if (w.above(x, z) > (this.far ? 0.1 : 0.45) && w.cover(x, z) !== 6 && (w.cover(x, z) !== 5 || (this.far && w.above(x, z) > 1.4)) && !w.paved(x, z) && w.floor(x, z) - y < 0.02 && !w.push(x, z, 0.15)) { let g = this.look(x, z, _c); if (g < 0) { g = -g; } else fld = 1; k = g * (0.6 + hash(i, j + 3) * 0.6) * (0.72 + 0.62 * soft(x * 0.32, z * 0.32)); }
    /* the racecourse is mown */ if (k && (onTrack(x, z, 0) || inField(x, z, 0))) k *= this.far ? 0 : 0.36; if (k && inLinks(x, z)) k *= lie(x, z) ? 0 : w.cover(x, z) === 9 ? (this.far ? 0 : 0.36) : 1;
    if (!k && !this.far && w.paved(x, z)) { const m = w.middle(x, z); if (m > 0.25) { this.look(x, z, _c); k = m * (0.3 + hash(i, j + 3) * 0.45); } } this.at[o] = x; this.at[o + 1] = y; this.at[o + 2] = z; this.at[o + 3] = hash(i + 5, j) * 0.98 + fld; this.tone[o] = _c.r; this.tone[o + 1] = _c.g; this.tone[o + 2] = _c.b; this.tone[o + 3] = k;
  }
  /** Lays the whole patch again, after something was built on it. */
  again() { this.ci = this.cj = 1e9; }
  update(x: number, z: number) {
    if (!this.mesh.visible) return; this.eye.value.set(x, 0, z); const n = this.n, ci = Math.round(x / this.gap - n / 2), cj = Math.round(z / this.gap - n / 2); if (ci === this.ci && cj === this.cj) return; const oi = this.ci, oj = this.cj; this.ci = ci; this.cj = cj;
    for (let j = cj; j < cj + n; j++) { const row = j >= oj && j < oj + n; for (let i = ci; i < ci + n; i++) { if (row && i >= oi && i < oi + n) { i = oi + n - 1; continue; } this.lay(i, j); } } this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
const _c = new THREE.Color();
/** Smooth unevenness, so taller and shorter grass run into each other. */
const soft = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), p = hash(i, j), q = hash(i + 1, j), r = hash(i, j + 1), t = hash(i + 1, j + 1); return (p + (q - p) * u) * (1 - v) + (r + (t - r) * u) * v; };
