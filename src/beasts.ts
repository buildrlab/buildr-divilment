import * as THREE from 'three';
import at from './folk/beasts.json';
import url from './folk/beasts.bin?url';

let raw: ArrayBuffer;
/** Cattle, sheep and hens, modelled by tools/beasts.py. They walk, run and put their heads down to graze in the shader. */
export const beasts = {
  async load() { raw = await fetch(url).then((r) => r.arrayBuffer()); },
  /** iGait: where they are in the stride, how hard they go, how far the head is down, and a number of their own for the markings. */
  shape(k: string, max: number) {
    const [o0, nv, ni] = (at as unknown as Record<string, number[]>)[k], g = new THREE.BufferGeometry(); let o = o0; const next = (n: number) => { const a = o; o += n + (-n & 3); return a; }; const P = new Int16Array(raw, next(nv * 6), nv * 3), F = new Uint16Array(raw, next(ni * 2), ni), N = new Int8Array(raw, next(nv * 3), nv * 3), C = new Uint8Array(raw, next(nv * 4), nv * 4), W = new Int8Array(raw, next(nv), nv);
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P, (v) => v / 8192), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(N, (v) => v / 127), 3)); const c = new Float32Array(nv * 3), x = new Float32Array(nv * 2); for (let i = 0; i < nv; i++) { for (let j = 0; j < 3; j++) c[i * 3 + j] = (C[i * 4 + j] / 255) ** 2; x[i * 2] = C[i * 4 + 3] / 255; x[i * 2 + 1] = W[i] / 127; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aSkin', new THREE.BufferAttribute(x, 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(F), 1));
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iGait', a); const neck = k.startsWith('cow') ? [0.58, 1.12, 1.05, 0.5] : k.startsWith('sheep') ? [0.3, 0.72, 1.15, 0.24] : [0.07, 0.3, 1.5, 0.08]; g.setAttribute('aNeck', new THREE.BufferAttribute(new Float32Array(nv * 4).map((_, i) => neck[i & 3]), 4)); return g;
  },
  coat() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }); const move = `{float lg=aSkin.y,sw=sin(iGait.x+(lg<0.?3.1416:0.))*abs(lg)*iGait.y*.62,yy=transformed.y,hp=aNeck.y*.72;float cs=cos(sw),sn=sin(sw);float dy=yy-hp;transformed.z=transformed.z+dy*sn*step(yy,hp);transformed.y=mix(yy,hp+dy*cs,step(yy,hp));
float b=smoothstep(aNeck.x-aNeck.w*.35,aNeck.x+aNeck.w,transformed.z)*iGait.z*aNeck.z;float cb=cos(b),sb=sin(b);vec2 q=transformed.yz-aNeck.yx;transformed.y=aNeck.y+q.x*cb-q.y*sb;transformed.z=aNeck.x+q.x*sb+q.y*cb;}`; const head = '#include <common>\nattribute vec2 aSkin;attribute vec4 iGait,aNeck;varying vec3 vB;varying vec2 vS;';
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', head).replace('#include <begin_vertex>', `#include <begin_vertex>\nvB=position;vS=vec2(aSkin.x,iGait.w);${move}`); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vB;varying vec2 vS;float hb(vec3 p){p=fract(p*vec3(.1031,.1130,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z*9.7);}
float nb(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hb(i),hb(i+vec3(1,0,0)),f.x),mix(hb(i+vec3(0,1,0)),hb(i+vec3(1,1,0)),f.x),f.y),mix(mix(hb(i+vec3(0,0,1)),hb(i+vec3(1,0,1)),f.x),mix(hb(i+vec3(0,1,1)),hb(i+vec3(1,1,1)),f.x),f.y),f.z);}`).replace('#include <color_fragment>', `#include <color_fragment>
{float sd=vS.y;vec3 p=vB*vec3(1.9,2.1,2.3)+sd*37.;float n=nb(p)+.12*nb(p*5.);vec3 dark=sd<.62?vec3(.012,.011,.012):sd<.82?vec3(.2,.075,.025):vec3(.014,.013,.013);float pt=sd<.62?smoothstep(.47,.5,n+(vB.z>1.1?.12:0.)):sd<.82?smoothstep(.1,.12,n):1.;diffuseColor.rgb=mix(diffuseColor.rgb,dark,pt*step(.05,vS.x)*vS.x);diffuseColor.rgb*=.86+.28*nb(vB*vec3(60.,22.,60.));diffuseColor.rgb*=mix(.7,1.,smoothstep(.0,.5,vB.y));}`); }; return m;
  },
};
