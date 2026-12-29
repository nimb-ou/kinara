"""Which trains can be boarded with an unreserved ticket, where the timetable's own name does not tell.
RESERVED and OPEN: from the kind and name in the index of December 2026, also under a train's other number.
HAS and NOT: from content/coaches.json, pages that describe the coaches of that very train. Writes src/trains/coaches.ts."""
import csv, gzip, json, os, re
T = {t['train_number']: t for t in json.load(gzip.open('raw/railgrid/trains.json.gz'))}; app = {r['number']: r for r in csv.DictReader(open('db/trains.csv'))}
pairs = re.findall(r'\["(\d{5})", "(\d{5})"', open('src/trains/renum.ts').read()); other = {**{a: b for a, b in pairs}, **{b: a for a, b in pairs}}
RES = re.compile(r'garib|humsafar|shatabdi|rajdhani|duronto|vande ?bharat|tejas|\bA\.?C\b|double ?deck|\buday\b|\byuva\b|suvidha|gatimaan', re.I); OPEN = re.compile(r'antyodaya|antodaya|jan ?sadharan|deen dayalu', re.I)
res, opn = [], []
for no in app:
    say = ' | '.join(str(x) for n in (no, other.get(no)) if n for x in (T.get(n, {}).get('source_classification'), T.get(n, {}).get('train_name'), app.get(n, {}).get('name')) if x).replace('GARIB NAWAJ', '').replace('Garib Nawaj', '').replace('Garib Nawaz', '')
    if app[no].get('type') in ('MEMU', 'DEMU', 'Pass', 'EMU', 'Sub') or re.search(r'EMU|DMU|Urban|MMTS|Pass', str(T.get(no, {}).get('source_classification'))): continue  # local trains, also air-conditioned ones
    if RES.search(say): res.append(no)
    elif OPEN.search(say): opn.append(no)
C = json.load(open('content/coaches.json')) if os.path.exists('content/coaches.json') else {}
fresh = lambda v: v['as_of'] == 'undated' or v['as_of'] >= '2025'  # an older page proves nothing about today
MON = 'January February March April May June July August September October November December'.split(); say = lambda d: '' if d == 'undated' else f"{MON[int(d[5:7])-1]} {d[:4]}"
has = {n: [v['count'] or 0, say(v['as_of'])] for k, v in C.items() if v['general'] == 'yes' and fresh(v) for n in k.split('/')}; no_ = sorted(n for k, v in C.items() if v['general'] == 'no' for n in k.split('/'))
for a, b in pairs:  # what is known under one number holds for the other
    if a in has: has.setdefault(b, has[a])
    if a in no_ and b not in no_: no_.append(b)
clash = [n for n in has if n in res]
q = lambda l: json.dumps(' '.join(sorted(l)))
open('src/trains/coaches.ts', 'w').write(f'''// Made by pipeline/coaches.py: what the timetable's names do not say about a train's coaches.
const set = (s: string) => new Set(s.split(" "));
/** Garib Rath, Humsafar, Shatabdi, Duronto and others that need a reservation. */
export const RESERVED = set({q(set(res) | set(no_))});
/** Antyodaya and Jan Sadharan: every coach is unreserved. */
export const OPEN = set({q(opn)});
/** General coaches read on a page about this very train: how many (0 = it does not say) and the month of that page. */
export const HAS: Record<string, [number, string]> = {json.dumps(dict(sorted(has.items())))};
''')
print(len(res), 'reserved by kind,', len(opn), 'all unreserved,', len(has), 'with confirmed general coaches,', len(no_), 'confirmed without; contradictions:', clash)
