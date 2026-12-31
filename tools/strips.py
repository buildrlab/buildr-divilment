"""Cuts each photographed sky into strips, so that the game can hand it to the graphics chip a little at a time. Reads the whole pictures from the folder given (git show 0a6d6aa:src/skies/day.webp), writes src/skies/<name>_<nn>.webp."""
import sys
from PIL import Image
for k, h in (('day', 96), ('gold', 128), ('grey', 128)):
    im = Image.open(f'{sys.argv[1]}/{k}.webp').convert('RGB')
    for i in range(im.height // h): im.crop((0, i * h, im.width, (i + 1) * h)).save(f'src/skies/{k}_{i:02d}.webp', quality=93, method=6)
