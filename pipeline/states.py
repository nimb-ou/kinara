"""The borders of the states along the coast, for rules that end at a border (dry days, age, what you may carry): src/core/states.json.
From OpenStreetMap, thinned to about 200 m, around Mahe to 15 m, elsewhere to 600 m. Run: .venv/bin/python pipeline/states.py"""
import json, os
import osmium, shapely
PBF, CUT, OUT = 'raw/osm/south.osm.pbf', 'raw/osm/states.osm.pbf', 'src/core/states.json'
if not os.path.exists(CUT): os.system(f'osmium tags-filter -O {PBF} r/admin_level=4 -o {CUT} >/dev/null 2>&1')
WANT = {'Kerala': .002, 'Karnataka': .006, 'Tamil Nadu': .006, 'Puducherry': .002}
fab, got = osmium.geom.WKBFactory(), {}
class H(osmium.SimpleHandler):
    def area(self, a):
        n = a.tags.get('name:en') or a.tags.get('name')
        if a.tags.get('admin_level') == '4' and a.tags.get('boundary') == 'administrative' and not a.from_way() and n in WANT: got[n] = shapely.from_wkb(fab.create_multipolygon(a))
H().apply_file(CUT, locations=True)
assert set(got) == set(WANT), got.keys()
out = {}
def put(name, g, tol):
    rings = []
    for p in getattr(g, 'geoms', [g]):
        if p.area < (2e-6 if name == 'Mahe' else 1e-4): continue  # rocks and islets
        xy = list(p.simplify(tol).exterior.coords)[:-1]; ring, a, b = [], 0, 0
        for lon, lat in xy: x, y = round(lat * 1e4), round(lon * 1e4); ring += [x - a, y - b]; a, b = x, y  # steps, as the shore is kept
        rings.append(ring)
    out[name] = rings
mahe = [p for p in got['Puducherry'].geoms if 75.4 < p.centroid.x < 75.7 and 11.6 < p.centroid.y < 11.85]; assert mahe
put('Mahe', shapely.MultiPolygon(mahe), .00015); put('Puducherry', shapely.MultiPolygon([p for p in got['Puducherry'].geoms if p not in mahe]), WANT['Puducherry'])
for n in ('Kerala', 'Karnataka', 'Tamil Nadu'): put(n, got[n], WANT[n])  # Mahe and Puducherry come first: they lie inside the others' outlines
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print({n: (len(r), sum(len(x) // 2 for x in r)) for n, r in out.items()}, os.path.getsize(OUT), 'bytes')
