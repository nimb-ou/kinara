"""Second opinion on train times: the official book (Trains at a Glance 2026) against an index collected in November 2026.
Writes public/d/rail/second.json: train -> [stops compared, {station: other time in minutes of the day}] where they differ by more than 5 minutes.
Also src/trains/renum.ts from a saved news report of the new numbers. Run: .venv/bin/python pipeline/differ.py"""
import collections, csv, gzip, json
rd = lambda f: list(csv.DictReader(open('db/' + f)))
tr = {r['number']: r for r in rd('trains.csv')}; H = collections.defaultdict(list)
for r in rd('halts.csv'): H[r['number']].append(r)
R = json.load(gzip.open('raw/railgrid/routes.json.gz')); T = {t['train_number']: t for t in json.load(gzip.open('raw/railgrid/trains.json.gz'))}
def mins(t): a = t.partition('+')[0]; h, m = a.split(':')[:2]; return int(h) * 60 + int(m)
out = {}; same = 0
for no, t in tr.items():
    if t['src'] != 'tag2026' or no not in R or T.get(no, {}).get('train_status') != 'ACTIVE': continue
    S = {s['code']: s for s in R[no] if s.get('arr') or s.get('dep')}; n = 0; d = {}
    for h in H[no]:
        s = S.get(h['station'])
        if not s: continue
        n += 1; b = mins((s.get('dep') if h['dep'] else s.get('arr')) or s.get('dep') or s.get('arr')); x = (b - mins(h['dep'] or h['arr']) + 720) % 1440 - 720
        if abs(x) > 5: d[h['station']] = b
    if n >= 2: out[no] = [n, d]; same += not d
json.dump(out, open('public/d/rail/second.json', 'w'), separators=(',', ':'))
print(len(out), 'trains have a second source;', same, 'agree within 5 minutes at every stop')
