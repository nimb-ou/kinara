"""The area Kinara covers in full detail: the coast from Karwar to Kanyakumari, all of Kerala's lowland,
and a strip along the railway lines that lead there from Bangalore. Writes raw/region.geojson."""
import csv, json, sys
from shapely.geometry import LineString, Polygon, box, mapping
from shapely.ops import unary_union
RG = sys.argv[1]  # the railgaddi folder, whose stations and stops we reuse
st = {r['code']: (float(r['lon']), float(r['lat'])) for r in csv.DictReader(open(f'{RG}/db/stations.csv')) if r['lat']}
halts, via = {}, {}
for r in csv.DictReader(open(f'{RG}/db/halts.csv')): halts.setdefault(r['number'], []).append((int(r['seq']), r['station']))
for r in csv.DictReader(open(f'{RG}/db/paths.csv')): via[(r['number'], int(r['after']))] = r['via'].split()
def line(n):
    pts = []
    for s, c in sorted(halts[n]):
        for x in [c, *via.get((n, s), [])]:
            if x in st: pts.append(st[x])
    return LineString(pts)
coast = Polygon([(74.05,14.95),(74.55,14.95),(74.75,14.0),(75.05,13.2),(75.45,12.75),(76.05,12.1),(76.55,11.75),(76.95,11.35),(77.1,10.85),(77.35,10.2),(77.45,9.3),(77.65,8.45),(77.65,8.02),(77.2,8.02),(76.55,8.65),(76.1,9.6),(75.6,10.9),(75.05,11.9),(74.6,12.9),(74.35,13.8),(74.05,14.55)])
parts = [coast]
for n in sys.argv[2:]:
    if n in halts: parts.append(line(n).buffer(0.045))
    else: print('no such train', n)
parts += [box(77.48,12.88,77.78,13.08)]  # Bangalore's stations
g = unary_union(parts).simplify(0.004)
json.dump({'type':'FeatureCollection','features':[{'type':'Feature','properties':{},'geometry':mapping(g)}]}, open('raw/region.geojson','w'))
print(g.geom_type, [round(x,2) for x in g.bounds], 'sq deg', round(g.area,2))
