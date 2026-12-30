"""Draws the two sprays of leaves that trees and hedges are made of: small leaves with ribs, each throwing a shadow on the ones below.
Usage: python3 tools/leaves.py old.webp new.webp   (the old picture only gives each spray's average colour)"""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
random.seed(5); np.random.seed(5)
old = Image.open(sys.argv[1]).convert('RGBA'); S = 1024; assert old.size == (2*S, S)

def leaf(kind, size, seed):
    """One leaf, stalk at the bottom, drawn large: colour as shades of grey round 1, and its outline."""
    r = random.Random(seed); K = 4; n = int(size*1.35)*K; c = n/2; L = size*K*0.5; pts = []
    for i in range(121):
        t = i/120*2*math.pi; y = -math.cos(t); s = math.sin(t)          # y from the stalk (-1) to the tip (1)
        w = 0.56*(1-abs(y)**2.3)**0.75*(1-0.22*y) if kind else 0.5*(1-abs(y)**2.6)**0.7*(0.82+0.3*math.cos((y+0.12)*10.5))*(1.08+0.1*y)
        w *= 1+0.035*math.sin(i*2.6); bend = 0.07*math.sin(y*1.7+seed)
        pts.append((c+(math.copysign(w, s) if abs(s) > 1e-6 else 0)*L+bend*L, c-y*L))
    m = Image.new('L', (n, n), 0); ImageDraw.Draw(m).polygon(pts, fill=255); ImageDraw.Draw(m).line([(c, c+L*0.9), (c+0.05*L, c+L*1.22)], fill=255, width=max(2, K))
    yy, xx = np.mgrid[0:n, 0:n]; u = (xx-c)/L; v = (c-yy)/L; tilt = r.uniform(-0.22, 0.22)
    g = 1+tilt*np.sign(u)*np.minimum(1, np.abs(u)*3)+0.1*v-0.28*np.abs(u)**1.5       # the two halves fold up from the rib and catch the light differently
    g += 0.05*np.sin((v*1.0-np.abs(u)*0.85)*19)                                      # side veins
    g = np.where(np.abs(u-0.07*np.sin(v*1.7+seed)) < 0.022, g+0.3, g); g = Image.fromarray(np.clip(g*128, 0, 255).astype('uint8'))
    q = (n//K, n//K); return g.resize(q, Image.LANCZOS), m.resize(q, Image.LANCZOS)

out = Image.new('RGBA', (2*S, S))
def shoots(side):
    """A bough seen from its tip: limbs run out from the middle, shoots leave them on both sides, and leaves sit along the shoots, so that the edge is open and feathery."""
    tw, lv = [], []; n = 11
    for k in range(n):
        t = (k+random.uniform(-.3, .3))/n*2*math.pi; o = random.uniform(0, 90); x, y = S/2+math.cos(t+2.2)*o, S/2+math.sin(t+2.2)*o; L = random.uniform(300, 470); w = 4.5; at = 0; sg = 1; step = 24
        while at < L:
            t += random.uniform(-.13, .13); nx, ny = x+math.cos(t)*step, y+math.sin(t)*step; f = at/L; tw.append((x, y, nx, ny, w*(1-f*.8)+1)); x, y, at = nx, ny, at+step; sg = -sg
            l = (1-f)*random.uniform(50, 200)*(1 if random.random() > .16 else 0)+random.uniform(20, 46); a = t+sg*random.uniform(.55, 1.05); u, v, d, q = x, y, 0, 1
            while d < l:
                a += random.uniform(-.12, .12); h = 17 if side else 21; U, V = u+math.cos(a)*h, v+math.sin(a)*h; tw.append((u, v, U, V, 2.2)); u, v, d, q = U, V, d+h, -q
                lv.append((u, v, a+q*random.uniform(.5, 1.0), math.hypot(u-S/2, v-S/2)/480))
            lv.append((u, v, a, math.hypot(u-S/2, v-S/2)/480))
    return tw, lv
for side in (0, 1):
    src = old.crop((side*S, 0, side*S+S, S)); a = np.asarray(src)[..., 3] > 128; mean = np.asarray(src)[..., :3][a].mean(0) if len(sys.argv) < 4 else np.array([[74, 93, 34], [58, 88, 36]][side], float)
    rgb = np.zeros((S, S, 3), np.float32); al = np.zeros((S, S), np.float32); kinds = [leaf(side, random.uniform(46, 62) if side == 0 else random.uniform(38, 50), 100*side+k) for k in range(14)]
    sets = [shoots(side), shoots(side)]
    for deep, (tw, lv) in enumerate(sets): # one bough behind, in the shade, and one in front
        K = Image.new('L', (S, S), 0); d = ImageDraw.Draw(K)
        for x, y, X, Y, w in tw: d.line([(x, y), (X, Y)], fill=255, width=max(2, int(w)))
        T = np.asarray(K, np.float32)/255; rgb = rgb*(1-T[..., None])+np.array([58, 48, 36])*T[..., None]; al = np.maximum(al, T); random.shuffle(lv)
        if not deep: lv = lv[:int(len(lv)*.6)]
        for i, (x, y, t, far) in enumerate(lv):
            f = i/len(lv); g, m = kinds[random.randrange(14)]; ang = -math.degrees(t)-90; sq = random.uniform(.5, 1); w0 = g.size[0]; k = random.uniform(.8, 1.1); x += math.cos(t)*w0*.36; y += math.sin(t)*w0*.36
            z = (max(8, int(w0*sq*k)), int(w0*k)); g2 = g.resize(z).rotate(ang, expand=True, resample=Image.BICUBIC, fillcolor=128); m2 = m.resize(z).rotate(ang, expand=True, resample=Image.BICUBIC); W, H = m2.size; x0, y0 = int(x-W/2), int(y-H/2)
            if x0 < 6 or y0 < 10 or x0+W > S-10 or y0+H > S-14: continue
            sh = np.asarray(m2.filter(ImageFilter.GaussianBlur(5)), np.float32)/255; sl = (slice(y0+7, y0+7+H), slice(x0+3, x0+3+W)); rgb[sl] *= 1-0.4*sh[..., None]
            M = np.asarray(m2, np.float32)/255; G = np.asarray(g2, np.float32)/128; hue = np.array([random.uniform(.88, 1.12), random.uniform(.95, 1.05), random.uniform(.85, 1.15)]); c = mean*hue*((.7+.4*f) if deep else (.42+.16*f))*(.8+.25*min(1, far))*random.uniform(.88, 1.12)
            if random.random() < .004: c = np.array([128, 104, 42])*random.uniform(.6, .9)
            sl = (slice(y0, y0+H), slice(x0, x0+W)); rgb[sl] = rgb[sl]*(1-M[..., None])+(G[..., None]*c)*M[..., None]; al[sl] = np.maximum(al[sl], M)
    now = rgb[al > .5].mean(0); rgb *= mean/now
    # the colour runs on under the clear parts, so that no dark rims show from far away
    im = Image.fromarray(np.clip(rgb, 0, 255).astype('uint8')); k = (al > .5).astype(np.float32); bl = lambda z: np.asarray(Image.fromarray(z).filter(ImageFilter.GaussianBlur(12)), np.float32); fill = np.stack([bl(np.clip(rgb[..., j]*k, 0, 255).astype('uint8')) for j in range(3)], -1)/np.maximum(bl((k*255).astype('uint8'))/255, .02)[..., None]
    fill = np.where(bl((k*255).astype('uint8'))[..., None] > 8, fill, mean); C = np.where(k[..., None] > 0, rgb, fill); res = np.dstack([np.clip(C, 0, 255), al*255]).astype('uint8'); out.paste(Image.fromarray(res, 'RGBA'), (side*S, 0)); print(side, 'cover', round(float(a.mean()), 3), '->', round(float((al > .5).mean()), 3), mean.round())
out.save(sys.argv[2], quality=86, method=6, exact=True)
