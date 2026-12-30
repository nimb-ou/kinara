# Kinara

An offline travel map for going without a plan. For one person with a backpack and an iPhone 16 who takes whatever ordinary
(unreserved) train is leaving, gets off where it looks good, and wants everything in one place: map, trains, stays, food, bars,
things to do, directions, recording a walk or ride, notes and money. It is a general app: nothing in it is tied to one trip or one date.
The first area with full detail is the coast from Karwar to Kanyakumari with all of lowland Kerala; trains cover all of India.

**Where it is used:** one hand, bright sun, a moving crowded coach, a beach road, no network. So: map first, big targets, high
contrast, thumb reach, instant. The one memorable thing: a train shown as a line of stops you can get off at, with what each stop has.

## Rules
- Works with no network. Online extras (weather, updates, links) say when they were last fetched and never block a page.
- Never invented facts. If something is unknown, say "ask" or leave it out. Say where times and phone numbers come from.
- Plain words. Buttons say what happens. No marketing words, no exclamation marks, no emoji. Indian English, ₹, km, 24-hour times.
- Every page has its loading, empty, error, no-GPS and no-network state. Everything works by keyboard and with a screen reader.
- Looks: `src/ui/base.css` and `src/ui/kit.tsx`. Yellow (`--rail`) is only for trains and stations. `--sea` is for the main action and
  what is chosen. No gradients, no glass, no cards inside cards, no pills everywhere, no coloured strip at the side of a box, no small capitals
  above headings. Lists are plain rows with hairlines. One main button per page. Day and night both matter.
- Few moving parts: Preact, signals, MapLibre. No other libraries without a strong reason.

## How it fits together
| Part | Where |
|---|---|
| Pages, tabs, panel over the map | `src/app/shell.tsx` (route table), `src/app/sheet.ts` |
| Shared state: position, time, page, short messages | `src/app/state.ts` (`here`, `now`, `route`, `go`, `back`, `toast`) |
| GPS, distances, how to say them | `src/app/location.ts` (`locate`, `km`, `sayKm`, `sayMins`, `walkMins`) |
| iPhone app bridge | `src/app/native.ts` (`ask`, `hear`, `native`, `call`, `whatsapp`, `openUrl`, `shareFile`); contract in `docs/native.md` |
| Keeping things | `src/app/store.ts` (`kept` small, `big` large) |
| Files | `src/app/data.ts`; built by `pipeline/*.py` and `scripts/pack.mjs` into `public/d` |
| Map | `src/map/map.ts`: `map.line/dots/pins/fly/fit`, each by an id the page owns and removes (null) when it closes |
| Railway | `src/app/rail.ts` (`rail`, `nearStations`, `stationBy`), engine in `src/core/network.ts`, `src/core/trips.ts` |
| Places | `src/places/*`; kinds and colours in `cats.ts`; `Spot`, `spotPath`, `toPath` in `src/app/types.ts` |
| Guide | `src/guide/*`, text in `content/guide` |

Pages: `` home · `find/<group>` · `place/<lat>,<lon>/<name>` · `to/<lat>,<lon>/<name>?by=walk` · `trains` · `trains/from/<CODE>` · `trains/go/<CODE>/<CODE>` ·
`train/<number>?from=<CODE>&to=<CODE>` · `riding` · `guide` · `town/<id>` · `record` · `track/<id>` · `trip` · `saved` · `plan` · `money` · `notes` · `help` · `offline` · `about` ·
`tickets` · `words` · `boats?show=stands`.

Look at a page: `node scripts/look.mjs out.png "trains/from/ALLP" --at=9.4981,76.3388 [--dark] [--wide] [--tap="Text"]` with the dev server on port 5190.
