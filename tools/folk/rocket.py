"""Fits people from the Microsoft Rocketbox avatar library (MIT licence) to the game's own skeleton.

Each keeps the photographs its maker put on it. The body is stood the way the recorded movement expects, its bones are
folded down to the game's 24, and its pictures are packed on one sheet. pack.mjs then thins it out for distance.
usage: python3 -I rocket.py <folder of extracted avatars (.json)> <folder of their pictures> <a MakeHuman body from build_folk.py, for its stance> <out dir> [names]
"""
import json, os, sys, glob
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
GEO, PIC, REF, OUT = sys.argv[1:5]; ONLY = sys.argv[5:]; os.makedirs(OUT, exist_ok=True)
BONES = ['pelvis', 'spine1', 'spine2', 'spine3', 'neck', 'head', 'clavL', 'uarmL', 'larmL', 'handL', 'fingL', 'clavR', 'uarmR', 'larmR', 'handR', 'fingR', 'thighL', 'calfL', 'footL', 'toeL', 'thighR', 'calfR', 'footR', 'toeR']; B = {n: i for i, n in enumerate(BONES)}
PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 9, 3, 11, 12, 13, 14, 0, 16, 17, 18, 0, 20, 21, 22]; BODY, HEAD, CUT = 6, 7, 8
# who: the avatar, how tall, and which cloth the game may dye ('top' means the colour of the upper body, found by hue)
FOLK = {
    'shirt': ('Male_Adult_08', 1.80, dict(dye='blue')), 'jacket': ('Male_Adult_03', 1.77, {}), 'jumper': ('Male_Adult_06', 1.83, dict(dye='red', big=1, dark=1)), 'suit': ('Business_Male_01', 1.81, {}), 'farmer': ('Gardener_Male_01', 1.76, {}), 'tee': ('Female_Adult_01', 1.69, dict(dye='pink', big=1)),
    'blouse': ('Female_Adult_05', 1.69, {}), 'nana': ('Business_Female_03', 1.61, dict(grey=1)), 'boy': ('Male_Child_01', 1.36, dict(dye='blue')), 'girl': ('Female_Child_01', 1.33, dict(dye='pink')), 'garda': ('Police_Male_03', 1.84, dict(garda=1)), 'magpie': ('Male_Adult_13', 1.78, {}),
    'hood': ('Male_Adult_18', 1.80, dict(dye='grey', big=1)), 'lad': ('Male_Adult_16', 1.79, dict(dye='blue', big=1)), 'lass': ('Female_Adult_08', 1.69, dict(dye='grey', big=1)), 'worker': ('Construction_Male_08', 1.79, {}), 'vest': ('Business_Male_04', 1.76, {}), 'hoodie': ('Male_Adult_20', 1.78, {}), 'knit': ('Female_Adult_14', 1.68, {}), 'coat': ('Female_Adult_09', 1.70, {}), 'blazer': ('Male_Adult_07', 1.80, {}), 'chinos': ('Male_Adult_14', 1.77, {}), 'track': ('Male_Adult_17', 1.76, {}), 'cream': ('Female_Adult_02', 1.66, {}),
}
ref = json.load(open(REF)); RJ = np.array(ref['joints'])


def to(n):
    n = n.replace('Bip02', 'Bip01').replace('Bip01_', ''); s = 'L' if n.startswith('L_') else 'R' if n.startswith('R_') else ''; b = n[2:] if s else n
    if b in ('Pelvis', 'Bip01'): return 0
    if b in ('Spine', 'Spine1', 'Spine2'): return {'Spine': 1, 'Spine1': 2, 'Spine2': 3}[b]
    if b == 'Neck': return 4
    for k, v in (('Clavicle', 'clav'), ('UpperArm', 'uarm'), ('Forearm', 'larm'), ('Hand', 'hand'), ('Finger0', 'hand'), ('Finger', 'fing'), ('Thigh', 'thigh'), ('Calf', 'calf'), ('Foot', 'foot'), ('Toe', 'toe')):
        if s and b.startswith(k): return B[v + s]
    return 5


def turn(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)


def pic(who, pre, k):
    f = f'{PIC}/{who}/{pre}_{k}_color.tga'; return Image.open(f) if os.path.exists(f) else None


def person(name, who, tall, o):
    ms = json.load(open(f'{GEO}/{who}.json')); m = ms[0]; P = np.array(m['P'], float).reshape(-1, 3); N = np.array(m['N'], float).reshape(-1, 3); U = np.array(m['U'], float).reshape(-1, 2); si = np.array(m['si'], int).reshape(-1, 4); sw = np.array(m['sw'], float).reshape(-1, 4); mat = np.zeros(len(P), int)
    for g in m['groups']: mat[g['start']:g['start'] + g['count']] = g['materialIndex']
    kinds = [x.split('_', 1)[1] for x in m['ms']]; pre = m['ms'][0].split('_')[0]; keep = np.isin(mat, [i for i, k in enumerate(kinds) if 'pistol' not in k]); P, N, U, si, sw, mat = [a[keep] for a in (P, N, U, si, sw, mat)]
    bn = [to(b[0]) for b in m['bones']]; at = {b[0].replace('Bip02', 'Bip01').replace('Bip01_', ''): np.array(b[1:4]) for b in m['bones']}; W = np.zeros((len(P), 24)); bm = np.array(bn)
    for k in range(4): np.add.at(W, (np.arange(len(P)), bm[si[:, k]]), sw[:, k])
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9); low = P[:, 1].min(); top = P[:, 1].max(); sc = tall / (top - low); P = (P - [0, low, 0]) * sc; at = {k: (v - [0, low, 0]) * sc for k, v in at.items()}
    J = np.zeros((24, 3)); J[0] = (at['L_Thigh'] + at['R_Thigh']) / 2 + [0, .03 * tall / 1.8, 0]; J[1:6] = [at['Spine'], at['Spine1'], at['Spine2'], at['Neck'], at['Head']]
    for s in 'LR':
        for a, b in (('clav', 'Clavicle'), ('uarm', 'UpperArm'), ('larm', 'Forearm'), ('hand', 'Hand'), ('thigh', 'Thigh'), ('calf', 'Calf'), ('foot', 'Foot'), ('toe', 'Toe0')): J[B[a + s]] = at[f'{s}_{b}']
        J[B['fing' + s]] = (at[f'{s}_Finger1'] + at[f'{s}_Finger3']) / 2
    R = np.repeat(np.eye(3)[None], 24, 0); Q = J.copy()  # stood the way the movement was recorded for
    for i in range(1, 24): p = PARENT[i]; Q[i] = Q[p] + R[p] @ (J[i] - J[p]); n = BONES[i][:-1]; c = {'uarm': 1, 'larm': 1, 'hand': 1, 'thigh': 1, 'calf': 1}.get(n); R[i] = turn(J[i + 1] - J[i], RJ[i + 1] - RJ[i]) if c else R[p] if n == 'fing' else np.eye(3)
    V = np.zeros_like(P); M = np.zeros_like(N)
    for i in range(24): w = W[:, i:i + 1]; V += w * ((P - J[i]) @ R[i].T + Q[i]); M += w * (N @ R[i].T)
    lift = V[:, 1].min(); V[:, 1] -= lift; Q[:, 1] -= lift; M /= np.maximum(np.linalg.norm(M, axis=1, keepdims=True), 1e-9)
    # one sheet: body on the left, then the head, and whatever has see-through edges
    big = o.get('big', 0); SW, SH = (1536, 1024) if big else (1024, 640); bw = SH; hw = SW - SH; hh = int(SH * .6); sheet = Image.new('RGBA', (SW, SH), (60, 50, 45, 255)); u = np.mod(U[:, 0], 1.00001); v = 1 - U[:, 1]; X = np.zeros_like(U); Z = np.full(len(P), BODY)
    for i, k in enumerate(kinds):
        a = mat == i
        if 'pistol' in k or not a.any(): continue
        im = pic(who, pre, k) or pic(who, pre, 'equipment' if 'equ' in k else k)
        if im is None: print('no picture', who, k); im = Image.new('RGB', (64, 64), (30, 30, 32))
        if k == 'body':
            A = np.asarray(im.convert('RGB').resize((bw, SH), Image.LANCZOS)).copy(); al = np.full(A.shape[:2], 255, np.uint8)
            if o.get('dye'):  # cloth of one plain colour above the hips gives way to the colour the game asks for
                f = A.astype(float); r, g, b = f[..., 0], f[..., 1], f[..., 2]; w = {'red': (r - np.maximum(g, b) * 1.75 - 12) / 26 * (np.abs(g - b) < 26), 'blue': (b - r - 22) / 22, 'pink': (r - g - 28) / 24 * (b > g - 2), 'grey': (30 - np.abs(r - b)) / 12 * (r > 25)}[o['dye']]; up = Image.new('L', (bw, SH)); d = ImageDraw.Draw(up); tri = np.nonzero(a)[0].reshape(-1, 3)
                for t in tri[P[tri][:, :, 1].mean(1) > (.47 if tall > 1.5 else .53) * tall]: xy = [(u[j] * bw, v[j] * SH) for j in t]; d.polygon(xy, fill=255, outline=255)
                up = np.asarray(up.filter(ImageFilter.MaxFilter(17)), float) / 255; w = np.clip(w, 0, 1) * up; lum = f @ [.3, .4, .3]; md = np.median(lum[w > .8]); grey = np.clip(lum / md, .2, 1.7) ** 1.1 * 118; A = (f * (1 - w[..., None]) + grey[..., None] * w[..., None]).clip(0, 255).astype(np.uint8); al = (255 - 200 * w).astype(np.uint8)
            if o.get('garda'):  # a badge in another country's words comes off, and the cloth is navy
                f = A.astype(float); y = f @ [.3, .59, .11]; sat = f.max(2) - f.min(2); dark = (y < 70) & (sat < 30); f[dark] = (y[dark, None] * [.62, .8, 1.5]); A = Image.fromarray(f.clip(0, 255).astype(np.uint8)); d = ImageDraw.Draw(A); k_ = bw / 480
                for x, y_, w_, h_, back in ((240, 103, 36, 13, 1), (293, 271, 12, 6, 0)): c = A.getpixel((int((x - w_ - 5) * k_), int(y_ * k_))); d.rectangle([(x - w_) * k_, (y_ - h_) * k_, (x + w_) * k_, (y_ + h_) * k_], fill=c); t = Image.new('L', (400, 100)); ImageDraw.Draw(t).text((200, 50), 'GARDA', fill=255, font=ImageFont.truetype('DejaVuSans-Bold.ttf', 84), anchor='mm'); t = t.resize((int(w_ * 1.8 * k_), int(h_ * 1.5 * k_)), Image.LANCZOS).rotate(180 if back else 0); A.paste((235, 238, 240), (int(x * k_ - t.width / 2), int(y_ * k_ - t.height / 2)), t)
                A = np.asarray(A)
            sheet.paste(Image.fromarray(np.dstack([A, al])), (0, 0)); X[a] = np.stack([u[a] * bw / SW, v[a]], 1)
        elif k == 'head':
            q = im.convert('RGB').resize((hw, hh), Image.LANCZOS)
            if o.get('grey'): f = np.asarray(q).astype(float); y = f @ [.3, .59, .11]; hair = np.clip((78 - y) / 30, 0, 1); hair = np.asarray(Image.fromarray((hair * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), float) / 255; hair[int(hh * .72):] = 0; yy, xx = np.mgrid[:hh, :hw]; hair *= np.clip((((xx / hw - .5) / .17) ** 2 + ((yy / hh - .39) / .125) ** 2 - 1) * 3, 0, 1); q = Image.fromarray((f * (1 - hair[..., None]) + (y[..., None] * 2 + 84) * [1, .985, .96] * hair[..., None]).clip(0, 255).astype(np.uint8))
            if o.get('dark'): f = np.asarray(q).astype(float); y = f @ [.3, .59, .11]; yy = np.arange(hh)[:, None] / hh; f *= 1 - .5 * (np.clip((105 - y) / 40, 0, 1) * np.clip((.42 - yy) / .1, 0, 1))[..., None]; q = Image.fromarray(f.astype(np.uint8))
            if o.get('garda'): d = ImageDraw.Draw(q); d.rectangle([hw * .66, hh * .905, hw * .74, hh * .955], fill=(16, 18, 26))
            sheet.paste(q.convert('RGBA'), (bw, 0)); X[a] = np.stack([(bw + u[a] * hw) / SW, v[a] * hh / SH], 1); Z[a] = HEAD
        else:
            box = (bw, hh, hw, SH - hh); cut = im.mode == 'RGBA' and k == 'opacity'; q = im.convert('RGBA').resize(box[2:], Image.LANCZOS)
            if o.get('grey') and cut: f = np.asarray(q).astype(float).copy(); y = f[..., :3] @ [.3, .59, .11]; f[..., :3] = (y[..., None] * 2 + 84) * [1, .985, .96]; q = Image.fromarray(f.clip(0, 255).astype(np.uint8))
            if cut:  # hair keeps its colour right to the edge
                f = np.asarray(q).astype(float).copy(); al = np.clip((f[..., 3:] - 110) / 100, 0, 1); own = f[..., :3] * al; far = [np.dstack([np.asarray(Image.fromarray(np.dstack([own, al * 255]).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), float)]) for r in (3, 12)]; mean = own.sum((0, 1)) / al.sum(); bl = mean[None, None] * np.ones_like(own)
                for g in far[::-1]: w = np.clip(g[..., 3:] / 40, 0, 1); bl = bl * (1 - w) + g[..., :3] / np.maximum(g[..., 3:] / 255, 1e-3) * w
                f[..., :3] = f[..., :3] * al + bl * (1 - al); q = Image.fromarray(f.clip(0, 255).astype(np.uint8))
            else: q.putalpha(255)
            sheet.paste(q, box[:2]); X[a] = np.stack([(box[0] + u[a] * box[2]) / SW, (box[1] + v[a] * box[3]) / SH], 1); Z[a] = CUT if cut else HEAD
    key = np.column_stack([np.round(V * 2e4), np.round(X * 8e3), np.round(M * 40), Z]).astype(np.int64); _, a, b = np.unique(key, axis=0, return_index=True, return_inverse=True); T = b.reshape(-1, 3); T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; V, M, X, Z, W = V[a], M[a], X[a], Z[a], W[a]
    q = np.argsort(-W, 1)[:, :4]; w4 = np.take_along_axis(W, q, 1); w4 /= w4.sum(1, keepdims=True); hd = V[(q[:, 0] == 5) & (Z == HEAD)]; lo, hi = hd.min(0), hd.max(0)
    sheet.save(f'{OUT}/{name}.png'); f = open(f'{OUT}/{name}.bin', 'wb')
    for a, t in ((V, np.float32), (M, np.float32), (X, np.float32), (q, np.uint8), (np.round(w4 * 255), np.uint8), (Z, np.uint8), (T, np.uint32)): f.write(np.ascontiguousarray(a.astype(t)).tobytes())
    json.dump(dict(name=name, nv=len(V), nt=len(T), joints=np.round(Q, 5).tolist(), h=tall, head=[lo.tolist(), hi.tolist()], own=True), open(f'{OUT}/{name}.json', 'w')); print(name, len(V), len(T), 'head', (hi - lo).round(3), kinds)


for k, (who, tall, o) in FOLK.items():
    if not ONLY or k in ONLY: person(k, who, tall, o)
json.dump(list(FOLK) + ['bride'], open(f'{OUT}/order.json', 'w'))
