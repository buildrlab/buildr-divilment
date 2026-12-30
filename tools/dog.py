"""Fits the dogs of the Microsoft Rocketbox library (MIT licence) to the game: one skin on 27 bones each, the shepherd's own coat, and a black and white sheepdog's coat painted over it.
usage: python3 -I tools/dog.py <folder of json> <shepherd_dog_color.tga> <beagle_color.tga> <out dir>"""
import sys, json
import numpy as np
from PIL import Image, ImageFilter
out = sys.argv[4]; info = {}; blob = b''
def fit(path, pre, SC):
    global blob
    m = json.load(open(path))[0]; P = np.array(m['P'], float).reshape(-1, 3)*SC; N = np.array(m['N'], float).reshape(-1, 3); U = np.array(m['U'], float).reshape(-1, 2); n = len(P); SI = np.array(m['si']).reshape(n, -1)[:, :4]; SW = np.array(m['sw'], float).reshape(n, -1)[:, :4]
    lift = -P[:, 1].min(); P[:, 1] += lift; c = lambda s: s.replace(pre, '').replace('EarR', 'Ear_R')
    par = {c(b[0]): c(b[7]) for b in m['bones']}; pos = {c(b[0]): np.array(b[1:4])*SC+[0, lift, 0] for b in m['bones']}; names = [c(b[0]) for b in m['bones']]
    if 'Neck' not in pos: pos['Neck'] = pos['Neck1']*.6+pos['Spine2']*.4; par['Neck'] = 'Spine2'
    keep = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Neck1', 'Neck2', 'Head', 'Xtra_Mouth', 'Ear_L', 'Ear_R', 'Tail', 'Tail1', 'Tail2', 'Tail3'] + [s+q for s in ('L_', 'R_') for q in ('UpperArm', 'Forearm', 'Hand', 'Finger0', 'Thigh', 'Calf', 'Foot', 'Toe0')]
    def up(b):
        while b not in keep: b = 'Spine2' if 'Clavicle' in b else par.get(b, 'Pelvis')
        return b
    at = np.array([keep.index(up(b)) for b in names]); SI = at[SI]; seen, V, I = {}, [], []
    for i in range(n):
        k = tuple(np.round(P[i]*4000).astype(int))+tuple(np.round(U[i]*2000).astype(int))+tuple(np.round(N[i]*8).astype(int))
        if k not in seen: seen[k] = len(V); V.append(i)
        I.append(seen[k])
    V = np.array(V); T = np.array(I).reshape(-1, 3); T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; W = np.zeros((len(V), len(keep)))
    for k in range(SI.shape[1]): np.add.at(W, (np.arange(len(V)), SI[V, k]), SW[V, k])
    o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w = np.round(w/w.sum(1, keepdims=True)*255); w[:, 0] += 255-w.sum(1); nn = N[V]/np.maximum(np.linalg.norm(N[V], axis=1, keepdims=True), 1e-6); q = P[V]
    f = np.cross(q[T[:, 1]]-q[T[:, 0]], q[T[:, 2]]-q[T[:, 0]]); T = T if (f*nn[T[:, 0]]).sum(1).mean() > 0 else T[:, ::-1]; start = len(blob)
    for p in [np.round(q*8192).astype('<i2'), np.round(np.clip(U[V], 0, 1)*65535).astype('<u2'), T.astype('<u2'), np.round(nn*127).astype('i1'), o.astype('u1'), w.astype('u1')]: blob += p.tobytes(); blob += b'\0'*(-len(blob) % 4)
    info[pre[:-1]] = {'o': start, 'v': len(V), 'i': int(T.size), 'bones': [[k, (-1 if k == 'Pelvis' else 0 if k.endswith('Thigh') or k == 'Tail' else keep.index('Spine2' if k.endswith('UpperArm') else up(par[k]))), *[round(float(x), 4) for x in pos[k]]] for k in keep]}
    print(pre, len(V), len(T), q.min(0), q.max(0)); return q, U[V], T, pos
S = 1024
def chart(q, U, T):
    "Where on the dog each spot of its picture lies."
    M = np.full((S, S, 3), np.nan)
    for t in T:
        a = U[t]*[S, S]; a[:, 1] = S-a[:, 1]; x0, y0 = np.floor(a.min(0)).astype(int)-1; x1, y1 = np.ceil(a.max(0)).astype(int)+2; x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, S), min(y1, S)
        if x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1)+.5, np.arange(y0, y1)+.5); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(d) < 1e-9: continue
        l0 = ((a[1, 1]-a[2, 1])*(X-a[2, 0])+(a[2, 0]-a[1, 0])*(Y-a[2, 1]))/d; l1 = ((a[2, 1]-a[0, 1])*(X-a[2, 0])+(a[0, 0]-a[2, 0])*(Y-a[2, 1]))/d; l2 = 1-l0-l1; on = (l0 > -.06) & (l1 > -.06) & (l2 > -.06); M[y0:y1, x0:x1][on] = (l0[..., None]*q[t[0]]+l1[..., None]*q[t[1]]+l2[..., None]*q[t[2]])[on]
    return M
g = sys.argv[1]; q, U, T, pos = fit(g+'/Dog_GermanShepard_01.json', 'dog_', .0074); fit(g+'/Dog_Beagle_01.json', 'beagle_', .0072)
im = Image.open(sys.argv[2]).convert('RGB').resize((S, S), Image.LANCZOS); be = Image.open(sys.argv[3]).convert('RGB').resize((S, S), Image.LANCZOS); A = np.asarray(im, float); y = A@[.3, .59, .11]; fine = y-np.asarray(Image.fromarray(y.astype('uint8')).filter(ImageFilter.GaussianBlur(9)), float)
M = chart(q, U, T); X, Y, Z = np.abs(M[..., 0]), M[..., 1], M[..., 2]; rng = np.random.default_rng(3); fur = lambda n: np.asarray(Image.fromarray((rng.random((n, n))*255).astype('uint8')).resize((S, S), Image.BICUBIC), float)/255-.5
wob = fur(40)*.05+fur(140)*.035; hy, hz = pos['Head'][1:]; ny, nz = pos['Neck1'][1:]; soft = lambda v, w: np.clip(v/w+.5, 0, 1)
collar = soft(.05-np.abs((Z-nz)*.72+(Y-ny)*.69+wob*.6), .02); chest = soft(.27+(Z-.2)*.8-Y+wob*.6, .03)*(Z > .1)*(Z < hz-.06); legs = soft(np.where(Z > 0, .2, .11)-Y+wob*.6, .03); tip = soft(-.36-Z+wob*.6, .03)*(Y < .3); blaze = soft(.017+np.clip(Z-hz-.04, 0, .2)*.12-X+wob*.2, .008)*(Z > hz-.02)*(Y > hy-.08); muzzle = soft(Z-hz-.085+wob*.4, .02); belly = soft(.045-X+wob*.3, .02)*(Y < .33)*(Z < .2)*(Z > -.2)
white = np.nan_to_num(np.maximum.reduce([collar, chest, legs, tip, blaze, muzzle, belly])); keepit = np.nan_to_num(soft(Z-hz-.165, .01))  # the nose stays as photographed
B = np.stack([26+fine*.8, 24+fine*.75, 24+fine*.72], -1); C = np.stack([214+fine*1.5, 208+fine*1.5, 197+fine*1.5], -1); D = B*(1-white[..., None])+C*white[..., None]
v, u = np.mgrid[:S, :S]; eye = np.maximum(*[soft(15-np.hypot(u-104, v-k), 5) for k in (387, S-387)])[..., None]; D = D*(1-eye)+A*eye; nose = np.nan_to_num(soft(Z-M[..., 2][~np.isnan(M[..., 2])].max()+.018, .006))[..., None]; D = D*(1-nose)+A*.6*nose
D[np.isnan(M[..., 0])] = A[np.isnan(M[..., 0])]*.3
mouth = np.zeros((S, S), bool); mouth[:int(.088*S), :int(.38*S)] = 1; mouth[int(.905*S):, :int(.38*S)] = 1; D[mouth] = A[mouth]
s = Image.new('RGB', (S*3, S)); s.paste(Image.fromarray(np.clip(D, 0, 255).astype('uint8')), (0, 0)); s.paste(im, (S, 0)); s.paste(be, (S*2, 0)); s.resize((2304, 768), Image.LANCZOS).save(out+'/dogs.webp', quality=82, method=6)
open(out+'/dogs.bin', 'wb').write(blob); json.dump(info, open(out+'/dogs.json', 'w'), separators=(',', ':'))
