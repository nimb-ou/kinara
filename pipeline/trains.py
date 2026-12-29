"""Railgaddi's timetable, with the south's local trains brought up to date.
Official Trains at a Glance 2026 stays as it is. Local trains (MEMU, passenger, DEMU) in the five southern
states came from a 2017 file there; here they are replaced from a December 2026 index (see SOURCES.md).
Usage: trains.py <railgaddi folder>"""
import csv, gzip, json, math, shutil, sys, collections, os
from pathlib import Path
RG = Path(sys.argv[1]); HERE = Path(__file__).resolve().parent.parent; DB = HERE/'db'
SOUTH = {'Kerala','Tamil Nadu','Karnataka','Goa','Puducherry'}
DB.mkdir(exist_ok=True)
for f in (RG/'db').glob('*.csv'): shutil.copy(f, DB/f.name)
rd = lambda f: list(csv.DictReader(open(DB/f)))
st = {r['code']: r for r in rd('stations.csv')}; tr = {r['number']: r for r in rd('trains.csv')}
halts = collections.defaultdict(list)
for r in rd('halts.csv'): halts[r['number']].append(r)
R = json.load(gzip.open(HERE/'raw/railgrid/routes.json.gz')); T = {t['train_number']: t for t in json.load(gzip.open(HERE/'raw/railgrid/trains.json.gz'))}
DAY = {'Monday':'Mon','Tuesday':'Tue','Wednesday':'Wed','Thursday':'Thu','Friday':'Fri','Saturday':'Sat','Sunday':'Sun'}; WK = list(DAY.values())
def tm(t, d): return None if not t else (t if not d else f'{t}+{d}')
def mins(t):
    if not t: return None
    a, _, d = t.partition('+'); h, m = a.split(':'); return int(h)*60+int(m)+1440*int(d or 0)
def stops(n):
    return [s for s in R.get(n, []) if s['type'] in ('ORIGIN','SCHEDULED_HALT','TERMINUS','DESTINATION') or s.get('arr') or s.get('dep')]
# how far can it be trusted? compare with the official book on southern trains both have
same = off = far = 0; bad = []
for n, t in tr.items():
    if t['src'] != 'tag2026' or n not in R: continue
    if not any(st[h['station']]['state'] in SOUTH for h in halts[n] if h['station'] in st): continue
    mine = {h['station']: (h['dep'] or h['arr']).split('+')[0] for h in halts[n]}; w = 0; k = 0
    for s in stops(n):
        if s['code'] in mine and (s['dep'] or s['arr']):
            d = abs(mins(mine[s['code']]) - mins(s['dep'] or s['arr'])); d = min(d, 1440-d); k += 1
            if d == 0: same += 1
            elif d <= 5: off += 1
            else: far += 1; w += 1
    if k and w > k/2: bad.append((n, t['name'], w, k))
print(f'against the official 2026 book, southern trains: same minute {same}, within 5 min {off}, further {far}; trains mostly different: {len(bad)}', bad[:12])
hav = lambda a, b: 2*6371*math.asin(math.sqrt(math.sin(math.radians(b[0]-a[0])/2)**2+math.cos(math.radians(a[0]))*math.cos(math.radians(b[0]))*math.sin(math.radians(b[1]-a[1])/2)**2))
LOCAL = {'Pass','MEMU','DEMU'}
south = lambda n: any(h['station'] in st and st[h['station']]['state'] in SOUTH for h in halts[n])
gone = [n for n, t in tr.items() if t['src'] == 'ogd2017' and south(n)]
for n in gone: tr.pop(n); halts.pop(n, None)
kind = lambda t: next((v for k, v in (('MEMU','MEMU'),('DEMU','DEMU'),('PASS','Pass'),('ORDINARY','Pass')) if k in (t['source_classification'] or '').upper() or k in (t['train_name'] or '').upper()), None)
added = collections.Counter(); lost = collections.Counter()
for n, t in T.items():
    if t['train_status'] != 'ACTIVE' or n in tr or len(n) != 5: continue
    S = [s for s in stops(n) if s['code'] in st and st[s['code']]['lat']]
    if len(S) < 2 or sum(st[s['code']]['state'] in SOUTH for s in S) < 2: continue
    if 'SUBURBAN' in (t['service_type'] or '').upper() and n[0] in '49': continue  # Chennai's own suburban trains, over a thousand
    c = (t['source_classification'] or '').upper()
    if 'PARCEL' in c or 'CARGO' in c or 'PARCEL' in (t['train_name'] or '').upper(): continue
    k = kind(t) or ('SF' if 'SUPERFAST' in c or n[0] == '2' or n[:2] == '12' else 'Spl' if n[0] == '0' else 'Exp')
    if n[0] == '0' and k in ('Exp','Spl','SF'): lost['one-season special'] += 1; continue
    out = []; base = 0; prev = -1; ok = True; km = 0; pt = None
    for i, s in enumerate(S):
        d0, d1 = s.get('day') or 0, s.get('dep_day') if s.get('dep_day') is not None else (s.get('day') or 0)
        a, d = tm(s['arr'], d0) if i else None, tm(s['dep'], d1) if i < len(S)-1 else None
        if i == 0: d = s['dep'] or s['arr']; a = None
        if i and not a: a = d
        if i < len(S)-1 and not d: d = a
        if not (a or d): ok = False; break
        for x in (a, d):
            if x is None: continue
            if mins(x) < prev: ok = False
            prev = mins(x)
        p = (float(st[s['code']]['lat']), float(st[s['code']]['lon']))
        if pt: km += hav(pt, p)
        pt = p; out.append([s['code'], a or '', d or '', km])
    if not ok: lost['times out of order'] += 1; continue
    q = (t.get('total_distance_km') or 0)/km if km else 1
    q = q if .95 < q < 1.6 else 1.08
    days = [DAY[x] for x in t['operating_days'] or [] if x in DAY]
    nm = (t['train_name'] or '').strip()
    a0, b0 = st[out[0][0]]['name'], st[out[-1][0]]['name']
    if k in LOCAL: nm = f"{a0} – {b0} {dict(Pass='Passenger').get(k, k)}"
    elif nm.isupper(): nm = f'{a0} – {b0} Express'
    tr[n] = dict(number=n, name=nm, type=k, days='Daily' if len(days) == 7 else ','.join(x for x in WK if x in days), days_src='index2026', src='index2026')
    halts[n] = [dict(number=n, seq=i+1, station=c0, arr=a, dep=d, km=round(kk*q), approx='') for i, (c0, a, d, kk) in enumerate(out)]; added[k] += 1
print('taken out (2017 times)', len(gone), '| added', dict(added), '| left out', dict(lost))
def wr(f, rows, cols):
    w = csv.DictWriter(open(DB/f, 'w', newline=''), cols, extrasaction='ignore', lineterminator='\n'); w.writeheader(); w.writerows(rows)
wr('trains.csv', sorted(tr.values(), key=lambda r: r['number']), ['number','name','type','days','days_src','src'])
wr('halts.csv', [h for n in sorted(halts) for h in halts[n]], ['number','seq','station','arr','dep','km','approx'])
wr('paths.csv', [p for p in rd('paths.csv') if p['number'] in tr and tr[p['number']]['src'] != 'index2026'], ['number','after','via'])
wr('retired.csv', [r for r in rd('retired.csv') if r['number'] in tr and tr[r['number']]['src'] != 'index2026'], ['number','name','status','reason'])
wr('overrides.csv', [r for r in rd('overrides.csv') if r['number'] in tr], ['number','field','value','reason'])
cl = {n: t['classes'] for n, t in T.items() if n in tr and t.get('classes')}
wr('classes.csv', [dict(number=n, classes=' '.join(v)) for n, v in sorted(cl.items())], ['number','classes'])
print('classes known for', len(cl), 'of', len(tr), collections.Counter(tuple(v) for n, v in cl.items() if tr[n]['type'] in ('Exp','SF')).most_common(12))
for n in ('16377','16515','16526','16511','16307','16649','66309','16605','12617','12081','22665','20631'): print(n, tr.get(n, {}).get('name'), cl.get(n))
