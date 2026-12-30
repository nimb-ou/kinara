"""Where OpenStreetMap puts the same things: it names the Wikidata number on many of them. raw/sights/osm.json {Q: [lat, lon, name, type]}.
Run: .venv/bin/python pipeline/sights_osm.py   (about two minutes)"""
import json, sys
import osmium
sys.path.insert(0, 'pipeline')
from sights_kind import sights
want = set(sights()); at = {}; ways = {}; rels = {}; F = 'raw/osm/south.osm.pbf'
for o in osmium.FileProcessor(F).with_filter(osmium.filter.KeyFilter('wikidata')):
    q = o.tags.get('wikidata')
    if q not in want: continue
    n = o.tags.get('name:en') or o.tags.get('name') or ''
    if o.is_node(): at[q] = [o.location.lat, o.location.lon, n, 'n']
    elif o.is_way(): ways[q] = ([x.ref for x in o.nodes], n)
    elif o.is_relation(): rels[q] = ([(m.type, m.ref) for m in o.members], n)
print(len(at), 'points', len(ways), 'outlines', len(rels), 'relations', flush=True)
need = {r for v, _ in ways.values() for r in v}; wneed = {r for v, _ in rels.values() for t, r in v if t == 'w'}; way2 = {}
if wneed:
    for o in osmium.FileProcessor(F, osmium.osm.WAY).with_filter(osmium.filter.IdFilter(wneed)): way2[o.id] = [x.ref for x in o.nodes]; need.update(way2[o.id])
loc = {}
for o in osmium.FileProcessor(F, osmium.osm.NODE).with_filter(osmium.filter.IdFilter(need)): loc[o.id] = (o.location.lat, o.location.lon)
def mid(refs):
    p = [loc[r] for r in refs if r in loc]
    return ((max(a for a, _ in p) + min(a for a, _ in p)) / 2, (max(b for _, b in p) + min(b for _, b in p)) / 2) if p else None
for q, (r, n) in ways.items():
    if q not in at and (m := mid(r)): at[q] = [*m, n, 'w']
for q, (r, n) in rels.items():
    if q not in at and (m := mid([x for t, w in r if t == 'w' for x in way2.get(w, [])])): at[q] = [*m, n, 'r']
json.dump({q: [round(a, 5), round(b, 5), n, t] for q, (a, b, n, t) in at.items()}, open('raw/sights/osm.json', 'w'), ensure_ascii=False); print('DONE', len(at), 'of', len(want), flush=True)
