import * as THREE from 'three';
import { shared } from './surface';
import type { World } from './data';

const N = 144, CELL = 2.8, SIDE = N * CELL, FINE = 1.5, HALF = 96;
/** Where the swell comes in from the open sea: how strong it is at a place, from 0 to 1. */
const swell = (x: number, z: number) => (z > -31500 ? 0 : 1 - Math.min(1, Math.max(0, (x - 13300) / 2300)) * 0.72);
/** Waves that roll in, break and run up the sand, on the beaches near the player. The sea itself is one flat sheet; these are laid over it. */
export class Waves {
  mesh: THREE.Mesh; private map: THREE.DataTexture; private data = new Uint16Array(N * N * 4); private x = 1e9; private z = 1e9; private at = { value: new THREE.Vector3() }; private far = new Float32Array(N * N); private any = false;
  constructor(private w: World, scene: THREE.Object3D, sea: THREE.ShaderMaterial) {
    this.map = new THREE.DataTexture(this.data, N, N, THREE.RGBAFormat, THREE.HalfFloatType); this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    const g = new THREE.PlaneGeometry(HALF * 2, HALF * 2, (HALF * 2) / FINE, (HALF * 2) / FINE).rotateX(-Math.PI / 2), u = sea.uniforms;
    const LIB = `uniform sampler2D coast;uniform vec3 at;uniform float time;
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
/* x: metres out from the edge of the land (below nought on the sand), y: how high the land is, z: how strong the swell */
vec4 shore(vec2 p){return texture2D(coast,(p-at.xy)/${SIDE.toFixed(1)}+.5);}
float phase(vec2 p,float s){return s/31.+time*.125+ns(p*.011)*1.1;}
/* height, how far along the wave, how much it has broken */
vec3 roll(vec2 p,vec4 c){float s=c.x,u=phase(p,s),f=fract(u),id=mod(floor(u),64.),big=(.45+.75*ns(p*.018+id*7.3))*c.z,h=smoothstep(.38,.5,f)*pow(1.-smoothstep(.5,1.,f),1.7),near=smoothstep(1.,24.,s)*.75+.25*smoothstep(0.,3.,s);
h*=big*near*(1.-smoothstep(62.,104.,s))*1.35;return vec3(h,f,smoothstep(64.*big,34.*big,s));}
`;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), coast: { value: this.map }, at: this.at, time: shared.time, sky: u.sky, bright: u.bright, sun: u.sun },
      vertexShader: LIB + `varying vec3 vW;
#include <fog_pars_vertex>
void main(){vec4 w=modelMatrix*vec4(position,1.);vec4 c=shore(w.xz);vec3 r=roll(w.xz,c);w.y=max(.02+r.x+.05*r.z*step(.02,r.x)*ns(w.xz*1.3+time),c.x<4.?c.y+.06:-1.);vW=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
      fragmentShader: LIB + `uniform vec3 sky,sun;uniform float bright;varying vec3 vW;
#include <common>
#include <fog_pars_fragment>
float lace(vec2 p){float a=ns(p*.9+ns(p*.6)*1.7),b=ns(p*2.6+4.);return 1.-smoothstep(.0,.16,abs(a-.5)*.6+abs(b-.5)*.22);}
void main(){vec2 p=vW.xz;vec4 c=shore(p);if(c.z<.02)discard;float s=c.x;vec2 rim=abs(p-at.xy);float fade=(1.-smoothstep(${(HALF - 26).toFixed(1)},${(HALF - 2).toFixed(1)},max(rim.x,rim.y)))*smoothstep(.02,.2,c.z);
vec3 r=roll(p,c);float e=.7;vec2 q1=p+vec2(e,0.),q2=p+vec2(0.,e);vec3 n=normalize(vec3((r.x-roll(q1,shore(q1)).x)/e,1.,(r.x-roll(q2,shore(q2)).x)/e));
n=normalize(n+vec3(ns(p*3.+time)-.5,0.,ns(p*3.3-time)-.5)*.22);vec3 v=normalize(cameraPosition-vW);float fr=.03+.97*pow(1.-max(dot(n,v),0.),5.),lit=.55+.45*max(dot(n,normalize(sun)),0.);
float f=r.y,wall=smoothstep(.04,.5,r.x);vec3 body=mix(vec3(.02,.075,.075),vec3(.07,.2,.165),wall)*bright*(.7+.6*lit);vec3 col=mix(body,sky*.9*bright,fr*.75);float a=wall*.92;
/* white water: a tumbling front, then streaks left behind it */
float t=f-.4,old=clamp((f-.5)/.5,0.,1.),rough=ns(p*1.6+vec2(time*.7,0.))*.6+ns(p*5.)*.4,front=smoothstep(-.05,.02,t+.05*(rough-.5))*(1.-smoothstep(.06,.17+.1*r.z,t)),wake=lace(p+vec2(0.,time*.15))*pow(1.-old,1.4)*step(.4,f)+lace(p*.8+9.)*.4*(1.-smoothstep(4.,26.,s));
float calm=smoothstep(.0,2.,s)*(1.-smoothstep(58.,80.,s)),foam=clamp(front*r.z*(.55+.75*rough)+wake*.75*r.z,0.,1.)*calm*min(1.,c.z*1.3);
/* on the sand: a thin sheet that runs up, stops and drains back, with a frill of foam at its edge */
float ph=fract(phase(p-0.,0.)-.62),run=(5.5+4.*ns(p*.05+3.))*c.z*sin(3.1416*pow(ph,.6)),edge=s+run*1.+(ns(p*.35)-.5)*2.2;
if(s<3.){float in_=smoothstep(0.,.35,edge),frill=in_*(1.-smoothstep(.25,1.1+1.3*rough,edge))*(1.-.75*ph),web=in_*lace(p*1.4)*.5*(1.-ph)*(1.-smoothstep(2.,7.,edge));float k=1.-smoothstep(1.,3.,s);foam=max(foam,(frill+web)*k);a=max(a,in_*.42*k);col=mix(col,mix(vec3(.10,.085,.06)*bright,sky*bright,fr*.8+.12),k);}
foam*=smoothstep(.0,.08,foam);col=mix(col,vec3(.80,.84,.85)*bright*(.62+.45*lit)*(.82+.25*rough),foam);a=max(a,foam)*fade;if(a<.01)discard;gl_FragColor=vec4(col,a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
}` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false; scene.add(this.mesh);
  }
  update(x: number, z: number) {
    if (z > -31000 || x > 17500) { this.mesh.visible = false; return; }
    if (Math.hypot(x - this.x, z - this.z) > 40) this.chart((this.x = x), (this.z = z)); this.mesh.visible = this.any;
    this.mesh.position.set(Math.round(x / FINE) * FINE, 0, Math.round(z / FINE) * FINE); this.mesh.position.x = Math.max(this.at.value.x - 90, Math.min(this.at.value.x + 90, this.mesh.position.x));
  }
  /** Measures how far every spot near here is from the edge of the sea. */
  private chart(x: number, z: number) {
    const w = this.w, F = this.far, D = this.data, x0 = Math.round(x / CELL) * CELL, z0 = Math.round(z / CELL) * CELL, half = THREE.DataUtils.toHalfFloat, hs = new Float32Array(N * N); this.any = false; let wet = 0; this.at.value.set(x0, z0, 0);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const X = x0 + (i + 0.5 - N / 2) * CELL, Z = z0 + (j + 0.5 - N / 2) * CELL, h = w.land(X, Z); hs[j * N + i] = h; if (h < 0 && w.tide(X, Z) <= 0.01) wet++; }
    if (!wet || wet === N * N) return; this.any = true; const B = 1.4142;
    /* two sweeps for the sea, two for the land */ const sweep = (into: Float32Array, inside: (h: number) => boolean) => { for (let k = 0; k < N * N; k++) into[k] = inside(hs[k]) ? 999 : 0; const g = (i: number, j: number) => (i < 0 || j < 0 || i >= N || j >= N ? 999 : into[j * N + i]); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; into[k] = Math.min(into[k], g(i - 1, j) + 1, g(i, j - 1) + 1, g(i - 1, j - 1) + B, g(i + 1, j - 1) + B); } for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = j * N + i; into[k] = Math.min(into[k], g(i + 1, j) + 1, g(i, j + 1) + 1, g(i + 1, j + 1) + B, g(i - 1, j + 1) + B); } };
    const L = new Float32Array(N * N); sweep(F, (h) => h < 0); sweep(L, (h) => h >= 0);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, X = x0 + (i + 0.5 - N / 2) * CELL, Z = z0 + (j + 0.5 - N / 2) * CELL, s = (Math.min(F[k], 200) - Math.min(L[k], 200)) * CELL, steep = L[k] > 0 && L[k] < 3 && hs[k] > 1.6 ? 0.25 : 1; D[k * 4] = half(s); D[k * 4 + 1] = half(hs[k]); D[k * 4 + 2] = half(swell(X, Z) * steep); D[k * 4 + 3] = half(1); }
    this.map.needsUpdate = true;
  }
}
