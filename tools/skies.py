"""Makes the game's skies from photographed ones (Poly Haven, CC0): the upper half of each, turned so that its sun is in the middle.
python3 -I tools/skies.py <folder with <name>_puresky.png> src/sky"""
import sys, os, json, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
SRC, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True); info = {}
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
for k, name, W in (('day', 'kloofendal_48d_partly_cloudy', 6144), ('gold', 'kloppenheim_06', 4096), ('grey', 'overcast_soil', 4096)):
    im = Image.open(f'{SRC}/{name}_puresky.png').convert('RGB'); w, h = im.size; s = np.asarray(im.resize((1024, 512), Image.BOX), np.float32).sum(2)[:250]; s = s + np.asarray(Image.fromarray((s / 3).astype(np.uint8)).resize((64, 16), Image.BOX).resize((1024, 250), Image.BICUBIC), np.float32) * 2; y, x = np.unravel_index(s.argmax(), s.shape); sx = int((x + .5) / 1024 * w); el = 90 - (y + .5) / 512 * 180
    top = im.crop((0, 0, w, h // 2)); a = Image.new('RGB', top.size); cut = (sx - w // 2) % w; a.paste(top.crop((cut, 0, w, h // 2)), (0, 0)); a.paste(top.crop((0, 0, cut, h // 2)), (w - cut, 0)); a = a.resize((W, W // 4), Image.LANCZOS); a.save(f'{OUT}/{k}.webp', quality=86, method=6)
    q = lin(np.asarray(a.resize((256, 64), Image.BOX), np.float32) / 255); info[k] = dict(el=round(float(el), 1), low=q[59:63].mean((0, 1)).round(4).tolist(), high=q[8:40].mean((0, 1)).round(4).tolist()); print(k, (w, h), 'sun', x, info[k], os.path.getsize(f'{OUT}/{k}.webp'))
json.dump(info, open(f'{OUT}/sky.json', 'w'))
