import * as THREE from 'three';
import info from './folk/horse.json';
import url from './folk/horse.bin?url';
import coatUrl from './folk/horse.webp?url';
import assInfo from './folk/donkey.json';
import assUrl from './folk/donkey.bin?url';
import assCoat from './folk/donkey.webp?url';
import { clamp, ease, lerp } from './util';

/** Coats, by the colour each is known by on the map: bay, the grey of a Connemara pony, chestnut and near black. */
export const COATS: Record<string, [number, number[]]> = { '#6b4630': [0, [1.7, 1.55, 1.4]], '#d9d7d0': [1, [1, 1, 1]], '#93532c': [0, [3.1, 2.1, 1.35]], '#2b2423': [0, [0.62, 0.62, 0.66]] };
/** Donkeys: grey, brown, nearly black and the pale grey of an old one. */
export const HIDES: Record<string, number[]> = { '#8d8078': [1.55, 1.5, 1.45], '#6d5644': [1.25, 1.02, 0.82], '#3a322e': [0.62, 0.58, 0.56], '#c2b9ae': [2.7, 2.65, 2.55] };
type Bones = [string, number, number, number, number][]; type Breed = { geo: THREE.BufferGeometry; bones: Bones; coats: THREE.Texture[]; ass: boolean }; let pony: Breed = null, ass: Breed = null; const mats = new Map<string, THREE.Material>();
export const horses = {
  async load() {
    const one = async (url: string, coatUrl: string, info: { v: number; i: number; bones: any }, ass: boolean): Promise<Breed> => {
    const [raw, sheet] = await Promise.all([fetch(url).then((r) => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(coatUrl)]); let o = 0; const nv = info.v, next = (n: number) => { const a = o; o += n + (-n & 3); return a; };
    const P = new Int16Array(raw, next(nv * 6), nv * 3), U = new Uint16Array(raw, next(nv * 4), nv * 2), I = new Uint16Array(raw, next(info.i * 2), info.i), N = new Int8Array(raw, next(nv * 3), nv * 3), J = new Uint8Array(raw, next(nv * 4), nv * 4), W = new Uint8Array(raw, next(nv * 4), nv * 4);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P, (v) => v / 8192), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4);
    const coats = (ass ? [0] : [0, 1]).map((k) => { const t = k ? sheet.clone() : sheet; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (!ass) t.repeat.set(0.5, 1); t.offset.set(k * 0.5, 0); t.needsUpdate = true; return t; }); return { geo: g, bones: info.bones, coats, ass }; };
    [pony, ass] = await Promise.all([one(url, coatUrl, info, false), one(assUrl, assCoat, assInfo, true)]);
  },
  get here() { return !!pony; },
};
const leather = new THREE.MeshStandardMaterial({ color: '#3a2215', roughness: 0.55 }), strap = new THREE.MeshStandardMaterial({ color: '#1d1411', roughness: 0.6 }), steel = new THREE.MeshStandardMaterial({ color: '#b9bec2', roughness: 0.3, metalness: 0.9 }), cloth = new Map<string, THREE.Material>();
/** Four beats. When each foot comes down, as a part of the stride: near hind, off hind, near fore, off fore. */
const BEAT = { walk: [0, 0.5, 0.25, 0.75], trot: [0, 0.5, 0.5, 0], run: [0, 0.12, 0.4, 0.55] }, V3 = new THREE.Vector3(), Q3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export class Mount {
  g = new THREE.Group(); private b: Record<string, THREE.Bone> = {}; private rest: Record<string, THREE.Vector3> = {}; private ph = Math.random(); private t = Math.random() * 30; private v = 0; private fly = 0; private lead = 1; /** how far the back has risen, and tipped */ rise = 0; tip = 0; /** a foot has come down */ beat = 0; private rein: THREE.Mesh[] = []; private graze = Math.random();
  /** a donkey: ears laid back when it is cross, and its feet dug in when it will not go */ ears = 0; dig = 0; private ass = false;
  constructor(colour: string, cloth_ = '#7a1f28', donkey = false) {
    if (!pony) return; const { geo, bones: BONES, coats } = donkey ? ass : pony; this.ass = donkey; const K = donkey ? 0.78 : 1; const [k, tint] = donkey ? [0, HIDES[colour] || HIDES['#8d8078']] : COATS[colour] || COATS['#6b4630']; let m = mats.get(colour); if (!m) mats.set(colour, (m = new THREE.MeshStandardMaterial({ map: coats[k], color: new THREE.Color(...tint as [number, number, number]), roughness: 0.62 })));
    const list = BONES.map(([n, p, x, y, z]) => { const b = new THREE.Bone(), a = p < 0 ? [0, 0, 0] : BONES[p].slice(2) as number[]; b.position.set(x - a[0], y - a[1], z - a[2]); this.b[n] = b; this.rest[n] = b.position.clone(); return b; }); BONES.forEach(([, p], i) => { if (p >= 0) list[p].add(list[i]); });
    const s = new THREE.SkinnedMesh(geo, m); s.add(list[0]); s.updateMatrixWorld(true); s.bind(new THREE.Skeleton(list)); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; this.g.add(s);
    // saddle, cloth, girth, stirrups and bridle
    const on = (bone: string, g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const o = BONES.find((q) => q[0] === bone), h = pony.bones.find((q) => q[0] === bone), q = new THREE.Mesh(g, mat); /* made to fit the pony: a donkey's is smaller */ if (bone === 'Head') q.position.set(-o[2], -o[3], -o[4]); else { q.position.set((x - h[2]) * K, (y - h[3]) * K, (z - h[4]) * K + (donkey ? 0.14 : 0)); q.scale.setScalar(K); } q.castShadow = true; this.b[bone].add(q); return q; };
    const bent = (len: number, wide: number, r: number, thick: number) => { const G = new THREE.CylinderGeometry(r, r, len, 24, 6, true, -wide, wide * 2).rotateX(Math.PI / 2), H = G.attributes.position; void thick; return [G, H] as const; };
    let c = cloth.get(cloth_); if (!c) cloth.set(cloth_, (c = new THREE.MeshStandardMaterial({ color: cloth_, roughness: 0.95, side: THREE.DoubleSide })));
    { const [G, H] = bent(0.62, 1.75, 0.345, 0); for (let i = 0; i < H.count; i++) { const x = H.getX(i), y = H.getY(i), z = H.getZ(i); /* a cylinder lying along the back, with the opening below */ H.setXYZ(i, x * 0.98, y * 1.02, z); } G.computeVertexNormals(); G.rotateZ(0); on('Spine1', orient(G), c, 0, 1.17, 0.03); }
    { const g = new THREE.SphereGeometry(0.2, 20, 14), H = g.attributes.position; for (let i = 0; i < H.count; i++) { const x = H.getX(i), y = H.getY(i), z = H.getZ(i), u = z / 0.2; H.setXYZ(i, x * (1.02 - 0.22 * u), y * 0.32 + 0.055 * u * u - x * x * 1.4, z * 1.35); } g.computeVertexNormals(); const q = on('Spine1', g, leather, 0, 1.5, 0.0); q.rotation.x = 0.1; }
    for (const e of [-1, 1]) { const flap = new THREE.SphereGeometry(0.2, 16, 12).scale(0.09, 1.1, 0.72); const f = on('Spine1', flap, leather, e * 0.335, 1.24, 0.08); f.rotation.z = e * 0.1; const st = on('Spine1', new THREE.BoxGeometry(0.012, 0.46, 0.028), strap, e * 0.375, 1.0, 0.12); st.rotation.z = e * 0.02; on('Spine1', new THREE.TorusGeometry(0.05, 0.008, 8, 18), steel, e * 0.36, 0.74, 0.12); }
    on('Spine1', new THREE.TorusGeometry(0.335, 0.018, 8, 36).scale(0.96, 1.08, 2.2), strap, 0, 1.12, 0.2);
    for (const [y, z, tilt] of donkey ? [[1.13, 1.12, 0.75], [1.235, 0.96, -0.3]] : [[1.655, 1.3, 0.75], [1.745, 1.1, -0.3]]) on('Head', girdle(geo, y, z, tilt), strap, 0, 0, 0);
    for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 5).translate(0, 0.5, 0), strap); this.rein.push(r); this.g.add(r); }
  }
  /** v is how fast it goes, up how fast it rises while it is off the ground. ridden keeps its head up. */
  pose(dt: number, v: number, air: boolean, up: number, turn: number, ridden: boolean) {
    const B = this.b; if (!B.Pelvis) return; this.t += dt; this.v = ease(this.v, v, 9, dt); this.fly = ease(this.fly, air ? 1 : 0, air ? 14 : 9, dt); const a = Math.abs(this.v), go = clamp(a / 0.7, 0, 1), w1 = clamp((a - 2) / 1.2, 0, 1), w2 = clamp((a - 5.2) / 2, 0, 1);
    // how far each stride goes, so that a foot on the ground stays where it is
    const reach = lerp(lerp(0.3, 0.42, w1), lerp(0.55, 0.68, clamp((a - 7) / 8, 0, 1)), w2), duty = lerp(lerp(0.62, 0.46, w1), lerp(0.36, 0.27, clamp((a - 7) / 8, 0, 1)), w2), long = (2 * reach * (this.ass ? 0.88 : 1.12)) / duty; const was = this.ph; this.ph = (this.ph + ((this.v * dt) / long) * (1 - this.fly) + 1) % 1; const p = this.ph; this.beat = 0; if (go > 0.5 && !air) for (const k of w2 > 0.5 ? BEAT.run : BEAT.trot) if (k !== undefined && (p - k + 1) % 1 < (was - k + 1) % 1 && dt > 0) this.beat = 1;
    const leg = (i: number, fore: boolean, s: string) => {
      const at = lerp(lerp(BEAT.walk[i], BEAT.trot[i] === 0 && BEAT.walk[i] > 0.6 ? 1 : BEAT.trot[i], w1), BEAT.run[i] + (BEAT.trot[i] === 0 && BEAT.walk[i] > 0.6 ? 0 : 0), w2); let q = (p - at + 2) % 1, th: number, fold: number; if (q < duty) { th = lerp(reach, -reach, q / duty); fold = 0; } else { const u = (q - duty) / (1 - duty); th = lerp(-reach, reach, u * u * (3 - 2 * u)); fold = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.08)), 1.3); }
      th *= go; fold *= go * lerp(0.6, 1, Math.max(w1, w2)); const J = this.fly, late = clamp(0.5 - up / 14, 0, 1);
      if (fore) { const Th = lerp(th, lerp(0.75, 0.55, late), J), F = lerp(fold, lerp(1.25, 0.1, late * late), J); B[s + 'UpperArm'].rotation.x = -Th * 0.72 - F * 0.35; B[s + 'Forearm'].rotation.x = -Th * 0.28 - F * 0.35 + 0; B[s + 'Hand'].rotation.x = F * 1.55; B[s + 'Finger0'].rotation.x = F * 0.6 - (q < duty ? 0.25 * go * Math.sin((q / duty) * Math.PI) * (1 - J) : 0); }
      else { const Th = lerp(th, lerp(-0.55, 0.35, late), J), F = lerp(fold, lerp(0.15, 0.85, late), J); B[s + 'Thigh'].rotation.x = -Th * 0.95 - F * 0.45; B[s + 'Calf'].rotation.x = F * 0.95 + Math.max(0, -Th) * 0.1; B[s + 'Foot'].rotation.x = -F * 0.95 - Math.max(0, -Th) * 0.12 + 0.0; B[s + 'Toe0'].rotation.x = F * 1.0 + Math.max(0, -Th) * 0.35; }
    }; leg(0, false, 'L_'); leg(1, false, 'R_'); leg(2, true, 'L_'); leg(3, true, 'R_'); const D = this.dig; if (D > 0.01) for (const s of ['L_', 'R_']) { B[s + 'UpperArm'].rotation.x -= 0.34 * D; B[s + 'Thigh'].rotation.x -= 0.24 * D; B[s + 'Calf'].rotation.x += 0.1 * D; }
    const c = p * Math.PI * 2, bob = go * (1 - this.fly) * (w2 > 0 ? lerp(Math.cos(c * 2) * 0.035 * w1, Math.sin(c - 0.6) * 0.055, w2) : Math.cos(c * 2) * lerp(0.012, 0.035, w1)), rock = go * (1 - this.fly) * w2 * Math.sin(c + 0.7) * 0.075; this.rise = bob; this.tip = rock;
    const breathe = Math.sin(this.t * 1.4) * 0.004 * (1 - go); B.Pelvis.position.y = this.rest.Pelvis.y + bob + breathe; B.Pelvis.rotation.x = rock; B.Spine.rotation.x = -rock * 0.5; B.Spine1.rotation.x = -rock * 0.25; B.Spine2.rotation.y = -turn * 0.05; if (this.ass) { const flick = Math.max(0, Math.sin(this.t * 2.3 + this.graze * 9) - 0.93) * 6; for (const [n, q] of [['Ear_L', 1], ['Ear_R', -1]] as const) { B[n].rotation.x = -this.ears * 1.15 - (q > 0 ? flick : 0) - go * 0.15; B[n].rotation.z = -q * this.ears * 0.25; } } const eat = ridden ? 0 : clamp(Math.sin(this.t * 0.16 + this.graze * 6) * 3, 0, 1) * (1 - go), nod = go * (w2 > 0.5 ? Math.sin(c + 1.6) * 0.1 : Math.cos(c * 2) * 0.045) + this.fly * -0.1;
    B.Neck.rotation.set(eat * 0.85 + nod * 0.5 + a * 0.012, -turn * 0.12, 0); B.Neck1.rotation.set(eat * 0.55 + nod * 0.5 + a * 0.01, -turn * 0.12 + Math.sin(this.t * 0.37) * 0.12 * (1 - go), 0); B.Neck2.rotation.set(eat * 0.45 + a * 0.004, -turn * 0.08, 0); B.Neck.rotation.x -= D * 0.3; B.Neck1.rotation.y += Math.sin(this.t * 7) * 0.12 * D; B.Head.rotation.x = D * 0.3 - eat * 0.35 - nod * 0.6 - a * 0.014 + Math.sin(this.t * 3.1) * 0.03 * eat; const sw = Math.sin(this.t * 1.7) * 0.18 * (1 - go * 0.6);
    B.Tail.rotation.set(-0.02 * a - 0.75 + 0.42 * clamp(a / 9, 0, 1), sw * 0.5, 0); B.Tail1.rotation.set(-0.55 + 0.2 * clamp(a / 9, 0, 1) + bob * 3, sw, 0); B.Tail2.rotation.set(-0.35 + 0.05 * clamp(a / 9, 0, 1) + bob * 5, sw * 1.2, 0);
    // the reins run from the bit to the rider's hands, or lie on the neck
    this.g.updateMatrixWorld(true); const inv = this.g.matrixWorld.clone().invert(), put = (o: THREE.Vector3, bone: string, x: number, y: number, z: number) => o.set(x, y, z).applyMatrix4(B[bone].matrixWorld).applyMatrix4(inv);
    const A = this.ass; this.rein.forEach((r, i) => { const s = i < 3 ? 1 : -1, k = i % 3; const at = (o: THREE.Vector3, n: number) => { if (n === 0) put(o, 'Head', s * (A ? 0.085 : 0.1), A ? -0.17 : -0.21, A ? 0.17 : 0.15); else if (n === 1) put(o, 'Neck2', s * (A ? 0.11 : 0.132), A ? 0.04 : 0.055, A ? 0.1 : 0.135); else if (n === 2) put(o, 'Neck1', s * (A ? 0.13 : 0.172), A ? 0.24 : 0.385, 0.08); else if (ridden) o.set(s * 0.07, (A ? 1.29 : 1.62) + bob, 0.27); else put(o, 'Neck1', s * 0.02, A ? 0.31 : 0.5, -0.02); }; at(V3, k); at(Q3, k + 1); r.position.copy(V3); Q3.sub(V3); r.scale.set(1, Q3.length(), 1); r.quaternion.setFromUnitVectors(UP, Q3.normalize()); });
  }
}
/** A half pipe made about the z axis, with its opening turned to the ground. */
function orient(g: THREE.BufferGeometry) { g.rotateZ(Math.PI); g.computeBoundingBox(); const b = g.boundingBox; if (Math.abs(b.min.y) > Math.abs(b.max.y)) g.rotateZ(Math.PI); g.computeVertexNormals(); return g; }

const straps = new Map<string, THREE.BufferGeometry>();
/** A strap pulled tight round the head: where a flat cut through (0, y, z) meets the skin, drawn in like a belt. */
function girdle(geo: THREE.BufferGeometry, y: number, z: number, tilt: number) {
  const key = y + ',' + tilt, had = straps.get(key); if (had) return had; const P = geo.attributes.position, I = geo.index!, ny = -Math.sin(tilt), nz = Math.cos(tilt), pts: [number, number][] = [], side = (i: number) => (P.getY(i) - y) * ny + (P.getZ(i) - z) * nz;
  for (let t = 0; t < I.count; t += 3) for (let k = 0; k < 3; k++) { const a = I.getX(t + k), b = I.getX(t + ((k + 1) % 3)), p = side(a), q = side(b); if (p * q >= 0) continue; const f = p / (p - q), u = lerp(P.getX(a), P.getX(b), f), v = (lerp(P.getY(a), P.getY(b), f) - y) * nz - (lerp(P.getZ(a), P.getZ(b), f) - z) * ny; if (Math.hypot(u, v) < 0.24) pts.push([u, v]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (l: [number, number][]) => { const h: [number, number][] = []; for (const q of l) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  const ring = [...half(pts), ...half(pts.reverse())], path = new THREE.CurvePath<THREE.Vector3>(), at = ([u, v]: [number, number]) => { const r = 1 + 0.004 / Math.hypot(u, v); return new THREE.Vector3(u * r, y + v * r * nz, z - v * r * ny); };
  ring.forEach((q, i) => path.add(new THREE.LineCurve3(at(q), at(ring[(i + 1) % ring.length])))); const g = new THREE.TubeGeometry(path, 60, 0.008, 6, true); straps.set(key, g); return g;
}
