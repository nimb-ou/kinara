"""The shore as one line from Gokarna to Kanyakumari, for "follow the coast": public/d/shore.json, [lat, lon, lat, lon, ...] * 1e4, as differences.
From OpenStreetMap's coastline (raw/osm/coast.osm.pbf). Run: .venv/bin/python pipeline/shore.py"""
import json, math, collections
import osmium
ways = []
for o in osmium.FileProcessor('raw/osm/coast.osm.pbf').with_locations():
    if o.is_way() and o.tags.get('natural') == 'coastline': ways.append([(n.ref, n.location.lat, n.location.lon) for n in o.nodes if n.location.valid()])
start = {w[0][0]: w for w in ways if w}; ends = {w[-1][0] for w in ways if w}; chains = []
for w in [w for w in ways if w and w[0][0] not in ends] or ways[:1]:
    line = list(w); seen = {w[0][0]}
    while line[-1][0] in start and line[-1][0] not in seen: seen.add(line[-1][0]); line += start[line[-1][0]][1:]
    chains.append(line)
d = lambda a, b: 111.2 * math.hypot(a[0] - b[0], (a[1] - b[1]) * math.cos(math.radians(a[0])))
chains = [[(a, b) for _, a, b in c] for c in chains]; chains.sort(key=lambda c: -sum(d(x, y) for x, y in zip(c, c[1:])))
print(len(ways), 'ways', len(chains), 'chains; longest:', [(round(sum(d(x, y) for x, y in zip(c, c[1:]))), c[0], c[-1]) for c in chains[:4]])
def simple(p, tol):
    keep = {0, len(p) - 1}; todo = [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop(); (x, y), (u, v) = p[a], p[b]; c = math.cos(math.radians(x)); w, k = tol, None; dx, dy = (v - y) * c, u - x; L = dx * dx + dy * dy
        for i in range(a + 1, b):
            px, py = (p[i][1] - y) * c, p[i][0] - x; t = max(0, min(1, (px * dx + py * dy) / L)) if L else 0; e = math.hypot(px - t * dx, py - t * dy) * 111.2
            if e > w: w, k = e, i
        if k: keep.add(k); todo += [(a, k), (k, b)]
    return [p[i] for i in sorted(keep)]
c = next(c for c in chains if any(d(p, (9.4, 76.33)) < 5 for p in c[::20]))  # the west side; the longest piece is the east coast
if c[0][0] < c[-1][0]: c = c[::-1]
first = min(range(len(c)), key=lambda i: d(c[i], (14.60, 74.30))); last = min(range(len(c)), key=lambda i: d(c[i], (8.0783, 77.5530)))  # Gokarna .. Kanyakumari
c = c[min(first, last):max(first, last) + 1]
# a river mouth or harbour that goes in and comes back is stepped over: the walk along the shore is what counts
out = [c[0]]; i = 0
while i < len(c) - 1:
    j = i + 1; run = 0; jump = None
    for k in range(i + 1, min(len(c), i + 1500)):
        run += d(c[k - 1], c[k])
        if run > 30: break
        if run > 2.2 * d(c[i], c[k]) + 1.5 and d(c[i], c[k]) < 3: jump = k
    j = jump or j; out.append(c[j]); i = j
s = simple(out, .12); L = sum(d(a, b) for a, b in zip(s, s[1:])); q = [round(x * 1e4) for p in s for x in p]; r = q[:2] + [q[i] - q[i - 2] for i in range(2, len(q))]
json.dump(r, open('public/d/shore.json', 'w'), separators=(',', ':')); print(len(c), 'points ->', len(s), 'points,', round(L), 'km, from', s[0], 'to', s[-1], len(json.dumps(r)) // 1000, 'KB')
