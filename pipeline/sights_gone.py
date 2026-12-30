"""Sights that are closed or gone, from Wikidata: dates of closing and demolition, state of the building.
Run after sights_find.py: .venv/bin/python pipeline/sights_gone.py   -> raw/sights/gone.json, read by sights.py"""
import collections, gzip, json, sys
sys.path.insert(0, 'pipeline')
from sights_kind import sights
src = open('pipeline/sights_find.py').read().split('\nW = {}\n')[0]; ns = {}; exec(compile(src, 'sights_find.py', 'exec'), ns); get = ns['get']
ids = sorted(sights()); out = collections.defaultdict(list)
for i in range(0, len(ids), 350):
    q = 'SELECT ?item ?p ?v ?vl WHERE { VALUES ?item { ' + ' '.join('wd:' + x for x in ids[i:i + 350]) + ' } VALUES ?p { wdt:P576 wdt:P3999 wdt:P582 wdt:P5816 wdt:P5817 wdt:P7228 } ?item ?p ?v . OPTIONAL { ?v rdfs:label ?vl FILTER(lang(?vl) = "en") } }'
    r = get('https://query.wikidata.org/sparql', {'query': q, 'format': 'json'}, post=True)
    if not r: sys.exit(f'no answer for part {i}')
    for b in r['results']['bindings']: out[b['item']['value'].rsplit('/', 1)[1]].append([b['p']['value'].rsplit('/', 1)[1], b.get('vl', b['v'])['value']])
json.dump(out, open('raw/sights/gone.json', 'w'), ensure_ascii=False, indent=0)
c = collections.Counter((p, v if p.startswith('P5') and p != 'P576' and p != 'P582' or p == 'P7228' else 'a date') for l in out.values() for p, v in l); print(len(ids), 'asked,', len(out), 'with something:', c.most_common(30))
