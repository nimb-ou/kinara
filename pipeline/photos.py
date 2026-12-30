"""One free picture for each sight: its file on Wikimedia Commons, who took it and under which licence.
The app shows it straight from Wikimedia (allowed, with credit: https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia/technical)
in a standard width (https://www.mediawiki.org/wiki/Common_thumbnail_sizes) and keeps it once seen.
Run after sights.py: .venv/bin/python pipeline/photos.py      raw/sights/files.json -> public/d/photos.json.gz"""
import collections, gzip, hashlib, json, re, sys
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
        name = f.replace(' ', '_'); rows[q] = [hashlib.md5(name.encode()).hexdigest()[:2], name, no(by, who), no(lic, [i['lic'], i['licu'] or '']), round(100 * i['w'] / i['h']), 1 if i['w'] > 960 else 0]; break
assert all(r[2] < len(by) for r in rows.values())
with open('public/d/photos.json.gz', 'wb') as o:
    with gzip.GzipFile(fileobj=o, mode='wb', mtime=0, filename='') as z: z.write(json.dumps({'by': by, 'lic': lic, 'rows': rows}, ensure_ascii=False, separators=(',', ':')).encode())
print(len(rows), 'pictures for', len(have), 'sights;', len(by), 'photographers;', dict(n))
