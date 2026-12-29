"""Stations the December 2026 index knows and Railgaddi's list does not, in the south: position and names from OpenStreetMap, found by
the railway's own code (or by name between the right neighbours). Writes content/stations.json. Run: .venv/bin/python pipeline/newstations.py"""
import collections, csv, difflib, gzip, json, math, re, osmium
R = json.load(gzip.open('raw/railgrid/routes.json.gz')); T = {t['train_number']: t for t in json.load(gzip.open('raw/railgrid/trains.json.gz'))}
st = {r['code']: r for r in csv.DictReader(open('db/stations.csv'))}
pts = []
class H(osmium.SimpleHandler):
    def add(self, tags, lat, lon):
        if tags.get('railway') in ('station', 'halt') and tags.get('station') not in ('subway', 'light_rail', 'monorail'):
            pts.append(dict(code=(tags.get('ref') or tags.get('railway:ref') or '').strip().upper(), name=tags.get('name:en') or tags.get('name') or '', hi=tags.get('name:hi') or '', local=tags.get('name:ml') or tags.get('name:kn') or tags.get('name:ta') or tags.get('name:te') or '', lat=round(lat, 5), lon=round(lon, 5)))
    def node(self, n): self.add(n.tags, n.location.lat, n.location.lon)
    def way(self, w):
        L = [n.location for n in w.nodes if n.location.valid()]
        if L: self.add(w.tags, sum(p.lat for p in L) / len(L), sum(p.lon for p in L) / len(L))
H().apply_file('raw/osm/stations.osm.pbf', locations=True)
by = collections.defaultdict(list)
for p in pts:
    for c in re.split(r'[;, /]+', p['code']): by[c].append(p)
hav = lambda a, b: 2 * 6371 * math.asin(math.sqrt(math.sin(math.radians(b[0] - a[0]) / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2))
need = collections.defaultdict(lambda: dict(n=0, pairs=collections.Counter(), name=''))
for no, r in R.items():
    if T[no]['train_status'] != 'ACTIVE' or len(no) != 5: continue
    S = [s for s in r if s.get('arr') or s.get('dep')]
    for i, s in enumerate(S):
        if s['code'] in st: continue
        x = need[s['code']]; x['n'] += 1; x['name'] = s['name']
        a = next((q['code'] for q in reversed(S[:i]) if q['code'] in st and st[q['code']]['lat']), None); b = next((q['code'] for q in S[i + 1:] if q['code'] in st and st[q['code']]['lat']), None); x['pairs'][(a, b)] += 1
norm = lambda s: re.sub(r'[^a-z]', '', re.sub(r'\b(jn|junction|road|rd|halt|h|railway|station)\b', '', s.lower()))
out = {}; miss = []
for c, x in sorted(need.items(), key=lambda kv: -kv[1]['n']):
    a, b = x['pairs'].most_common(1)[0][0]; A = [(float(st[q]['lat']), float(st[q]['lon'])) for q in (a, b) if q]
    fits = lambda p: not A or (hav((p['lat'], p['lon']), A[0]) + hav((p['lat'], p['lon']), A[-1]) <= hav(A[0], A[-1]) * 1.6 + 30 if len(A) == 2 else hav((p['lat'], p['lon']), A[0]) < 160)
    cand = [p for p in by.get(c, []) if fits(p)]; how = 'code'
    if not cand:
        q = [(difflib.SequenceMatcher(None, norm(x['name']), norm(p['name'])).ratio(), i) for i, p in enumerate(pts) if A and hav((p['lat'], p['lon']), A[0]) < 200 and fits(p)]
        q = sorted((z for z in q if z[0] > .82), reverse=True); cand = [pts[i] for _, i in q[:1]]; how = 'name'
    if cand:
        p = cand[0]; dup = min(((hav((p['lat'], p['lon']), (float(s['lat']), float(s['lon']))), k) for k, s in st.items() if s['lat']), default=(9, ''))
        out[c] = dict(index=x['name'], osm=p['name'], hi=p['hi'], local=p['local'], lat=p['lat'], lon=p['lon'], how=how, trains=x['n'], near=dup[1] if dup[0] < 1 else '', state=st[a or b]['state'])
    else: miss.append((c, x['name'], x['n'], a, b, st[a or b]['state'] if (a or b) else ''))
json.dump(out, open('content/stations.json', 'w'), ensure_ascii=False, indent=0)
print(len(pts), 'stations in the map of the south;', len(need), 'codes unknown to us;', len(out), 'found')
for c, o in out.items(): print(c, '|', o['index'], '|', o['osm'], '|', o['local'], '|', o['how'], o['trains'], o['near'] and f"SAME PLACE AS {o['near']} {st[o['near']]['name']}", o['state'])
S = {'Kerala', 'Tamil Nadu', 'Karnataka', 'Goa', 'Puducherry'}
print('southern, not found:', [m for m in miss if m[5] in S])
