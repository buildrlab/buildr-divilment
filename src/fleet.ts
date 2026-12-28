import * as THREE from 'three';
import { unpack } from './unpack';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import url from './fleet/fleet.bin?url';
import list from './fleet/fleet.json';
import { GLOW, shared } from './surface';

/** The detailed vehicles: real modelled bodies, made ready by tools/fleet.py. */
type Part = [number, number, number, number];
type Info = { len: number; wid: number; hgt: number; base: number; front: number; rear: number; parts: Record<string, Part> };
export const FLEET = list as unknown as Record<string, Info>;
const geos: Record<string, Record<string, THREE.BufferGeometry>> = {};
export async function loadFleet() {
  const got = await fetch(url); await MeshoptSimplifier.ready; if (!got.ok) throw new Error('fleet ' + got.status); const z = await unpack(got);
  for (const k in FLEET) { geos[k] = {}; for (const n in FLEET[k].parts) { const [from, v, i, s] = FLEET[k].parts[n], g = new THREE.BufferGeometry(); let at = from;
    // every column is kept on its own, as steps from the row before
    const wide = (out: Float32Array | Uint32Array | Uint16Array, c: number, n: number, k: number, sign: boolean) => { let a = 0; for (let q = 0; q < n; q++) { a = (a + z[at + q] + (z[at + n + q] << 8)) & 65535; out[q * 3 + c] = (sign && a > 32767 ? a - 65536 : a) * k; } at += n * 2; };
    const P = new Float32Array(v * 3), N = new Int8Array(v * 4), C = new Uint8Array(v * 4), I = new Uint16Array(i); for (let c = 0; c < 3; c++) wide(P, c, v, s / 32767, true);
    for (let c = 0; c < 3; c++) { let a = 0; for (let q = 0; q < v; q++) { a = (a + z[at + q]) & 255; N[q * 4 + c] = a; } at += v; } for (let c = 0; c < 4; c++) { for (let q = 0; q < v; q++) C[q * 4 + c] = z[at + q]; at += v; } for (let c = 0; c < 3; c++) wide(I, c, i / 3, 1, false);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('dye', new THREE.BufferAttribute(C, 4, false)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); geos[k][n] = g; } }
}
const HEAD_V = 'attribute vec4 dye;varying vec3 vDye;varying float vKind;varying vec3 vP,vPN;', HEAD_F = 'varying vec3 vDye;varying float vKind;varying vec3 vP,vPN;uniform float night,glow,livery;';
/** One material for a whole vehicle: every corner says what it is made of. */
function metal(colour: string, livery = 0) {
  const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.4, envMapIntensity: 1.15, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.onBeforeCompile = (q) => {
    q.uniforms.night = shared.night; q.uniforms.glow = shared.glow; q.uniforms.livery = { value: livery };
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD_V).replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 sc=dye.rgb/255.;vDye=mix(sc/12.92,pow((sc+.055)/1.055,vec3(2.4)),step(.04045,sc));vKind=dye.a;vP=position;vPN=normal;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD_F).replace('#include <color_fragment>', `float kd=floor(vKind+.5);if(kd>6.5)kd=vKind>7.5?8.:7.;vec3 paint=diffuse;
#ifdef USE_COLOR
paint*=vColor.rgb;
#endif
vec3 base=kd<.5?paint:kd>7.5?paint*(.25+1.1*vDye.g):vDye;
if(livery>.5&&livery<1.5&&kd<.5&&abs(vPN.x)>.55&&vP.y>.5&&vP.y<.79){vec2 c=floor(vec2(vP.z/.38,(vP.y-.5)/.145));base=mod(c.x+c.y,2.)<.5?vec3(.011,.05,.33):vec3(.77,.78,.02);}
diffuseColor.rgb=base;diffuseColor.rgb*=mix(.5,1.,smoothstep(.12,.5,vP.y+(livery<-.5?1.:0.)));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=kd<.5?.2:kd<1.5?.86:kd<2.5?.22:kd<3.5?.2:kd<6.5?.1:.62;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=(kd>2.5&&kd<3.5)?.95:(kd>3.5&&kd<4.5)?.7:0.;')
      .replace('#include <emissivemap_fragment>', 'if(livery<1.5){if(kd>3.5&&kd<4.5)totalEmissiveRadiance+=vec3(1.,.93,.78)*(night*2.6);if(kd>4.5&&kd<5.5)totalEmissiveRadiance+=vec3(.9,.03,.015)*(.06+night*1.3);}' + GLOW);
  };
  m.customProgramCacheKey = () => 'fleet'; return m;
}
const glass = new THREE.MeshStandardMaterial({ color: '#10161a', transparent: true, opacity: 0.66, roughness: 0.04, metalness: 0, envMapIntensity: 1.7, side: THREE.DoubleSide, depthWrite: false }); export { glass as fleetGlass };
const nothing = new THREE.BufferGeometry(); for (const [n, k] of [['position', 3], ['normal', 3], ['dye', 4]] as [string, number][]) nothing.setAttribute(n, new THREE.BufferAttribute(new Float32Array(3 * k), k)); const wheelMat = metal('#ffffff', -1), coats = new Map<string, THREE.Material>(); const coat = (c: string, l: number) => { const k = c + l; if (!coats.has(k)) coats.set(k, metal(c, l)); return coats.get(k); };
const bar = (() => { const g = new THREE.BoxGeometry(1.05, 0.1, 0.26), h = new THREE.BoxGeometry(0.4, 0.105, 0.27); return { g, h, dark: new THREE.MeshStandardMaterial({ color: '#c9ced2', roughness: 0.3 }), blue: new THREE.MeshStandardMaterial({ color: '#0d2f9c', emissive: '#0b37ff', emissiveIntensity: 0.5, roughness: 0.15 }) }; })();
const plates = new Map<string, THREE.Material>(), plateGeo = new THREE.PlaneGeometry(0.52, 0.115);
function plate(t: string) { let m = plates.get(t); if (!m) { const c = document.createElement('canvas'); c.width = 416; c.height = 92; const q = c.getContext('2d'); q.fillStyle = '#eceae3'; q.fillRect(0, 0, 416, 92); q.fillStyle = '#1a3fa0'; q.fillRect(0, 0, 40, 92); q.fillStyle = '#17181c'; q.font = '700 74px "Barlow Condensed",sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(t, 226, 50); q.fillStyle = '#fff'; q.font = '600 26px Barlow,sans-serif'; q.fillText('IRL', 20, 72); const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; plates.set(t, (m = new THREE.MeshStandardMaterial({ map: x, roughness: 0.4 }))); } return m; }
/** Who made the vehicles: name, maker and Sketchfab id. The licence (CC BY 4.0) asks for this to be shown. */
export const MAKERS = [
  ['Gourami - Luxury Saloon', 'ministephen', 'bf29aca039c447ab913608e3f6818875'],
  ['Volvo 240 styled sedan car', 'robinmikart', '66697669831b47cea7874fc8c4544e74'],
  ['Concept Car 039', 'unityfan777', 'f17b9d37e0e34f15b4c2e417a98f5ed6'],
  ['reDESIGN Land Rover Defender 1966', 'unityfan777', '02f808ab848841e8b590d637ecb91e54'],
  ['Tractor', 'sheldon.bean', 'e9e844f2f9364044a181ce8f38a83dc3'],
  ['Quad Bike 3d', 'Deepu.Dra', 'aa9d465112c8419a832f204e0d97fa52'],
  ['Chevrolet Damas', 'own.guest', '70f8556e4b3840e7b975f0e000b54757'],
  ['Ice Cream Van', 'polynoids', '7fd81f080cc348bebb40df06c627b26c'],
  ['indonesian bus Ecoline', 'agungkuncoro13021986', 'fda12812ab1147b79c1a6c7aa3adc5f8'],
  ['Japanese Box Truck (Fictional)', 'Calne', '656908d5ba1d4754850437966f8f0a14'],
  ['Generic Japan pickup', 'DanielZhabotinsky', 'ca1962844c344c048d5dd90d5750a610'],
  ['Plane', 'osmosikum', 'cedc8a07370747f7b0d14400cdf2faf9'],
];
/** The same vehicle in far fewer pieces, with its wheels, its windows and the shade beneath it in one. The corners that are kept are the real ones, so the shape and the shine stay the same. */
/** How many pieces a car in a car park has: close by, further off, then far. */
export const ROWS = [6000, 1800, 600];
const made = new Map<string, THREE.BufferGeometry>();
export function rough(kind: string, rad: number, base: number, goal: number, back = rad) { const key = [kind, rad, base, goal, back].join(); if (!made.has(key)) { const g = simpler(kind, rad, base, goal, back); if (!g) return null; made.set(key, g); } return made.get(key); }
function simpler(kind: string, rad: number, base: number, goal: number, back: number) {
  const k = WEARS[kind], p = k && geos[k]; if (!p) return null; const I = FLEET[k], P: number[] = [], N: number[] = [], D: number[] = [], X: number[] = [];
  for (const [g, dy, dz, dark, part] of [[goal > 3000 ? p.body : p.far || p.body, 0, 0, 0, 0.86], [p.glass, 0, 0, 1, 0.14]] as [THREE.BufferGeometry, number, number, number, number][]) {
    if (!g) continue; const a = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal, d = g.attributes.dye, look = new Float32Array(a.count * 7); for (let i = 0; i < a.count; i++) look.set([n.getX(i), n.getY(i), n.getZ(i), d.getW(i) / 4, d.getX(i) / 255, d.getY(i) / 255, d.getZ(i) / 255], i * 7);
    const all = Uint32Array.from(g.index.array), [ix] = MeshoptSimplifier.simplifyWithAttributes(all, a.array as Float32Array, 3, look, 7, [0.25, 0.25, 0.25, 0.6, 0.3, 0.3, 0.3], null, Math.min(all.length, Math.round(goal * part) * 3), 1, ['Prune', 'Permissive']), to = new Map<number, number>();
    for (const i of ix) { let q = to.get(i); if (q === undefined) { to.set(i, (q = P.length / 3)); P.push(a.getX(i), a.getY(i) + dy, a.getZ(i) + dz); N.push(n.getX(i), n.getY(i), n.getZ(i)); if (dark) D.push(24, 30, 35, 2); else D.push(d.getX(i), d.getY(i), d.getZ(i), d.getW(i)); } X.push(q); }
  }
  // wheels are drawn afresh, since a round thing loses its shape first: a tyre, and a plate as bright as the real one
  for (const [g, dy, dz] of [[p.front, rad, base / 2], [p.rear, back, -base / 2]] as [THREE.BufferGeometry, number, number][]) { if (!g) continue; const a = g.attributes.position; let x1 = 0, x0 = 9, R = 0; const hub = [104, 107, 110, 1]; for (let i = 0; i < a.count; i++) { const x = Math.abs(a.getX(i)), q = Math.hypot(a.getY(i), a.getZ(i)); x1 = Math.max(x1, x); if (q > R) R = q; } for (let i = 0; i < a.count; i++) { const q = Math.hypot(a.getY(i), a.getZ(i)); if (q > R * 0.9) x0 = Math.min(x0, Math.abs(a.getX(i))); }
    const n = goal > 3000 ? 18 : goal > 1000 ? 12 : 8, v = (x: number, y: number, z: number, N0: number[], c: number[]) => { P.push(x, y + dy, z + dz); N.push(...N0); D.push(...c); return P.length / 3 - 1; }, T = [15, 15, 16, 1]; for (const e of [-1, 1]) for (let k = 0; k < n; k++) { const [A, B] = [k, k + 1].map((i) => [Math.cos((i / n) * 6.28319), Math.sin((i / n) * 6.28319)]), face = (q: number[]) => (e > 0 ? X.push(q[0], q[1], q[2]) : X.push(q[0], q[2], q[1])), at = (x: number, r: number, c: number[], C: number[], f: number[]) => v(e * x, C[0] * r, C[1] * r, f, c), S = [e, 0, 0];
      { const q = [at(x1 - 0.02, R, T, A, [0, A[0], A[1]]), at(x1 - 0.02, R, T, B, [0, B[0], B[1]]), at(x0, R, T, B, [0, B[0], B[1]]), at(x0, R, T, A, [0, A[0], A[1]])]; face([q[0], q[2], q[1]]); face([q[0], q[3], q[2]]); }
      { const q = [at(x1, R * 0.68, T, A, S), at(x1 - 0.02, R, T, A, S), at(x1 - 0.02, R, T, B, S), at(x1, R * 0.68, T, B, S)]; face([q[0], q[1], q[2]]); face([q[0], q[2], q[3]]); }
      { const q = [at(x1 - 0.05, 0, hub, A, S), at(x1 - 0.015, R * 0.68, hub, A, S), at(x1 - 0.015, R * 0.68, hub, B, S)]; face(q); } } }
  { const o = P.length / 3, w = I.wid / 2 - 0.08, l = I.len / 2 - 0.1; for (const [x, z] of [[-w, -l], [w, -l], [w, l], [-w, l]]) { P.push(x, 0.035, z); N.push(0, 1, 0); D.push(9, 9, 10, 1); } X.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('dye', new THREE.Float32BufferAttribute(D, 4)); g.setIndex(X); return g;
}
export const roughMat = metal('#ffffff', 2);
/** Puts the lights of a vehicle on, or off when it is parked. */
export function lights(tip: THREE.Object3D, colour: string, on: boolean) { const a = coats.get(colour + 0), b = coat(colour, 2); if (a) tip.traverse((o) => { const m = o as THREE.Mesh; if (m.material === (on ? b : a)) m.material = on ? a : b; }); }
/** Makes the plain shapes one at a time while the title is up, so that nothing waits for them after Play. */
export async function prepare(rows: () => (() => void)[]) { for (const f of [...Object.keys(WEARS).filter((k) => k !== 'plane' && geos[WEARS[k]]?.front).map((k) => () => void plain(k, WEARS[k])), ...rows()]) { await new Promise((r) => setTimeout(r, 30)); f(); } }
/** One of each surface, so that they are ready to draw before the vehicles themselves arrive. */
export function samples() { const g = new THREE.Group(); for (const m of [coat('#ffffff', 0), glass, unseen]) { const q = new THREE.Mesh(nothing, m); q.castShadow = q.receiveShadow = m !== glass; q.frustumCulled = false; g.add(q); } { const q = new THREE.InstancedMesh(nothing, roughMat, 1); q.setColorAt(0, new THREE.Color('#fff')); q.receiveShadow = true; q.frustumCulled = false; g.add(q); } return g; }
const signGeo = new THREE.PlaneGeometry(1.5, 0.22);
/** The lit board over a bus driver's window. */
function sign(t: string) { const k = 'sign' + t; if (!plates.has(k)) { const c = document.createElement('canvas'); c.width = 512; c.height = 76; const q = c.getContext('2d'); q.fillStyle = '#08090a'; q.fillRect(0, 0, 512, 76); q.fillStyle = '#ffb13c'; q.font = '600 52px "Barlow Condensed",sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(t, 256, 41); const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; plates.set(k, new THREE.MeshStandardMaterial({ map: x, emissive: '#ffffff', emissiveMap: x, emissiveIntensity: 0.7, roughness: 0.3 })); } return plates.get(k); }
/** Where the plates go: height, front then rear. */
const AT: Record<string, [number, number]> = { hatch: [0.4, 0.62], saloon: [0.27, 0.42], sport: [0.22, 0.34], jeep: [0.62, 0.62], van: [0.5, 0.72], icecream: [0.52, 0.72], bus: [0.55, 0.8], lorry: [0.55, 0.62], pickup: [0.5, 0.62], fire: [0.6, 0.72] };
/** Which modelled body a vehicle wears. */
export const WEARS: Record<string, string> = { hatch: 'hatch', saloon: 'saloon', garda: 'saloon', sport: 'sport', spud: 'sport', jeep: 'jeep', tractor: 'tractor', quad: 'quad', van: 'van', magpie: 'van', icecream: 'icecream', bus: 'bus', lorry: 'lorry', plane: 'plane', sheep: 'pickup', pope: 'pickup', fire: 'fire' };
/** How far out the bodywork comes in the middle, at one height. */
const found = new Map<string, number>(); function ends(k: string, y: number, e: number, on = 'body') { const key = k + y + e + on; if (!found.has(key)) { const a = geos[k][on].attributes.position.array; let z = 0; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i]) < (on === 'body' ? 0.3 : 0.8) && Math.abs(a[i + 1] - y) < (on === 'body' ? 0.09 : 0.3) && a[i + 2] * e > z) z = a[i + 2] * e; found.set(key, z * e); } return found.get(key); }
const plainer = new Map<string, THREE.BufferGeometry>();
function plain(kind: string, k: string) { if (!plainer.has(k)) plainer.set(k, rough(kind, FLEET[k].front, FLEET[k].base, 2600, FLEET[k].rear)); return plainer.get(k); }
/** A shape that is never seen itself and only throws a shadow: the plain vehicle does that as well as the detailed one. */
const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
export function dressed(kind: string, colour: string, reg = '') {
  const k = WEARS[kind], p = k && geos[k]; if (!p) return null; const paint = coat(colour, kind === 'garda' ? 1 : 0); const body = new THREE.LOD(), near = new THREE.Mesh(p.body, paint), far = new THREE.Mesh(p.far, paint); near.receiveShadow = far.receiveShadow = true; body.addLevel(near, 0, 0.05); body.addLevel(far, 26, 0.05); if (kind !== 'plane' && p.front) { /* beyond this the wheels are part of the shape: Car.fine takes the turning ones away */ const g = plain(kind, k); body.addLevel(new THREE.Mesh(g, paint), 56, 0); body.userData.plain = true; }
  const out: THREE.Object3D[] = [body]; { const c = p.front && kind !== 'plane' ? new THREE.Mesh(plain(kind, k), unseen) : new THREE.Mesh(p.far || p.body, unseen); c.castShadow = true; c.name = 'cast'; out.push(c); } if (p.glass) out.push(new THREE.Mesh(p.glass, glass)); if (kind === 'garda') { const y = FLEET[k].hgt + 0.04, z = -0.25; const a = new THREE.Mesh(bar.g, bar.dark); a.position.set(0, y, z); out.push(a); for (const s of [-1, 1]) { const b = new THREE.Mesh(bar.h, bar.blue); b.position.set(s * 0.34, y + 0.004, z); out.push(b); } }
  const pl = AT[k]; if (pl && reg) for (const e of [1, -1]) { const m = new THREE.Mesh(plateGeo, plate(reg)), y = pl[e > 0 ? 0 : 1]; m.position.set(0, y, ends(k, y, e) + e * 0.012); if (e < 0) m.rotation.y = Math.PI; m.name = 'fine'; out.push(m); }
  if (kind === 'bus') { const m = new THREE.Mesh(signGeo, sign('SLIGEACH  SLIGO')); m.position.set(0, 2.62, ends('bus', 2.62, 1, 'glass') + 0.03); m.rotation.x = -0.1; out.push(m); }
  const wh = [p.front, p.rear].map((g) => { const m = new THREE.Mesh(g || nothing, wheelMat); m.castShadow = kind === 'plane' && !!g; return m; }); return { out, front: wh[0], rear: wh[1] };
}
