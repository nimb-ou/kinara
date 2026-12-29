# Kinara

An offline travel map for going without a plan: trains, places to stay and eat, directions, recording and notes, in one app
that works with GPS alone. What it is and how it is put together: [SPEC.md](SPEC.md). Where the information comes from: [SOURCES.md](SOURCES.md).

## Run it
Needs Node 22.

    npm install
    npm run dev        # http://localhost:5190
    npm run check      # types and tests
    npm run build      # dist/, with files.json for offline copies and updates

A push to `main` publishes to https://nimb-ou.github.io/kinara/ (`.github/workflows/pages.yml`).

## On an iPhone
- In Safari: open the address above, Share, Add to Home Screen, open it from there, then Trip, Offline files, Download.
- As an app: `ios/phone.sh` builds it with everything inside and installs it on a paired iPhone. A free Apple account signs it for
  7 days at a time; run the script again to renew. Pages and data update themselves from the address above. See [docs/native.md](docs/native.md).

## Make the data again
Python environment in `.venv` (duckdb, osmium, numpy, shapely); raw downloads in `raw/` (not in git).

| File in `public/d` | Made by |
|---|---|
| `map/*` | `pmtiles extract` of the Protomaps daily build with `raw/region.geojson`, then `scripts/pack.mjs` |
| `roads.bin.gz` | `pipeline/graph.py`, then `scripts/pack.mjs` |
| `places.json.gz` | `pipeline/places.py` |
| `rail/*` | `pipeline/trains.py`, `pipeline/build_network.py`, `scripts/pack.mjs`; lines by `pipeline/rails.py` |
| `guide.json` | `pipeline/guide.py` from `content/guide/*.json` |
