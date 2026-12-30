"""Checks content/guide/*.json and builds public/d/guide.json. Run with town ids to check only those."""
import json, re, sys, glob, os, gzip
T = {t[0]: t for t in json.load(open('content/towns.json'))}; ids = sys.argv[1:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob('content/guide/*.json'))]
APPROVED = {p for x in json.load(open('content/approved.json'))['list'] for p in x['p']}
load = lambda f: json.load(open(f)) if os.path.exists(f) else {}
CHECK = load('content/checks.json').get('items', {}); FIX = load('content/fixes.json')  # what check_guide.py found, and corrections with their reason
bad = 0; out = []; stats = dict(stay=0, phone=0, known=0)
HYPE = re.compile(r'hidden gem|nestled|vibrant|bustling|breathtaking|must-visit|oasis|serene escape|unforgettable|picturesque|tapestry', re.I)
def say(i, m):
    global bad; bad += 1; print(f'{i}: {m}')
for i in ids:
    f = f'content/guide/{i}.json'
    if not os.path.exists(f): say(i, 'missing'); continue
    try: g = json.load(open(f))
    except Exception as e: say(i, f'not valid JSON: {e}'); continue
    if g.get('id') != i or i not in T: say(i, 'wrong id')
    for k in ('tagline','about','known_for','arrive','around','do','eat','stay','tips','src'):
        if not g.get(k): say(i, f'empty {k}')
    if len((g.get('tagline') or '').split()) > 9: say(i, 'tagline too long')
    if m := HYPE.search(json.dumps(g)): say(i, f'marketing word "{m.group()}"')
    if re.search(r'\b20(2[4-9]|3\d)\b', ' '.join(g.get('tips', []) + g.get('around', []))): say(i, 'a year in tips or around')
    c = json.load(open(f'raw/cand/{i}.json')) if os.path.exists(f'raw/cand/{i}.json') else {}
    listed = {x['phone'] for k in ('stay','drink','eat','do') for x in c.get(k, []) if x['phone']}
    for k in ('do','eat','drink','stay','beaches'):
        for x in g.get(k) or []: x.update({a: b for a, b in FIX.get(f"{i}|{k}|{x.get('name')}", {}).items() if a in ('phone','web','text','src','kind','lat','lon')})
        gone = [x['name'] for x in g.get(k) or [] if FIX.get(f"{i}|{k}|{x.get('name')}", {}).get('drop')]; stats['gone'] = stats.get('gone', 0) + len(gone); g[k] = [x for x in g.get(k) or [] if x.get('name') not in gone]
    for k in ('do','eat','drink','stay','beaches'):
        for x in g.get(k) or []:
            if not x.get('name'): say(i, f'{k} without a name'); continue
            p = re.sub(r'\D', '', x.get('phone') or ''); p = p[-10:] if len(p) > 10 else p
            if x.get('phone') and len(p) != 10: say(i, f'{k} {x["name"]}: phone {x["phone"]}')
            x['phone'] = p
            if p in listed: x['ok'] = 1
            if p in APPROVED or FIX.get(f"{i}|{k}|{x['name']}", {}).get('appr'): x['appr'] = 1; stats['appr'] = stats.get('appr', 0) + 1
            seen = CHECK.get(f"{i}|{k}|{x['name']}", {}); fixed = FIX.get(f"{i}|{k}|{x['name']}", {})
            if CHECK and x.get('web') and seen.get('web') != 'own' and not fixed.get('web'): x.pop('web'); stats['weboff'] = stats.get('weboff', 0) + 1
            if p and (seen.get('phone') == 'own' and not fixed.get('phone') or fixed.get('own')): x['own'] = 1; stats['own'] = stats.get('own', 0) + 1
            if fixed.get('doubt'): x['doubt'] = 1  # nobody could confirm that it runs: the app says so
            if p and not x.get('own') and fixed.get('two'): x['two'] = 1  # the same number on a second, separate page
            if p and fixed.get('differ') and fixed['differ'] != p and not x.get('own'): x['alt'] = fixed['differ']; x.pop('two', None)  # another page gives this one
            for z in ('lat','lon'):
                if not x.get(z): x.pop(z, None)
            if 'lat' in x and 'lon' in x and (abs(x['lat']-T[i][3]) > .45 or abs(x['lon']-T[i][4]) > .45): say(i, f'{k} {x["name"]}: position far from town')
            if k == 'stay':
                stats['stay'] += 1; stats['phone'] += bool(p); stats['known'] += p in listed
                if x.get('band') not in ('low','mid','high', None, ''): say(i, f'{x["name"]}: band')
                if not p and not x.get('web'): say(i, f'{x["name"]}: no phone and no website')
                if not x.get('text') or not x.get('src'): say(i, f'{x["name"]}: no text or source')
    for x in g.get('beaches') or []:
        if x.get('swim') not in ('ok','care','no', None): say(i, f'{x["name"]}: swim')
    out.append({**g, 'name': T[i][1], 'state': T[i][2], 'lat': T[i][3], 'lon': T[i][4], 'stations': T[i][5].split()})
print(f'{len(out)} towns, {bad} problems, stays {stats["stay"]}, with phone {stats["phone"]}, phone also in open listings {stats["known"]}, on the approved list {stats.get("appr", 0)}, on their own website {stats.get("own", 0)}; taken out: {stats.get("gone", 0)} places, {stats.get("weboff", 0)} website links')
if not sys.argv[1:]:
    out.sort(key=lambda g: -g['lat']); json.dump(out, open('public/d/guide.json','w'), ensure_ascii=False, separators=(',',':')); print('guide.json', round(os.path.getsize('public/d/guide.json')/1e3), 'kB')
sys.exit(bool(bad and sys.argv[1:]))
