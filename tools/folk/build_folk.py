"""Dresses MakeHuman's CC0 people (its base mesh, clothes, hair and skins) for the game.

Each person in FOLK becomes one mesh with one picture sheet: a body of the right age and build, real clothes that
bend with it, shoes and hair. Skin hidden by clothes is left out. pack.mjs then thins them out for distance.
usage: MH_DATA=<makehuman-data folder> python3 -I build_folk.py <out dir> [names]
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mh import Human, SRC, load_faces

OUT = sys.argv[1]; ONLY = sys.argv[2:]; os.makedirs(OUT, exist_ok=True)
BONES = ['pelvis', 'spine1', 'spine2', 'spine3', 'neck', 'head', 'clavL', 'uarmL', 'larmL', 'handL', 'fingL', 'clavR', 'uarmR', 'larmR', 'handR', 'fingR', 'thighL', 'calfL', 'footL', 'toeL', 'thighR', 'calfR', 'footR', 'toeR']
B = {n: i for i, n in enumerate(BONES)}
SKIN, TOP, LEGS, HAIR, SHOE, KEEP = range(6)
M = 'macrodetails/'; PX = f'{SRC}/public/data/proxies'


def mapbone(n):
    n = n.replace('____head', ''); side = n[-1] if n[-2:] in ('.L', '.R') else ''; b = n.split('.')[0]
    for keys, to in ((('root', 'pelvis', 'spine05'), 'pelvis'), (('spine04',), 'spine1'), (('spine03',), 'spine2'), (('spine02', 'spine01', 'breast'), 'spine3')):
        if b in keys: return B[to]
    for k, to in (('neck', 'neck'), ('clavicle', 'clav'), ('shoulder01', 'clav'), ('upperarm', 'uarm'), ('lowerarm', 'larm'), ('wrist', 'hand'), ('metacarpal', 'hand'), ('finger1', 'hand'), ('finger', 'fing'), ('upperleg', 'thigh'), ('lowerleg', 'calf'), ('foot', 'foot'), ('toe', 'toe')):
        if b.startswith(k): return B[to + side]
    return B['head']


h = Human(); bm = np.array([mapbone(n) for n in h.bones]); NV = len(h.V)
W = np.zeros((NV, 24), np.float32)
for k in range(4): np.add.at(W, (np.arange(NV), bm[h.si[:, k]]), h.sw[:, k])
SH = [i for i, n in enumerate(h.bones) if n.startswith('shoulder01')]  # the shoulder's own joint, which this rig lacks: shared between collar bone and arm
for k in range(4):
    m = np.isin(h.si[:, k], SH); v = np.flatnonzero(m)
    for i in v: s_ = 'L' if bm[h.si[i, k]] == B['clavL'] else 'R'; x = h.sw[i, k] * .5; W[i, B['clav' + s_]] -= x; W[i, B['uarm' + s_]] += x
W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
BODY = [f for f in h.faces if f[1] == 0]; BV = np.unique([i for f in BODY for i in f[0]])


def macro(sex, age, weight=0., muscle=0.):
    """weight and muscle from -1 to 1"""
    u = lambda m, w: f'{M}universal-{sex}-{age}-{m}muscle-{w}weight'
    r = {f'{M}caucasian-{sex}-{age}': 1, u('average', 'average'): 1 - max(abs(weight), abs(muscle))}
    if weight: r[u('average', 'max' if weight > 0 else 'min')] = abs(weight)
    if muscle: r[u('max' if muscle > 0 else 'min', 'average')] = abs(muscle)
    r[f'{M}proportions/{sex}-{age}-averagemuscle-averageweight-idealproportions'] = .45
    return r


def blend(a, b, t):
    r = {k: v * (1 - t) for k, v in a.items()}
    for k, v in b.items(): r[k] = r.get(k, 0) + v * t
    return r


def smooth01(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


sym = lambda k, x: {f'{k.split("/")[0]}/{s}-{k.split("/")[1]}': x for s in 'lr'}
FACE = [
    {'chin/chin-width-max': .4, 'nose/nose-hump-morehump': .4, 'head/head-rectangular': .4},
    {'head/head-round': .5, 'nose/nose-point-up': .4, 'nose/nose-width3-max': .3, **sym('cheek/cheek-volume-inflate', .4)},
    {'head/head-oval': .5, 'nose/nose-scale-depth-incr': .4, 'chin/chin-height-max': .3, **sym('cheek/cheek-bones-out', .4)},
    {'head/head-square': .5, 'chin/chin-cleft-in': .5, 'nose/nose-width1-max': .4, 'head/head-age-more': .3},
    {'head/head-triangular': .3, 'nose/nose-volume-potato': .6, 'mouth/mouth-lowerlip-volume-inflate': .3, **sym('ears/ear-scale-incr', .3)},
    {'head/head-oval': .4, 'nose/nose-point-up': .3, 'mouth/mouth-scale-horiz-incr': .2},
    {'head/head-round': .3, 'nose/nose-scale-vert-incr': .2, 'chin/chin-prominent-more': .2},
]
FACE = [{k: v for k, v in f.items() if k in h.tidx} for f in FACE]
man = lambda age=.3, **k: blend(macro('male', 'young', **k), macro('male', 'old', **k), age)
woman = lambda age=.3, **k: blend(macro('female', 'young', **k), macro('female', 'old', **k), age)
lad = lambda sex, t: blend(macro(sex, 'child'), macro(sex, 'young'), t)
# height, body, face, skin, clothes, shoes, hair, brows, special
FOLK = {
    'shirt': dict(h=1.80, w=man(.25), f=0, skin='young_caucasian_male', c='male_casualsuit03', s='shoes02', hair='short02'),
    'jacket': dict(h=1.77, w=man(.55, weight=.35), f=3, skin='middleage_caucasian_male', c='male_casualsuit05', s='shoes03', hair='short04'),
    'jumper': dict(h=1.83, w=man(.05, muscle=.3), f=2, skin='young_caucasian_male', c='male_casualsuit02', s='shoes05', hair='short01'),
    'suit': dict(h=1.81, w=man(.5), f=2, skin='middleage_caucasian_male', c='male_elegantsuit01', s=None, hair='short04'),
    'farmer': dict(h=1.74, w=man(.85, weight=.45), f=4, skin='old_caucasian_male', c='male_worksuit01', s='shoes02', hair='short02'),
    'tee': dict(h=1.67, w=woman(.1), f=5, skin='young_caucasian_female', c='female_casualsuit01', s='shoes05', hair='long01'),
    'blouse': dict(h=1.69, w=woman(.35), f=2, skin='middleage_caucasian_female', c='female_elegantsuit01', s='shoes03', hair='bob01'),
    'nana': dict(h=1.61, w=woman(.95, weight=.4), f=1, skin='old_caucasian_female', c='female_elegantsuit01', s='shoes03', hair='ponytail01', skirt=.62),
    'boy': dict(h=1.36, w=lad('male', .12), f=1, skin='young_caucasian_male', c='male_casualsuit04', s='shoes05', hair='short01'),
    'girl': dict(h=1.33, w=lad('female', .12), f=5, skin='young_caucasian_female', c='female_casualsuit01', s='shoes05', hair='ponytail01'),
    'garda': dict(h=1.84, w=man(.3, muscle=.2), f=0, skin='middleage_caucasian_male', c='male_casualsuit01', s='shoes03', hair='short04', paint='garda'),
    'magpie': dict(h=1.78, w=man(.1), f=6, skin='young_caucasian_male', c='male_casualsuit02', s='shoes05', hair='short01', paint='magpie'),
    'bride': dict(h=1.70, w=woman(.1), f=5, skin='young_caucasian_female', c='female_elegantsuit01', s=None, hair='bob01', skirt=.97, paint='white'),
    'lad': dict(h=1.62, w=lad('male', .55), f=6, skin='young_caucasian_male', c='male_casualsuit02', s='shoes05', hair='short02'),
    'lass': dict(h=1.60, w=lad('female', .6), f=5, skin='young_caucasian_female', c='female_casualsuit01', s='shoes05', hair='ponytail01'),
}


def read(kind, name):
    d = json.load(open(f'{PX}/{kind}/{name}/{name}.json')); m = d['metadata']; t = f'{PX}/{kind}/{name}/textures'
    pic = [p for p in sorted(os.listdir(t)) if 'normal' not in p and '_ao' not in p and 'spec' not in p.lower() and 'bump' not in p.lower() and p.endswith('.png')]
    pic = ([p for p in pic if 'diffuse' in p] or pic)[0]
    return dict(faces=load_faces(d), uv=np.array(d['uvs'][0], np.float32).reshape(-1, 2), ref=np.array(m['ref_vIdxs']), wt=np.array(m['weights'], np.float32), off=np.array(m['offsets'], np.float32), dele=np.array(m.get('deleteVerts') or [0] * NV)[:NV] > 0, dir=t, pic=Image.open(f'{t}/{pic}').convert('RGBA'), name=name)


def tri(q): return [(q[0], q[1], q[2])] if len(q) == 3 else [(q[0], q[1], q[2]), (q[0], q[2], q[3])]


def components(n, faces):
    p = list(range(n))
    def f(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for q in faces:
        for a in q[0][1:]: p[f(a)] = f(q[0][0])
    return np.array([f(a) for a in range(n)])


def cover(uv, faces, size):
    """which part of the sheet these faces use"""
    im = Image.new('L', size, 0); d = ImageDraw.Draw(im)
    for f in faces: d.polygon([(uv[u][0] * size[0], (1 - uv[u][1]) * size[1]) for u in f[2]], fill=255, outline=255)
    return im.filter(ImageFilter.MaxFilter(5))


def positions(uv, faces, P, size):
    """where on the body each point of the sheet lies"""
    out = np.full((size[1], size[0], 3), np.nan, np.float32)
    for f in faces:
        for t in tri(range(len(f[0]))):
            a = np.array([[uv[f[2][i]][0] * size[0], (1 - uv[f[2][i]][1]) * size[1]] for i in t]); q = P[[f[0][i] for i in t]]
            x0, y0 = np.floor(a.min(0) - 1).astype(int); x1, y1 = np.ceil(a.max(0) + 2).astype(int); x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, size[0]), min(y1, size[1])
            if x1 <= x0 or y1 <= y0: continue
            X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5); d = (a[1, 1] - a[2, 1]) * (a[0, 0] - a[2, 0]) + (a[2, 0] - a[1, 0]) * (a[0, 1] - a[2, 1])
            if abs(d) < 1e-6: continue
            u = ((a[1, 1] - a[2, 1]) * (X - a[2, 0]) + (a[2, 0] - a[1, 0]) * (Y - a[2, 1])) / d; v = ((a[2, 1] - a[0, 1]) * (X - a[2, 0]) + (a[0, 0] - a[2, 0]) * (Y - a[2, 1])) / d; w = 1 - u - v
            ok = (u > -.15) & (v > -.15) & (w > -.15); out[y0:y1, x0:x1][ok] = (u[..., None] * q[0] + v[..., None] * q[1] + w[..., None] * q[2])[ok]
    return out


def even(rgb, mask, lo=.45, hi=1.5, level=165):
    """a cloth with its colour taken out, so that the game can dye it"""
    g = rgb.astype(np.float32) @ np.array([.3, .59, .11], np.float32); m = np.median(g[mask]) if mask.any() else 128
    return np.repeat((np.clip(g / max(m, 1), lo, hi) * level).clip(0, 255)[..., None], 3, 2)


SHEET = (1024, 512)
CLOTH = (0, 0, 512, 512); HEAD = (512, 0, 184, 356); HANDS = (512, 360, 440, 84); HAIRB = (700, 0, 256, 256); SHOES = (700, 260, 96, 96); BROW = (800, 260, 128, 40); EYE = (800, 304, 52, 52); PLAIN = (860, 304, 60, 52)
HS = (.632, .172, .992, .868); NS = (0, .836, .86, 1.0)  # parts of MakeHuman's skin picture: the head, the hands


def put(uv, box): return np.stack([(box[0] + uv[:, 0] * box[2]) / SHEET[0], (box[1] + (1 - uv[:, 1]) * box[3]) / SHEET[1]], 1)


def person(name, o):
    V = h.morph(o['w'] | {k: o['w'].get(k, 0) + v for k, v in FACE[o['f']].items()}) * .1; V[:, 1] -= V[BV, 1].min(); SC = o['h'] / V[BV, 1].max(); V *= SC
    j = lambda n: h.joint(V, n)
    J = {'pelvis': (j('upperleg01.L____head') + j('upperleg01.R____head')) / 2 + [0, .03 * SC, 0], 'spine1': j('spine04____head'), 'spine2': j('spine03____head'), 'spine3': j('spine02____head'), 'neck': j('neck01____head'), 'head': j('head____head')}
    for s in 'LR':
        J.update({'clav' + s: j(f'clavicle.{s}____head'), 'uarm' + s: j(f'upperarm01.{s}____head'), 'larm' + s: j(f'lowerarm01.{s}____head'), 'hand' + s: j(f'wrist.{s}____head'), 'fing' + s: (j(f'finger2-1.{s}____head') + j(f'finger4-1.{s}____head')) / 2, 'thigh' + s: j(f'upperleg01.{s}____head'), 'calf' + s: j(f'lowerleg01.{s}____head'), 'foot' + s: j(f'foot.{s}____head'), 'toe' + s: (j(f'toe2-1.{s}____head') + j(f'toe3-1.{s}____head')) / 2})
    J = np.array([J[n] for n in BONES]); sheet = Image.new('RGBA', SHEET, (128, 128, 128, 255)); P_, U_, Z_, W_, T_ = [], [], [], [], []; n = 0

    def add(P, w, uv, zone, faces):
        nonlocal n
        key = {}; vi = []; ui = []; T = []
        for f in faces:
            q = []
            for i, u in zip(f[0], f[2]):
                if (i, u) not in key: key[(i, u)] = len(vi); vi.append(i); ui.append(u)
                q.append(key[(i, u)])
            T += tri(q)
        P_.append(P[vi]); W_.append(w[vi]); U_.append(uv[ui]); Z_.append(np.asarray(zone)[vi]); T_.append(np.array(T, int).reshape(-1, 3) + n); n += len(vi)

    def fit(p): return (V[p['ref']] * p['wt'][:, :, None]).sum(1) + p['off'] * .1 * SC, (W[p['ref']] * p['wt'][:, :, None]).sum(1).clip(0)

    gone = np.zeros(NV, bool); cl = read('clothes', o['c']); P, w = fit(cl); hipy = J[0][1]; faces = cl['faces']; comp = components(len(P), faces); zone = np.zeros(len(P), int)
    for c in np.unique(comp):
        m = comp == c; top = P[m, 1].max(); mid = P[m, 1].mean(); zone[m] = TOP if mid > hipy + .06 * SC or abs(P[m, 0]).min() > abs(J[B['uarmL']][0]) else LEGS
        if mid < .14 * o['h'] and top < .2 * o['h']: zone[m] = SHOE
    if o['c'] == 'male_casualsuit01':  # one piece: told apart by where each part lies on the sheet
        u1 = np.zeros((len(P), 2)); [u1.__setitem__(i, cl['uv'][u]) for f in faces for i, u in zip(f[0], f[2])]; zone[:] = np.where((u1[:, 0] > .36) & (u1[:, 0] < .715), LEGS, TOP); zone[(u1[:, 1] > .68) & ((u1[:, 0] < .33) | (u1[:, 0] > .7)) & (P[:, 1] < .3)] = SHOE
    pic = cl['pic']; A = np.array(pic); size = pic.size; rgb = A[..., :3].astype(np.float32)
    ao = f"{cl['dir']}/{o['c']}_ao.png"
    if os.path.exists(ao): rgb *= (.35 + .65 * np.array(Image.open(ao).convert('L').resize(size), np.float32) / 255)[..., None]
    if 'casualsuit02' in o['c'] or o['c'] in ('male_casualsuit04', 'female_casualsuit01', 'male_casualsuit06'):  # the maker's badge and piping come off
        r, g, b = [A[..., k].astype(int) for k in range(3)]; bad = (r > b + 25) & (r > 110) | ((abs(r - b) < 45) & (r > 95)); fz = [f for f in faces if zone[f[0][0]] == TOP]; bad &= np.array(cover(cl['uv'], fz, size)) > 0
        bad = np.array(Image.fromarray((bad * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0; ok = (np.array(cover(cl['uv'], fz, size)) > 0) & ~bad; md = np.median(rgb[ok], 0); grain = np.random.default_rng(3).normal(0, 4, bad.shape)[..., None]; rgb[bad] = (md + grain)[bad]
    for z in (TOP, LEGS):
        fz = [f for f in faces if zone[f[0][0]] == z]
        if not fz: continue
        m = np.array(cover(cl['uv'], fz, size)) > 0
        if o['c'] == 'male_worksuit01' or o['c'] == 'male_elegantsuit01':
            sat = rgb.max(2) - rgb.min(2); part = m & (rgb.max(2) < (120 if 'elegant' in o['c'] else 999)); rgb[part] = even(rgb, m)[part]
        else:
            if z == TOP and o['c'] in ('male_casualsuit03', 'male_casualsuit05', 'female_elegantsuit01'): q = np.median(rgb[m], 0); rgb[m] = rgb[m] * .24 + q * .76
            rgb[m] = even(rgb, m, *((.6, 1.35) if z == LEGS else (.45, 1.5)))[m]
    if o.get('paint') in ('garda', 'magpie'):
        Q = positions(cl['uv'], [f for f in faces if zone[f[0][0]] == TOP], P, size); y = Q[..., 1]; ax = np.abs(Q[..., 0]); has = ~np.isnan(y); body = has & (ax < abs(J[B['uarmL']][0]) + .012); lum = rgb[..., :1] / 165
        if o['paint'] == 'garda':
            lo, hi = hipy + .06, J[B['neck']][1]; vest = body & (y < hi + .02); rgb[has] = (np.array([22, 32, 62]) * lum)[has]; rgb[vest] = (np.array([222, 232, 40]) * np.clip(lum, .55, 1.2))[vest]
            for c in (lo + .10, lo + .24): b2 = vest & (abs(y - c) < .028); rgb[b2] = (np.array([205, 210, 212]) * np.clip(lum, .6, 1.2))[b2]; e = vest & (abs(abs(y - c) - .031) < .004); rgb[e] = [30, 38, 66]
        else:
            band = has & (np.floor((y if 0 else np.where(ax > .24, ax * 1.1, y)) / .085) % 2 == 0); rgb[has] = (np.array([26, 27, 31]) * lum)[has]; rgb[band] = (np.array([228, 228, 224]) * np.clip(lum, .6, 1.1))[band]
        zone[zone == TOP] = KEEP
    if o['c'] == 'male_elegantsuit01':  # the shirt and tie keep their own colours: only dark cloth is dyed
        pass
    al = np.where(A[..., 3:] < 128, 255, 255); im = Image.fromarray(np.concatenate([rgb.clip(0, 255), al], 2).astype(np.uint8)); sheet.paste(im.resize(CLOTH[2:], Image.LANCZOS), CLOTH[:2])
    cuv = cl['uv'].copy()
    if o['c'] == 'male_casualsuit01' and o['s']: faces = [f for f in faces if zone[f[0][0]] != SHOE]
    if o.get('skirt'):  # a longer skirt from MakeHuman's skirt helper
        faces = [f for f in faces if zone[f[0][0]] != LEGS]
    add(P, w, put(cuv, CLOTH), zone, faces); gone |= cl['dele']
    if o.get('skirt'):
        sk = [f for f in h.faces if h.groups[f[1]] == 'helper-skirt']; ids = np.unique([i for f in sk for i in f[0]]); S = V.copy(); top = S[ids, 1].max(); bot = S[ids, 1].min(); want = top - o['skirt'] * top * 1.0 if o['skirt'] > .9 else hipy * (1 - o['skirt'])
        S[:, 1] = top - (top - S[:, 1]) * (top - max(want, .02)) / (top - bot); k = ((top - S[:, 1]) / top).clip(0, 1); flare = (.93 + .07 * smooth01((top - S[:, 1]) / (.16 * SC))) + k * (.35 if o['skirt'] > .9 else .05); S[:, 0] *= flare; S[:, 2] = (S[:, 2] - J[0][2]) * flare + J[0][2]
        sw = np.zeros((NV, 24), np.float32); side = 1 / (1 + np.exp(-S[:, 0] / .05)); t = ((hipy - S[:, 1]) / hipy).clip(0, 1); lg = (t * 2.2).clip(0, .8); kn = ((t - .5) * 2).clip(0, 1) * .7
        sw[:, 0] = 1 - lg; 
        for s_, q in (('L', side), ('R', 1 - side)): sw[:, B['thigh' + s_]] = lg * q * (1 - kn); sw[:, B['calf' + s_]] = lg * q * kn
        ang = np.arctan2(S[:, 0], S[:, 2]); uv = np.stack([.12 + .5 * abs(ang) / np.pi, .55 + .3 * (S[:, 1] / top)], 1); fs = [(f[0], 0, f[0]) for f in sk]; add(S * [1.0, 1, 1.0], sw, put(uv, CLOTH), np.full(NV, LEGS), fs)
        legs = np.isin(W.argmax(1), [B['thighL'], B['thighR']]) & (V[:, 1] > hipy * (1 - o['skirt']) + .05); gone |= legs
    if o['s']:
        sh = read('clothes', o['s']); P, w = fit(sh); add(P, w, put(sh['uv'], SHOES), np.full(len(P), SHOE), sh['faces']); gone |= sh['dele']; sheet.paste(sh['pic'].convert('RGB').resize(SHOES[2:], Image.LANCZOS), SHOES[:2])
    # skin: head and hands from the picture, the rest a plain patch of it
    d = f"{SRC}/public/data/skins/{o['skin']}"; j_ = json.load(open(f"{d}/{o['skin']}.json")); pics = sorted(p for p in os.listdir(d + '/textures') if p.endswith('.png') and 'special' not in p); sk = Image.open(f'{d}/textures/{pics[0]}').convert('RGB'); sw_, sh_ = sk.size
    crop = lambda r: sk.crop([int(r[0] * sw_), int(r[1] * sh_), int(r[2] * sw_), int(r[3] * sh_)])
    sheet.paste(crop(HS).resize(HEAD[2:], Image.LANCZOS), HEAD[:2]); sheet.paste(crop(NS).resize(HANDS[2:], Image.LANCZOS), HANDS[:2]); sheet.paste(crop((.32, .3, .4, .37)).resize(PLAIN[2:], Image.BICUBIC).filter(ImageFilter.GaussianBlur(5)), PLAIN[:2])
    u, v = h.uv[:, 0], 1 - h.uv[:, 1]; uv = np.zeros_like(h.uv); a = (u >= HS[0]) & (v >= HS[1]) & (v <= HS[3]); b = ~a & (v > NS[1]) & (u <= NS[2]); r = lambda q, box: np.stack([(box[0] + (u - q[0]) / (q[2] - q[0]) * box[2]) / SHEET[0], (box[1] + (v - q[1]) / (q[3] - q[1]) * box[3]) / SHEET[1]], 1)
    uv[:] = [(PLAIN[0] + 8 + 0) / SHEET[0], (PLAIN[1] + 26) / SHEET[1]]; uv[:, 0] += (u * 40 / SHEET[0]); uv[a] = r(HS, HEAD)[a]; uv[b] = r(NS, HANDS)[b]
    inner = lambda f: all(gone[i] for i in f[0]); mouth = [f for f in BODY if not inner(f)]; add(V, W, uv, np.full(NV, SKIN), mouth)
    # eyes
    for g, s in (('helper-l-eye', 1), ('helper-r-eye', -1)):
        ef = [f for f in h.faces if h.groups[f[1]] == g]; ids = np.unique([i for f in ef for i in f[0]]); c = (V[ids].min(0) + V[ids].max(0)) / 2; R = np.ptp(V[ids][:, 0]) / 2; e = np.stack([(V[:, 0] - c[0]) / R * .5 + .5, (V[:, 1] - c[1]) / R * .5 + .5], 1); e = np.where((V[:, 2] < c[2])[:, None], [.02, .02], e).clip(0.02, .98); w = np.zeros((NV, 24), np.float32); w[:, B['head']] = 1; add(V, w, put(e, EYE), np.full(NV, KEEP), [(f[0], 0, f[0]) for f in ef if V[list(f[0]), 2].mean() > c[2]])
    q = 4; e = Image.new('RGB', (52 * q, 52 * q), (226, 220, 214)); D = ImageDraw.Draw(e); c = 26 * q
    for rad, colr in ((12.2, (40, 52, 60)), (11, (88, 122, 140)), (8, (112, 146, 156)), (5, (14, 14, 16))): D.ellipse([c - rad * q, c - rad * q, c + rad * q, c + rad * q], fill=colr)
    D.ellipse([c - 6 * q, c - 8 * q, c - 2 * q, c - 4 * q], fill=(255, 255, 255)); sheet.paste(e.resize((52, 52), Image.LANCZOS), EYE[:2])
    # brows and hair
    br = read('eyebrows', 'eyebrow00%d' % (1 + o['f'] % 4)); P, w = fit(br); add(P, w, put(br['uv'], BROW), np.full(len(P), HAIR), br['faces']); bp = np.array(br['pic'].resize(BROW[2:], Image.LANCZOS)); bp[..., :3] = 110; sheet.paste(Image.fromarray(bp), BROW[:2])
    hr = read('hair', o['hair']); P, w = fit(hr)
    if o['hair'] in ('long01', 'ponytail01', 'bob01', 'bob02'): lo = P[:, 1] < J[B['neck']][1]; w = np.where(lo[:, None], np.eye(24, dtype=np.float32)[B['spine3']] * .75 + w * .25, w)
    add(P, w, put(hr['uv'], HAIRB), np.full(len(P), HAIR), hr['faces']); H = np.array(hr['pic'].resize(HAIRB[2:], Image.LANCZOS)); m = H[..., 3] > 100; H[..., :3] = even(H[..., :3].astype(np.float32), m, .35, 1.9, 125); sheet.paste(Image.fromarray(H), HAIRB[:2])
    P = np.vstack(P_); U = np.vstack(U_); Z = np.concatenate(Z_); WW = np.vstack(W_); T = np.vstack(T_)
    if o.get('paint') == 'magpie':  # a black band across the eyes
        S = np.array(sheet); Q = positions(np.stack([(U[:, 0] * 1024 - HEAD[0]) / HEAD[2], 1 - (U[:, 1] * 512 - HEAD[1]) / HEAD[3]], 1), [(t, 0, t) for t in T if (Z[t] == SKIN).all() and U[t[0], 0] * 1024 > HEAD[0] and U[t[0], 1] * 512 < HEAD[3] and U[t[0], 0] * 1024 < HEAD[0] + HEAD[2]], P, HEAD[2:]); ey = J[B['head']][1]; er = V[[i for f in h.faces if h.groups[f[1]] == 'helper-l-eye' for i in f[0]]].mean(0); b = abs(Q[..., 1] - er[1]) < .021; S[HEAD[1]:HEAD[1] + HEAD[3], HEAD[0]:HEAD[0] + HEAD[2], :3][b] = [18, 18, 20]; sheet = Image.fromarray(S)
    k = np.unique(np.round(P * 20000).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1); N = np.zeros((k.max() + 1, 3)); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); [np.add.at(N, k[T[:, i]], fn) for i in range(3)]; N = (N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12))[k]
    q = np.argsort(-WW, 1)[:, :4]; w4 = np.take_along_axis(WW, q, 1); w4 /= np.maximum(w4.sum(1, keepdims=True), 1e-6)
    head = P[(q[:, 0] == B['head']) & (Z == SKIN)]
    sheet.save(f'{OUT}/{name}.png'); f = open(f'{OUT}/{name}.bin', 'wb')
    for a, t in ((P, np.float32), (N, np.float32), (U, np.float32), (q, np.uint8), (np.round(w4 * 255), np.uint8), (Z, np.uint8), (T, np.uint32)): f.write(np.ascontiguousarray(a.astype(t)).tobytes())
    json.dump(dict(name=name, nv=len(P), nt=len(T), joints=np.round(J, 5).tolist(), h=o['h'], head=[head.min(0).tolist(), head.max(0).tolist()], own=bool(o.get('paint') in ('garda', 'magpie'))), open(f'{OUT}/{name}.json', 'w')); print(name, len(P), len(T), {i: int((Z == i).sum()) for i in range(6)})


for k, o in FOLK.items():
    if not ONLY or k in ONLY: person(k, o)
json.dump(list(FOLK), open(f'{OUT}/order.json', 'w'))
