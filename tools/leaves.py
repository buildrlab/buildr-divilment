"""Draws the two sprays of leaves that trees and hedges are made of: small leaves with ribs, each throwing a shadow on the ones below.
Usage: python3 tools/leaves.py old.webp new.webp   (the old picture only gives the outline of each spray and its average colour)"""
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
for side in (0, 1):
    src = old.crop((side*S, 0, side*S+S, S)); a = np.asarray(src)[..., 3] > 128; mean = np.asarray(src)[..., :3][a].mean(0); inner = np.asarray(Image.fromarray((a*255).astype('uint8')).filter(ImageFilter.MinFilter(9))) > 0
    ys, xs = np.nonzero(inner); N = 2300; rgb = np.zeros((S, S, 3), np.float32); al = np.zeros((S, S), np.float32); kinds = [leaf(side, random.uniform(40, 58) if side == 0 else random.uniform(34, 48), 100*side+k) for k in range(14)]
    d = ImageDraw.Draw(tw := Image.new('L', (S, S), 0))
    for k in range(9): # twigs
        t = random.uniform(0, 6.283); x = y = S/2; w = 9
        for q in range(9): nx, ny = x+math.cos(t)*48, y+math.sin(t)*48; d.line([(x, y), (nx, ny)], fill=255, width=int(w)); x, y, w, t = nx, ny, w*0.8, t+random.uniform(-.45, .45)
    tw = np.asarray(tw, np.float32)/255*(np.asarray(Image.fromarray((a*255).astype('uint8')).filter(ImageFilter.MaxFilter(9))) > 0); al = np.maximum(al, tw); rgb[tw > 0] = (62, 50, 36)
    for i in range(N):
        f = i/N; p = random.randrange(len(xs)); x, y = xs[p], ys[p]; g, m = kinds[random.randrange(14)]; ang = random.uniform(0, 360) if random.random() < .4 else math.degrees(math.atan2(-(y-S/2), x-S/2))-90+random.uniform(-50, 50); sq = random.uniform(.62, 1)
        w0 = g.size[0]; g2 = g.resize((int(w0*sq), w0)).rotate(ang, expand=True, resample=Image.BICUBIC, fillcolor=128); m2 = m.resize((int(w0*sq), w0)).rotate(ang, expand=True, resample=Image.BICUBIC)
        W, H = m2.size; x0, y0 = int(x-W/2), int(y-H/2)
        if x0 < 6 or y0 < 10 or x0+W > S-6 or y0+H > S-10: continue
        sh = np.asarray(m2.filter(ImageFilter.GaussianBlur(5)), np.float32)/255; sl = (slice(y0+7, y0+7+H), slice(x0+3, x0+3+W))
        if y0+7+H < S and x0+3+W < S: rgb[sl] *= 1-0.42*sh[..., None]
        M = np.asarray(m2, np.float32)/255; G = np.asarray(g2, np.float32)/128; hue = np.array([random.uniform(.86, 1.16), random.uniform(.94, 1.06), random.uniform(.8, 1.15)]); c = mean*hue*(0.62+0.55*f)*random.uniform(.86, 1.14)
        if random.random() < .006: c = np.array([128, 104, 42])*random.uniform(.7, 1)
        sl = (slice(y0, y0+H), slice(x0, x0+W)); rgb[sl] = rgb[sl]*(1-M[..., None])+(G[..., None]*c)*M[..., None]; al[sl] = np.maximum(al[sl], M)
    now = rgb[al > .5].mean(0); rgb *= mean/now
    # the colour runs on under the clear parts, so that no dark rims show from far away
    im = Image.fromarray(np.clip(rgb, 0, 255).astype('uint8')); k = (al > .5).astype(np.float32); bl = lambda z: np.asarray(Image.fromarray(z).filter(ImageFilter.GaussianBlur(12)), np.float32); fill = np.stack([bl(np.clip(rgb[..., j]*k, 0, 255).astype('uint8')) for j in range(3)], -1)/np.maximum(bl((k*255).astype('uint8'))/255, .02)[..., None]
    fill = np.where(bl((k*255).astype('uint8'))[..., None] > 8, fill, mean); C = np.where(k[..., None] > 0, rgb, fill); res = np.dstack([np.clip(C, 0, 255), al*255]).astype('uint8'); out.paste(Image.fromarray(res, 'RGBA'), (side*S, 0)); print(side, 'cover', round(float(a.mean()), 3), '->', round(float((al > .5).mean()), 3), mean.round())
out.save(sys.argv[2], quality=86, method=6, exact=True)
