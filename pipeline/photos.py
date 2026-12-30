"""One free picture for each sight: its file on Wikimedia Commons, who took it and under which licence.
The app carries a small copy, with the credit and the licence (https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia).
Run after sights.py. New pictures: `photos.py all` lists every one, then photos_get.py and photos_small.py, then this again without `all`: it keeps those whose copy is here.
.venv/bin/python pipeline/photos.py      raw/sights/files.json -> public/d/photos.json.gz"""
import collections, gzip, hashlib, json, os, re, sys
sys.path.insert(0, 'pipeline')
from sights_kind import sights
FREE = re.compile(r'CC BY|CC0|Public domain'); NOT = re.compile(r'\b(map|logo|diagram|plan|coat of arms|stamp|portrait|selfie|signature)\b', re.I)
F = json.load(open('raw/sights/files.json')); S = sights(); have = {r[10] for r in json.load(gzip.open('public/d/sights.json.gz'))['rows']}
by, lic, rows, n = [], [], {}, collections.Counter()
def no(l, x):
    if x not in l: l.append(x)
    return l.index(x)
def credit(s):
    """The name to credit, without the sentences around it."""
    s = re.sub(r'\s+', ' ', s).strip(); s = re.sub(r'\(\s*talk\s*\)', '', s)
    for r in (r'^No machine-readable author provided\. (.+?) assumed.*', r'^(?:The original uploader was|Original(?:ly)? uploaded by) (.+?)\s*(?:\(Transfer.*|\.?$)', r'^This (?:photo|image) was (?:taken|created) by (.+?)\s+\. .*', r'^© ?\d* ?(.+?)\s*\(License.*', r'^MyName \( ?(.+?) ?\)$', r'^(.+? at (?:the )?English Wikipedia) \(.*'): s = re.sub(r, r'\1', s, flags=re.I)
    s = re.sub(r'\bUser: ?(?:\(WT-shared\) )?', '', s); s = re.sub(r'^Originally en:', '', s); s = s.replace('wts wikivoyage', 'Wikivoyage').replace('~commonswiki', '').replace('at ml.wikipedia', 'at Malayalam Wikipedia')
    s = re.sub(r'^https?://www\.flickr\.com/photos/([^/]+)/?$', r'\1 on Flickr', s); s = re.sub(r'^(.+?) ?\( ?\1 ?\)$', r'\1', s); s = re.sub(r'^(\S+) +\1$', r'\1', s)
    return re.sub(r'\s+[.,]+$', '', s).strip()[:90].strip()
for q in sorted(have):
    for f in S.get(q, {}).get('img', []):
        i = F.get(f)
        if not i: n['not described'] += 1; continue
        if i['mime'] not in ('image/jpeg', 'image/png') or i['w'] <= 500: n['too small or no photograph'] += 1; continue
        if not FREE.match(i['lic']): n['licence not one of the free ones we know'] += 1; continue
        if 'personality' in i['res'] or NOT.search(f): n['shows people or is a drawing'] += 1; continue
        who = credit(i['by'])
        if not who and i['lic'].startswith('CC BY'): n['nobody to credit'] += 1; continue
        name = f.replace(' ', '_'); key = hashlib.md5(name.encode()).hexdigest()[:12]
        if 'all' not in sys.argv and not os.path.exists(f'public/p/{key}.avif'): n['no copy here'] += 1; continue
        rows[q] = [key, name, no(by, who), no(lic, [i['lic'], i['licu'] or '']), round(100 * i['w'] / i['h']), i['w'] > 960]; break
assert all(r[2] < len(by) for r in rows.values())
if 'all' not in sys.argv: rows = {q: r[:5] for q, r in rows.items()}  # the width is only for fetching
with open('public/d/photos.json.gz', 'wb') as o:
    with gzip.GzipFile(fileobj=o, mode='wb', mtime=0, filename='') as z: z.write(json.dumps({'by': by, 'lic': lic, 'rows': rows}, ensure_ascii=False, separators=(',', ':')).encode())
print(len(rows), 'pictures for', len(have), 'sights;', len(by), 'photographers;', dict(n))
