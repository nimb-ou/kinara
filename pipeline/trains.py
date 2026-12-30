"""The timetable. Every train shown comes from one source: a December 2026 copy of the railway's enquiry data (see SOURCES.md),
which equals the "existing time" in South Western Railway's official list of 23 December 2026 (the count is printed below).
The printed book (Trains at a Glance 2026, from Railgaddi) gives names and distances only: many of its times are out of date.
Usage: trains.py <railgaddi folder>"""
import csv, gzip, json, math, re, shutil, sys, collections
from pathlib import Path
RG = Path(sys.argv[1]); HERE = Path(__file__).resolve().parent.parent; DB = HERE/'db'
SOUTH = {'Kerala','Tamil Nadu','Karnataka','Goa','Puducherry'}
DB.mkdir(exist_ok=True)
for f in (RG/'db').glob('*.csv'): shutil.copy(f, DB/f.name)
rd = lambda f: list(csv.DictReader(open(DB/f)))
def wr(f, rows, cols):
    w = csv.DictWriter(open(DB/f, 'w', newline=''), cols, extrasaction='ignore', lineterminator='\n'); w.writeheader(); w.writerows(rows)
st = {r['code']: r for r in rd('stations.csv')}; book = {r['number']: r for r in rd('trains.csv')}
bh = collections.defaultdict(list)
for r in rd('halts.csv'): bh[r['number']].append(r)
for o in rd('overrides.csv'):  # renumbered since the book: the same name and kind under the new number
    if o['field'] == 'number': book.setdefault(o['value'], dict(book[o['number']], number=o['value'])); bh.setdefault(o['value'], bh[o['number']])
for o in rd('overrides.csv'):
    if o['field'] in ('name', 'type'):
        for r in book.values():
            if r['number'] == o['number'] or any(q['number'] == o['number'] and q['field'] == 'number' and q['value'] == r['number'] for q in rd('overrides.csv')): r[o['field']] = o['value']
R = json.load(gzip.open(HERE/'raw/railgrid/routes.json.gz')); T = {t['train_number']: t for t in json.load(gzip.open(HERE/'raw/railgrid/trains.json.gz'))}

# --- stations the list did not have (positions from OpenStreetMap, pipeline/newstations.py) and codes that stand for one it has
ALIAS = {'STMM':'STM','OPM':'OPN','KGV':'KGVE','AMGU':'AMQ','HAPR':'HPH','MASS':'MAS','MMCT':'BCT','BNRS':'BSBS','SMVJ':'SMBJ','DRSV':'UMD','NITR':'ITR','SANG':'SRANG','NEM':'TVCS'}
KERALA = {'TML','AYV','AYVN','EDP','OKL','KTHY'}; NAMES = {'KIAD':'Kempegowda International Airport Halt','TML':'Tenmalai','SRNM':'Sriramanagar','AYVN':'New Aryankavu','GGVT':'Gangavathi','GYF':'Gooty Fort','YADD':'Yadadri'}
for c, o in json.load(open(HERE/'content/stations.json')).items():
    if c in ALIAS or c in st: continue
    clean = re.sub(r'\s*\(.*\)|\s+(Railway )?Station$|\.$', '', o['osm'], flags=re.I).strip()
    st[c] = dict(code=c, name=NAMES.get(c, clean), state='Kerala' if c in KERALA else o['state'], lat=o['lat'], lon=o['lon'], coord='osm', hi=o['hi'], local=o['local'])
# Nemom, near Kovalam, became Thiruvananthapuram South (TVCS)
st['TVCS'] = dict(st['NEM'], code='TVCS', name='Thiruvananthapuram South', hi='', local='തിരുവനന്തപുരം സൗത്ത്')
# The first halt south of Alappuzha: an older list had it 3 km too far north and as Punnapura. OpenStreetMap maps it (code PUPR there), and the times fit that place.
st['PNPR'] = dict(st['PNPR'], name='Punnapra', lat=9.4234, lon=76.34194, coord='osm', local='പുന്നപ്ര')
wr('stations.csv', st.values(), ['code','name','state','lat','lon','coord','hi','local'])
wr('renames.csv', rd('renames.csv') + [dict(old='NEM', new='TVCS', old_name='Nemom', since='index2026')], ['old','new','old_name','since'])
for o in rd('station_overrides.csv'):  # corrected names and positions, as build_network.py applies them
    if o['code'] in st and o['field'] in ('name', 'lat', 'lon', 'state'): st[o['code']] = dict(st[o['code']], **{o['field']: o['value']})
same = {r['code']: r['is'] for r in rd('same_station.csv')}; one = lambda c: same.get(ALIAS.get(c, c), ALIAS.get(c, c))

DAY = {'Monday':'Mon','Tuesday':'Tue','Wednesday':'Wed','Thursday':'Thu','Friday':'Fri','Saturday':'Sat','Sunday':'Sun'}; WK = list(DAY.values())
def mins(t): h, m = t.split(':')[:2]; return int(h)*60 + int(m)
def say(m): d, x = divmod(m, 1440); return f'{x//60:02d}:{x%60:02d}' + (f'+{d}' if d else '')
pos = lambda c: (float(st[c]['lat']), float(st[c]['lon']))
hav = lambda a, b: 2*6371*math.asin(math.sqrt(math.sin(math.radians(b[0]-a[0])/2)**2+math.cos(math.radians(a[0]))*math.cos(math.radians(b[0]))*math.sin(math.radians(b[1]-a[1])/2)**2))
# the railway's own list of 23 December 2026 has the last word on the times in force until 31 December
SWR = {(r[0], r[1]): r[2:] for r in json.load(open(HERE/'content/swr2027.json'))['rows']}; exact = collections.Counter()
skipped = collections.Counter(); why = collections.defaultdict(list); mended = []

def halts_of(n):
    """With the official times where they fit; without them where a misprint on the paper would turn the train around."""
    k = {a: len(b) for a, b in why.items()}; H = read(n, True)
    if H or not any((n, s['code']) in SWR for s in R.get(n, [])): return H
    for a in why: del why[a][k.get(a, 0):]
    return read(n, False)
def read(n, official):
    """[station, arrival, departure, km] with minutes since midnight of the first day; None when the copy does not add up."""
    S = [s for s in R.get(n, []) if s.get('arr') or s.get('dep')]; L = []
    for i, s in enumerate(S):
        c = one(s['code'])
        if c not in st or not st[c]['lat']:
            if i in (0, len(S)-1): why['an end we do not know: '+s['code']].append(n); return None
            skipped[s['code']] += 1; continue
        o = SWR.get((n, s['code'])) if official else None
        if o and (o[0] or o[1]):
            gap = max([abs((mins(x) - mins(s[k]) + 720) % 1440 - 720) for x, k in ((o[0], 'arr'), (o[1], 'dep')) if x and s.get(k)] or [0]); exact['equal to the minute' if gap == 0 else 'a minute or two apart' if gap <= 2 else 'further apart'] += 1
            if gap <= 60: s = dict(s, arr=o[0] or s.get('arr'), dep=o[1] or s.get('dep'), sure=True)
        L.append((c, s))
    if len(L) < 2: why['fewer than two stations'].append(n); return None
    out = []; now = mins(L[0][1].get('dep') or L[0][1]['arr']); t0 = now
    for i, (c, s) in enumerate(L):
        if i == 0: out.append([c, None, now, 0.0, '', s.get('sure')]); continue
        a = mins(s.get('arr') or s['dep']); step = (a - now) % 1440; A = now + step
        d = mins(s.get('dep') or s['arr']) if i < len(L)-1 else a; stay = (d - A) % 1440
        if step > 1080 or stay > 720: why['times run backwards'].append(n); return None
        now = A + stay; out.append([c, A, now if i < len(L)-1 else None, out[-1][3] + hav(pos(L[i-1][0]), pos(c)), '', s.get('sure')])
    want = T[n].get('total_travel_mins')
    if want and abs(out[-1][1] - t0 - want) > 600: why['a day too many or too few'].append(n); return None
    return mend(n, out)

STOPS = json.load(open(HERE/'content/stops.json'))
QUICK = 2.9  # kilometres a minute, straight: no train here does that between two stops
def fast(p, q): km = q[3] - p[3]; return km > 8 and km / max(q[1] - p[2], 1) > QUICK
def mend(n, H):
    """Here and there the copy has one stop minutes off, so the train would have to fly to the next. That stop gets the book's time if it
    fits between its neighbours, else the earliest it can well be there, and is marked as an estimate."""
    for _ in range(3):
        i = next((i for i in range(1, len(H)) if fast(H[i-1], H[i])), None)
        if i is None: return H
        old = {one(h['station']): h for h in bh.get(n, [])} if book.get(n, {}).get('src') == 'tag2026' else {}; best = None
        for j in (i-1, i):
            if j in (0, len(H)-1) or H[j][5]: continue
            p, x, q = H[j-1], H[j], H[j+1]; stay = x[2] - x[1]; room = q[1] - p[2] - stay
            if room < 2: stay = min(stay, 1); room = q[1] - p[2] - stay
            ways = [p[2] + min(round(room * (x[3]-p[3]) / max(q[3]-p[3], .1)), math.ceil((x[3]-p[3]) / 1.25))]  # rather too early than too late: you may be waiting for it
            if x[0] in old and old[x[0]]['arr']: m = mins(old[x[0]]['arr'].partition('+')[0]); ways.insert(0, p[2] + (m - p[2]) % 1440)
            sure = STOPS.get(f'{n}|{x[0]}')  # looked up on three other timetable websites
            if sure: ways = [p[2] + (mins(sure) - p[2]) % 1440]; stay = min(stay, 1)
            for t in ways:
                y = [x[0], t, t + stay, x[3], '' if sure else '1', None]
                if t <= p[2] or y[2] >= q[1] or fast(p, y) or fast(y, q): continue
                v = [max(b[3]-a[3], .5) / (b[1]-a[2]) for a, b in ((p, y), (y, q))]; score = max(v) / min(v)
                if best is None or score < best[0]: best = (score, j, y)
                break
        if best is None: why['faster than a train can be'].append(n); return None
        H[best[1]] = best[2]; mended.append((n, H[best[1]][0]))
    why['faster than a train can be'].append(n); return None

def distances(n, H):
    """Kilometres from the first halt: the book's where it has the halt, in proportion between those, else the straight line stretched to the whole."""
    line = H[-1][3] or 1; total = T[n].get('total_distance_km') or 0; q = total/line; q = q if 1 <= q < 1.7 else 1.12
    known = {one(h['station']): float(h['km']) for h in bh.get(n, []) if h['km'] not in ('', None)} if book.get(n, {}).get('src') == 'tag2026' else {}
    A = []
    for i, h in enumerate(H):
        k = known.get(h[0])
        if k is None: continue
        if A and not (.97 <= (k - A[-1][1]) / max(.5, h[3] - H[A[-1][0]][3]) < 2.2): continue  # out of order, or shorter than the straight line
        A.append((i, k))
    if len(A) < 2: return [round(h[3]*q, 1) for h in H]
    out = []
    for i, h in enumerate(H):
        lo = max((a for a in A if a[0] <= i), default=None); hi = min((a for a in A if a[0] >= i), default=None)
        if lo and hi: out.append(lo[1] if lo[0] == hi[0] else lo[1] + (hi[1]-lo[1]) * (h[3]-H[lo[0]][3]) / ((H[hi[0]][3]-H[lo[0]][3]) or 1))
        elif lo: out.append(lo[1] + (h[3]-H[lo[0]][3])*1.12)
        else: out.append(hi[1] - (H[hi[0]][3]-h[3])*1.12)
    return [round(x - out[0], 1) for x in out]

LOCAL = {'Pass','MEMU','DEMU'}
kind = lambda t: next((v for k, v in (('MEMU','MEMU'),('DEMU','DEMU'),('PASS','Pass'),('ORDINARY','Pass')) if k in (t['source_classification'] or '').upper() or k in (t['train_name'] or '').upper()), None)
FIXN = json.load(open(HERE/'content/names.json')) if (HERE/'content/names.json').exists() else {}
CITY = {'SMVB':'SMVT Bengaluru','LTT':'Mumbai LTT','CSMT':'Mumbai CSMT','MAS':'Chennai Central','MS':'Chennai Egmore','NZM':'Delhi Hazrat Nizamuddin','BSBS':'Banaras','SCSMT':'Kolhapur','KOP':'Kolhapur','ADI':'Ahmedabad','JTPN':'Jharsuguda','DR':'Mumbai Dadar','BNC':'Bengaluru Cantonment','TNA':'Thane','LKO':'Lucknow'}
short = lambda c: CITY.get(c) or re.sub(r'\s*\(.*\)|\s+(Junction|Jn\.?|Terminus|Road|Halt|Cant\.?)$', '', st[c]['name'])
from train_names import clean, own, pairs
tr, halts, renamed, only = {}, {}, [], []
for n, t in T.items():
    if t['train_status'] != 'ACTIVE' or len(n) != 5: continue
    b = book.get(n) if book.get(n, {}).get('src') == 'tag2026' else None
    if not b:
        if sum(st.get(one(s['code']), {}).get('state') in SOUTH for s in R.get(n, []) if s.get('arr') or s.get('dep')) < 2: continue
        if 'SUBURBAN' in (t['service_type'] or '').upper() and n[0] in '49': continue  # Chennai's own suburban trains, over a thousand
        c = (t['source_classification'] or '').upper()
        if 'PARCEL' in c or 'CARGO' in c or 'PARCEL' in (t['train_name'] or '').upper(): continue
        k = kind(t) or ('SF' if 'SUPERFAST' in c or n[0] == '2' or n[:2] == '12' else 'Spl' if n[0] == '0' else 'Exp')
        if n[0] == '0' and k in ('Exp','Spl','SF'): why['one-season special'].append(n); continue
    else: k = b['type']
    H = halts_of(n)
    if not H: continue
    if n[0] == '0' and k in LOCAL and distances(n, H)[-1] > 330:  # a special to the other end of India that carries an old local train's name: not a MEMU, and not all unreserved
        if not b: why['one-season special'].append(n); continue
        k = 'Exp'
    A, B = H[0][0], H[-1][0]
    if b:
        old = (one(bh[n][0]['station']), one(bh[n][-1]['station']))
        nm = f"{st[A]['name']} – {st[B]['name']} {dict(Pass='Passenger').get(k, k)}" if k in LOCAL else clean(b['name'], short(A), short(B), k == 'SF')
        if old != (A, B): renamed.append((n, b['name'], nm))  # runs between other stations than the book says
    elif k in LOCAL: nm = f"{st[A]['name']} – {st[B]['name']} {dict(Pass='Passenger').get(k, k)}"
    else: nm = f"{short(A)} – {short(B)} {'Superfast Express' if k == 'SF' else 'Express'}"; only.append((n, t['train_name'], nm))  # the copy's own names are often of another, older train
    nm = FIXN.get(n, nm); days = [DAY[x] for x in t['operating_days'] or [] if x in DAY]
    tr[n] = dict(number=n, name=nm, type=k, days='Daily' if len(days) == 7 else ','.join(x for x in WK if x in days), days_src='index2026', src='index2026')
    halts[n] = [dict(number=n, seq=i+1, station=c, arr='' if a is None else say(a), dep='' if d is None else say(d), km=km, approx=x) for i, ((c, a, d, _, x, _), km) in enumerate(zip(H, distances(n, H)))]
for n, nm in pairs({n: (t['name'], (halts[n][0]['station'], halts[n][-1]['station'])) for n, t in tr.items()}).items(): tr[n]['name'] = nm
# the copy already lists many trains under the number they get on 1 January too: the same train, shown once (src/trains/renum.ts has both numbers)
both = [(a, b) for a, b in re.findall(r'\["(\d{5})", "(\d{5})"', open(HERE/'src/trains/renum.ts').read()) if a in tr and b in tr and halts[a][0]['station'] == halts[b][0]['station'] and halts[a][-1]['station'] == halts[b][-1]['station']]
print('listed under two numbers:', len(both), '| other days under the new one:', [(a, tr[a]['days'], b, tr[b]['days']) for a, b in both if tr[a]['days'] != tr[b]['days']])
other = {}  # where the copy already has other times under the new number, those hold from the day of the new number (newtimes.py)
for a, b in both:
    x, y = ([(h['station'], h['arr'], h['dep']) for h in halts[n]] for n in (a, b))
    if x != y and [h[0] for h in x] == [h[0] for h in y]: other[a] = [h[1:] for h in y]; print('  other times under the new number:', a, b, [(p[0], p[1], q[1]) for p, q in zip(x, y) if p != q][:8])
    elif x != y: print('  other stops under the new number:', a, b, set(h[0] for h in x) ^ set(h[0] for h in y))
    del tr[b], halts[b]
json.dump(other, open(HERE/'raw/renum-times.json', 'w'))
for a, b in re.findall(r'"(\d{5})": "(\d{5})"', open(HERE/'src/trains/renum.ts').read()):  # and a few still under a number they no longer have
    if a in tr and b in tr: del tr[a], halts[a]
# specials that became regular trains in 2026 (the railway's list), and any other special that is a regular train to the minute
shape = lambda n: [(h['station'], h['arr'][:5], h['dep'][:5]) for h in halts[n]]; usual = {(x[0], x[-1]) for x in (shape(n) for n in tr if n[0] != '0')}
old = [a for a, b in json.load(open(HERE/'content/swr2027.json'))['regular'] if a in tr] ; old += [n for n in tr if n[0] == '0' and n not in old and (shape(n)[0], shape(n)[-1]) in usual]
print('specials under an old number, left out:', old)
for n in old: del tr[n], halts[n]
gone = [n for n, b in book.items() if b['src'] == 'tag2026' and n not in tr]
print(len(tr), 'trains;', sum(b['src'] == 'tag2026' for b in book.values()), 'in the book, of which not shown', len(gone), gone[:20])
print('left out:', {k: (len(v), v[:6]) for k, v in why.items()}); print('small stops without a position, left out:', len(skipped), sum(skipped.values()))
wr('trains.csv', sorted(tr.values(), key=lambda r: r['number']), ['number','name','type','days','days_src','src'])
wr('halts.csv', [h for n in sorted(halts) for h in halts[n]], ['number','seq','station','arr','dep','km','approx'])
# lines already found along the track are kept for the same pair of stations
via = {}
for p in rd('paths.csv'):
    h = bh.get(p['number'], []); i = int(p['after'])
    if 0 < i < len(h): via.setdefault((one(h[i-1]['station']), one(h[i]['station'])), p['via'])
wr('paths.csv', [dict(number=n, after=h['seq'], via=v) for n in sorted(halts) for h, g in zip(halts[n], halts[n][1:]) if (v := via.get((h['station'], g['station'])))], ['number','after','via'])
wr('retired.csv', [], ['number','name','status','reason'])
wr('overrides.csv', [], ['number','field','value','reason'])
json.dump(dict(renamed=renamed, mended=mended, gone=gone, exact=dict(exact)), open(HERE/'raw/trains-check.json', 'w'), ensure_ascii=False, indent=0)
(DB/'classes.csv').unlink(missing_ok=True)
print('against the official existing times:', dict(exact)); print('one stop mended:', len(mended), mended[:80])
print('named after other ends than now:', len(renamed), *[f'{n} {a} > {b}' for n, a, b in renamed if n in tr and any(st[h['station']]['state'] in SOUTH for h in halts[n])], sep='\n  ')
print('with a name in the copy that we do not use:', *[f'{n} {a} > {b}' for n, a, b in only if n in tr and own(a or '')], sep='\n  ')
