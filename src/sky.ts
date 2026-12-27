import * as THREE from 'three';
import { shared } from './scenery';
import { clamp, lerp, smooth } from './util';
const C = (h: string) => new THREE.Color(h);
/** Colours through the day: hour, high sky, low sky, sun, sun strength, soft light strength. */
const DAY: [number, THREE.Color, THREE.Color, THREE.Color, number, number][] = [
  [0, C('#04070f'), C('#121a28'), C('#9db4dc'), 0.42, 0.62], [5, C('#0b1424'), C('#333c4c'), C('#a9b8d8'), 0.42, 0.66], [6.6, C('#46688f'), C('#d9b79c'), C('#ffc391'), 1.6, 1.1], [8.5, C('#3f74ae'), C('#c3d3dc'), C('#ffeed6'), 2.8, 1.6], [14, C('#3a72b0'), C('#bfd2dd'), C('#fff3e2'), 3.1, 1.7], [18, C('#41699c'), C('#d5cdb8'), C('#ffdcae'), 2.7, 1.5], [20, C('#37496c'), C('#cf9f7c'), C('#ffa468'), 1.7, 1.1], [21.4, C('#0d1626'), C('#3a4150'), C('#a2b0d2'), 0.5, 0.75], [24, C('#04070f'), C('#121a28'), C('#9db4dc'), 0.42, 0.62]];
export class Sky {
  sun = new THREE.DirectionalLight(0xffffff, 3); soft = new THREE.HemisphereLight(0xffffff, 0x6f7a48, 1.6); dome: THREE.Mesh; hour = 10.5; rain = 0; cloud = 0.35; m: THREE.ShaderMaterial; drops: THREE.LineSegments; flash = 0;
  constructor(public scene: THREE.Scene, shadow: number) {
    scene.fog = new THREE.Fog('#cfe6f2', 200, 2600); scene.add(this.sun, this.sun.target, this.soft); const s = this.sun.shadow; this.sun.castShadow = shadow > 0; s.mapSize.set(shadow || 512, shadow || 512); const c = s.camera; c.left = c.bottom = -55; c.right = c.top = 55; c.near = 10; c.far = 420; s.bias = -0.0004; s.normalBias = 0.35;
    this.m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { hi: { value: C('#3a88d8') }, lo: { value: C('#cbe5f3') }, sun: { value: new THREE.Vector3() }, sc: { value: C('#fff') }, time: shared.time, cloud: { value: 0.4 }, night: shared.night, lit: { value: 1 } },
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;}',
      fragmentShader: `varying vec3 d;uniform vec3 hi,lo,sun,sc;uniform float time,cloud,night,lit;
float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=0.,s=.5;for(int i=0;i<5;i++){a+=s*n(p);p=p*2.03+vec2(17.,9.);s*=.5;}return a;}
void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(lo,hi,pow(y,.45));float s=max(dot(v,sun),0.);c+=sc*(pow(s,900.)*4.+pow(s,14.)*.16)*lit;
if(night>.05){vec2 q=floor(v.xz/(v.y+.35)*150.);c+=step(.9965,h(q+7.))*night*.8*smoothstep(.05,.3,v.y);}
if(v.y>.01){vec2 p=v.xz/(v.y+.12)*1.5+time*.006;float f=fb(p),g=fb(p+sun.xz*.12);float k=smoothstep(1.-cloud-.18,1.-cloud+.22,f+.12)*smoothstep(.01,.16,v.y);vec3 w=mix(lo*.72,vec3(1.)*mix(.25,1.,1.-night),clamp(.55+(f-g)*2.6,0.,1.));w=mix(w,sc*dot(w,vec3(.33)),.2);c=mix(c,w*mix(1.,.72,smoothstep(.5,1.,cloud)),k*.92);}
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }); this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), this.m); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    const N = 500, p = new Float32Array(N * 6); for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 44, y = Math.random() * 20, z = (Math.random() - 0.5) * 44; p.set([x, y, z, x + 0.06, y + 0.75, z], i * 6); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.drops = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#c9dcea', transparent: true, opacity: 0.45 })); this.drops.frustumCulled = false; this.drops.visible = false; scene.add(this.drops);
  }
  dir = new THREE.Vector3(); private env: THREE.WebGLRenderTarget; private envAt = [-99, 0]; private pm: THREE.PMREMGenerator; private box = new THREE.Scene();
  /** Takes a new picture of the sky for wet roads, windows and paintwork to reflect. */
  reflect(gl: THREE.WebGLRenderer, force = false) {
    if (!force && Math.abs(this.hour - this.envAt[0]) < 0.6 && Math.abs(this.rain - this.envAt[1]) < 0.35) return; this.envAt = [this.hour, this.rain]; this.pm ||= new THREE.PMREMGenerator(gl); if (!this.box.children.length) { const land = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2).translate(0, -1.6, 0), new THREE.MeshBasicMaterial({ color: '#4c5240' })); this.box.add(land); } (this.box.children[0] as THREE.Mesh<any, THREE.MeshBasicMaterial>).material.color.set('#5a5e50').multiplyScalar(0.15 + 0.85 * (1 - shared.night.value)); const d = this.dome.parent; this.box.add(this.dome); const old = this.env; this.env = this.pm.fromScene(this.box, 0, 0.1, 100); d.add(this.dome); this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.55; old?.dispose();
  }
  update(cam: THREE.Vector3, at: THREE.Vector3, dt: number, water: THREE.Mesh) {
    const h = ((this.hour % 24) + 24) % 24; let i = 0; while (DAY[i + 1][0] < h) i++; const a = DAY[i], b = DAY[i + 1], t = (h - a[0]) / (b[0] - a[0]); const u = this.m.uniforms; const gl = smooth(0.1, 0.8, this.rain);
    u.hi.value.copy(a[1]).lerp(b[1], t).lerp(_g.set('#7d8c99').multiplyScalar(0.4 + 0.6 * (1 - shared.night.value)), gl * 0.75); u.lo.value.copy(a[2]).lerp(b[2], t).lerp(_g.set('#b9c4cb').multiplyScalar(0.3 + 0.7 * (1 - shared.night.value)), gl * 0.75); u.sc.value.copy(a[3]).lerp(b[3], t); u.cloud.value = lerp(this.cloud, 0.85, gl); u.lit.value = 1 - gl * 0.95;
    const night = 1 - smooth(5.4, 7.2, h) * (1 - smooth(19.6, 21.4, h)); shared.night.value = night; const day = clamp((h - 5.8) / 15, 0, 1), an = (night > 0.6 ? 0.42 : day) * Math.PI; this.dir.set(Math.cos(an) * 0.8, 0.28 + Math.sin(an) * 0.85, 0.42).normalize(); u.sun.value.copy(this.dir);
    this.sun.color.copy(u.sc.value); this.sun.intensity = 1.25 * lerp(a[4], b[4], t) * (1 - gl * 0.72); this.soft.intensity = 0.72 * lerp(a[5], b[5], t) * (1 + gl * 0.15); this.soft.color.copy(u.hi.value).lerp(_g.set('#ffffff'), 0.62); const f = 110 / 1024; const X = Math.round(at.x / f / 8) * f * 8, Z = Math.round(at.z / f / 8) * f * 8; this.sun.target.position.set(X, at.y, Z); this.sun.position.set(X, at.y, Z).addScaledVector(this.dir, 200);
    const fog = this.scene.fog as THREE.Fog; fog.color.copy(u.lo.value); fog.far = lerp(5200, 1100, gl); fog.near = lerp(260, 40, gl); const w = (water.material as THREE.ShaderMaterial).uniforms; w.sun.value.copy(this.dir); w.sky.value.copy(u.lo.value).lerp(u.hi.value, 0.35); w.bright.value = lerp(1, 0.3, night);
    this.drops.visible = this.rain > 0.15; if (this.drops.visible) { this.drops.position.set(cam.x, cam.y - 8 - ((shared.time.value * 26) % 5), cam.z); (this.drops.material as THREE.LineBasicMaterial).opacity = this.rain * 0.5; } shared.wet.value += (gl - shared.wet.value) * Math.min(1, dt * 0.2);
  }
}
const _g = new THREE.Color();
