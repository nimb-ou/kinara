"""The railway lines of India for the region-wide map (below zoom 11.5; closer in, the basemap has every track).
Second and third tracks beside a line are dropped, the rest is simplified to about 80 m.

    .venv/bin/python -I pipeline/rails.py      raw/osm-rail/*.json -> public/d/rail/lines.json.gz
"""
import gzip, json, math
from pathlib import Path
from shapely.geometry import LineString
from shapely.ops import linemerge

ROOT = Path(__file__).resolve().parent.parent
ways = {}
for f in sorted((ROOT / "raw/osm-rail").glob("*.json")):
    for e in json.loads(f.read_text())["elements"]:
        if e.get("type") == "way" and len(e.get("geometry") or []) >= 2:
            ways[e["id"]] = e
keep = [w for w in ways.values() if not (w.get("tags") or {}).get("service") and (w.get("tags") or {}).get("railway", "rail") in ("rail", "narrow_gauge")]
lines = [LineString([(g["lon"], g["lat"]) for g in w["geometry"] if g]) for w in keep if sum(1 for g in w["geometry"] if g) >= 2]
merged = linemerge(lines)
lines = sorted(merged.geoms, key=lambda l: -l.length)
C, STEP = 0.0035, 0.0012  # cells of about 390 m; a point every 130 m
seen, out = set(), []
for n, l in enumerate(lines):
    pts = [l.interpolate(i * STEP).coords[0] for i in range(int(l.length / STEP) + 1)] + [l.coords[-1]]
    mine, run, runs = set(), [], []
    for x, y in pts:
        i, j = math.floor(x / C), math.floor(y / C)
        near = any((i + a, j + b) in seen for a in (-1, 0, 1) for b in (-1, 0, 1))
        mine.add((i, j))
        if near:
            if run: run.append((x, y)); runs.append(run)  # one point into the known line, so they join
            run = []
        else:
            run.append((x, y))
    if run: runs.append(run)
    seen |= mine
    out += [LineString(r).simplify(0.0007) for r in runs if len(r) >= 3]
rows = []
for l in out:
    row, px, py = [], 0, 0
    for x, y in l.coords:
        a, b = round(x * 1e4), round(y * 1e4)
        row += [a - px, b - py]; px, py = a, b
    rows.append(row)
p = ROOT / "public/d/rail/lines.json.gz"
p.write_bytes(gzip.compress(json.dumps(rows, separators=(",", ":")).encode(), 9))
km = sum(math.dist((a[0] * 0.97, a[1]), (b[0] * 0.97, b[1])) * 111 for l in out for a, b in zip(l.coords, l.coords[1:]))
print(len(ways), "ways,", len(lines), "merged,", len(out), "kept,", sum(len(r) // 2 for r in rows), "points,", round(km), "km,", p.stat().st_size // 1000, "kB")
