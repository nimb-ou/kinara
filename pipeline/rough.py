"""Mark listings whose position is only a default (the middle of a town), as a list of row numbers in places.json.gz.
A row counts when 4 or more places share its exact point, when it lies within 15 m of a point shared by 5 or more,
or when it is a stay with 5 or more stays within 15 m. Run after places.py: .venv/bin/python pipeline/rough.py"""
import collections, gzip, json
F = 'public/d/places.json.gz'
d = json.load(gzip.open(F)); R = d['rows']; STAY = {d['cats'].index(c) for c in ('homestay', 'hotel', 'resort', 'hostel', 'houseboat', 'camp')}
def index(rows):
    n = collections.Counter((r[2], r[3]) for r in rows); g = collections.defaultdict(list)
    for p, k in n.items(): g[(p[0] // 15, p[1] // 15)].append((p, k))
    return n, g
def around(g, r): return [k for i in (-1, 0, 1) for j in (-1, 0, 1) for p, k in g.get((r[2] // 15 + i, r[3] // 15 + j), ()) if (p[0] - r[2]) ** 2 + (p[1] - r[3]) ** 2 <= 196]
every, ge = index(R); _, gs = index([r for r in R if r[1] in STAY])
d['rough'] = [i for i, r in enumerate(R) if every[(r[2], r[3])] >= 4 or max(around(ge, r)) >= 5 or (r[1] in STAY and sum(around(gs, r)) >= 5)]
gzip.GzipFile(F, 'wb', 9, mtime=0).write(json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode())
print(len(d['rough']), 'of', len(R), 'listings have only a default position')
