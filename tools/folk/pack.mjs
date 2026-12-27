// Thins each person out for distance and packs them all into one file. usage: node pack.mjs <build_folk's folder> <out dir>
import { MeshoptSimplifier as S, MeshoptEncoder as E } from 'meshoptimizer'; import fs from 'fs'; import { deflateSync } from 'zlib'; import { execFileSync } from 'child_process';
const [, , IN, OUT] = process.argv; await S.ready; await E.ready; fs.mkdirSync(OUT, { recursive: true });
const LOD = [[8200, .006], [2600, .03], [650, .2]], head = [], parts = []; let at = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (at % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); at += pad; } const o = at; parts.push(b); at += b.length; return o; };
const ORDER = JSON.parse(fs.readFileSync(IN + '/order.json')); let sum = [0, 0, 0];
for (const n of ORDER) {
  const j = JSON.parse(fs.readFileSync(`${IN}/${n}.json`)), b = fs.readFileSync(`${IN}/${n}.bin`), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); let o = 0; const V = j.nv, take = (T, k) => { const a = new T(ab.slice(o, o + k * T.BYTES_PER_ELEMENT)); o += k * T.BYTES_PER_ELEMENT; return a; };
  const P = take(Float32Array, V * 3), N = take(Float32Array, V * 3), U = take(Float32Array, V * 2), si = take(Uint8Array, V * 4), sw = take(Uint8Array, V * 4), Z = take(Uint8Array, V), I = take(Uint32Array, j.nt * 3);
  const at_ = new Float32Array(V * 5); for (let i = 0; i < V; i++) { at_.set(N.subarray(i * 3, i * 3 + 3), i * 5); at_.set(U.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  let L = [], prev = I; for (const [t, e] of LOD) { let r = S.simplifyWithAttributes(prev, P, 3, at_, 5, [.25, .25, .25, .6, .6], null, Math.min(t * 3, prev.length), e, ['Prune'])[0]; if (r.length > t * 3 * 1.35) r = S.simplifyWithAttributes(prev, P, 3, at_, 5, [.1, .1, .1, .1, .1], null, Math.min(t * 3, prev.length), .5, ['Permissive', 'Prune'])[0]; L.push(r); prev = r; }
  const map = new Int32Array(V).fill(-1); let k = 0; const lists = L.map((r) => { const q = new Uint16Array(r.length); const [m] = [r]; for (let i = 0; i < m.length; i++) { if (map[m[i]] < 0) map[m[i]] = k++; q[i] = map[m[i]]; } return q; });
  const p = new Int16Array(k * 4), nn = new Int8Array(k * 4), u = new Uint16Array(k * 2), s = new Uint8Array(k * 4), w = new Uint8Array(k * 4);
  for (let i = 0; i < V; i++) { const m = map[i]; if (m < 0) continue; for (let c = 0; c < 3; c++) { p[m * 4 + c] = Math.round(P[i * 3 + c] * 16000); nn[m * 4 + c] = Math.round(N[i * 3 + c] * 127); } p[m * 4 + 3] = Z[i]; for (let c = 0; c < 2; c++) u[m * 2 + c] = Math.round(Math.max(0, Math.min(1, U[i * 2 + c])) * 65535); for (let c = 0; c < 4; c++) { s[m * 4 + c] = si[i * 4 + c]; w[m * 4 + c] = sw[i * 4 + c]; } }
  lists.forEach((q, i) => (sum[i] += q.length / 3)); head.push({ name: n, nv: k, joints: j.joints, h: j.h, head: j.head, own: j.own, pos: put(p), nor: put(nn), uv: put(u), si: put(s), sw: put(w), lod: lists.map((q) => [put(q), q.length]) });
  console.log(n, k, lists.map((q) => q.length / 3).join(' ')); execFileSync('python3', ['-c', `from PIL import Image;Image.open('${IN}/${n}.png').save('${OUT}/${n}.webp',quality=82,alpha_quality=60,method=6)`]);
}
fs.writeFileSync(OUT + '/folk.bin', deflateSync(Buffer.concat(parts), { level: 9 })); fs.writeFileSync(OUT + '/folk.json', JSON.stringify(head)); console.log('bytes', at, 'average', sum.map((x) => Math.round(x / ORDER.length)));
