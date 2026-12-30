"""Things to do, bikes to hire and festivals, as the app reads them.
content/act.json and content/rent.json were collected from the providers' own pages and official sites (each row names them) and checked a second time.
Run: .venv/bin/python pipeline/things.py        content/{act,rent}.json -> public/d/things.json.gz"""
import gzip, json, re, sys
KIND = {'kayak': 'kayak', 'canoe': 'kayak', 'surf': 'surf', 'dive': 'dive', 'sail': 'boat', 'boat': 'boat', 'swim': 'swim', 'cycle': 'cycle', 'walk': 'walk', 'village': 'village', 'cook': 'cook', 'show': 'show', 'wellness': 'yoga', 'yoga': 'yoga', 'nature': 'nature', 'fun': 'fun'}
BOOK = {'call': 'call', 'online': 'online', 'walk in': 'go', 'walkin': 'go', 'go': 'go', 'ticket': 'go', '': ''}
rupee = lambda s: re.sub(r'\b(?:Rs\.?|INR)\s?(?=\d)', '₹', (s or '').strip()).replace(' - ', ' to ')
def phones(p): return [re.sub(r'[^\d+]', '', x) for x in (p if isinstance(p, list) else [p]) if x]
def base(r):
    o = {'name': r['name'].strip(), 'town': r['town'], 'lat': round(r['lat'], 5), 'lon': round(r['lon'], 5), 'text': rupee(r.get('text')), 'phone': phones(r.get('phone')), 'web': r.get('web') or '', 'price': rupee(r.get('price')), 'priced': r.get('priceDate') or '', 'src': r['src'], 'date': r['date'], 'rough': r['posKind'] == 'locality'}
    return {k: v for k, v in o.items() if v not in ('', [], False, None)}
towns = {t['id'] for t in json.load(open('public/d/guide.json'))}
act, rent = json.load(open('content/act.json')), json.load(open('content/rent.json')); bad = []
do = []
for r in act['rows']:
    if r.get('lat') is None: bad.append(('no position', r['name'])); continue
    o = base(r); o['cat'] = KIND[r['kind']]
    for k, v in (('book', BOOK.get(r.get('book') or '', 'call')), ('length', r.get('length')), ('best', r.get('best')), ('months', r.get('months'))):
        if v and not (k == 'months' and len(v) == 12): o[k] = v
    do.append(o)
hire = []
for r in rent['rows']:
    if r.get('lat') is None: bad.append(('no position', r['name'])); continue
    if not r['rents']: do.append({**base(r), 'cat': 'cycle', 'book': 'call', **({'address': r['address']} if r.get('address') else {})}); continue  # guided tours on cycles
    o = base(r); o['rents'] = r['rents']; o['cat'] = 'cycle' if set(r['rents']) <= {'bicycle', 'ebike'} else 'scooter'
    for k in ('address', 'hours', 'papers', 'station'):
        if r.get(k): o[k] = rupee(r[k]) if k == 'papers' else r[k]
    hire.append(o)
# the same days every year, by their own rule: month-day to month-day
EVERY = {'Sivagiri pilgrimage': ('12-30', '01-01'), 'Cochin Carnival': ('12-31', '01-01')}
ONCE = {'Sivagiri pilgrimage, 2026-27': 'Sivagiri pilgrimage'}  # two editions listed one by one: one yearly entry
act['events'] = [{**e, 'name': ONCE.get(e['name'], e['name'])} for e in act['events'] if e['name'] != 'Sivagiri pilgrimage, 2027-28']
ev = [{**{k: e[k] for k in ('name', 'town', 'from', 'to', 'src', 'date') if e.get(k)}, 'text': rupee(e.get('text')), 'rule': (e.get('rule') or '').strip()} for e in act['events']]
for e in ev:
    t = e.get('town', ''); e['id'] = t if t in towns else ''; e['town'] = t or 'all along the coast'
    if e['name'] == 'Beemapally Uroos': e['to'] = '2027-11-10'  # "ten days from 1 November"
    if e.get('from') and not e.get('to'): e['open'] = True  # its last day is not announced
    if e['name'] in EVERY: e['every'] = EVERY[e['name']]; e.pop('from', None); e.pop('to', None)
assert set(EVERY) <= {e['name'] for e in ev}, 'a yearly festival has another name now'
ev.sort(key=lambda e: (e.get('from', '9'), e['name']))
rules = [{'t': r['topic'], 'text': rupee(r['text']), 'src': r['src'] if isinstance(r['src'], list) else [r['src']], 'date': r.get('date', '')} for r in rent['rules']]
json.dump({'seen': max(act['seen'], rent['seen']), 'do': do, 'hire': hire, 'events': ev, 'rules': rules}, gzip.open('public/d/things.json.gz', 'wt', compresslevel=9), ensure_ascii=False, separators=(',', ':'))
stray = sorted({r['town'] for r in do + hire if r['town'] not in towns})
print(len(do), 'things to do,', len(hire), 'places that hire out bikes,', len(ev), 'festivals,', len(rules), 'rules; towns without a guide:', stray, '; left out:', bad)
