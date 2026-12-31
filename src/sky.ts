import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { shared } from './scenery';
import { clamp, lerp, smooth } from './util';
import dayUrl from './skies/day.webp?url';
import goldUrl from './skies/gold.webp?url';
import greyUrl from './skies/grey.webp?url';
import SEEN from './skies/sky.json';
const photo = {} as Record<'day' | 'gold' | 'grey', THREE.Texture>, blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
/** The photographed skies: fair, evening and wet. The sun is in the middle of each. */
export async function loadSkies() {
  await Promise.all(([['day', dayUrl], ['gold', goldUrl], ['grey', greyUrl]] as const).map(async ([k, u]) => { const t = await new THREE.TextureLoader().loadAsync(u); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; photo[k] = t; }));
}
/** Unpacks a sky away from the picture being drawn, and hands it over when it is ready. */
function fetchSky(k: 'day' | 'gold' | 'grey', then: (t: THREE.Texture) => void) {
  const was = photo[k], plain = () => then(was); if (typeof createImageBitmap !== 'function') return plain();
  createImageBitmap(was.userData.raw || was.image, { imageOrientation: 'flipY', premultiplyAlpha: 'none' }).then((b) => { const t = new THREE.Texture(b as any); t.userData.raw = was.userData.raw || was.image; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; /* the unpacked picture is large: let it go once it is on the graphics chip */ t.onUpdate = () => { b.close(); t.onUpdate = null; }; then(t); }, plain);
}
const C = (h: string) => new THREE.Color(h);
/** Colours through the day: hour, high sky, low sky, sun, sun strength, soft light strength. */
const DAY: [number, THREE.Color, THREE.Color, THREE.Color, number, number][] = [
  [0, C('#04070f'), C('#121a28'), C('#9db4dc'), 0.7, 0.95], [5, C('#0b1424'), C('#333c4c'), C('#a9b8d8'), 0.7, 0.98], [6.6, C('#46688f'), C('#d9b79c'), C('#ffc391'), 1.6, 1.1], [8.5, C('#3f74ae'), C('#c3d3dc'), C('#ffeed6'), 2.8, 1.6], [14, C('#3a72b0'), C('#bfd2dd'), C('#fff3e2'), 3.1, 1.7], [18, C('#41699c'), C('#d5cdb8'), C('#ffe0b8'), 2.7, 1.5], [20, C('#37496c'), C('#cf9f7c'), C('#ffb888'), 1.7, 1.1], [21.4, C('#0d1626'), C('#3a4150'), C('#a2b0d2'), 0.75, 1.0], [24, C('#04070f'), C('#121a28'), C('#9db4dc'), 0.7, 0.95]];
export class Sky {
  sun = new SunLight(0xffffff, 3); soft = new THREE.HemisphereLight(0xffffff, 0x6f7a48, 1.6); dome: THREE.Mesh; hour = 10.5; rain = 0; cloud = 0.35; m: THREE.ShaderMaterial; drops: THREE.LineSegments; flash = 0;
  constructor(public scene: THREE.Scene, shadow: number) {
    scene.fog = new THREE.Fog('#cfe6f2', 200, 2600); scene.add(this.sun, this.soft); const s = this.sun.shadow; this.sun.castShadow = shadow > 0; s.mapSize.set(shadow || 512, shadow || 512); const c = s.camera; c.near = 1; c.far = 170; /* the sharp half of the shadow picture is kept for the ground close by */ Object.defineProperty((s as any)._cascadeSplits, 1, { get: () => 19, set: () => {} }); s.bias = -0.00025; s.normalBias = 0.03; s.radius = 1.4; this.spare();
    this.m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { hi: { value: C('#3a88d8') }, lo: { value: C('#cbe5f3') }, sun: { value: new THREE.Vector3() }, sc: { value: C('#fff') }, time: shared.time, cloud: { value: 0.4 }, night: shared.night, lit: { value: 1 }, day: { value: photo.day }, gold: { value: photo.gold }, grey: { value: photo.grey }, mixd: { value: new THREE.Vector3(1, 0, 0) } },
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;}',
      fragmentShader: `varying vec3 d;uniform vec3 hi,lo,sun,sc;uniform float time,cloud,night,lit;uniform sampler2D day,gold,grey;uniform vec3 mixd;
float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=0.,s=.5;for(int i=0;i<5;i++){a+=s*n(p);p=p*2.03+vec2(17.,9.);s*=.5;}return a;}
vec3 ph(sampler2D t,vec2 p,float drift){return textureLod(t,vec2(p.x+drift,p.y),0.).rgb;}
void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec2 p=vec2(.5+(atan(v.z,v.x)-atan(sun.z,sun.x))/6.2831853,.004+.992*asin(min(y,1.))/1.5707963);vec3 c=vec3(0.);
if(mixd.x>.01){vec3 q=ph(day,p,0.);float l=dot(q,vec3(.25,.65,.1));q=mix(vec3(l),q,.8)*vec3(1.04,1.05,1.);c+=q*mixd.x*1.18;}if(mixd.y>.01)c+=ph(gold,p,0.)*mixd.y*1.1;if(mixd.z>.01)c+=ph(grey,p,time*.00012)*mixd.z*.95;
float l=dot(c,vec3(.25,.65,.1));c*=1.+1.6*smoothstep(.72,1.15,l)*(1.-night);float s=max(dot(v,sun),0.);c+=sc*(pow(s,700.)*2.5+pow(s,18.)*.1)*lit*(1.-night*.9);
if(night>.02){c=mix(c,vec3(dot(c,vec3(.33)))*vec3(.045,.06,.1)+vec3(.0015,.002,.004),night);vec2 g=v.xz/(v.y+.35)*170.,q=floor(g),f=fract(g)-.5;float k=h(q+7.);c+=step(.994,k)*(1.-smoothstep(.0,.32,length(f)))*(.35+fract(k*900.)*.9)*night*(1.-mixd.z)*smoothstep(.05,.3,v.y)*(1.-smoothstep(.25,.6,l));}
c=mix(lo,c,smoothstep(0.,.045,v.y));
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }); this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), this.m); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    const N = 1500, p = new Float32Array(N * 6); for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 44, y = Math.random() * 20, z = (Math.random() - 0.5) * 44; p.set([x, y, z, x + 0.035, y + 0.4 + Math.random() * 0.2, z], i * 6); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.drops = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#c9dcea', transparent: true, opacity: 0.45 })); this.drops.frustumCulled = false; this.drops.visible = false; scene.add(this.drops);
  }
  private armed = false; private skip = false; private seen = new THREE.Vector3(1e9, 0, 0); private looked = new THREE.Vector3(); private ahead = new THREE.Vector3(); /** every shadow drawn afresh in every picture */ thrifty = true;
  /** Far shadows, past the first 19 m, are half of all the drawing and hardly move, so they are drawn in every second picture and kept for the one between. The renderer asks how many parts of the shadow picture to draw, clears it, and draws them: on a turn off it is told one, and may only clear that one. */
  private spare() {
    const s = this.sun.shadow as any, count = s.getViewportCount.bind(s), fit = s.updateMatrices.bind(s), kept = new THREE.Matrix4();
    s.getViewportCount = () => { if (!this.armed) return count(); this.armed = false; return this.skip ? 1 : count(); };
    s.updateMatrices = (l: any, c: any) => { if (this.skip) kept.copy(s._matrices[1]); fit(l, c); if (this.skip) { s._matrices[1].copy(kept); this.skip = false; } };
  }
  /** The shadow picture, made here so that it takes a quarter of the memory: only its depth is ever looked at, and sixteen bits are plenty over 170 m. */
  private sheet(gl: THREE.WebGLRenderer) {
    if (!this.sun.castShadow || !gl.shadowMap.enabled || (gl.shadowMap.type !== THREE.PCFShadowMap && gl.shadowMap.type !== THREE.BasicShadowMap)) return null; const soft = gl.shadowMap.type === THREE.PCFShadowMap; const s = this.sun.shadow as any, e = s.getFrameExtents(), W = s.mapSize.x * e.x, H = s.mapSize.y * e.y; if (Math.max(W, H) > gl.capabilities.maxTextureSize) return null;
    const m = new THREE.WebGLRenderTarget(W, H, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), d = new THREE.DepthTexture(W, H, THREE.UnsignedShortType); d.format = THREE.DepthFormat; d.compareFunction = soft ? THREE.LessEqualCompare : null; d.minFilter = d.magFilter = soft ? THREE.LinearFilter : THREE.NearestFilter; m.depthTexture = d; s.map = m; s.camera.updateProjectionMatrix(); return m;
  }
  /** skies being unpacked */ private due: Record<string, boolean> = {};
  /** Called just before the world is drawn. */
  ready(gl: THREE.WebGLRenderer, cam: THREE.Camera, cars: { x: number; z: number; speed: number }[]) {
    const s = this.sun.shadow as any, m = s.map || this.sheet(gl); this.armed = this.skip = false; if (!this.sun.castShadow || !gl.shadowMap.enabled || !gl.shadowMap.autoUpdate || !m) return; cam.getWorldDirection(this.ahead); /* the shadow under a moving car would shake */ const busy = cars.some((c) => { if (c.speed < 1.5) return false; const x = c.x - cam.position.x, z = c.z - cam.position.z, u = x * this.ahead.x + z * this.ahead.z; return u > 12 && u < 90 && Math.abs(x * this.ahead.z - z * this.ahead.x) < u * 1.2 + 6; }); const off = this.thrifty && !busy && this.seen.x < 1e8 && this.seen.distanceTo(cam.position) < 3 && this.looked.dot(this.ahead) > 0.997; this.armed = true; this.skip = off; m.scissor.set(0, 0, s.mapSize.x, s.mapSize.y); m.scissorTest = off; if (off) this.seen.x = 1e9; else { this.seen.copy(cam.position); this.looked.copy(this.ahead); }
  }
  dir = new THREE.Vector3(); private env: THREE.WebGLRenderTarget; private envAt = [-99, 0]; private pm: THREE.PMREMGenerator; private box = new THREE.Scene();
  /** Takes a new picture of the sky for wet roads, windows and paintwork to reflect. */
  reflect(gl: THREE.WebGLRenderer, force = false) {
    if (!force && Math.abs(this.hour - this.envAt[0]) < 0.6 && Math.abs(this.rain - this.envAt[1]) < 0.35) return; this.envAt = [this.hour, this.rain]; this.pm ||= new THREE.PMREMGenerator(gl); if (!this.box.children.length) { const land = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2).translate(0, -1.6, 0), new THREE.MeshBasicMaterial({ color: '#4c5240' })); this.box.add(land); } (this.box.children[0] as THREE.Mesh<any, THREE.MeshBasicMaterial>).material.color.set('#5a5e50').multiplyScalar(0.15 + 0.85 * (1 - shared.night.value)); const d = this.dome.parent; this.box.add(this.dome); const old = this.env; this.env = this.pm.fromScene(this.box, 0, 0.1, 100); d.add(this.dome); this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.72; old?.dispose();
  }
  update(cam: THREE.Vector3, at: THREE.Vector3, dt: number, water: THREE.Mesh) {
    const h = ((this.hour % 24) + 24) % 24; let i = 0; while (DAY[i + 1][0] < h) i++; const a = DAY[i], b = DAY[i + 1], t = (h - a[0]) / (b[0] - a[0]); const u = this.m.uniforms; const gl = smooth(0.1, 0.8, this.rain);
    u.hi.value.copy(a[1]).lerp(b[1], t).lerp(_g.set('#7d8c99').multiplyScalar(0.4 + 0.6 * (1 - shared.night.value)), gl * 0.75); u.lo.value.copy(a[2]).lerp(b[2], t).lerp(_g.set('#b9c4cb').multiplyScalar(0.3 + 0.7 * (1 - shared.night.value)), gl * 0.75); u.sc.value.copy(a[3]).lerp(b[3], t); u.cloud.value = lerp(this.cloud, 0.85, gl); u.lit.value = 1 - gl * 0.95;
    const night = 1 - smooth(5.4, 7.2, h) * (1 - smooth(19.6, 21.4, h)); shared.night.value = night; const day = clamp((h - 5.8) / 15, 0, 1), an = (night > 0.6 ? 0.42 : day) * Math.PI; this.dir.set(Math.cos(an) * 0.8, 0.16 + Math.sin(an) * 0.6, 0.5).normalize(); u.sun.value.copy(this.dir);
    const gold = (1 - smooth(6.4, 8.6, h) * (1 - smooth(17.6, 19.6, h))) * (1 - gl); u.mixd.value.set((1 - gold) * (1 - gl), gold, gl); /* a sky that isn't showing gives back its room on the graphics chip */ for (const [k, v] of [['day', u.mixd.value.x], ['gold', u.mixd.value.y], ['grey', u.mixd.value.z]] as const) {
      const on = v > 0.002, has = u[k].value !== blank; if (!on) { this.due[k] = false; if (has) { u[k].value = blank; photo[k].dispose(); } continue; } if (has || (this.due[k] && v < 0.12)) continue;
      /* it creeps in: there is time to unpack it. A sudden jump of the clock can't wait */ if (v < 0.12) { this.due[k] = true; fetchSky(k, (t) => { if (!this.due[k]) { if (t !== photo[k]) (t.image as any)?.close?.(); return; } this.due[k] = false; photo[k] = t; u[k].value = t; }); continue; }
      this.due[k] = false; const raw = photo[k].userData.raw; if (raw) { photo[k].image = raw; photo[k].flipY = true; photo[k].needsUpdate = true; } u[k].value = photo[k]; } const mixed = (o: THREE.Color, k: 'low' | 'high') => { const [a, b, c] = [SEEN.day[k], SEEN.gold[k], SEEN.grey[k]], m = u.mixd.value; o.setRGB(a[0] * m.x + b[0] * m.y + c[0] * m.z, a[1] * m.x + b[1] * m.y + c[1] * m.z, a[2] * m.x + b[2] * m.y + c[2] * m.z); _g.setRGB(0.0035, 0.0048, 0.008); return o.lerp(_g, night); }; mixed(u.lo.value, 'low').multiplyScalar(lerp(1.12, 1, night)); mixed(u.hi.value, 'high'); this.sun.color.copy(u.sc.value); this.sun.intensity = 2.25 * lerp(a[4], b[4], t) * (1 - gl * 0.72); this.soft.intensity = 0.42 * lerp(a[5], b[5], t) * (1 + gl * 0.15); this.soft.color.copy(u.hi.value).lerp(_g.set('#ffffff'), 0.62); this.sun.position.copy(this.dir).multiplyScalar(100);
    const fog = this.scene.fog as THREE.Fog; /* hills far off turn blue on a clear day */ fog.color.copy(u.lo.value).lerp(u.hi.value, 0.42 * (1 - gl) * (1 - this.rain)); fog.far = lerp(lerp(21000, 2600, gl), 640, this.rain); fog.near = lerp(lerp(260, 40, gl), 12, this.rain); const w = (water.material as THREE.ShaderMaterial).uniforms; w.sun.value.copy(this.dir); w.day.value = u.day.value; w.gold.value = u.gold.value; w.grey.value = u.grey.value; w.mixd.value.copy(u.mixd.value); w.sky.value.copy(u.lo.value).lerp(u.hi.value, 0.35); w.bright.value = lerp(1, 0.3, night);
    this.drops.visible = this.rain > 0.15; if (this.drops.visible) { this.drops.position.set(cam.x, cam.y - 8 - ((shared.time.value * 26) % 5), cam.z); (this.drops.material as THREE.LineBasicMaterial).opacity = this.rain * 0.3; } shared.wet.value += (gl - shared.wet.value) * Math.min(1, dt * 0.2);
  }
}
const _g = new THREE.Color();
