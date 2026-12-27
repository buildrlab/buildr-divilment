import * as THREE from 'three';
import at from './folk/beasts.json';
import url from './folk/beasts.bin?url';
import sheetUrl from './folk/beasts.webp?url';

let raw: ArrayBuffer, sheet: THREE.Texture;
/** Cattle, sheep and hens in their own photographed coats, fitted by tools/beasts.mjs. They walk, run and put their heads down to graze in the shader. */
export const beasts = {
  async load() { [raw, sheet] = await Promise.all([fetch(url).then((r) => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(sheetUrl)]); sheet.flipY = false; sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 4; },
  /** iGait: where they are in the stride, how hard they go, how far the head is down, and a number of their own for the markings. */
  shape(k: string, max: number) {
    const [o0, nv, ni] = (at as unknown as Record<string, number[]>)[k], g = new THREE.BufferGeometry(); let o = o0; const next = (n: number) => { const a = o; o += n + (-n & 3); return a; }; const P = new Int16Array(raw, next(nv * 6), nv * 3), F = new Uint16Array(raw, next(ni * 2), ni), N = new Int8Array(raw, next(nv * 3), nv * 3), U = new Uint16Array(raw, next(nv * 4), nv * 2), W = new Int8Array(raw, next(nv), nv);
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P, (v) => v / 8192), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(N, (v) => v / 127), 3)); const cell = k.startsWith('cow') ? [0, 0, 0.55] : k.startsWith('sheep') ? [2, 0, 9] : [0, 1, 0.45]; g.setAttribute('uv', new THREE.BufferAttribute(U, 2, true)); g.setAttribute('aSkin', new THREE.BufferAttribute(Float32Array.from({ length: nv * 4 }, (_, i) => (i & 3 ? cell[(i & 3) - 1] : W[i >> 2] / 127)), 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(F), 1));
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iGait', a); const neck = k.startsWith('cow') ? [0.5, 1.12, 1.0, 0.5] : k.startsWith('sheep') ? [0.3, 0.72, 1.15, 0.24] : [0.07, 0.3, 1.5, 0.08]; g.setAttribute('aNeck', new THREE.BufferAttribute(new Float32Array(nv * 4).map((_, i) => neck[i & 3]), 4)); return g;
  },
  coat() {
    const m = new THREE.MeshStandardMaterial({ map: sheet, roughness: 0.85 }); const move = `{float lg=aSkin.x,sw=sin(iGait.x+(lg<0.?3.1416:0.))*abs(lg)*iGait.y*.62,yy=transformed.y,hp=aNeck.y*.72;float cs=cos(sw),sn=sin(sw);float dy=yy-hp;transformed.z=transformed.z+dy*sn*step(yy,hp);transformed.y=mix(yy,hp+dy*cs,step(yy,hp));
float b=smoothstep(aNeck.x-aNeck.w*.35,aNeck.x+aNeck.w,transformed.z)*iGait.z*aNeck.z;float cb=cos(b),sb=sin(b);vec2 q=transformed.yz-aNeck.yx;transformed.y=aNeck.y+q.x*cb-q.y*sb;transformed.z=aNeck.x+q.x*sb+q.y*cb;}`; const head = '#include <common>\nattribute vec4 aSkin;attribute vec4 iGait,aNeck;varying vec3 vB;varying vec2 vS;';
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', head).replace('#include <begin_vertex>', `#include <begin_vertex>\nvB=position;vMapUv=(aSkin.yz+vec2(step(aSkin.w,iGait.w),0.)+clamp(uv,.004,.996))/vec2(3.,2.);vS=vec2(fract(iGait.w*7.31),0.);${move}`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;varying vec2 vS;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=(.85+.3*vS.x)*mix(.72,1.,smoothstep(0.,.5,vB.y));'); }; return m;
  },
};
