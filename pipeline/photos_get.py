"""Fetches the chosen pictures from Wikimedia Commons at a standard size, one after the other, and makes the app's small copies.
Wikimedia's picture server wants to know whom to ask when a program misbehaves (https://wikitech.wikimedia.org/wiki/Robot_policy): give the address
with KINARA_CONTACT=https://... ; without it this script does nothing.
Run: KINARA_CONTACT=... .venv/bin/python pipeline/photos_get.py        raw/sights/files.json -> raw/photos/960/<Q>.jpg"""
import hashlib, json, os, sys, time, urllib.parse
import requests
sys.path.insert(0, 'pipeline')
from sights_kind import sights
who = os.environ.get('KINARA_CONTACT') or sys.exit('KINARA_CONTACT is not set: Wikimedia refuses programs without one.')
FREE = ('CC BY', 'CC0', 'Public domain'); OUT = 'raw/photos/960'; os.makedirs(OUT, exist_ok=True)
F = json.load(open('raw/sights/files.json')); S = sights(); ses = requests.Session(); ses.headers['User-Agent'] = f'offline-map-photo-credits/1.0 ({who}) python-requests/2'
def url(n, w):
    n = n.replace(' ', '_'); h = hashlib.md5(n.encode()).hexdigest(); q = urllib.parse.quote(n)
    return f'https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/{w}px-{q}'
todo = [(q, i) for q, s in sorted(S.items(), key=lambda x: -x[1]['l']) for i in s['img'][:1] if i in F and F[i]['mime'] == 'image/jpeg' and F[i]['lic'].startswith(FREE) and F[i]['w'] >= 500 and not os.path.exists(f'{OUT}/{q}.jpg')]
print(len(todo), 'to fetch', flush=True); bad = 0
for k, (q, i) in enumerate(todo):
    w = next(x for x in (960, 500) if F[i]['w'] > x or x == 500); t = time.time(); r = ses.get(url(i, w), timeout=60)
    if r.status_code == 429 or r.status_code >= 500: bad += 1; print('asked to wait', r.status_code, r.text[:120], flush=True); time.sleep(min(300, float(r.headers.get('retry-after') or 60)));
    elif r.ok and r.headers.get('content-type', '').startswith('image/'): open(f'{OUT}/{q}.jpg', 'wb').write(r.content); bad = 0
    else: print('no', r.status_code, i, flush=True)
    if bad > 3: sys.exit('stopped: refused four times')
    if k % 100 == 0: print(k, flush=True)
    time.sleep(max(0, t + 0.6 - time.time()))
print('DONE', len(os.listdir(OUT)), 'pictures', flush=True)
