"""The small copies of the pictures that are inside the app: at most 800 wide and 1000 high, AVIF.
Run after photos_get.py, then photos.py once more, which lists only pictures that are here: .venv/bin/python pipeline/photos_small.py      raw/photos/960 -> public/p"""
import os
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageOps
IN, OUT = 'raw/photos/960', 'public/p'
def small(f):
    to = f'{OUT}/{f[:12]}.avif'
    if os.path.exists(to): return ''
    try:
        im = ImageOps.exif_transpose(Image.open(f'{IN}/{f}')).convert('RGB'); im.thumbnail((800, 1000), Image.LANCZOS); im.save(f'{to}.part', 'AVIF', quality=45, speed=6); os.replace(f'{to}.part', to); return ''
    except OSError as e: return f'{f}: {e}'
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); all_ = sorted(f for f in os.listdir(IN) if len(f) == 32); assert len({f[:12] for f in all_}) == len(all_)
    with ProcessPoolExecutor(6) as ex:
        for bad in ex.map(small, all_, chunksize=8):
            if bad: print('not a picture we can read', bad)
    here = os.listdir(OUT); print(len(here), 'pictures,', round(sum(os.path.getsize(f'{OUT}/{f}') for f in here) / 1e6, 1), 'MB')
