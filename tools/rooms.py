"""Cuts the rooms seen through shop and house windows out of all-round photographs by Poly Haven (CC0).
usage: python3 -I rooms.py <folder of 1024 x 512 all-round pictures> <out.webp>
"""
import sys, numpy as np
from PIL import Image, ImageFilter
SRC, OUT = sys.argv[1:3]; W, H = 512, 384
ROOMS = [('warm_bar', .74), ('warm_bar', .2), ('comfy_cafe', .34), ('comfy_cafe', .6), ('gear_store', .76), ('phone_shop', .72), ('warm_restaurant', .05), ('warm_restaurant', .5), ('lythwood_room', .8), ('combination_room', .33), ('hotel_room', .3), ('lythwood_room', .12)]
sheet = Image.new('RGB', (W * 4, H * 3)); tx = np.tan(np.radians(50)); u, v = np.meshgrid((np.arange(W) + .5) / W * 2 - 1, (np.arange(H) + .5) / H * 2 - 1); d = np.stack([u * tx, v * tx * H / W, np.ones_like(u)], -1); d /= np.linalg.norm(d, axis=-1, keepdims=True)
for i, (n, at) in enumerate(ROOMS):
    a = np.asarray(Image.open(f'{SRC}/{n}.jpg').convert('RGB'), np.float32); h, w = a.shape[:2]; x = ((np.arctan2(d[..., 0], d[..., 2]) / 6.28319 + at) % 1) * w - .5; y = (np.arcsin(d[..., 1]) / 3.14159 + .5) * h - .5; x0 = np.floor(x).astype(int); y0 = np.clip(np.floor(y).astype(int), 0, h - 2); fx = (x - x0)[..., None]; fy = (y - y0)[..., None]; g = lambda X, Y: a[Y, X % w]
    p = (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy; p *= 112 / p.mean(); p = 255 * (p / 255).clip(0, 1) ** 1.12
    sheet.paste(Image.fromarray(p.clip(0, 255).astype(np.uint8)).filter(ImageFilter.UnsharpMask(1.6, 90, 2)), (i % 4 * W, i // 4 * H))
sheet.save(OUT, quality=80, method=6)
