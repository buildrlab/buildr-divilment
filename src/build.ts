import * as THREE from 'three';
/** Collects triangles, then turns them into one mesh, so a whole street is one draw. */
export class Build {
  p: number[] = []; n: number[] = []; c: number[] = []; u: number[] = []; ix: number[] = []; f: number[] = []; /** what the next corners are made of: layer, what is on it, width of a bay (24ths of a metre), a number of its own */ k: number[] = [0, 0, 0, 0];
  get count() { return this.p.length / 3; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, u = 0, v = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b); this.u.push(u, v); this.f.push(this.k[0], this.k[1], this.k[2], this.k[3]); return this.count - 1; }
  /** Triangles that only matter close up are kept apart: they come last, so that a far mesh can stop short of them. */
  fine = false; ix2: number[] = []; /** leaves that only matter close up are marked, so that they can fade in */ fades = false;
  tri(a: number, b: number, c: number) { (this.fine ? this.ix2 : this.ix).push(a, b, c); }
  /** Four corners, anticlockwise seen from the front. */
  quad(a: number[], b: number[], c: number[], d: number[], col: THREE.Color, uv = [0, 0, 1, 1], col2 = col) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let x = e[1] * f[2] - e[2] * f[1], y = e[2] * f[0] - e[0] * f[2], z = e[0] * f[1] - e[1] * f[0]; let l = Math.hypot(x, y, z); if (l < 1e-9) { /* two corners in one place: go by the diagonals */ const g = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], h = [d[0] - b[0], d[1] - b[1], d[2] - b[2]]; x = g[1] * h[2] - g[2] * h[1]; y = g[2] * h[0] - g[0] * h[2]; z = g[0] * h[1] - g[1] * h[0]; l = Math.hypot(x, y, z); if (l < 1e-9) { y = 1; l = 1; } } x /= l; y /= l; z /= l;
    const i = this.v(a[0], a[1], a[2], x, y, z, col, uv[0], uv[1]); this.v(b[0], b[1], b[2], x, y, z, col, uv[2], uv[1]); this.v(c[0], c[1], c[2], x, y, z, col2, uv[2], uv[3]); this.v(d[0], d[1], d[2], x, y, z, col2, uv[0], uv[3]);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }
  /** A box turned about its middle. (x, y, z) is the middle of its foot. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: THREE.Color, turn = 0, top = 1, uv = [0, 0, 1, 1]) {
    const c = Math.cos(turn), s = Math.sin(turn); const q = (a: number, b: number, e: number) => [x + a * c + b * s, y + e, z - a * s + b * c]; const W = w / 2, D = d / 2, T = top;
    const a = q(-W, D, 0), b = q(W, D, 0), e = q(W, -D, 0), f = q(-W, -D, 0), A = q(-W * T, D * T, h), B = q(W * T, D * T, h), E = q(W * T, -D * T, h), F = q(-W * T, -D * T, h);
    this.quad(a, b, B, A, col, uv); this.quad(b, e, E, B, col, uv); this.quad(e, f, F, E, col, uv); this.quad(f, a, A, F, col, uv); this.quad(A, B, E, F, col, uv);
  }
  of(layer: number, on = 0, bay = 0, seed = 0) { this.k = [layer, on, Math.min(255, Math.round(bay * 24)), Math.round(seed * 255) & 255]; return this; }
  /** A flat face whose picture is measured in metres. */
  face(a: number[], b: number[], c: number[], d: number[], col: THREE.Color, u0 = 0, v0 = 0) { const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]); this.quad(a, b, c, d, col, [u0, v0, u0 + w, v0 + h]); }
  /** A box with its picture in metres. With `hung`, the face against the wall is left out, so a camera behind the wall sees through. */
  block(x: number, y: number, z: number, w: number, h: number, d: number, col: THREE.Color, turn = 0, top = 1, hung = false) {
    const c = Math.cos(turn), s = Math.sin(turn), q = (a: number, b: number, e: number) => [x + a * c + b * s, y + e, z - a * s + b * c], W = w / 2, D = d / 2, T = top; const a = q(-W, D, 0), b = q(W, D, 0), e = q(W, -D, 0), f = q(-W, -D, 0), A = q(-W * T, D * T, h), B = q(W * T, D * T, h), E = q(W * T, -D * T, h), F = q(-W * T, -D * T, h);
    if (!hung) this.face(a, b, B, A, col); this.face(b, e, E, B, col); this.face(e, f, F, E, col); this.face(f, a, A, F, col); if (T > 0.05) this.face(A, B, E, F, col);
  }
  /** Adds a ready-made shape. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, col: THREE.Color | ((x: number, y: number, z: number) => THREE.Color)) {
    const P = g.attributes.position, N = g.attributes.normal, V = new THREE.Vector3(), W = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m); const o = this.count;
    for (let i = 0; i < P.count; i++) { V.fromBufferAttribute(P as any, i); const c = typeof col === 'function' ? col(V.x, V.y, V.z) : col; V.applyMatrix4(m); W.fromBufferAttribute(N as any, i).applyMatrix3(nm).normalize(); this.v(V.x, V.y, V.z, W.x, W.y, W.z, c, V.x + V.z, V.y); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.ix.push(o + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.ix.push(o + i);
  }
  /** The same mesh in four quarters of a square, so that only the near ones need all their triangles. They share their corners. */
  quarters(size: number) {
    if (!this.count) return []; const whole = this.geo(), h = size / 2, out: THREE.BufferGeometry[] = [];
    const sort = (ix: number[]) => { const q: number[][] = [[], [], [], []]; for (let i = 0; i < ix.length; i += 3) { const v = ix[i] * 3; q[(this.p[v] > h ? 1 : 0) + (this.p[v + 2] > h ? 2 : 0)].push(ix[i], ix[i + 1], ix[i + 2]); } return q; }, A = sort(this.ix), B = sort(this.ix2);
    for (let k = 0; k < 4; k++) { const ix = A[k].concat(B[k]); if (!ix.length) continue; const g = new THREE.BufferGeometry(); for (const n in whole.attributes) g.setAttribute(n, whole.attributes[n]); g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1)); g.userData.core = A[k].length; const b = new THREE.Box3(), v = new THREE.Vector3(); for (const i of ix) b.expandByPoint(v.set(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2])); g.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); out.push(g); }
    return out;
  }
  geo() {
    if (this.fades) for (const i of this.ix2) this.f[i * 4] = 255;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n.map((v) => Math.round(v * 127))), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c.map((v) => Math.max(0, Math.min(255, Math.round(v * 255))))), 3, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('fa', new THREE.BufferAttribute(new Uint8Array(this.f), 4));
    const all = this.ix2.length ? this.ix.concat(this.ix2) : this.ix; if (this.ix2.length) g.userData.core = this.ix.length; g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1)); g.computeBoundingSphere(); return g;
  }
}
export const col = (h: number | string) => new THREE.Color(h as any);

/** Once a shape is on the graphics chip, the browser's own copy of it is only taking up memory. */
const gone = function (this: any) { this.array = null; };
export function lean(g: THREE.BufferGeometry) { if (!g.boundingSphere) g.computeBoundingSphere(); for (const n in g.attributes) (g.attributes[n] as THREE.BufferAttribute).onUpload(gone); g.index?.onUpload(gone); return g; }
