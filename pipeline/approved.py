"""Stays and Ayurveda centres approved by Kerala Tourism, from its own lists, joined to the open listings.
Get the lists first (they are made fresh for each request; the numbers are 1 Ayurveda, 4 homestays, 10 serviced villas):
  curl -L -o raw/kerala-tourism/list4.html https://www.keralatourism.org/where-to-stay/download_approved_list/4
Then: .venv/bin/python pipeline/approved.py   (after places.py and rough.py; before guide.py)
Writes content/approved.json and adds `ok` (row number -> class, valid until, address) to public/d/places.json.gz."""
import collections, datetime, gzip, html, json, math, re
import osmium
F = 'public/d/places.json.gz'
text = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip(' ,')
plain = lambda s: re.sub(r'[^a-z0-9]+', ' ', s.lower()).strip()
out = []; seen = ''
for n, kind in ((4, 'homestay'), (10, 'homestay'), (1, 'ayurveda')):
    s = open(f'raw/kerala-tourism/list{n}.html', encoding='utf-8', errors='replace').read()
    seen = '-'.join(reversed(re.search(r'as on (\d\d-\d\d-\d{4})', text(s)).group(1).split('-')))
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', s, re.S | re.I):
        c = re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S | re.I)
        if len(c) != 7 or not text(c[0]).isdigit(): continue
        lines = [text(x) for x in re.split(r'<br\s*/?>', c[1])]; ph = re.findall(r'(?<!\d)[6-9]\d{9}(?!\d)', c[3]); v = '-'.join(reversed(text(c[6]).split('-')))
        if not lines[0] or not ph or v < seen: continue
        out.append({'n': lines[0], 'a': ', '.join(x for x in lines[1:] if x), 'd': text(c[2]), 'p': ph, 'c': text(c[4]), 'v': v, 'k': kind})
json.dump({'seen': seen, 'src': 'https://www.keralatourism.org/where-to-stay/', 'list': out}, open('content/approved.json', 'w'), ensure_ascii=False, indent=0)

d = json.load(gzip.open(F)); R = d['rows']; base = d.get('base', len(R)); R = d['rows'] = R[:base]  # running it again starts from the listings alone
d['rough'] = [i for i in d['rough'] if i < base]; areas = d['areas']; ai = {a: i for i, a in enumerate(areas)}; CI = {c: i for i, c in enumerate(d['cats'])}
STAY = {CI[c] for c in ('homestay', 'hotel', 'resort', 'hostel', 'houseboat', 'camp')}
CENTRE = {'Kasaragod': (12.4, 75.1), 'Kannur': (12.0, 75.5), 'Wayanad': (11.7, 76.1), 'Kozhikode': (11.45, 75.85), 'Malappuram': (11.05, 76.1), 'Palakkad': (10.8, 76.55), 'Thrissur': (10.5, 76.25), 'Ernakulam': (10.05, 76.5), 'Idukki': (9.85, 77.0),
          'Kottayam': (9.6, 76.6), 'Alappuzha': (9.45, 76.42), 'Pathanamthitta': (9.28, 76.85), 'Kollam': (8.95, 76.8), 'Thiruvananthapuram': (8.6, 76.95)}
dist = lambda a, b: 111.2 * math.hypot(a[0] - b[0], (a[1] - b[1]) * math.cos(math.radians(a[0])))
inside = lambda p, dd: dd in CENTRE and dist(p, CENTRE[dd]) < 60
W = r'\b(the|home ?-?stays?|resorts?|hotel|villas?|a|and|by|serviced|cottages?|guest ?house|unit|kerala|inn|stay)\b'
key = lambda s: re.sub(r'\s+', '', re.sub(W, ' ', plain(s))) or re.sub(r'\s+', '', plain(s))
byphone = collections.defaultdict(list); byname = collections.defaultdict(list)
for i, r in enumerate(R):
    if r[4]: byphone[r[4]].append(i)
    if r[1] in STAY or r[1] == CI['ayurveda']: byname[key(r[0])].append(i)
names = collections.defaultdict(list)
for o in osmium.FileProcessor('raw/osm/place.osm.pbf', osmium.osm.NODE):
    n = o.tags.get('name:en') or o.tags.get('name')
    if n and 8 < o.location.lat < 13 and 74.5 < o.location.lon < 77.6: names[plain(n)].append((o.location.lat, o.location.lon, o.tags['place']))
HQ = {'Kasaragod': (12.5, 74.99), 'Kannur': (11.87, 75.37), 'Wayanad': (11.61, 76.08), 'Kozhikode': (11.25, 75.78), 'Malappuram': (11.04, 76.08), 'Palakkad': (10.77, 76.65), 'Thrissur': (10.52, 76.21), 'Ernakulam': (9.97, 76.29), 'Idukki': (9.85, 76.97),
      'Kottayam': (9.59, 76.52), 'Alappuzha': (9.5, 76.34), 'Pathanamthitta': (9.26, 76.79), 'Kollam': (8.89, 76.59), 'Thiruvananthapuram': (8.5, 76.95)}
DULL = set('house road beach near kerala india home stay homestay junction temple church north south east west new old street lane nagar colony garden gardens hill hills view lake river ward building town village district east island post villa square collectorate bazar bazaar highway first second mile market college school hospital bypass kochi cochin'.split())
def hits(x):
    """Known places named in the address, longest names first: (words, position, name)."""
    w = [t for t in plain(x['a']).split() if t != 'po']; out = []
    for n in (3, 2, 1):
        for i in range(len(w) - n + 1):
            t = ' '.join(w[i:i + n])
            if (n == 1 and (len(t) < 5 or t in DULL)) or t == plain(x['d']): continue
            out += [(i, n, t, p) for p in names.get(t, []) if inside(p, x['d']) and p[1] < 77.2 + max(0, 9.6 - p[0]) * .02 and not (p[0] < 8.45 and p[1] > 77.18)]
    return out
PIN = {}
def where(x):
    """The most exact named place that agrees with a second sign: another named place, the postcode, or the district town when it is named."""
    H = hits(x); pin = re.search(r'(?<!\d)6[789]\d ?\d{3}(?!\d)', x['a']); pin = PIN.get(pin.group(0).replace(' ', '')) if pin else None; best = None
    for i, n, t, p in H:
        near = [dist(p, q) for _, _, u, q in H if u != t and u not in t and t not in u]
        if pin: near.append(dist(p, pin))
        if plain(x['d']) in plain(x['a']) or x['d'] == 'Ernakulam' and re.search('kochi|cochin', x['a'], re.I): near.append(dist(p, HQ[x['d']]) * .8)
        f = min(near, default=99); same = len({(round(q[0], 1), round(q[1], 1)) for _, _, u, q in H if u == t})
        if f > 14 and (near or same > 1): continue  # the signs disagree, or two villages of one name
        cost = f / 8 + i * .15 - n * .5 + (0 if p[2] in ('village', 'town', 'suburb') else .8)
        if best is None or cost < best[0]: best = (cost, p, t)
    if best: return best[1][0], best[1][1], best[2].title()
    return (*pin, x['d']) if pin else None
ok = {}; how = collections.Counter(); lost = []
for _ in range(2):  # the postcodes' positions are learned from the addresses that are certain
    seenpin = collections.defaultdict(list)
    for x in out:
        m = re.search(r'(?<!\d)6[789]\d ?\d{3}(?!\d)', x['a']); w = where(x) if m else None
        if w: seenpin[m.group(0).replace(' ', '')].append(w[:2])
    med = lambda v: sorted(v)[len(v) // 2]
    PIN = {k: (med([a for a, _ in v]), med([b for _, b in v])) for k, v in seenpin.items() if len(v) >= 2}
for x in out:
    hit = [i for p in x['p'] for i in byphone.get(p, []) if R[i][1] in STAY or R[i][1] == CI['ayurveda']]
    if len(hit) > 1: hit = [i for i in hit if key(R[i][0])[:5] == key(x['n'])[:5]] or hit[:1] if len({key(R[i][0]) for i in hit}) > 1 else hit[:1]
    if hit: how['same phone as the listing'] += 1
    else:
        hit = [i for i in byname.get(key(x['n']), []) if len(key(x['n'])) > 4 and inside((R[i][2] / 1e5, R[i][3] / 1e5), x['d']) and (areas[R[i][6]] and plain(areas[R[i][6]]) in plain(x['a']) or len(byname[key(x['n'])]) == 1)]
        if hit: how['same name in the same district'] += 1
    if hit: i = hit[0]; R[i][4] = x['p'][0]; ok[i] = [x['c'], x['v'], x['a']]; continue
    w = where(x)
    if not w: how['address not found on the map'] += 1; lost.append(x['a'][:70]); continue
    how['placed by its village'] += 1; a = w[2]
    if a not in ai: ai[a] = len(areas); areas.append(a)
    d['rough'].append(len(R)); ok[len(R)] = [x['c'], x['v'], x['a']]; R.append([x['n'], CI[x['k']], round(w[0] * 1e5), round(w[1] * 1e5), x['p'][0], '', ai[a], 170, ''])
d['base'] = base; d['ok'] = ok; d['okSeen'] = seen
gzip.GzipFile(F, 'wb', 9, mtime=0).write(json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode())
print(len(out), 'approved, list of', seen, dict(how)); print('not placed:', lost[:6])
