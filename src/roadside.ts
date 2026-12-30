import * as THREE from 'three';
import { shared } from './surface';
import type { World } from './data';

/** The faces of the signs at the side of the road, all in one picture: four across and four down. */
export const PLATES = ['30', '40', '50', '60', '80', '100', '120', 'STOP', 'YIELD', 'BUS', 'RED', 'GREEN', 'AMBER', 'BACK', 'ROUND', 'KEEP'];
export function plates() {
  const S = 160, c = document.createElement('canvas'); c.width = c.height = S * 4; const g = c.getContext('2d'), R = S / 2; g.textAlign = 'center'; g.textBaseline = 'middle';
  PLATES.forEach((p, i) => {
    g.save(); g.translate((i % 4) * S + R, Math.floor(i / 4) * S + R); const disc = (r: number, f: string) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }, poly = (n: number, r: number, a: number, f: string) => { g.fillStyle = f; g.beginPath(); for (let k = 0; k < n; k++) g.lineTo(Math.cos(a + (k / n) * 6.28318) * r, Math.sin(a + (k / n) * 6.28318) * r); g.fill(); }, say = (t: string, s: number, f: string, y = 0) => { g.fillStyle = f; g.font = `700 ${s}px Arial, Helvetica, sans-serif`; g.fillText(t, 0, y); };
    if (Number(p)) { disc(R - 2, '#c3121c'); disc(R * 0.78, '#f4f4f0'); say(p, p.length > 2 ? 50 : 66, '#111', -8); say('km/h', 21, '#111', 33); }
    else if (p === 'STOP') { poly(8, R - 1, Math.PI / 8, '#f4f4f0'); poly(8, R - 7, Math.PI / 8, '#c3121c'); say('STOP', 48, '#fff', 3); }
    else if (p === 'YIELD') { poly(3, R * 1.12, Math.PI / 2, '#c3121c'); poly(3, R * 0.72, Math.PI / 2, '#f4f4f0'); say('YIELD', 24, '#111', -13); }
    else if (p === 'BUS') { g.fillStyle = '#f2c21a'; g.fillRect(-R, -R, S, S); g.fillStyle = '#17324f'; g.fillRect(-R + 6, -R + 6, S - 12, S - 12); say('BUS', 44, '#fff', -22); say('STAD', 34, '#f2c21a', 24); }
    else if (p === 'BACK') disc(R, '#8f9599');
    else if (p === 'ROUND' || p === 'KEEP') { disc(R - 2, '#f4f4f0'); disc(R * 0.9, '#1f4f9c'); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 13; const arrow = (x: number, y: number, a: number) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(20, 0); g.lineTo(-10, -20); g.lineTo(-10, 20); g.fill(); g.restore(); }; if (p === 'KEEP') { g.beginPath(); g.moveTo(26, -32); g.lineTo(-16, 18); g.stroke(); arrow(-22, 26, 2.27); } else for (let k = 0; k < 3; k++) { const a = k * 2.0944; g.beginPath(); g.arc(0, 0, 36, a + 0.5, a + 1.7); g.stroke(); arrow(Math.cos(a + 0.4) * 36, Math.sin(a + 0.4) * 36, a + 0.4 - Math.PI / 2); } }
    else { g.fillStyle = '#101214'; g.fillRect(-R, -R, S, S); const at = { RED: 0, AMBER: 1, GREEN: 2 }[p]; ['#ff2a1c', '#ffae1a', '#2dff8a'].forEach((f, k) => { g.fillStyle = k === at ? f : ['#2a0c0a', '#2a1e08', '#0a2416'][k]; g.beginPath(); g.arc(0, (k - 1) * 50, 21, 0, 7); g.fill(); }); }
    g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Where one face lies in the picture, as u0, v0, u1, v1. */
export function plateAt(p: string) { const i = PLATES.indexOf(p), x = i % 4, y = Math.floor(i / 4), e = 0.004; return [x / 4 + e, 1 - (y + 1) / 4 + e, (x + 1) / 4 - e, 1 - y / 4 - e]; }
/** Traffic lights change by the clock: the two ways across a junction take turns. */
export function lightNow(time: number, phase: number) { const t = (time + (phase ? 16 : 0)) % 32; return t < 13 ? 'GREEN' : t < 15 ? 'AMBER' : 'RED'; }

/** Cat's eyes: small glass studs in the middle and along the edges of the main roads, which throw a car's own lights back at the driver. */
export class Studs {
  points: THREE.Points; private n = 420; private at = new Float32Array(this.n * 3); private hue = new Float32Array(this.n); private x = 1e9; private z = 1e9; private car = { value: new THREE.Vector4(0, 0, 0, 0) }; private from = { value: new THREE.Vector3() };
  constructor(private w: World, scene: THREE.Scene) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.at, 3)); g.setAttribute('hue', new THREE.BufferAttribute(this.hue, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { night: shared.night, car: this.car, from: this.from, tall: { value: 1 } }, vertexShader: `attribute float hue;uniform vec4 car;uniform vec3 from;uniform float night,tall;varying vec3 c;void main(){vec3 d=position-from;float l=length(d);d/=max(l,.1);float k=smoothstep(.72,.97,dot(d.xz,car.xy))*car.z*night*smoothstep(150.,60.,l)*smoothstep(3.,9.,l);c=mix(vec3(5.,5.2,5.4),vec3(5.5,2.7,.35),hue)*k;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=k>.01?projectionMatrix*p:vec4(2.,2.,2.,1.);gl_PointSize=clamp(tall*.23/max(-p.z,1.),1.6,9.);}`, fragmentShader: 'varying vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c*pow(max(0.,1.-r),1.3),1.);}' });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.onBeforeRender = (gl) => { m.uniforms.tall.value = (gl.getRenderTarget()?.height || gl.domElement.height); }; scene.add(this.points);
  }
  /** `yaw` is which way the lights point; `on` is whether there are any. */
  tick(x: number, y: number, z: number, yaw: number, on: boolean) {
    this.points.visible = on && shared.night.value > 0.15; if (!this.points.visible) return; this.car.value.set(Math.sin(yaw), Math.cos(yaw), 1, 0); this.from.value.set(x, y + 0.7, z); if (Math.hypot(x - this.x, z - this.z) < 25) return; this.x = x; this.z = z;
    let k = 0; const w = this.w, near = new Set<any>(); for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (const q of w.roads.at(x + i * 40, z + j * 40) || []) near.add(q.e);
    for (const e of near) { if (e.cls > 3 || e.town >= 0 || e.round) continue; const half = e.w / 2; for (let s = 6; s < e.len - 4 && k < this.n - 3; s += 12) { const q = w.point(e, s); if (Math.hypot(q.x - x, q.z - z) > 165) continue; for (const o of e.cls <= 2 ? [0, half - 0.2, 0.2 - half] : [0]) { if (!o && e.oneway) continue; const X = q.x - q.dz * o, Z = q.z + q.dx * o; this.at.set([X, w.floor(X, Z, q.y + 1) + 0.09, Z], k * 3); this.hue[k++] = o ? 1 : 0; } } }
    const g = this.points.geometry; g.setDrawRange(0, k); g.attributes.position.needsUpdate = g.attributes.hue.needsUpdate = true;
  }
}
