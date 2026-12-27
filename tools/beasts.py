#!/usr/bin/env python3
"""Models the cow, the sheep and the hen and writes src/folk/beasts.bin and beasts.json. Needs numpy, scikit-image and fast-simplification."""
import json, os
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'folk')

class Clay:
    """Balls and tapered rods pressed together."""
    def __init__(s, lo, hi, res):
        s.lo, s.res = np.array(lo, float), res; ax = [np.arange(a, b, res) for a, b in zip(lo, hi)]; s.g = np.stack(np.meshgrid(*ax, indexing='ij'), -1).astype(np.float32); s.d = np.full(s.g.shape[:3], 9.0, np.float32)
    def rod(s, a, b, ra, rb, k=0.05, flat=(1, 1, 1), cut=False):
        a, b, f = np.array(a, np.float32), np.array(b, np.float32), np.array(flat, np.float32); p = (s.g - a) / f; ab = (b - a) / f; t = np.clip((p @ ab) / max(1e-9, float(ab @ ab)), 0, 1); d = (np.linalg.norm(p - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)) * float(min(flat)); s.mix(d, k, cut); return s
    def mix(s, d, k, cut=False):
        if cut: h = np.clip(0.5 - 0.5 * (s.d + d) / k, 0, 1); s.d = s.d * (1 - h) + -d * h + k * h * (1 - h); return
        h = np.clip(0.5 + 0.5 * (s.d - d) / k, 0, 1); s.d = s.d * (1 - h) + d * h - k * h * (1 - h)
    def pair(s, a, b, *r, **q):
        for m in (1, -1): s.rod((a[0] * m, a[1], a[2]), (b[0] * m, b[1], b[2]), *r, **q)
    def mesh(s): v, f, *_ = marching_cubes(s.d, 0, spacing=(s.res,) * 3); return v + s.lo, f
def noise(p, f, seed=0):
    q = p * f; i = np.floor(q).astype(int); u = q - i; u = u * u * (3 - 2 * u); out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                n = (i[..., 0] + dx) * 374761393 + (i[..., 1] + dy) * 668265263 + (i[..., 2] + dz) * 1274126177 + seed * 7919; n = (n ^ (n >> 13)) * 1274126177; h = ((n ^ (n >> 16)) & 0xffff) / 65535.0
                out = out + h * (u[..., 0] if dx else 1 - u[..., 0]) * (u[..., 1] if dy else 1 - u[..., 1]) * (u[..., 2] if dz else 1 - u[..., 2])
    return out

def cow():
    c = Clay((-0.62, -0.02, -1.35), (0.62, 1.75, 1.72), 0.02); T = dict(flat=(0.92, 1, 1))
    c.rod((0, 1.1, -0.72), (0, 1.08, 0.5), 0.31, 0.33, 0.05); c.rod((0, 0.95, -0.35), (0, 0.93, 0.3), 0.33, 0.33, 0.12); c.pair((0.19, 1.27, -0.78), (0.1, 1.33, -0.3), 0.075, 0.06, 0.12); c.rod((0, 1.37, -0.95), (0, 1.38, 0.45), 0.05, 0.06, 0.12); c.pair((0.16, 1.05, 0.52), (0.13, 1.25, 0.45), 0.17, 0.12, 0.1); c.rod((0, 0.86, 0.6), (0, 0.8, 0.45), 0.17, 0.16, 0.1)
    c.rod((0, 1.16, 0.6), (0, 1.36, 1.05), 0.23, 0.145, 0.1, flat=(0.78, 1, 1)); c.rod((0, 1.0, 0.72), (0, 1.22, 1.02), 0.1, 0.08, 0.1, flat=(0.45, 1, 1))
    c.rod((0, 1.43, 1.12), (0, 1.35, 1.25), 0.125, 0.12, 0.06, flat=(1.02, 1, 1)); c.rod((0, 1.33, 1.25), (0, 1.13, 1.5), 0.105, 0.082, 0.05); c.rod((0, 1.1, 1.52), (0, 1.09, 1.54), 0.088, 0.086, 0.03, flat=(1.12, 0.92, 0.8)); c.rod((0, 1.22, 1.2), (0, 1.06, 1.44), 0.07, 0.05, 0.05); c.pair((0.1, 1.41, 1.24), (0.1, 1.41, 1.25), 0.034, 0.034, 0.03); c.pair((0.12, 1.45, 1.07), (0.32, 1.42, 1.03), 0.035, 0.03, 0.03, flat=(1, 1.7, 0.55))
    c.pair((0.19, 0.95, 0.5), (0.17, 0.52, 0.5), 0.125, 0.062, 0.07); c.pair((0.17, 0.52, 0.5), (0.165, 0.16, 0.49), 0.056, 0.042, 0.03); c.pair((0.165, 0.14, 0.5), (0.165, 0.03, 0.53), 0.047, 0.066, 0.02)
    c.pair((0.2, 1.1, -0.78), (0.2, 0.72, -0.72), 0.2, 0.12, 0.08); c.pair((0.2, 0.75, -0.72), (0.19, 0.53, -0.92), 0.105, 0.06, 0.05); c.pair((0.19, 0.54, -0.92), (0.18, 0.16, -0.85), 0.054, 0.043, 0.03); c.pair((0.18, 0.14, -0.84), (0.18, 0.03, -0.8), 0.048, 0.066, 0.02)
    c.rod((0, 0.68, -0.52), (0, 0.7, -0.4), 0.14, 0.12, 0.06); c.pair((0.06, 0.6, -0.5), (0.065, 0.52, -0.5), 0.022, 0.016, 0.02); c.rod((0, 1.32, -1.0), (0, 1.1, -1.1), 0.035, 0.022, 0.05); c.rod((0, 1.1, -1.1), (0.01, 0.72, -1.08), 0.02, 0.018, 0.02); c.rod((0.01, 0.72, -1.08), (0.01, 0.48, -1.07), 0.04, 0.03, 0.03)
    v, f = c.mesh(); col = np.tile([0.86, 0.83, 0.77], (len(v), 1)); hide = np.ones(len(v)); x, y, z = v.T
    def paint(m, rgb, h=0.0): col[m] = rgb; hide[m] = h
    paint(z > 1.44, (0.42, 0.3, 0.27)); paint((z < -0.3) & (z > -0.72) & (y < 0.74) & (np.abs(x) < 0.17), (0.72, 0.5, 0.45)); paint(y < 0.075, (0.07, 0.06, 0.055)); paint((np.abs(np.abs(x) - 0.128) < 0.02) & (np.abs(y - 1.412) < 0.026) & (np.abs(z - 1.25) < 0.026), (0.015, 0.012, 0.01)); paint((z > 1.52) & (np.abs(np.abs(x) - 0.045) < 0.017) & (np.abs(y - 1.12) < 0.02), (0.05, 0.03, 0.03)); paint((y < 0.7) & (z < -1.02), (0.8, 0.77, 0.7), 0); hide[y < 0.45] *= 0.25
    return v, f, col, hide, 0.86, -0.15, (3600, 620)
def sheep():
    c = Clay((-0.42, -0.02, -0.72), (0.42, 1.2, 0.95), 0.0135)
    c.rod((0, 0.7, -0.38), (0, 0.7, 0.3), 0.24, 0.225, 0.05, flat=(0.95, 1, 1)); c.rod((0, 0.74, 0.32), (0, 0.9, 0.5), 0.17, 0.13, 0.08); c.rod((0, 0.66, -0.56), (0, 0.5, -0.6), 0.05, 0.04, 0.05); g = c.g; c.d -= (0.030 * noise(g, 17) + 0.02 * noise(g, 38, 3) - 0.02) * np.clip((c.g[..., 1] - 0.3) * 6, 0, 1); wool = c.d.copy()
    c.rod((0, 0.99, 0.56), (0, 0.95, 0.64), 0.077, 0.072, 0.025); c.rod((0, 0.95, 0.64), (0, 0.845, 0.79), 0.066, 0.043, 0.03); c.pair((0.07, 1.01, 0.55), (0.18, 0.97, 0.54), 0.022, 0.016, 0.02, flat=(1, 1.4, 0.6))
    for m in (1, -1):
        P = [(m * (0.05 + 0.052 * t + 0.03 * np.sin(t * 1.1)), 1.03 + 0.062 * np.sin(t * 1.55 + 0.5), 0.545 - 0.062 * np.sin(t * 1.5) * (1 if t < 3 else 0.6) - 0.02 * t + (0.035 * max(0, t - 2.2))) for t in np.linspace(0, 3.6, 9)]
        for i in range(8): c.rod(P[i], P[i + 1], 0.026 - i * 0.0022, 0.0245 - i * 0.0022, 0.008)
    for z, k in ((0.26, 0.0), (-0.4, -0.04)): c.pair((0.12, 0.56, z), (0.115, 0.32, z + k), 0.06, 0.032, 0.04); c.pair((0.115, 0.32, z + k), (0.115, 0.05, z), 0.026, 0.021, 0.015); c.pair((0.115, 0.045, z), (0.115, 0.012, z + 0.015), 0.024, 0.03, 0.01)
    v, f = c.mesh(); idx = np.clip(((v - c.lo) / c.res).round().astype(int), 0, np.array(wool.shape) - 1); w = wool[tuple(idx.T)] < 0.022; x, y, z = v.T; n = noise(v, 30, 5); col = np.where(w[:, None], np.array([0.66, 0.62, 0.52]) * (0.72 + 0.5 * n[:, None]), np.array([0.05, 0.045, 0.042])); face = ~w & (y > 0.75); col[face & (noise(v, 14, 9) > 0.62)] = (0.6, 0.57, 0.5); horn = face & ((y > 1.035) | (np.abs(x) > 0.088)) & (z < 0.6) & ((y > 1.0) | (z < 0.52)); col[horn] = (0.36, 0.3, 0.21); col[~w & (y < 0.4) & (noise(v, 16, 2) > 0.55)] = (0.5, 0.47, 0.41); col[y < 0.03] = (0.04, 0.035, 0.03)
    return v, f, col, w.astype(float) * 0, 0.5, -0.06, (3000, 480)
def hen():
    c = Clay((-0.2, -0.01, -0.36), (0.2, 0.62, 0.36), 0.0075); c.rod((0, 0.27, -0.06), (0, 0.29, 0.07), 0.105, 0.098, 0.03); c.rod((0, 0.3, 0.1), (0, 0.47, 0.155), 0.066, 0.036, 0.05); c.rod((0, 0.495, 0.165), (0, 0.495, 0.175), 0.036, 0.034, 0.02); c.rod((0, 0.33, -0.12), (0, 0.44, -0.24), 0.07, 0.032, 0.05, flat=(0.55, 1, 1)); c.pair((0.085, 0.3, 0.06), (0.08, 0.27, -0.13), 0.05, 0.026, 0.02, flat=(0.6, 1.3, 1)); c.d -= 0.006 * noise(c.g, 45) * (c.g[..., 1] > 0.17); c.rod((0, 0.487, 0.2), (0, 0.478, 0.236), 0.012, 0.003, 0.006)
    for i in range(4): c.rod((0, 0.525, 0.135 + i * 0.02), (0, 0.548 - abs(i - 1.5) * 0.004, 0.13 + i * 0.021), 0.009, 0.006, 0.008, flat=(0.6, 1, 1))
    c.pair((0.009, 0.46, 0.195), (0.01, 0.437, 0.195), 0.008, 0.01, 0.006); c.pair((0.045, 0.2, 0.01), (0.045, 0.02, 0.015), 0.02, 0.007, 0.012)
    for a in (-0.5, 0, 0.5, 3.14): c.pair((0.045, 0.01, 0.015), (0.045 + np.sin(a) * 0.05, 0.007, 0.015 + np.cos(a) * 0.05), 0.0065, 0.005, 0.004)
    v, f = c.mesh(); x, y, z = v.T; n = noise(v, 40, 2)[:, None]; col = np.array([0.34, 0.12, 0.045]) * (0.6 + 0.7 * n); col[(z < -0.17)] *= 0.35; col[(y > 0.4) & (z > 0.05)] *= 1.35; col[(z > 0.202) & (y > 0.465)] = (0.55, 0.38, 0.14); col[((y > 0.527) & (z > 0.1)) | ((y < 0.468) & (z > 0.182) & (y > 0.42))] = (0.55, 0.03, 0.025); col[y < 0.165] = (0.5, 0.34, 0.1); col[(np.abs(np.abs(x) - 0.033) < 0.008) & (np.abs(y - 0.5) < 0.008) & (np.abs(z - 0.18) < 0.008)] = (0.01, 0.01, 0.01)
    return v, f, col, np.zeros(len(v)), 0.19, 0.01, (1300, 260)

blob, info = b'', {}
for name, make in (('cow', cow), ('sheep', sheep), ('hen', hen)):
    v, f, col, hide, leg, mid, sizes = make(); f = f[:, ::-1]
    for tag, want in zip(('', 'Far'), sizes):
        V, F = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_reduction=1 - want / len(f), agg=4); n = np.zeros_like(V); a = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
        if (a * (V[F].mean(1) - V.mean(0))).sum() < 0: F = F[:, ::-1]; a = -a
        for i in range(3): np.add.at(n, F[:, i], a)
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; near = []
        for i in range(0, len(V), 400): near.append(((v[None] - V[i:i + 400, None]) ** 2).sum(-1).argmin(1))
        near = np.concatenate(near); C, H = col[near], hide[near]; y = V[:, 1]; legw = np.clip((leg - y) / (leg * 0.45), 0, 1); front = V[:, 2] > mid; side = V[:, 0] > 0; legs = np.where(np.abs(V[:, 0]) > 0.02, legw * np.where(front == side, 1, -1), 0)
        if name == 'cow': legs[(np.abs(V[:, 0]) < 0.1) | (V[:, 2] < -1.0)] = 0
        P = (V * 8192).round().astype('<i2'); N = (n * 127).round().astype('i1'); Q = np.concatenate([np.sqrt(np.clip(C, 0, 1)), H[:, None]], 1); Q = (Q * 255).round().astype('u1'); W = (legs * 127).round().astype('i1'); info[name + tag] = [len(blob), len(V), len(F) * 3]
        for part in (P.tobytes(), F.astype('<u2').tobytes(), N.tobytes(), Q.tobytes(), W.tobytes()): blob += part + b'\0' * (-len(part) % 4)
        print(name + tag, len(V), len(F))
open(os.path.join(OUT, 'beasts.bin'), 'wb').write(blob); json.dump(info, open(os.path.join(OUT, 'beasts.json'), 'w')); print(len(blob) // 1024, 'KB')
