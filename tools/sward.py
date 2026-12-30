"""Draws the standing grass: six tufts on one sheet. Top row (v above a half): meadow plants. Bottom row: plain grass."""
import math, random, sys
from PIL import Image, ImageDraw
import numpy as np
S, CW, CH = 4, 341, 256
R = random.Random(7)
def mix(a, b, t): return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
def curve(x, lean, h, n=26, droop=0.0):
    """A stalk from the foot: leaning, then bending over under its own weight."""
    o = []
    for i in range(n + 1):
        t = i / n; o.append((x + lean * (t ** 1.9), CH - h * (t - droop * t ** 3.2)))
    return o
def blade(d, x, lean, h, w, foot, tip, droop=0.0):
    p = curve(x, lean, h, droop=droop); n = len(p) - 1
    for i in range(n):
        t = i / n; W = lambda q: w * max(0, 1 - q ** 1.7) ** 0.8 * (0.8 + 0.2 * min(1, q * 3)); w0, w1 = W(t), W((i + 1) / n)
        c = mix(foot, tip, min(1, t * 1.15)); a, b = p[i], p[i + 1]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy) or 1; nx, ny = -dy / l, dx / l
        for k, (u0, u1, sh) in enumerate(((-1, -0.12, 0.86), (-0.12, 0.12, 1.22), (0.12, 1, 1.0))):
            q = [(a[0] + nx * w0 * u0 / 2, a[1] + ny * w0 * u0 / 2), (a[0] + nx * w0 * u1 / 2, a[1] + ny * w0 * u1 / 2), (b[0] + nx * w1 * u1 / 2, b[1] + ny * w1 * u1 / 2), (b[0] + nx * w1 * u0 / 2, b[1] + ny * w1 * u0 / 2)]
            d.polygon([(X * S, Y * S) for X, Y in q], fill=tuple(int(max(0, min(255, v * sh))) for v in c) + (255,))
    return p
GREENS = [((26, 40, 14), (92, 122, 44)), ((30, 46, 16), (108, 134, 52)), ((22, 38, 16), (76, 112, 46)), ((36, 48, 18), (122, 138, 58))]
STRAW = ((58, 52, 28), (150, 134, 78))
def grass(d, n, hi, w=(3.4, 7.5), straw=0.05, room=150, wide=0.36):
    items = []
    for _ in range(n):
        u = R.gauss(0, wide); u = max(-1, min(1, u)); x = CW / 2 + u * room * 0.72; h = hi * R.uniform(0.42, 1.0) * (1 - 0.32 * abs(u)); items.append((h, x, u))
    items.sort(reverse=True)
    for h, x, u in items:
        f, t = STRAW if R.random() < straw else R.choice(GREENS); k = R.uniform(0.8, 1.12); f = tuple(v * k for v in f); t = tuple(v * k for v in t)
        lean = u * 46 + R.gauss(0, 20); lean = max(-(x - 8), min(CW - 8 - x, lean)); blade(d, x, lean, h, R.uniform(*w), f, t, droop=R.uniform(0, 0.24))
def dot(d, x, y, r, c, ry=None): ry = ry or r; d.ellipse([(x - r) * S, (y - ry) * S, (x + r) * S, (y + ry) * S], fill=c + (255,))
def seeds(d, p, kind):
    x, y = p[-1]; bx, by = p[-6]; tone = R.choice([(150, 128, 86), (138, 112, 84), (164, 146, 96)])
    if kind == 0:  # a tight ear, like foxtail
        for i in range(16): t = i / 15; dot(d, bx + (x - bx) * t + R.uniform(-1, 1), by + (y - by) * t, 2.7 * (1 - 0.55 * abs(t - 0.4)), mix_i(tone, R.uniform(0.8, 1.15)), 3.4)
    else:  # loose, like bent or meadow grass
        for i in range(26): t = R.random(); s = (1 - t) * 13 + 2; X = bx + (x - bx) * t + R.uniform(-s, s); Y = by + (y - by) * t - abs(R.gauss(0, 3)); d.line([((bx + (x - bx) * t) * S, (by + (y - by) * t + 4) * S), (X * S, Y * S)], fill=mix_i(tone, 0.75) + (255,), width=3); dot(d, X, Y, 1.5, mix_i(tone, R.uniform(0.85, 1.2)), 2.4)
def mix_i(c, k): return tuple(int(max(0, min(255, v * k))) for v in c)
def cell(fn):
    im = Image.new('RGBA', (CW * S, CH * S), (0, 0, 0, 0)); fn(ImageDraw.Draw(im)); return im
def plain(hi, n, w): return lambda d: grass(d, n, hi, w, wide=0.5, room=205)
def heads(d):
    grass(d, 60, 165)
    for i in range(11):
        x = CW / 2 + R.gauss(0, 48); p = blade(d, x, R.gauss(0, 26) + (x - CW / 2) * 0.3, R.uniform(190, 244), 2.2, (52, 62, 26), (134, 130, 72), droop=0.06); seeds(d, p, i % 2)
def flowers(d):
    grass(d, 74, 150, (3, 6))
    for i in range(9):
        x = CW / 2 + R.gauss(0, 60); x = max(40, min(CW - 40, x)); p = blade(d, x, R.gauss(0, 18), R.uniform(110, 200), 1.9, (40, 56, 20), (96, 120, 48)); X, Y = p[-1]
        if i % 3 == 0:  # clover
            for _ in range(26): dot(d, X + R.gauss(0, 3), Y + R.gauss(0, 3), 1.6, mix_i((176, 96, 136), R.uniform(0.8, 1.2)), 2.4)
        else:  # buttercup, seen from the side
            for a in range(5): dot(d, X + math.cos(a * 1.257) * 3.4, Y + math.sin(a * 1.257) * 2, 3, mix_i((226, 186, 26), R.uniform(0.86, 1.08)), 2.2)
            dot(d, X, Y, 1.7, (176, 140, 24))
def dock(d):
    grass(d, 46, 130, (3, 6))
    for u in (-1.0, 0.95, -0.6, 0.5, -0.25, 0.15):  # broad leaves
        f = mix((34, 58, 20), (58, 72, 24), R.random()); blade(d, CW / 2 + u * 14, u * 88, R.uniform(92, 150) * (1.1 - 0.35 * abs(u)), 25, f, mix(f, (112, 134, 52), 0.75), droop=0.3)
    for i in range(3):
        p = blade(d, CW / 2 + R.uniform(-9, 9), R.uniform(-22, 22), R.uniform(170, 232), 3.4, (78, 62, 34), (112, 66, 40))
        for q in p[11:]:
            for _ in range(9): dot(d, q[0] + R.gauss(0, 4.4), q[1] + R.gauss(0, 3), 1.9, mix_i((92, 58, 36), R.uniform(0.7, 1.2)))
sheet = Image.new('RGBA', (CW * 3, CH * 2), (0, 0, 0, 0)); cells = [heads, flowers, dock, plain(214, 128, (3.2, 7)), plain(236, 112, (2.8, 5.6)), plain(192, 140, (3.6, 8))]
for i, f in enumerate(cells): sheet.paste(cell(f).resize((CW, CH), Image.LANCZOS), ((i % 3) * CW, (i // 3) * CH))
a = np.asarray(sheet).astype(float); rgb, al = a[..., :3], a[..., 3:]
# colour is spread out under the clear parts, so that far-off grass gets no dark rims
acc, w = rgb * al, al.copy()
for r in (1, 2, 4, 8, 16, 32):
    for ax in (0, 1): acc = acc + (np.roll(acc, r, ax) + np.roll(acc, -r, ax)) * 0.4; w = w + (np.roll(w, r, ax) + np.roll(w, -r, ax)) * 0.4
fill = acc / np.maximum(w, 1e-6); out = np.where(al > 200, rgb, fill); img = Image.fromarray(np.concatenate([out, al], -1).clip(0, 255).astype('uint8'), 'RGBA')
base = np.asarray(img)[CH:]; m = base[..., 3] > 128; lin = (base[..., :3][m] / 255.0) ** 2.2; print('mean of plain grass, linear:', lin.mean(0).round(4)); img.save(sys.argv[1], quality=88, method=6, exact=True)
b = Image.new('RGB', img.size, (96, 112, 60)); b.paste(img, (0, 0), img); b.save('/tmp/sw.png')
