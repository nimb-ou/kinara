"""Fetches the app's pictures from Wikimedia Commons at a standard size, one after the other, for the copies that are on the phone from the start.
Wikimedia's picture server wants to know whom to ask when a program misbehaves (https://wikitech.wikimedia.org/wiki/Robot_policy): give the address
with KINARA_CONTACT=https://... ; without it this script does nothing. When the server asks to wait, it waits as long as it is told.
Run after photos.py: KINARA_CONTACT=... .venv/bin/python pipeline/photos_get.py        public/d/photos.json.gz -> raw/photos/960/<md5 of the file name>"""
import gzip, hashlib, json, os, sys, time, urllib.parse
import requests
who = os.environ.get('KINARA_CONTACT') or sys.exit('KINARA_CONTACT is not set: Wikimedia refuses programs without one.')
OUT, PAUSE = 'raw/photos/960', 1.5; os.makedirs(OUT, exist_ok=True)
rows = json.load(gzip.open('public/d/photos.json.gz'))['rows']; ses = requests.Session(); ses.headers['User-Agent'] = f'offline-map-photo-credits/1.0 ({who}) python-requests/2'
md5 = lambda n: hashlib.md5(n.encode()).hexdigest()
def url(name, w):
    h, q = md5(name), urllib.parse.quote(name); small = q if len(name.encode()) <= 160 else 'thumbnail.' + name.rsplit('.', 1)[1].lower()
    return f'https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/{w}px-{small}'
todo = {r[1]: 960 if r[5] else 500 for r in rows.values()}; todo = [(n, w) for n, w in todo.items() if not os.path.exists(f'{OUT}/{md5(n)}')]
print(len(todo), 'to fetch', flush=True); bad = k = 0
while k < len(todo):
    (n, w), t = todo[k], time.time(); r = ses.get(url(n, w), timeout=60)
    if r.status_code == 429 or r.status_code >= 500:
        bad += 1; wait = min(900, max(30, float(r.headers.get('retry-after') or 60))); print('asked to wait', r.status_code, int(wait), 's', flush=True)
        if bad > 5: sys.exit('stopped: refused six times one after the other')
        time.sleep(wait); continue
    if r.ok and r.headers.get('content-type', '').startswith('image/'): open(f'{OUT}/{md5(n)}.part', 'wb').write(r.content); os.replace(f'{OUT}/{md5(n)}.part', f'{OUT}/{md5(n)}')
    else: print('no', r.status_code, n, flush=True)
    bad = 0; k += 1
    if k % 100 == 0: print(k, flush=True)
    time.sleep(max(0, t + PAUSE - time.time()))
print('DONE', len([f for f in os.listdir(OUT) if len(f) == 32]), 'pictures', flush=True)
