"""New times from a date on. Reads content/swr2027.json (South Western Railway's official list) and content/press2027.json (single times printed
in newspapers), compares them with db/, and writes public/d/rail/next.json.gz for the app: for every train with a new time, all its stops again.
Each stop says where its time is from: 1 the railway's list, 2 a newspaper, 3 our estimate because a neighbour moved, 4 the timetable's own times
under the train's new number (these hold from the day of the number, given last), 0 still December's.
Run after trains.py and build_network.py."""
import csv, gzip, json, math, re, collections
from datetime import date
from pathlib import Path
HERE = Path(__file__).resolve().parent.parent; O = json.load(open(HERE/'content/swr2027.json')); PRESS = json.load(open(HERE/'content/press2027.json'))
def mins(t): x, _, d = t.partition('+'); return int(x[:2])*60 + int(x[3:]) + 1440*int(d or 0)
H = collections.defaultdict(list)
for r in csv.DictReader(open(HERE/'db/halts.csv')): H[r['number']].append([r['station'], mins(r['arr']) if r['arr'] else -1, mins(r['dep']) if r['dep'] else -1])
OLD = {b: a for a, b in re.findall(r'\["(\d{5})", "(\d{5})"', open(HERE/'src/trains/renum.ts').read())}
near = lambda base, t: base + ((mins(t) - base + 720) % 1440 - 720)
SAME = {r['code']: r['is'] for r in csv.DictReader(open(HERE/'db/same_station.csv'))} if (HERE/'db/same_station.csv').exists() else {}
want = collections.defaultdict(dict); old_ok = collections.Counter(); left = []
for src, rows in ((1, O['rows']), (2, PRESS['rows'])):
    for no, st, oa, od, na, nd, *_ in rows:
        no = OLD.get(no, no) if no not in H else no; st = SAME.get(st, st); at = [i for i, h in enumerate(H.get(no, [])) if h[0] == st]
        if not at: left.append((no, st, 'no such stop')); continue
        i = at[0]; _, a, d = H[no][i]
        # only where the present time printed beside it is ours: some rows are for the monsoon timetable, and a paper may mean another train
        if any(o and abs(near(b, o) - b) > (2 if src == 2 else 5) for o, b in ((oa, a), (od, d)) if b >= 0): left.append((no, st, 'the present time beside it is not ours', oa, od, na, nd)); continue
        A = near(a, na) if a >= 0 and na else None; D = near(d, nd) if d >= 0 and nd else None
        if A is None and D is None: left.append((no, st, 'nothing to change')); continue
        if A is None and a >= 0: A = a + D - d
        if D is None and d >= 0: D = d + A - a
        if A is not None and D is not None and D < A: left.append((no, st, 'leaves before it comes')); continue
        want[no].setdefault(i, (-1 if A is None else A, -1 if D is None else D, src))
out, bad, moved = {}, [], collections.Counter()
least = lambda b: b if b < 5 else math.ceil(b * .75)  # no hop gets more than a quarter shorter than in December
P = {r['code']: (float(r['lat']), float(r['lon'])) for r in csv.DictReader(open(HERE/'db/stations.csv')) if r['lat']}
def far(a, b): (p, q), (r, s) = P[a], P[b]; return math.hypot((p-r) * 111.2, (q-s) * 111.2 * math.cos(math.radians(p)))
for no, new in want.items():
    B = H[no]; n = len(B); S = [list(new[i]) if i in new else [B[i][1], B[i][2], 0] for i in range(n)]
    dur = [B[i][1] - B[i-1][2] if i else 0 for i in range(n)]
    known = sorted(new)
    for l, r in zip(known, known[1:]):  # stops between two that are known move along with them when they no longer fit in between
        if r - l > 1 and any(S[i][0] - S[i-1][1] < least(dur[i]) for i in range(l+1, r+1)):
            a, b = S[l][1] - B[l][2], S[r][0] - B[r][1]; t0, t1 = B[l][2], B[r][1]
            for i in range(l+1, r): d = lambda t: t + round(a + (b - a) * (t - t0) / max(t1 - t0, 1)); S[i] = [d(B[i][1]), max(d(B[i][2]), d(B[i][1])), 3]
    for i in range(known[-1] + 1, n):  # stops after the last known one, when it is later now
        if S[i][0] - S[i-1][1] >= least(dur[i]): break
        stay = B[i][2] - B[i][1] if i < n-1 else 0; a = S[i-1][1] + least(dur[i]); S[i] = [a, max(a + min(stay, 2), S[i][1]) if i < n-1 else -1, 3]
    for i in range(known[0], 0, -1):  # and before the first, when it is earlier now
        if S[i][0] - S[i-1][1] >= least(dur[i]): break
        stay = B[i-1][2] - B[i-1][1] if i > 1 else 0; d = S[i][0] - least(dur[i]); S[i-1] = [min(d - min(stay, 2), S[i-1][0]) if i > 1 else -1, d, 3]
    quick = [i for i in range(1, n) if S[i][0] - S[i-1][1] < min(dur[i], max(1, far(B[i-1][0], B[i][0]) / (2.4 if S[i][2] and S[i-1][2] else 1.9))) or (i < n-1 and S[i][1] < S[i][0])]
    if quick or S[0][1] < 0: bad.append(no); print('  does not fit:', no, [(B[i-1][0], S[i-1], B[i][0], S[i], round(far(B[i-1][0], B[i][0]))) for i in quick][:4]); continue
    if all((s[0], s[1]) == (b[1], b[2]) for s, b in zip(S, B)): continue
    for s, b in zip(S, B): moved[(s[2], (s[0], s[1]) != (b[1], b[2]))] += 1
    out[no] = [''.join(str(s[2]) for s in S), [s[0] for s in S], [s[1] for s in S]]
NEW = {a: d for a, _, d in re.findall(r'\["(\d{5})", "(\d{5})", "(\d{4}-\d\d-\d\d)"', open(HERE/'src/trains/renum.ts').read())}
for no, hs in json.load(open(HERE/'raw/renum-times.json')).items():
    if no in out or no not in H: continue
    S = [[mins(a) if a else -1, mins(d) if d else -1] for a, d in hs]; out[no] = [''.join('4' if s != b[1:] else '0' for s, b in zip(S, H[no])), [s[0] for s in S], [s[1] for s in S], (date.fromisoformat(NEW[no]) - date(1970, 1, 1)).days]; print('  from the day of its new number:', no, NEW[no], out[no][0])
day = (date.fromisoformat(O['from_']) - date(1970, 1, 1)).days
text = json.dumps(dict(day=day, trains=out, faster={k: v for k, v in O['faster'] if k in H}, unread=[n for n in bad if n in H]), separators=(',', ':'))
(HERE/'public/d/rail/next.json.gz').write_bytes(gzip.compress(text.encode(), 9, mtime=0))
print(len(out), 'trains with new times;', 'stops:', {f"{['December','official','newspaper','estimated','new number'][k[0]]}{', changed' if k[1] else ', the same'}": v for k, v in sorted(moved.items())})
print('do not add up, December kept:', bad); print('rows left out:', len(left), left[:40])
ch = [abs(s - b[2]) for no, (k, _, D, *_x) in out.items() for c, s, b in zip(k, D, H[no]) if c == '1' and b[2] >= 0]; ch.sort(); early = [b[2] - s for no, (k, _, D, *_x) in out.items() for c, s, b in zip(k, D, H[no]) if c == '1' and b[2] >= 0]
print('how far official times move: middle', ch[len(ch)//2], 'min; 90% within', ch[int(len(ch)*.9)], '; 95%', ch[int(len(ch)*.95)], '; leaves more than 15 min earlier:', sum(e > 15 for e in early), 'of', len(early), '; more than 5:', sum(e > 5 for e in early))
if '--why' in __import__('sys').argv:
    f = lambda m: '--' if m < 0 else f'{m//60%24:02d}:{m%60:02d}'
    for no in bad:
        B = H[no]; new = want[no]; print(no, ' '.join(f"{b[0]} {f(b[1])}/{f(b[2])}" + (f" > {f(new[i][0])}/{f(new[i][1])}" if i in new else '') + ' |' for i, b in enumerate(B) if any(j in new for j in (i-1, i, i+1))))
    st = {r['code']: r for r in csv.DictReader(open(HERE/'db/stations.csv'))}
    for no, (k, A, D, *_x) in out.items():
        for c, a, d, b in zip(k, A, D, H[no]):
            if c == '3' and st[b[0]]['state'] in ('Kerala', 'Tamil Nadu'): print('est', no, b[0], f(b[1]), f(b[2]), '>', f(a), f(d))
