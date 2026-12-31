"""Puts the shelves of goods made by goods.mjs under the photographs of rooms: python3 -I tools/goods.py <folder of shelves>
The picture is then 2048 x 2048: three rows of four rooms, and four rows of two shelves with a clear background.
"""
import os, sys, numpy as np
from PIL import Image, ImageFilter
AT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'surf', 'rooms.webp'); rooms = Image.open(AT).convert('RGB').crop((0, 0, 2048, 1152)); sheet = Image.new('RGBA', (2048, 2048)); sheet.paste(rooms, (0, 0)); 
for i, n in enumerate(['bar', 'sport', 'cakes', 'gifts', 'tools', 'chemist', 'fruit', 'shoes']):
    q = Image.open(f'{sys.argv[1]}/{n}.png').convert('RGBa').resize((1024, 224), Image.LANCZOS); a = np.asarray(q, np.float32); al = a[..., 3:] / 255
    # the clear parts take the colour of what is beside them, or a dark line shows round everything
    c = a[..., :3]; w = al.copy(); 
    for r in (1.5, 4, 10):
        f = lambda z: np.asarray(Image.fromarray(z.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32); bc = f(c); bw = f(np.repeat(w * 255, 3, 2))[..., :1] / 255; hole = (w < .02) & (bw > .004); c = np.where(hole, bc / np.maximum(bw, .004), c); w = np.where(hole, 1, w)
    rgb = np.where(al > .02, a[..., :3] / np.maximum(al, .02), c).clip(0, 255); sheet.paste(Image.fromarray(np.concatenate([rgb, al * 255], 2).astype(np.uint8), 'RGBA'), (i % 2 * 1024, 1152 + i // 2 * 224))
sheet.save(AT, quality=82, alpha_quality=90, method=6, exact=True); print(os.path.getsize(AT))
