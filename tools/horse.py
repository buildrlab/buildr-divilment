"""Fits the horse, or with "donkey" as a fourth word the donkey, of the Microsoft Rocketbox library (MIT licence) to the game: one skin on 25 bones, and its photographed coat in bay and in the grey of a Connemara pony.
usage: python3 -I tools/horse.py <Horse_Brown_01.json> <horse_brown_color.tga> <out dir> [donkey]"""
import sys, json
import numpy as np
from PIL import Image
m = json.load(open(sys.argv[1]))[0]; out = sys.argv[3]; ASS = 'donkey' in sys.argv[4:]; WHO = 'donkey' if ASS else 'horse'; SC = 0.0102 if ASS else 0.0098
P = np.array(m['P'], float).reshape(-1, 3)*SC; N = np.array(m['N'], float).reshape(-1, 3); U = np.array(m['U'], float).reshape(-1, 2); n = len(P); SI = np.array(m['si']).reshape(n, -1)[:, :4]; SW = np.array(m['sw'], float).reshape(n, -1)[:, :4]
P[:, 1] -= P[:, 1].min(); P[:, 2] += 0.12
names = [b[0].replace(WHO+'_', '') for b in m['bones']]; par = {b[0].replace(WHO+'_', ''): b[7].replace(WHO+'_', '') for b in m['bones']}; pos = {b[0].replace(WHO+'_', ''): (np.array(b[1:4])*SC+[0, 0, 0.12]) for b in m['bones']}
keep = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Neck1', 'Neck2', 'Head', 'Tail', 'Tail1', 'Tail2'] + [s+q for s in ('L_', 'R_') for q in ('UpperArm', 'Forearm', 'Hand', 'Finger0', 'Thigh', 'Calf', 'Foot', 'Toe0')] + (['Ear_L', 'Ear_R'] if ASS else [])
def up(b):
    while b not in keep: b = par.get(b, 'Pelvis')
    return b
at = np.array([keep.index(up(b)) for b in names]); SI = at[SI]
seen, V, I = {}, [], []
for i in range(n):
    k = tuple(np.round(P[i]*3000).astype(int))+tuple(np.round(U[i]*2000).astype(int))+tuple(np.round(N[i]*8).astype(int))
    if k not in seen: seen[k] = len(V); V.append(i)
    I.append(seen[k])
V = np.array(V); T = np.array(I).reshape(-1, 3); T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
W = np.zeros((len(V), len(keep)));
for c in range(SI.shape[1]): np.add.at(W, (np.arange(len(V)), SI[V, c]), SW[V, c])
o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w = np.round(w/w.sum(1, keepdims=True)*255); w[:, 0] += 255-w.sum(1)
nn = N[V]/np.maximum(np.linalg.norm(N[V], axis=1, keepdims=True), 1e-6); a = P[T[:, 0]*0+0] if False else None
q = P[V]; f = np.cross(q[T[:, 1]]-q[T[:, 0]], q[T[:, 2]]-q[T[:, 0]]); agree = (f*nn[T[:, 0]]).sum(1).mean(); T = T if agree > 0 else T[:, ::-1]
parts = [np.round(q*8192).astype('<i2'), np.round(np.clip(U[V], 0, 1)*65535).astype('<u2'), T.astype('<u2'), np.round(nn*127).astype('i1'), o.astype('u1'), w.astype('u1')]
b = b''
for p in parts: b += p.tobytes(); b += b'\0'*(-len(b) % 4)
open(out+'/'+WHO+'.bin', 'wb').write(b)
json.dump({'v': len(V), 'i': int(T.size), 'bones': [[k, (-1 if k == 'Pelvis' else keep.index('Spine2' if k.endswith('UpperArm') else up(par[k]))), *[round(float(x), 4) for x in pos[k]]] for k in keep]}, open(out+'/'+WHO+'.json', 'w'), separators=(',', ':'))
im = Image.open(sys.argv[2]).convert('RGB').resize((1024, 1024), Image.LANCZOS)
if ASS: im.save(out+'/donkey.webp', quality=84, method=6); print(len(V), len(T), 'agree', agree, q.min(0), q.max(0)); print({k: [round(float(x), 2) for x in pos[k]] for k in keep}); sys.exit()
A = np.asarray(im, float); y = A@[.3, .59, .11]; lo, hi = np.percentile(y, [2, 97]); t = np.clip((y-lo)/(hi-lo), 0, 1)
g = 70+165*t**.75; dap = np.asarray(Image.fromarray((np.random.default_rng(4).random((40, 40))*255).astype('uint8')).resize((1024, 1024), Image.BICUBIC), float)/255; g = g*(1-.16*(1-dap)*(t > .3)); G = np.stack([g*1.0, g*.985, g*.95], -1)
s = Image.new('RGB', (2048, 1024)); s.paste(im, (0, 0)); s.paste(Image.fromarray(np.clip(G, 0, 255).astype('uint8')), (1024, 0)); s.save(out+'/horse.webp', quality=84, method=6)
print(len(V), len(T), 'agree', agree, q.min(0), q.max(0)); print({k: [round(float(x), 2) for x in pos[k]] for k in keep})
