"""Draws two sprays of leaves on twigs, from photographed leaves (ambientCG, CC0), for the crowns of trees and the faces of hedges.
usage: python3 -I leaf.py <folder of ambientCG pictures> <out.webp>
"""
import glob, sys, math, numpy as np
from PIL import Image, ImageDraw
SRC, OUT = sys.argv[1:3]; S = 1024
def pic(n, k): return Image.open(glob.glob(f'{SRC}/{n}_*{k}.jpg')[0]).convert('RGB').resize((512, 512), Image.LANCZOS)
sets = []
for s, cols, rows in (('LeafSet016', 3, 2), ('LeafSet024', 3, 3), ('LeafSet026', 3, 2)):
    if not glob.glob(f'{SRC}/{s}_*Color.jpg'): continue
    a = pic(s, 'Color').convert('RGBA'); a.putalpha(pic(s, 'Opacity').convert('L')); w, h = 512 // cols, 512 // rows
    sets.append([a.crop((x * w, y * h, x * w + w, y * h + h)) for x in range(cols) for y in range(rows)])
def spray(seed, tint):
    r = np.random.default_rng(seed); im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im); tips = []
    def twig(x, y, a, l, w, k):
        n = 5
        for i in range(n):
            a += (r.random() - .5) * .35; X, Y = x + math.cos(a) * l / n, y + math.sin(a) * l / n; d.line((x, y, X, Y), fill=(58, 46, 32, 255), width=max(1, int(w))); x, y = X, Y; w *= .88
            if k <= 2: tips.append((x, y, a, k))
            if k and i: twig(x, y, a + (1 if (i + k) % 2 else -1) * (.55 + r.random() * .5), l * (.5 + .16 * r.random()), w * .7, k - 1)
        tips.append((x, y, a, 0))
    for i in range(7): twig(S / 2, S / 2, i * 2 * math.pi / 7 + r.random() * .5, S * .25, 8, 2)
    for i in range(130): u, v = S * .2 * math.sqrt(r.random()), r.random() * 6.28; tips.append((S / 2 + u * math.cos(v), S / 2 + u * math.sin(v), v, 1))
    kind = sets[seed % len(sets)]; tips = [t for t in tips if math.hypot(t[0] - S / 2, t[1] - S / 2) < S * (.405 + .05 * math.sin(math.atan2(t[1] - S / 2, t[0] - S / 2) * 7 + seed))]; r.shuffle(tips); m = len(tips)
    for i, (x, y, a, k) in enumerate(tips):
        for _ in range(2):
            q = kind[r.integers(len(kind))]; z = .26 * (.7 + .6 * r.random()); q = q.resize((max(4, int(q.width * z)), max(4, int(q.height * z))), Image.BILINEAR).rotate(-math.degrees(a) - 90 + (r.random() - .5) * 150, expand=True, resample=Image.BILINEAR)
            t = i / m; b = np.asarray(q.convert('RGB'), np.float32); lum = b.mean(2, keepdims=True); b = lum + (b - lum) * .8; b = b * (.38 + .62 * t) * (.75 + .5 * r.random()) * np.array(tint) * np.array([.62 + .25 * r.random(), .8, .5]); al = q.getchannel('A'); q = Image.fromarray(b.clip(0, 255).astype(np.uint8)).convert('RGBA'); q.putalpha(al)
            px, py = int(x + math.cos(a) * 9 + (r.random() - .5) * 22 - q.width / 2), int(y + math.sin(a) * 9 + (r.random() - .5) * 22 - q.height / 2)
            if px > 0 and py > 0 and px + q.width < S and py + q.height < S: im.alpha_composite(q, (px, py))
    return im
t = Image.new('RGBA', (2 * S, S)); t.paste(spray(3, (1, 1, 1)), (0, 0)); t.paste(spray(7, (.72, .84, .82)), (S, 0)); bg = np.asarray(t).copy(); bg[bg[..., 3] < 20] = [52, 74, 30, 0]; Image.fromarray(bg).save(OUT, quality=80, method=5); a = bg[..., 3] > 107; print('covered', a.mean())
