"""Turns OpenStreetMap roads and paths into a small graph the phone can route on without a network.
Writes public/d/roads.bin (see src/route.ts for the reader).

Layout, little endian: 'KRG2', nNodes, nEdges, nShape, nNames(bytes) as uint32, then
 nodes  lat,lon   int32 pairs, 1e-6 degrees, sorted by a coarse grid so neighbours sit together
 first  uint32    nNodes+1, index of each node's first edge
 to     uint32    nEdges
 len    uint16    nEdges, metres (long edges are split)
 kind   uint8     nEdges, road class in the low 4 bits, 16 no walking, 32 no cycling, 64 no motor
 rev    uint8     nEdges, 1 when the shape runs the other way
 name   uint32    nEdges, offset into names, 0 = none
 shape  uint32    nEdges+0, offset into the shape bytes, 0 = straight
 shapes           per edge: count, then signed varint deltas in 1e-5 degrees
 names            zero separated utf8"""
import math, struct, sys, time, os
import numpy as np, osmium
SRC, OUT = sys.argv[1], sys.argv[2]
T = time.time()
KIND = {'motorway':0,'motorway_link':0,'trunk':1,'trunk_link':1,'primary':2,'primary_link':2,'secondary':3,'secondary_link':3,'tertiary':4,'tertiary_link':4,
 'unclassified':5,'road':5,'residential':6,'living_street':6,'service':7,'track':8,'path':9,'footway':10,'pedestrian':10,'bridleway':9,'cycleway':11,'steps':12,'corridor':10,'ferry':13}
NO = {'no','private'}
ways = []; use = {}; coord = {}
class W(osmium.SimpleHandler):
    def way(self, w):
        t = w.tags; h = t.get('highway')
        if t.get('route') == 'ferry' and t.get('foot') != 'no': h = 'ferry'
        if h not in KIND or t.get('area') == 'yes': return
        k = KIND[h]; acc = t.get('access'); foot = t.get('foot'); bike = t.get('bicycle'); mv = t.get('motor_vehicle') or t.get('motorcar')
        if acc in NO and foot not in ('yes','designated','permissive') : return
        f = 0
        if foot in NO or k == 0: f |= 16
        if bike in NO or k in (0, 12): f |= 32
        if mv in NO or k in (9, 10, 11, 12) or (k == 13 and mv != 'yes'): f |= 64
        one = t.get('oneway') in ('yes','1','true') or t.get('junction') == 'roundabout'
        name = t.get('name:en') or t.get('name') or t.get('ref') or ''
        if not name.isascii(): name = t.get('ref') or ''
        ns = []
        for n in w.nodes:
            if not n.location.valid(): continue
            ns.append(n.ref); coord[n.ref] = (n.location.lat, n.location.lon)
        if len(ns) < 2: return
        for i, n in enumerate(ns): use[n] = use.get(n, 0) + (2 if i in (0, len(ns)-1) else 1)
        ways.append((ns, k, f, one, name[:60]))
W().apply_file(SRC, locations=True)
print('ways', len(ways), 'points', len(coord), round(time.time()-T), 's', flush=True)
def dist(a, b):
    la, lo = math.radians((a[0]+b[0])/2), math.radians(b[1]-a[1])
    return 6371008.8*math.hypot(math.radians(b[0]-a[0]), lo*math.cos(la))
edges = []  # a, b, metres, kind, oneway, name, points between
for ns, k, f, one, name in ways:
    a = 0; d = 0.0
    for i in range(1, len(ns)):
        d += dist(coord[ns[i-1]], coord[ns[i]])
        if use[ns[i]] > 1 or i == len(ns)-1 or d > 60000 or i-a > 250:
            if ns[a] != ns[i] or i-a > 1: edges.append((ns[a], ns[i], d, k | f, one, name, ns[a+1:i]))
            a = i; d = 0.0
# drop islands of road nothing else connects to (under 60 junctions)
par = {}
def find(x):
    while par.setdefault(x, x) != x: par[x] = par[par[x]]; x = par[x]
    return x
for e in edges: par[find(e[0])] = find(e[1])
size = {}
for e in edges:
    for n in e[:2]: r = find(n); size[r] = size.get(r, 0)+1
edges = [e for e in edges if size[find(e[0])] > 120]
nodes = sorted({n for e in edges for n in e[:2]}, key=lambda n: (int(coord[n][0]*50), int(coord[n][1]*50), coord[n][0]))
idx = {n: i for i, n in enumerate(nodes)}
names = bytearray(b'\0'); nameAt = {'': 0}; shapes = bytearray(b'\0')
def vi(o, v):
    v = (v << 1) ^ (v >> 63)
    while v > 127: o.append(v & 127 | 128); v >>= 7
    o.append(v)
half = []
for a, b, d, k, one, name, mid in edges:
    if name not in nameAt: nameAt[name] = len(names); names += name.encode() + b'\0'
    at = 0
    if mid:
        # thin out points that add nothing at 1:2000
        pts = [coord[a]] + [coord[m] for m in mid] + [coord[b]]; keep = [False]*len(pts); keep[0] = keep[-1] = True; stack = [(0, len(pts)-1)]
        while stack:
            s, e = stack.pop(); best = 0; bi = -1; cs = math.cos(math.radians(pts[s][0]))
            x1, y1 = pts[s][1]*cs, pts[s][0]; dx, dy = pts[e][1]*cs-x1, pts[e][0]-y1; L = math.hypot(dx, dy)
            for i in range(s+1, e):
                px, py = pts[i][1]*cs-x1, pts[i][0]-y1
                q = abs(dx*py-dy*px)/L if L > 1e-12 else math.hypot(px, py)
                if q > best: best, bi = q, i
            if best > 0.000022: keep[bi] = True; stack += [(s, bi), (bi, e)]
        pts2 = [p for p, z in zip(pts[1:-1], keep[1:-1]) if z]
        if pts2:
            at = len(shapes); c = len(pts2); vi(shapes, c); la, lo = round(coord[a][0]*1e5), round(coord[a][1]*1e5)
            for p in pts2:
                y, x = round(p[0]*1e5), round(p[1]*1e5); vi(shapes, y-la); vi(shapes, x-lo); la, lo = y, x
    m = min(65535, max(1, round(d)))
    half.append((idx[a], idx[b], m, k, 0, nameAt[name], at))
    # one-way streets still let people walk; the reader checks bit 2 of rev
    half.append((idx[b], idx[a], m, k, 1 | (2 if one else 0), nameAt[name], at))
half.sort(key=lambda h: h[0]); N, E = len(nodes), len(half)
A = np.array([h[:6] for h in half], dtype=np.int64); sh = np.array([h[6] for h in half], dtype=np.uint32)
first = np.zeros(N+1, dtype=np.uint32); np.add.at(first, A[:,0]+1, 1); first = np.cumsum(first, dtype=np.uint32)
ll = np.array([[round(coord[n][0]*1e6), round(coord[n][1]*1e6)] for n in nodes], dtype='<i4')
def pad(b): return b + b'\0'*(-len(b) % 4)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'wb') as f:
    f.write(b'KRG2' + struct.pack('<4I', N, E, len(shapes), len(names)))
    f.write(ll.tobytes()); f.write(first.astype('<u4').tobytes()); f.write(A[:,1].astype('<u4').tobytes()); f.write(sh.astype('<u4').tobytes()); f.write(A[:,5].astype('<u4').tobytes())
    f.write(pad(A[:,2].astype('<u2').tobytes())); f.write(pad(A[:,3].astype('u1').tobytes())); f.write(pad(A[:,4].astype('u1').tobytes())); f.write(pad(bytes(shapes))); f.write(bytes(names))
print('junctions', N, 'edges', E, 'shape bytes', len(shapes), 'file MB', round(os.path.getsize(OUT)/1e6, 1), round(time.time()-T), 's')
