"""Looks for free photographs of what the app shows: towns, beaches, things to do, forts, lighthouses, waterfalls, museums, viewpoints, sights.
From Wikimedia Commons (near the spot, and by name) and Wikidata (the picture and the category of the thing itself). Only licences that allow
sharing with credit are kept: CC0, public domain, CC BY, CC BY-SA. Wikimedia allows 10 requests a minute to clients that give no contact
address, so this asks for much at once and slowly: about 45 minutes the first time. Everything fetched stays in raw/photos/api.
Run: .venv/bin/python pipeline/photos_find.py        -> raw/photos/found.json {subject: {name, kind, lat, lon, files: [...]}}"""
import collections, gzip, hashlib, json, math, os, re, sys, time, urllib.parse
import requests
RAW = 'raw/photos'; os.makedirs(f'{RAW}/api', exist_ok=True); PACE = 6.1
API = 'https://commons.wikimedia.org/w/api.php'; ses = requests.Session(); ses.headers['User-Agent'] = 'offline-map-photo-credits/1.0 (non-commercial; python-requests)'
last = [0.0]; asked = [0]
def get(url, params, tag):
    f = f"{RAW}/api/{hashlib.md5((tag + json.dumps(params, sort_keys=True)).encode()).hexdigest()}.json.gz"
    if os.path.exists(f): return json.load(gzip.open(f))
    for i in range(8):
        time.sleep(max(0, last[0] + PACE - time.time())); last[0] = time.time(); asked[0] += 1
        try: r = ses.post(url, data=params, timeout=90) if tag == 'wd' else ses.get(url, params=params, timeout=90)
        except requests.RequestException: time.sleep(5); continue
        if r.status_code == 200:
            try: d = r.json()
            except ValueError: d = {}
            if d and 'error' not in d: json.dump(d, gzip.open(f, 'wt')); return d
        w = min(90, float(r.headers.get('retry-after') or 0) or 8 * 1.6 ** i); print('wait', round(w), r.status_code, tag, r.text[:80].replace('\n', ' '), flush=True); time.sleep(w)
    print('gave up:', tag, str(params)[:120], flush=True); return {}
dist = lambda a, b: 111.2 * math.hypot(a[0] - b[0], (a[1] - b[1]) * math.cos(math.radians(a[0])))
plain = lambda s: re.sub(r'[^a-z0-9]+', ' ', (s or '').lower()).strip()
clean = lambda s: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', s or '')).strip()
# ---- what needs a picture
D = json.load(gzip.open('public/d/places.json.gz')); C = D['cats']; subj = {}
def add(key, name, kind, lat, lon, town='', w=1):
    for k, s in subj.items():
        if plain(s['name']) == plain(name) and dist((s['lat'], s['lon']), (lat, lon)) < 1.2: return
    subj[key] = {'name': name, 'kind': kind, 'lat': lat, 'lon': lon, 'town': town, 'w': w}
T = json.load(open('public/d/guide.json'))
for t in (T['towns'] if isinstance(T, dict) else T):
    add('town:' + t['id'], t['name'], 'town', t['lat'], t['lon'], t['id'], 5)
    for x in t.get('beaches', []):
        if x.get('lat'): add(f"beach:{t['id']}:{plain(x['name'])}", x['name'], 'beach', x['lat'], x['lon'], t['id'], 4)
    for x in t.get('do', []):
        if x.get('lat'): add(f"do:{t['id']}:{plain(x['name'])}", x['name'], 'do', x['lat'], x['lon'], t['id'], 4)
if os.path.exists('content/todo.json'):
    for i, x in enumerate(json.load(open('content/todo.json'))['rows']):
        if x.get('lat') and x.get('posKind') != 'locality': add(f"act:{plain(x['name'])}", x['name'], 'do', x['lat'], x['lon'], x['town'], 3)
WANT = {'beach': 0, 'fort': 0, 'lighthouse': 0, 'waterfall': 0, 'viewpoint': 70, 'museum': 60, 'sight': 60, 'surf': 60, 'kayak': 60, 'temple': 118, 'church': 118, 'mosque': 0, 'park': 112, 'boat': 100}
for i, r in enumerate(D['rows']):
    c = C[r[1]]
    if c in WANT and r[7] >= WANT[c] and r[3] < 7780000 and not re.fullmatch(r'(boat jetty|jetty|beach|view ?point|waterfall|museum|park|fort|lighthouse|children.?s park)', plain(r[0])): add(f'place:{c}:{plain(r[0])}:{r[2] // 1000}', r[0], c, r[2] / 1e5, r[3] / 1e5, '', 2 if c in ('beach', 'fort', 'lighthouse', 'waterfall') else 1)
print(len(subj), 'subjects', dict(collections.Counter(s['kind'] for s in subj.values())), flush=True)
# ---- Wikidata: the thing itself, its picture and its category
wd = []
for a, b in ((7.9, 8.9), (8.9, 9.8), (9.8, 10.6), (10.6, 11.6), (11.6, 12.6), (12.6, 13.6), (13.6, 15.1)):
    q = f'''SELECT ?item ?label ?coord ?image ?cat ?links WHERE {{
      SERVICE wikibase:box {{ ?item wdt:P625 ?coord . bd:serviceParam wikibase:cornerSouthWest "Point(73.9 {a})"^^geo:wktLiteral ; wikibase:cornerNorthEast "Point(77.8 {b})"^^geo:wktLiteral . }}
      ?item wikibase:sitelinks ?links . OPTIONAL {{ ?item wdt:P18 ?image }} OPTIONAL {{ ?item wdt:P373 ?cat }} FILTER(BOUND(?image) || BOUND(?cat))
      OPTIONAL {{ ?item rdfs:label ?label FILTER(lang(?label) = "en") }} }}'''
    for r in (get('https://query.wikidata.org/sparql', {'query': q, 'format': 'json'}, 'wd').get('results') or {}).get('bindings', []):
        m = re.search(r'Point\(([-\d.]+) ([-\d.]+)\)', r['coord']['value'])
        if m and 'label' in r: wd.append({'n': r['label']['value'], 'lat': float(m[2]), 'lon': float(m[1]), 'img': urllib.parse.unquote(r['image']['value'].rsplit('/', 1)[1]).replace('_', ' ') if 'image' in r else '', 'cat': r['cat']['value'] if 'cat' in r else '', 'l': int(r['links']['value'])})
print('wikidata things with a picture or category:', len(wd), flush=True)
STOP = set('the of and beach fort temple church museum light house lighthouse falls waterfall waterfalls view point viewpoint sree sri shri st saint park in at kerala karnataka india mosque backwater backwaters island'.split())
words = lambda s: [w for w in plain(s).split() if w not in STOP and len(w) > 2]
for s in subj.values():
    n = set(words(s['name'])); best = None
    for x in wd:
        d = dist((s['lat'], s['lon']), (x['lat'], x['lon']))
        if d > (7 if s['kind'] == 'town' else 3): continue
        m = set(words(x['n'])); hit = len(n & m) / max(1, len(n | m)) if n and m else 0
        if plain(x['n']) == plain(s['name']): hit = 1.5
        if hit >= .5 and (not best or (hit, -d) > best[0]): best = ((hit, -d), x)
    if best: s['wd'] = best[1]
print('subjects that are a thing in Wikidata:', sum('wd' in s for s in subj.values()), flush=True)
# ---- Commons, near: big circles, only names and positions
geo = {}; circles = []
for s in sorted(subj.values(), key=lambda s: -s['w']):
    p = (s['lat'], s['lon'])
    if any(dist(p, c) + 1 <= r for c, r in circles): continue
    g = ((get(API, {'action': 'query', 'format': 'json', 'formatversion': 2, 'list': 'geosearch', 'gscoord': f'{p[0]:.4f}|{p[1]:.4f}', 'gsradius': 10000, 'gslimit': 500, 'gsnamespace': 6}, 'list').get('query') or {}).get('geosearch') or [])
    for x in g: geo[x['title'][5:]] = (x['lat'], x['lon'])
    circles.append((p, 10 if len(g) < 500 else max(1.2, g[-1]['dist'] / 1000)))
    if len(circles) % 25 == 0: print(len(circles), 'circles', len(geo), 'files with a position', asked[0], 'requests', flush=True)
print(len(circles), 'circles;', len(geo), 'files with a position', flush=True)
BAD = re.compile(r'\b(map|logo|signboard|sign board|portrait|selfie|plan|diagram|stamp|coin|poster|inscription|notice|timetable|specimen|butterfly|insect|spider|larva|moth|dragonfly|damselfly|beetle|snail|frog|snake|bird|egret|heron|kingfisher|eagle|flower|leaf|fungus|mushroom|minister|inaugurat\w*|conference|workshop|wikipedia|wikimedia|meetup|edit a thon|railway station|locomotive|bus stand|school|college|office|hospital|flyover|election|protest|candidate|class|students?|delegat\w*|cctv|toilet|ambulance)\b')
cand = collections.defaultdict(dict)
grid = collections.defaultdict(list)
for f, (a, b) in geo.items():
    if not re.search(r'\.(jpe?g|png|webp)$', f, re.I) or BAD.search(plain(f)): continue
    grid[(int(a * 50), int(b * 50))].append((f, a, b))
for k, s in subj.items():
    R = 2.5 if s['kind'] == 'town' else 1.5 if s['kind'] in ('beach', 'waterfall', 'fort') else .6; n = words(s['name']); l = []
    for i in range(int(s['lat'] * 50) - 2, int(s['lat'] * 50) + 3):
        for j in range(int(s['lon'] * 50) - 2, int(s['lon'] * 50) + 3):
            for f, a, b in grid.get((i, j), []):
                d = dist((s['lat'], s['lon']), (a, b)); hit = sum(w in plain(f) for w in n) / max(1, len(n))
                if d < R or (hit >= 1 and d < 3 * R): l.append((2 * hit - d / R, f))
    for v, f in sorted(l, reverse=True)[:26 if s['w'] >= 4 else 12]: cand[k][f] = 'geo'
    if 'wd' in s and s['wd']['img'] and re.search(r'\.(jpe?g|png|webp)$', s['wd']['img'], re.I): cand[k][s['wd']['img']] = 'wd'
# ---- the category of the thing itself, and a search by name where little was found
def titles(d): return [m['title'][5:] for m in ((d.get('query') or {}).get('categorymembers') or (d.get('query') or {}).get('search') or [])]
for k, s in sorted(subj.items(), key=lambda x: -x[1]['w']):
    if s['w'] >= 2 and 'wd' in s and s['wd']['cat']:
        for f in titles(get(API, {'action': 'query', 'format': 'json', 'formatversion': 2, 'list': 'categorymembers', 'cmtitle': 'Category:' + s['wd']['cat'], 'cmtype': 'file', 'cmlimit': 100}, 'cat')):
            if re.search(r'\.(jpe?g|png|webp)$', f, re.I) and not BAD.search(plain(f)): cand[k].setdefault(f, 'cat')
    if s['w'] >= 2 and len(cand[k]) < 5:
        for f in titles(get(API, {'action': 'query', 'format': 'json', 'formatversion': 2, 'list': 'search', 'srsearch': f'"{re.sub(chr(34), "", s["name"])}" filetype:bitmap', 'srnamespace': 6, 'srlimit': 30}, 'find')):
            if not BAD.search(plain(f)) and sum(w in plain(f) for w in words(s['name'])) >= max(1, len(words(s['name'])) - 0): cand[k].setdefault(f, 'name')
print('candidates:', sum(map(len, cand.values())), 'files for', sum(bool(v) for v in cand.values()), 'subjects;', asked[0], 'requests', flush=True)
# ---- licence, size, author, 50 at a time
want = list(dict.fromkeys(f for k in sorted(cand, key=lambda k: -subj[k]['w']) for f in cand[k])); info = {}
OK = re.compile(r'^(cc0|cc[- ]by([- ]sa)?[- ]\d|cc by|public domain|pd)', re.I)
for i in range(0, len(want), 50):
    d = get(API, {'action': 'query', 'format': 'json', 'formatversion': 2, 'titles': '|'.join('File:' + f for f in want[i:i + 50]), 'prop': 'imageinfo', 'iiprop': 'size|mime|extmetadata', 'iiextmetadatafilter': 'ImageDescription|Artist|LicenseShortName|LicenseUrl|Assessments|DateTimeOriginal|Categories'}, 'info')
    back = {x['to']: x['from'] for x in (d.get('query') or {}).get('normalized', [])}
    for p in (d.get('query') or {}).get('pages', []):
        ii = (p.get('imageinfo') or [{}])[0]; m = {k: clean(str(v.get('value', ''))) for k, v in (ii.get('extmetadata') or {}).items()}
        if ii.get('mime') not in ('image/jpeg', 'image/png', 'image/webp') or min(ii.get('width', 0), ii.get('height', 0)) < 700 or not OK.match(m.get('LicenseShortName', '')): continue
        info[back.get(p['title'], p['title'])[5:]] = {'f': p['title'][5:], 'w': ii['width'], 'h': ii['height'], 'by': m.get('Artist', '')[:120], 'lic': m['LicenseShortName'], 'licu': m.get('LicenseUrl', ''), 'd': m.get('ImageDescription', '')[:300], 'when': m.get('DateTimeOriginal', '')[:20], 'cats': m.get('Categories', '')[:400], 'q': m.get('Assessments', '')}
    if i % 500 == 0: print('details', i, 'of', len(want), flush=True)
def score(s, f, how):
    n = words(s['name']); hay = plain(f"{f['f']} {f['d']} {f['cats']}"); hit = sum(w in hay for w in n) / max(1, len(n)); g = geo.get(f['f']); d = dist((s['lat'], s['lon']), g) if g else None
    if d is not None and d > (8 if s['kind'] in ('town', 'beach') else 3): return -9  # another place of that name
    if BAD.search(plain(f['f'] + ' ' + f['d'][:120])): return -9
    v = 3 * hit + (2 if re.search('featured|quality|valued', f['q']) else 0) + (1 if f['w'] > f['h'] * 1.15 else -.8) + (.8 if min(f['w'], f['h']) > 1800 else 0) + {'wd': 2, 'cat': 1.5}.get(how, 0) + (max(0, 1.5 - d) if d is not None else 0)
    y = re.search(r'(19|20)\d\d', f['when']); return v + (.4 if y and int(y.group()) >= 2015 else -2 if y and int(y.group()) < 2003 else 0)
out = {}
for k, s in subj.items():
    l = []
    for f, how in cand[k].items():
        if f in info:
            v = score(s, info[f], how)
            if v > .5: l.append({**info[f], 'v': round(v, 2), 'how': how, **({'lat': geo[f][0], 'lon': geo[f][1]} if f in geo else {})})
    out[k] = {**{x: y for x, y in s.items() if x != 'wd'}, 'qid': s.get('wd', {}).get('n', ''), 'files': sorted(l, key=lambda f: -f['v'])[:12]}
json.dump(out, open(f'{RAW}/found.json', 'w'), ensure_ascii=False)
kinds = {v['kind'] for v in out.values()}
print('DONE with a candidate:', sum(bool(v['files']) for v in out.values()), 'of', len(out), {k: (sum(bool(v['files']) for v in out.values() if v['kind'] == k), sum(v['kind'] == k for v in out.values())) for k in kinds}, asked[0], 'requests')
