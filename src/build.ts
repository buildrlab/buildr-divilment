import * as THREE from 'three';
/** The longest edge of a card, in metres, and the card itself. */
export const CARD = 8; const CORNERS = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3), TWO = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
/** Collects triangles, then turns them into one mesh, so a whole street is one draw. */
export class Build {
  p: number[] = []; n: number[] = []; c: number[] = []; u: number[] = []; ix: number[] = []; f: number[] = []; /** what the next corners are made of: layer, what is on it, width of a bay (24ths of a metre), a number of its own */ k: number[] = [0, 0, 0, 0];
  get count() { return this.p.length / 3; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, u = 0, v = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b); this.u.push(u, v); this.f.push(this.k[0], this.k[1], this.k[2], this.k[3]); return this.count - 1; }
  /** Triangles that only matter close up are kept apart: they come last, so that a far mesh can stop short of them. */
  fine = false; ix2: number[] = [];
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
  /** Leaves, in four quarters of a square, so that only the near ones need all of theirs. Every spray is a flat card, kept as one record of 40 bytes (a corner, two edges, how it faces, its colour and its part of the picture), not as four corners and six indices. Those that only matter close up come last. */
  cards(size: number) {
    const h = size / 2, sort = (ix: number[]) => { const q: number[][] = [[], [], [], []]; for (let i = 0; i < ix.length; i += 6) { const v = ix[i] * 3; q[(this.p[v] > h ? 1 : 0) + (this.p[v + 2] > h ? 2 : 0)].push(ix[i]); } return q; }, A = sort(this.ix), B = sort(this.ix2), out: THREE.InstancedBufferGeometry[] = [], P = this.p, U = this.u, C = this.c, byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
    const way = (a: number, b: number) => { const x = U[b * 2] - U[a * 2], y = U[b * 2 + 1] - U[a * 2 + 1]; return Math.abs(x) > 0.25 && Math.abs(y) < 0.25 ? (x > 0 ? 0 : 1) : y > 0 ? 2 : 3; };
    for (let k = 0; k < 4; k++) {
      const l = A[k].concat(B[k]), n = l.length; if (!n) continue; const O = new Float32Array(n * 3), E = new Int16Array(n * 4), F = new Int16Array(n * 4), N = new Int8Array(n * 4), D = new Uint8Array(n * 4).fill(255), T = new Uint8Array(n * 4), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < n; i++) { const o = l[i], b = o + 1, d = o + 3, i3 = i * 3, i4 = i * 4; for (let c = 0; c < 3; c++) { const p = P[o * 3 + c], e = P[b * 3 + c] - p, f = P[d * 3 + c] - p; O[i3 + c] = p; E[i4 + c] = Math.round((e / CARD) * 32767); F[i4 + c] = Math.round((f / CARD) * 32767); N[i4 + c] = Math.round(this.n[o * 3 + c] * 127); D[i4 + c] = byte(C[o * 3 + c]); lo[c] = Math.min(lo[c], p, p + e, p + f, p + e + f); hi[c] = Math.max(hi[c], p, p + e, p + f, p + e + f); }
        /* how much lighter it is at its top edge */ E[i4 + 3] = Math.round((Math.min(4, C[d * 3 + 1] / (C[o * 3 + 1] || 1)) / 4) * 32767); /* how far it stirs, and less than nothing for the small ones */ F[i4 + 3] = Math.round(((this.f[o * 4 + 3] + 1) / 256) * 32767) * (i < A[k].length ? 1 : -1); T[i4] = Math.round(U[o * 2] * 2); T[i4 + 1] = Math.round(U[o * 2 + 1] * 2); T[i4 + 2] = way(o, b); T[i4 + 3] = way(o, d); }
      const g = new THREE.InstancedBufferGeometry(), put = (name: string, a: any, s: number, norm: boolean) => g.setAttribute(name, new THREE.InstancedBufferAttribute(a, s, norm)); g.setAttribute('position', CORNERS); g.setIndex(TWO); put('at', O, 3, false); put('eu', E, 4, true); put('ev', F, 4, true); put('normal', N, 4, true); put('color', D, 4, true); put('part', T, 4, false); g.instanceCount = n; g.userData.cards = [A[k].length, n];
      g.boundingSphere = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)).getBoundingSphere(new THREE.Sphere()); out.push(g);
    }
    return out;
  }
  geo() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(four(new Int8Array(this.p.length / 3 * 4), this.n, (v) => Math.round(v * 127)), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(four(new Uint8Array(this.p.length / 3 * 4).fill(255), this.c, (v) => Math.max(0, Math.min(255, Math.round(v * 255)))), 4, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('fa', new THREE.BufferAttribute(new Uint8Array(this.f), 4));
    const all = this.ix2.length ? this.ix.concat(this.ix2) : this.ix; if (this.ix2.length) g.userData.core = this.ix.length; g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1)); g.computeBoundingSphere(); return g;
  }
}
/** Three values to a corner, and a fourth left alone: a phone's graphics chip wants every corner on a boundary of four bytes, and keeps a second copy of any that isn't. */
function four<T extends Int8Array | Uint8Array>(to: T, from: number[], f: (v: number) => number) { for (let i = 0, j = 0; i < from.length; i += 3, j += 4) { to[j] = f(from[i]); to[j + 1] = f(from[i + 1]); to[j + 2] = f(from[i + 2]); } return to; }
export const col = (h: number | string) => new THREE.Color(h as any);

/** Once a shape is on the graphics chip, the browser's own copy of it is only taking up memory. */
const gone = function (this: any) { this.array = null; };
export function lean(g: THREE.BufferGeometry) { if (!g.boundingSphere) g.computeBoundingSphere(); for (const n in g.attributes) if (g.attributes[n] !== CORNERS) (g.attributes[n] as THREE.BufferAttribute).onUpload(gone); if (g.index !== TWO) g.index?.onUpload(gone); return g; }
