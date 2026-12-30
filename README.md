# Safar

An offline travel map for going without a plan: trains, places to stay and eat, directions, recording and notes, in one app
that works with GPS alone. What it is and how it is put together: [SPEC.md](SPEC.md). Where the information comes from: [SOURCES.md](SOURCES.md).

**The old name.** Until 30 December 2026 the app was called Kinara. These keep that name on purpose, because changing them would lose what people saved or cut
their phones off from updates: the address `nimb-ou.github.io/kinara`, the bundle id `app.kinara.trip`, the scheme `kinara://`, the stores on the phone
(`kinara`, `kinara-data`), the mark `"app": "kinara"` in copy files, and the Xcode project. Everything a person reads says Safar.

## Run it
Needs Node 22.

    npm install
    npm run dev        # http://localhost:5190
    npm run check      # types and tests
    npm run build      # dist/, with files.json for offline copies and updates
    node scripts/offline.mjs https://nimb-ou.github.io/kinara/   # opens the published site, downloads it, cuts the network, visits the pages
    node scripts/update.mjs <old dist> <new dist>                # a phone with the old version gets the new one and works without a network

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
| `places.json.gz` | in this order: `pipeline/places.py`, `pipeline/rough.py` (which positions are only a town's middle), `pipeline/approved.py` (Kerala Tourism's list), `pipeline/sane.py` (leaves out what is wrong, closed or listed twice, and names the beaches; it refuses to run on its own result, so start again from `places.py`), and last `pipeline/licensed.py` (government shops, motels and toddy shops from the official lists; it also writes `toddy.json.gz`) |
| `sights.json.gz`, `photos.json.gz` | in this order: `pipeline/sights_find.py`, `pipeline/sights_osm.py`, `pipeline/sights_files.py`, `pipeline/sights_gone.py` (what is closed or gone), `pipeline/sights.py`, `pipeline/photos.py all`, `pipeline/photos_get.py`, `pipeline/photos_small.py` (makes `public/p`), `pipeline/photos.py`; `content/sights-out.json` is the list by hand |
| `things.json.gz` | `pipeline/things.py`: things to do, bikes to hire, festivals |
| `shore.json` | `pipeline/shore.py` |
| `rail/*` | in this order: `pipeline/trains.py <railgaddi folder>`, `pipeline/route_paths.py raw`, `pipeline/build_network.py`, `scripts/pack.mjs`, `pipeline/boards.py` (names in the local script), `pipeline/newtimes.py` (the times from 1 January 2027), `pipeline/coaches.py` (writes `src/trains/coaches.ts`); lines by `pipeline/rails.py` |
| `guide.json` | `pipeline/guide.py` from `content/guide/*.json`, after `pipeline/check_guide.py` has opened the websites |
