"""Sights of the coast from Wikidata: everything with a position and a picture between Gokarna and Kanyakumari, with its type, its name in the
local script, its Wikipedia article and how many languages write about it. Wikimedia serves clients without a contact address 10 requests a minute.
Run: .venv/bin/python pipeline/sights_find.py     -> raw/sights/wd.json, raw/sights/text.json (first sentences of the articles)"""
import gzip, hashlib, json, os, re, sys, time, urllib.parse
import requests
RAW = 'raw/sights'; os.makedirs(f'{RAW}/api', exist_ok=True); PACE = 6.2; last = [0.0]
ses = requests.Session(); ses.headers['User-Agent'] = 'offline-map-photo-credits/1.0 (non-commercial; python-requests)'
def get(url, params, post=False):
    f = f"{RAW}/api/{hashlib.md5((url + json.dumps(params, sort_keys=True)).encode()).hexdigest()}.json.gz"
    if os.path.exists(f): return json.load(gzip.open(f))
    for i in range(8):
        time.sleep(max(0, last[0] + PACE - time.time())); last[0] = time.time()
        try: r = ses.post(url, data=params, timeout=100) if post else ses.get(url, params=params, timeout=60)
        except requests.RequestException as e: print('again:', type(e).__name__, flush=True); time.sleep(8); continue
        if r.status_code == 200:
            try: d = r.json()
            except ValueError: d = {}
            if d and 'error' not in d: json.dump(d, gzip.open(f, 'wt')); return d
        w = min(90, float(r.headers.get('retry-after') or 0) or 8 * 1.6 ** i); print('wait', round(w), r.status_code, r.text[:70].replace('\n', ' '), flush=True); time.sleep(w)
    print('gave up', str(params)[:90], flush=True); return {}
W = {}
bands = [(7.9, 8.4), (8.4, 8.7), (8.7, 9.1), (9.1, 9.5), (9.5, 9.8), (9.8, 10.1), (10.1, 10.6), (10.6, 11.1), (11.1, 11.6), (11.6, 12.1), (12.1, 12.7), (12.7, 13.2), (13.2, 14.0), (14.0, 15.1)]
for a, b in bands:
    q = f'''SELECT ?item ?coord ?image ?cat ?links ?en ?de ?ml ?kn ?ta ?art (GROUP_CONCAT(DISTINCT ?t; separator="|") AS ?types) WHERE {{
      SERVICE wikibase:box {{ ?item wdt:P625 ?coord . bd:serviceParam wikibase:cornerSouthWest "Point(73.9 {a})"^^geo:wktLiteral ; wikibase:cornerNorthEast "Point(77.75 {b})"^^geo:wktLiteral . }}
      ?item wikibase:sitelinks ?links ; wdt:P31 ?type . ?type rdfs:label ?t FILTER(lang(?t) = "en")
      ?item wdt:P18 ?image . OPTIONAL {{ ?item wdt:P373 ?cat }}
      OPTIONAL {{ ?item rdfs:label ?en FILTER(lang(?en) = "en") }} OPTIONAL {{ ?item schema:description ?de FILTER(lang(?de) = "en") }}
      OPTIONAL {{ ?item rdfs:label ?ml FILTER(lang(?ml) = "ml") }} OPTIONAL {{ ?item rdfs:label ?kn FILTER(lang(?kn) = "kn") }} OPTIONAL {{ ?item rdfs:label ?ta FILTER(lang(?ta) = "ta") }}
      OPTIONAL {{ ?art schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }} }} GROUP BY ?item ?coord ?image ?cat ?links ?en ?de ?ml ?kn ?ta ?art'''
    rows = (get('https://query.wikidata.org/sparql', {'query': q, 'format': 'json'}, True).get('results') or {}).get('bindings', []); n = 0
    for r in rows:
        v = {k: x['value'] for k, x in r.items()}; m = re.search(r'Point\(([-\d.]+) ([-\d.]+)\)', v['coord']); k = v['item'].rsplit('/', 1)[1]
        if not m or not v.get('en'): continue
        img = urllib.parse.unquote(v['image'].rsplit('/', 1)[1]).replace('_', ' ')
        if k in W: img in W[k]['img'] or W[k]['img'].append(img); continue
        W[k] = {'q': k, 'n': v['en'], 'd': v.get('de', ''), 'lat': round(float(m[2]), 5), 'lon': round(float(m[1]), 5), 'img': [img], 'cat': v.get('cat', ''), 'l': int(v['links']), 't': v['types'].split('|'), 'ml': v.get('ml', ''), 'kn': v.get('kn', ''), 'ta': v.get('ta', ''),
                'w': urllib.parse.unquote(v['art'].rsplit('/', 1)[1]).replace('_', ' ') if v.get('art') else ''}; n += 1
    print(a, b, len(rows), 'rows', n, 'things', flush=True)
json.dump(W, open(f'{RAW}/wd.json', 'w'), ensure_ascii=False)
print(len(W), 'things with a picture', flush=True)
# ---- the first sentences of the article about each sight (Wikipedia, CC BY-SA 4.0: named and linked in the app)
sys.path.insert(0, 'pipeline')
from sights_kind import sights
S = sights(); names = sorted({w['w'] for w in S.values() if w['w']}); T = {}; print(len(S), 'sights', len(names), 'articles', flush=True)
for i in range(0, len(names), 20):
    r = get('https://en.wikipedia.org/w/api.php', {'action': 'query', 'format': 'json', 'formatversion': 2, 'prop': 'extracts|revisions', 'rvprop': 'timestamp', 'exintro': 1, 'explaintext': 1, 'exsentences': 4, 'exlimit': 20, 'redirects': 1, 'titles': '|'.join(names[i:i + 20])}).get('query', {})
    back = {}; [back.setdefault(x['to'], []).append(x['from']) for x in r.get('redirects', []) + r.get('normalized', [])]
    for p in r.get('pages', []):
        if p.get('extract'):
            for n in [p['title'], *back.get(p['title'], [])]: T[n] = {'x': p['extract'].strip(), 'd': (p.get('revisions') or [{}])[0].get('timestamp', '')[:10], 't': p['title']}
    if i % 200 == 0: print(i, len(T), flush=True)
json.dump(T, open(f'{RAW}/text.json', 'w'), ensure_ascii=False); print('DONE', len(T), 'texts', flush=True)
