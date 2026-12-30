"""Sights for the app: public/d/sights.json.gz. From Wikidata (CC0) and the first sentences of English Wikipedia (CC BY-SA 4.0, named on each page).
A position counts as sure when a second source agrees: OpenStreetMap by its Wikidata number, a place of that name in our own list, or the camera
position of its photograph. Where they disagree, OpenStreetMap and our list win over Wikidata. Things nobody would go to see are left out.
Run after sights_find.py, sights_osm.py, sights_files.py, sights_gone.py: .venv/bin/python pipeline/sights.py"""
import collections, datetime, gzip, json, math, os, re, sys, unicodedata
sys.path.insert(0, 'pipeline')
from sights_kind import sights
S = sights(); O = json.load(open('raw/sights/osm.json')); F = json.load(open('raw/sights/files.json')); T = json.load(open('raw/sights/text.json')); A = json.load(open('raw/sights/artpos.json')); D = json.load(gzip.open('public/d/places.json.gz'))
km = lambda a, b: 111.2 * math.hypot(a[0] - b[0], (a[1] - b[1]) * math.cos(math.radians(a[0])))
plain = lambda s: re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFD', s.lower()).encode('ascii', 'ignore').decode()).strip()
STOP = set('the sree sri shri shree of and in at temple temples church mosque beach fort palace museum lighthouse waterfalls waterfall falls dam lake park kerala karnataka india st saint maha devi swamy swami cathedral hill hills national wildlife sanctuary bird'.split())
bones = lambda s: frozenset(w for w in plain(s).split() if w not in STOP and len(w) > 2)
BIG = {'Nature reserve', 'National park', 'Wildlife sanctuary', 'Tiger reserve', 'Reservoir', 'Lake', 'Lagoon', 'Plateau', 'Mountain', 'Wetland', 'Island', 'Mountain pass'}
SKIP_WORD = {'Plateau', 'Mountain pass', 'Old tree'}  # nothing to stand in front of
cats = D['cats']; near = collections.defaultdict(list); WANT = {'temple', 'church', 'mosque', 'beach', 'fort', 'museum', 'lighthouse', 'waterfall', 'sight', 'viewpoint', 'park'}
for r in D['rows']:
    if cats[r[1]] in WANT: near[(r[2] // 10000, r[3] // 10000)].append((r[0], cats[r[1]], r[2] / 1e5, r[3] / 1e5, bones(r[0])))
def ours(s, p):
    """The place of that name in our own list, nearest to p."""
    b = bones(s['n']); best = None
    if not b: return None
    for x in range(-2, 3):
        for y in range(-2, 3):
            for n, c, la, lo, z in near.get((int(p[0] * 10) + x, int(p[1] * 10) + y), []):
                if (z == b or (len(b) > 1 and b <= z)) and (c == s['c'] or 'sight' in (c, s['c'])):
                    d = km(p, (la, lo))
                    if best is None or d < best[0]: best = (d, la, lo, n)
    return best
SOUND = re.compile(r'[\u0900-\u0dff\u0250-\u02af]|IPA|pronounced|pronunciation|\blit\.|Malayalam|Kannada|Tamil:|Sanskrit|Hindi|Tulu|Konkani|also (known|spelt|spelled|called)|transl|romanized|listen|\bISO\b')
def brackets(x):
    """Leaves out whole brackets, also with others inside, that only say how a name sounds or is spelt."""
    out = []; i = 0
    while i < len(x):
        if x[i] != '(': out.append(x[i]); i += 1; continue
        depth = 0; j = i
        while j < len(x):
            depth += (x[j] == '(') - (x[j] == ')')
            j += 1
            if not depth: break
        b = x[i:j] if not depth else x[i:]
        if depth: break  # cut off inside a bracket
        if not SOUND.search(b): out.append(b)
        elif out and out[-1] == ' ' and j < len(x) and x[j] in ' ,.;': out.pop()
        i = j
    return ''.join(out)
def tidy(x, name):
    """The first sentences of the article, without sounds and foreign spellings, at most about 260 letters."""
    x = re.sub(r'\s+', ' ', x)
    x = brackets(x)
    x = re.sub(r'\(\s*[;,]?\s*\)', '', x); x = re.sub(r'[\u0900-\u0dff]+', '', x); x = re.sub(r'\s+([,.;])', r'\1', x); x = re.sub(r'\s{2,}', ' ', x).strip()
    parts = re.split(r'(?<=[a-z0-9)”"\]][.!?])\s+(?=[A-Z"“])', x); out = ''
    for p in parts:
        if re.search(r'\b(St|Dr|Mr|Fr|No|Sree|Rev|Ltd|approx|c|Mt)\.$', out): out += ' ' + p; continue
        if out and len(out) + len(p) > 260: break
        out = (out + ' ' + p).strip()
    return out if len(out) <= 420 else out[:400].rsplit(' ', 1)[0] + ' …'
M = json.load(gzip.open('public/d/rail/meta.json.gz')); ST = [(M['stations']['lat'][i], M['stations']['lon'][i], M['states'][M['stations']['state'][i]]) for i in range(len(M['stations']['code'])) if M['stations']['lat'][i] and 7.9 < M['stations']['lat'][i] < 15.6 and 73 < M['stations']['lon'][i] < 79]
def tongue(at, words):
    """The script on the signs there: by the state its article names, else by that of the nearest station."""
    f = [k for k, w in (('ml', r'\bKerala'), ('kn', r'\bKarnataka'), ('ta', r'\bTamil Nadu')) if re.search(w, words)]
    if len(f) == 1: return f[0]
    s = min(ST, key=lambda p: km(p, at))[2]; return {'Karnataka': 'kn', 'Tamil Nadu': 'ta'}.get(s, 'ml')
GONE = json.load(open('raw/sights/gone.json')) if os.path.exists('raw/sights/gone.json') else {}  # Wikidata's dates of closing and demolition (sights_gone.py)
OUT = {x['q'] for x in json.load(open('content/sights-out.json'))}  # closed to visitors, each with a page that says so
rows = []; why = collections.Counter(); moved = []
for q, s in S.items():
    if s['k'] in SKIP_WORD: why['nothing to see'] += 1; continue
    if q in OUT or any(p in ('P576', 'P3999', 'P582') for p, _ in GONE.get(q, [])): why['closed or gone'] += 1; continue
    w = (s['lat'], s['lon']); big = s['k'] in BIG; tol = 6 if big else 1.2; at, sure = w, 0
    osm = O.get(q); cam = next((F[i]['at'] for i in s['img'] if i in F and F[i]['at']), None); o = ours(s, w); art = A.get(T.get(s['w'], {}).get('t', s['w'])) if s['w'] else None
    if osm and km(osm, (11, 76)) < 700: at, sure = (osm[0], osm[1]), 1; why['OpenStreetMap'] += 1
    elif o and o[0] < tol: at, sure = (o[1], o[2]), 1; why['our own list'] += 1
    elif cam and km(cam, w) < (8 if big else 1.0): sure = 1; why['the photograph'] += 1
    elif o and cam and km(cam, (o[1], o[2])) < 1: at, sure = (o[1], o[2]), 1; why['list and photograph against Wikidata'] += 1
    elif cam and art and km(cam, art) < 1: at, sure = tuple(art), 1; why['article and photograph against Wikidata'] += 1
    elif cam and km(cam, w) > (15 if big else 3): why['photograph taken elsewhere: left out'] += 1; continue
    elif o and o[0] > 3 and len(bones(s['n'])) > 1: why['our list puts it elsewhere: left out'] += 1; continue
    elif art and km(art, w) > 3: why['its article puts it elsewhere: left out'] += 1; continue
    else:
        f = lambda x: abs(x * 60 - round(x * 60)) < 1.5e-3 or abs(x * 100 - round(x * 100)) < 1e-6
        if f(w[0]) and f(w[1]): why['only a rounded position: left out'] += 1; continue
        why['Wikidata alone'] += 1
    if km(at, w) > 1: moved.append((round(km(at, w), 1), s['n']))
    t = T.get(s['w']); text = tidy(t['x'], s['n']) if t else ''
    rows.append(dict(q=q, n=re.sub(r',\s*(Kerala|Karnataka|India|Tamil Nadu|Alappuzha|Mysore|Bangalore|Thrissur|Kochi|Kollam)$', '', s['n']), c=s['c'], k=s['k'], at=at, l=s['l'], loc=s[tongue(at, s['d'] + ' ' + text)], x=text, w=t['t'] if t else '', sure=sure, big=big))
rows.sort(key=lambda r: -r['l']); keep = []; cell = collections.defaultdict(list)
for r in rows:  # one thing with two numbers
    k = (int(r['at'][0] * 100), int(r['at'][1] * 100))
    if any(km(r['at'], o['at']) < .4 and o['c'] == r['c'] and (bones(o['n']) & bones(r['n']) or plain(o['n']) == plain(r['n'])) and not (r['w'] and o['w'] and km(r['at'], o['at']) > .15) for a in (-1, 0, 1) for b in (-1, 0, 1) for o in cell[(k[0] + a, k[1] + b)]): why['the same twice'] += 1; continue
    cell[k].append(r); keep.append(r)
C = sorted({r['c'] for r in keep}); K = sorted({r['k'] for r in keep}); fame = lambda l: min(100, round(100 * math.log2(1 + l) / math.log2(31)))
json.dump({'seen': datetime.date.today().isoformat(), 'cats': C, 'words': K, 'rows': [[r['n'], C.index(r['c']), K.index(r['k']), round(r['at'][0] * 1e5), round(r['at'][1] * 1e5), fame(r['l']), r['loc'], r['x'], r['w'], r['sure'] | (2 if r['big'] else 0), r['q']] for r in keep]}, open('raw/sights/out.json', 'w'), ensure_ascii=False, separators=(',', ':'))
raw = open('raw/sights/out.json', 'rb').read()
with open('public/d/sights.json.gz', 'wb') as f:
    with gzip.GzipFile(fileobj=f, mode='wb', mtime=0, filename='') as z: z.write(raw)
print(len(keep), 'sights,', sum(r['sure'] for r in keep), 'with a second source for the position,', sum(bool(r['x']) for r in keep), 'with a text;', dict(why)); print('moved more than 1 km:', len(moved), sorted(moved)[-8:])
