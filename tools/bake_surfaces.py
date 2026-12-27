"""Packs photographed materials (ambientCG, CC0) into two tall sheets: colour, and slope with roughness.
Each is a stack of 512 px squares that repeat without a seam. Also makes the leaves for trees and hedges.
usage: python3 -I bake_surfaces.py <folder of ambientCG pictures> <out dir>
"""
import glob, sys, numpy as np
from PIL import Image, ImageFilter, ImageEnhance
SRC, OUT = sys.argv[1:3]; S = 512; rng = np.random.default_rng(4)
# name, picture, how: 'dye' takes a house's own colour, 'as' keeps its own; strength of colour kept; brightness (linear mean)
LAYERS = [('render', 'PaintedPlaster017', 'dye', 0, .5), ('dash', 'Asphalt002', 'dye', 0, .5), ('brick', 'Bricks059', 'as', .75, .17), ('stone', 'Bricks078', 'as', .45, .30), ('slate', 'RoofingTiles003', 'as', .5, .075), ('steel', 'CorrugatedSteel005', 'dye', 0, .5), ('tar', 'Asphalt026A', 'as', .4, .085), ('lane', 'Asphalt031', 'as', .3, .15), ('path', 'PavingStones037', 'as', .4, .30), ('grass', 'Grass001', 'as', .85, .085), ('rough', 'Ground037', 'as', .7, .12), ('sand', 'Ground060', 'as', .9, .42), ('rock', 'Rocks011', 'as', .5, .16), ('wall', 'Rocks004', 'as', .3, .24), ('hedge', None, 'as', 1, .06), ('gravel', 'Rocks024S', 'as', .4, .2), ('slab', 'Concrete034', 'as', .4, .3), ('bark', 'Bark001', 'as', .7, .13)]
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055)
def pic(n, k):
    f = glob.glob(f'{SRC}/{n}_*{k}.jpg'); return Image.open(f[0]).convert('RGB').resize((S, S), Image.LANCZOS) if f else None

def leaves(size, n, wrap, big, dark):
    """leaves thrown on a square, the lowest in shade"""
    im = Image.new('RGBA', (size, size), dark); sets = []
    for s, cols, rows in (('LeafSet016', 3, 2), ('LeafSet024', 3, 3), ('LeafSet026', 3, 2)):
        c = pic(s, 'Color'); o = pic(s, 'Opacity')
        if not o: continue
        a = c.convert('RGBA'); a.putalpha(o.convert('L')); w, h = S // cols, S // rows; sets += [a.crop((x * w, y * h, x * w + w, y * h + h)) for x in range(cols) for y in range(rows)]
    for i in range(n):
        t = i / n; q = sets[rng.integers(len(sets))]; k = big * (.7 + .6 * rng.random()); q = q.resize((max(4, int(q.width * k)), max(4, int(q.height * k))), Image.BILINEAR).rotate(rng.random() * 360, expand=True, resample=Image.BILINEAR); al = q.getchannel('A'); b = np.asarray(q.convert('RGB'), np.float32); f = (.32 + .68 * t) * (.8 + .4 * rng.random()); b = b * f * np.array([.56 + .3 * rng.random(), .80, .52]); q = Image.fromarray(b.clip(0, 255).astype(np.uint8)).convert('RGBA'); q.putalpha(al)
        if wrap: x, y = rng.integers(0, size, 2); spots = [(x + a, y + c) for a in (0, -size) for c in (0, -size)]
        else:
            r = size * .43 * np.sqrt(rng.random()); a = rng.random() * 6.28; r *= .82 + .18 * np.sin(a * 5 + 1); spots = [(int(size / 2 + r * np.cos(a) - q.width / 2), int(size / 2 + r * np.sin(a) - q.height / 2))]
        for p in spots: im.alpha_composite(q, (max(0, p[0]), max(0, p[1])), (max(0, -p[0]), max(0, -p[1]))) if p[0] < size and p[1] < size and p[0] > -q.width and p[1] > -q.height else None
    return im
C = Image.new('RGB', (S, S * len(LAYERS))); N = Image.new('RGB', (S, S * len(LAYERS)))
for i, (n, src, how, keep, level) in enumerate(LAYERS):
    if src: c, nm, ro = pic(src, 'Color'), pic(src, 'NormalGL'), pic(src, 'Roughness')
    else:
        c = leaves(S, 3400, True, .13, (8, 12, 4, 255)).convert('RGB'); g = np.asarray(c.convert('L').filter(ImageFilter.GaussianBlur(1.5)), np.float32) / 255; dx = (np.roll(g, 1, 1) - np.roll(g, -1, 1)) * 5; dy = (np.roll(g, -1, 0) - np.roll(g, 1, 0)) * 5; l = np.sqrt(dx * dx + dy * dy + 1); nm = Image.fromarray(((np.stack([dx / l, dy / l, 1 / l], 2) * .5 + .5) * 255).astype(np.uint8)); ro = Image.new('RGB', (S, S), (190,) * 3)
    a = lin(np.asarray(c, np.float32) / 255); low = np.asarray(Image.fromarray((srgb(a) * 255).astype(np.uint8)).resize((8, 8), Image.BOX).resize((S, S), Image.BICUBIC), np.float32) / 255; a = a * (a.mean((0, 1)) / np.maximum(lin(low), .004)) ** .6  # evens out blotches that would show as a repeat
    g = (a @ [.2126, .7152, .0722])[..., None]; a = g + (a - g) * keep; a *= level / a.mean(); C.paste(Image.fromarray((srgb(a.clip(0, 1)) * 255 + .5).astype(np.uint8)), (0, i * S))
    q = np.asarray(nm); r = np.asarray(ro.convert('L') if ro else Image.new('L', (S, S), 200)); N.paste(Image.fromarray(np.dstack([q[..., 0], q[..., 1], r])), (0, i * S))
C.save(OUT + '/colour.webp', quality=80, method=6); N.save(OUT + '/slope.webp', quality=82, method=6)
t = Image.new('RGBA', (1024, 512)); t.paste(leaves(512, 1000, False, .17, (0, 0, 0, 0)), (0, 0))
q = leaves(512, 1000, False, .17, (0, 0, 0, 0)); b = np.asarray(q).copy(); b[..., :3] = (b[..., :3] * [.72, .82, .8]).astype(np.uint8); t.paste(Image.fromarray(b), (512, 0)); bg = np.asarray(t).copy(); m = bg[..., 3] < 20; bg[m] = [52, 74, 30, 0]; Image.fromarray(bg).save(OUT + '/leaf.webp', quality=82, method=6)
# blades of grass, side by side
g = Image.new('RGBA', (512, 256), (62, 88, 30, 0)); f, o = pic('Foliage001', 'Color'), pic('Foliage001', 'Opacity')
from PIL import ImageDraw
D = ImageDraw.Draw(big := Image.new('RGBA', (2048, 1024), (62, 88, 30, 0)))
for i in range(300):
    x = rng.random() * 1900 + 70; h = (300 + 650 * rng.random() ** 1.4); b = (rng.random() - .5) * 260; w = 8 + 9 * rng.random(); s = .5 + .6 * rng.random(); c0 = np.array([92, 122, 44]) * s if rng.random() < .85 else np.array([168, 152, 88]) * s; k = 7
    for j in range(k):
        u, v = j / k, (j + 1) / k; X = lambda t: x + b * t * t; Y = lambda t: 1024 - h * t; W = lambda t: w * (1 - t) ** .8; sh = .45 + .65 * v; D.polygon([(X(u) - W(u), Y(u)), (X(u) + W(u), Y(u)), (X(v) + W(v), Y(v)), (X(v) - W(v), Y(v))], fill=tuple(int(q) for q in (c0 * sh).clip(0, 255)) + (255,))
big.resize((512, 256), Image.LANCZOS).save(OUT + '/blades.webp', quality=82, method=6)
print([n for n, *_ in LAYERS])
