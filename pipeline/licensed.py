"""Government liquor shops and licensed toddy shops, from the official lists, joined to the open listings.
content/licensed.json holds the lists as they were read (Bevco, Consumerfed, KTDC, TASMAC, the Kerala government's order on toddy shops) with where each
came from. In Kerala and Kanniyakumari only the state may sell liquor to take away, so there a liquor shop that is on no list is dropped.
After sane.py: .venv/bin/python pipeline/licensed.py    writes `lic`, `lists` and `rules` into public/d/places.json.gz and public/d/toddy.json.gz"""
import collections, gzip, json, math, re, sys
F = 'public/d/places.json.gz'; d = json.load(gzip.open(F)); src = json.load(open('content/licensed.json')); DIST = json.load(open('raw/drinks/districts.json'))
if 'lic' in d: sys.exit('already joined: run sane.py first (or copy back the file it wrote)')
R = d['rows']; cats = d['cats']; CI = {c: i for i, c in enumerate(cats)}; areas = d['areas']; ai = {a: i for i, a in enumerate(areas)}
km = lambda a, b: 111.2 * math.hypot(a[0] - b[0], (a[1] - b[1]) * math.cos(math.radians(a[0])))
plain = lambda s: re.sub(r'[^a-z0-9]+', ' ', s.lower()).strip()
def inside(p, rings):
    c = False
    for r in rings:
        for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
            if (y1 > p[0]) != (y2 > p[0]) and p[1] < (x2 - x1) * (p[0] - y1) / (y2 - y1) + x1: c = not c
    return c
FULL = set(src['full'])  # districts whose official shops are all in the lists
box = {k: (min(y for q in v for r in q for x, y in r), max(y for q in v for r in q for x, y in r), min(x for q in v for r in q for x, y in r), max(x for q in v for r in q for x, y in r)) for k, v in DIST.items()}
district = lambda p: next((k for k, v in DIST.items() if box[k][0] <= p[0] <= box[k][1] and box[k][2] <= p[1] <= box[k][3] and any(inside(p, q) for q in v)), None)
LOCAL = re.compile('[\u0900-\u0dff\u200b-\u200f]+'); KIND = {'restaurant', 'hospital', 'pharmacy', 'catering', 'medicals', 'textiles', 'library'}
def one_script(name):  # "Chess Park ചെസ്സ് പാർക്ക്": the part in Latin letters, if it says enough on its own
    if not LOCAL.search(name): return name
    t = re.sub(r'\s+\d(\.\d)?\s+\d+ reviews?\b.*$', '', name); t = re.sub(r'\(\s*,?\s*\)|«\s*»', ' ', LOCAL.sub(' ', t)); t = re.sub(r'\s+', ' ', t).strip(' -–:|/,&(«»"')
    w = re.findall(r"[A-Za-z][A-Za-z'.]+", t); return t if len(''.join(w)) > 7 and (len(w) > 1 or w[0].lower() not in KIND) else name
lic = {}; drop = set(); add = []; n = collections.Counter(); pos = lambda i: (R[i][2] / 1e5, R[i][3] / 1e5); lists = [x['id'] for x in src['lists']]
seen = collections.defaultdict(list)
for i, r in enumerate(R):
    t = one_script(r[0])
    if t != r[0]: r[0] = t; n['name in two scripts, one kept'] += 1; seen[plain(t), r[1]].append(i)
for (name, kind), l in seen.items():  # the same place twice, which only the spelling hid
    for i in l[1:]:
        if km(pos(i), pos(l[0])) < .15: drop.add(i); n['the same place twice'] += 1
for c in json.load(open('content/closed.json')):  # places known to have closed for good, each with the page that says so
    hit = [i for i, r in enumerate(R) if plain(r[0]) == plain(c['name']) and km(pos(i), (c['lat'], c['lon'])) < 1]; drop.update(hit); n['closed for good: left out'] += len(hit)
cell = collections.defaultdict(list)
for i, r in enumerate(R):
    if cats[r[1]] in ('liquor', 'bar', 'toddy'): cell[(r[2] // 2000, r[3] // 2000)].append(i)
around = lambda p, k: [(km(p, pos(i)), i) for a in range(-1, 2) for b in range(-1, 2) for i in cell.get((round(p[0] * 1e5) // 2000 + a, round(p[1] * 1e5) // 2000 + b), []) if i not in drop and km(p, pos(i)) < k]
TODDY = re.compile(r'tod+y|toody|\bshap+u?\b|kallu|\bkall\b', re.I); GOVT = re.compile(r'bevco|beverage|\bbev\b|ksbc|consumer ?fed|tasmac|govt|government|liquor|wine|alcohol|bottle|foreign|outlet|civil', re.I)
for i, r in enumerate(R):  # toddy shops filed under liquor
    if cats[r[1]] == 'liquor' and TODDY.search(r[0]): r[1] = CI['toddy']; n['toddy shop filed as liquor shop'] += 1
def area(name):
    if name not in ai: ai[name] = len(areas); areas.append(name)
    return ai[name]
tel = lambda x: re.sub(r'^\+91|^91(?=\d{10}$)|^0(?=\d{10}$)', '', re.sub(r'[^\d+]', '', x)) if x else ''
rough = set(d['rough']); lost = collections.defaultdict(lambda: collections.defaultdict(list)); used = set()
for s in sorted(src['rows'], key=lambda s: (s['kind'] == 'toddy', s['pos'] != 'place')):
    p = (s['lat'], s['lon']) if s.get('lat') else None; ph = tel((s.get('phone') or [''])[0]); info = [lists.index(s['list']), s.get('no', ''), s.get('address', '')]
    if s['kind'] == 'toddy':
        if p and s['pos'] == 'place':
            hit = min(((k, i) for k, i in around(p, .4) if cats[R[i][1]] == 'toddy' and i not in used), default=None)
            if hit: used.add(hit[1]); lic[hit[1]] = info; n['toddy shop known on the map'] += 1; continue
        if p:
            near = [i for k, i in around(p, 1.5) if cats[R[i][1]] == 'toddy' and i not in used and plain(s['locality'])[:6] in plain(R[i][0])]
            if near: used.add(near[0]); lic[near[0]] = info; n['toddy shop known by its name'] += 1; continue
            add.append(([s['name'], CI['toddy'], round(p[0] * 1e5), round(p[1] * 1e5), ph, '', area(s['locality']), 30, ''], info, True)); n['toddy shop, village known'] += 1; continue
        lost[s['district']][s['range']].append(s['locality']); n['toddy shop, only its name known'] += 1; continue
    if s['list'] == 'mahe':  # private shops with a licence of Puducherry's excise department: each a shop with a bar, or a hotel
        shop = 'liquor' if re.search(r'wine|liquor|mart', s['name'], re.I) else 'bar'
        if not p: lost['Mahe'][s['range']].append(s['name']); n['Mahe licence, only its name and address known'] += 1; continue
        w = plain(s['name']).split()[0]; hit = [i for k, i in sorted(around(p, 1.2)) if plain(R[i][0]).split()[:1] == [w]] if s['pos'] == 'place' else []
        at = pos(hit[0]) if hit else p; drop.update(hit[:1]); n['Mahe licence on the map'] += 1
        add.append(([s['name'], CI[shop], round(at[0] * 1e5), round(at[1] * 1e5), tel(R[hit[0]][4]) if hit else ph, '', area('Mahe'), 60, ''], info, s['pos'] != 'place')); continue
    if not p: n['government shop without a position'] += 1; continue
    near = sorted(around(p, .5 if s['pos'] == 'place' else 2.5)); same = [i for k, i in near if cats[R[i][1]] == 'liquor' and (k < .25 or GOVT.search(R[i][0]) or s['pos'] != 'place') or cats[R[i][1]] == 'bar' and re.search(r'bevco|beverages (corp|outlet)|ksbc|tasmac', R[i][0], re.I)]
    exact = s['pos'] == 'place' or bool(same); at = p if s['pos'] == 'place' or not same else pos(same[0])
    hours = next((R[i][8] for i in same if R[i][8]), ''); drop.update(same if s['pos'] == 'place' else same[:1]); n['government shop'] += 1; n['open listings it replaces'] += len(same if s['pos'] == 'place' else same[:1])
    add.append(([s['name'], CI['liquor' if s['kind'] == 'govt' else 'bar'], round(at[0] * 1e5), round(at[1] * 1e5), ph, '', area(s['locality'] or s['district']), 90, hours if 'jan' not in hours.lower() else ''], info, not exact))
for i, r in enumerate(R):
    if cats[r[1]] != 'liquor' or i in drop: continue
    k = district(pos(i))
    if k in FULL: drop.add(i); n['on no official list: left out'] += 1
keep = [i for i in range(len(R)) if i not in drop]; to = {i: j for j, i in enumerate(keep)}; rows = [R[i] for i in keep]; out = {to[i]: v for i, v in lic.items() if i in to}; rg = {to[i] for i in rough if i in to}
ok = {str(to[int(i)]): v for i, v in d['ok'].items() if int(i) in to}
for r, info, soft in add:
    out[len(rows)] = info
    if soft: rg.add(len(rows))
    rows.append(r)
d.update(rows=rows, rough=sorted(rg), ok=ok, base=len(rows), lic={str(k): v for k, v in sorted(out.items())}, lists=src['lists'], licSeen=src['seen'])
def write(path, x):
    with open(path, 'wb') as f:
        with gzip.GzipFile(fileobj=f, mode='wb', mtime=0, filename='') as z: z.write(json.dumps(x, ensure_ascii=False, separators=(',', ':')).encode())
def rule(r):
    """'Hours, Kerala bars' belongs to Kerala and is about 'Hours, bars'; a rule that names no state holds everywhere."""
    t = r['topic']; st = next((s for s in ('Kerala', 'Karnataka', 'Tamil Nadu') if s in t), '')
    if 'Bevco' in t: st = 'Kerala'
    t = re.sub(r',\s*$', '', re.sub(r'\s+', ' ', t.replace(st, '') if st else t)).replace(' ,', ',').strip(); t = re.sub(r',\s+policy', ', policy', t)
    return {'state': st, 't': t[0].upper() + t[1:], 'text': re.sub(r'\bRs\.?\s?(?=\d)', '₹', r['text']), 'src': r['src'], 'date': r.get('date', '')}
write(F, d); write('public/d/toddy.json.gz', {'seen': src['seen'], 'rules': [rule(r) for r in src['rules']], 'lists': src['lists'], 'names': {k: {r: sorted(v) for r, v in sorted(x.items())} for k, x in lost.items()}})
print(len(rows), 'places;', dict(n)); print('liquor now', sum(cats[r[1]] == 'liquor' for r in rows), 'toddy', sum(cats[r[1]] == 'toddy' for r in rows), 'with a licence entry', len(out))
