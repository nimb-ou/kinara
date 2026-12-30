"""For the picture of each sight: author, licence, size, and where the camera stood (an independent check of the sight's position); and the position
its Wikipedia article gives. raw/sights/files.json {file: {...}}, raw/sights/artpos.json {title: [lat, lon]}. Run after sights_find.py."""
import html, json, re, sys
sys.argv = ['x']; src = open('pipeline/sights_find.py').read().split('W = {}')[0]; exec(src)  # the same polite client and its cache
sys.path.insert(0, 'pipeline')
from sights_kind import sights
S = sights(); F = {}; names = sorted({i for w in S.values() for i in w['img']}); C = 'https://commons.wikimedia.org/w/api.php'
strip = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s or ''))).strip()
for i in range(0, len(names), 50):
    r = get(C, {'action': 'query', 'format': 'json', 'formatversion': 2, 'prop': 'imageinfo|coordinates', 'colimit': 'max', 'coprimary': 'all', 'iiprop': 'size|extmetadata|mime|sha1', 'iiextmetadatafilter': 'Artist|LicenseShortName|LicenseUrl|Credit|DateTimeOriginal|ImageDescription|Attribution|UsageTerms|Restrictions|ObjectName', 'titles': '|'.join('File:' + n for n in names[i:i + 50])}, True).get('query', {})
    back = {x['to']: x['from'] for x in r.get('normalized', [])}
    for p in r.get('pages', []):
        if not p.get('imageinfo'): continue
        v = p['imageinfo'][0]; m = {k: strip(str(x.get('value', ''))) for k, x in v.get('extmetadata', {}).items()}; n = p['title'][5:]; c = p.get('coordinates') or []
        F[n] = {'w': v['width'], 'h': v['height'], 'mime': v.get('mime'), 'by': m.get('Attribution') or m.get('Artist', ''), 'lic': m.get('LicenseShortName', ''), 'licu': m.get('LicenseUrl', ''), 'd': m.get('ImageDescription', '')[:300], 'when': m.get('DateTimeOriginal', '')[:20], 'res': m.get('Restrictions', ''), 'at': [round(c[0]['lat'], 5), round(c[0]['lon'], 5)] if c else None}
        if p['title'] in back: F[back[p['title']][5:]] = F[n]
    if i % 500 == 0: print(i, len(F), flush=True)
json.dump(F, open(f'{RAW}/files.json', 'w'), ensure_ascii=False); print(len(F), 'of', len(names), 'files,', sum(1 for f in F.values() if f['at']), 'with a camera position', flush=True)
A = {}; arts = sorted({w['w'] for w in S.values() if w['w']})
for i in range(0, len(arts), 50):
    r = get('https://en.wikipedia.org/w/api.php', {'action': 'query', 'format': 'json', 'formatversion': 2, 'prop': 'coordinates', 'colimit': 'max', 'redirects': 1, 'titles': '|'.join(arts[i:i + 50])}, True).get('query', {})
    back = {}; [back.setdefault(x['to'], []).append(x['from']) for x in r.get('redirects', []) + r.get('normalized', [])]
    for p in r.get('pages', []):
        for c in (p.get('coordinates') or [])[:1]:
            for n in [p['title'], *back.get(p['title'], [])]: A[n] = [round(c['lat'], 5), round(c['lon'], 5)]
json.dump(A, open(f'{RAW}/artpos.json', 'w'), ensure_ascii=False); print('DONE', len(A), 'positions in articles', flush=True)
