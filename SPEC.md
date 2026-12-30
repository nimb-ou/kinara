# Kinara

An offline travel map for going without a plan. For one person with a backpack and an iPhone 16 who takes whatever ordinary
(unreserved) train is leaving, gets off where it looks good, and wants everything in one place: map, trains, stays, food, bars,
things to do, directions, recording a walk or ride, notes and money. It is a general app: nothing in it is tied to one trip or one date.
The first area with full detail is the coast from Karwar to Kanyakumari with all of lowland Kerala; trains cover all of India.

**Where it is used:** one hand, bright sun, a moving crowded coach, a beach road, no network. So: map first, big targets, high
contrast, thumb reach, instant. The one memorable thing: the yellow station board that says where to get off, with what lies there under it.
How it looks and why: [DESIGN.md](DESIGN.md).

## Rules
- Works with no network. Online extras (weather, updates, links) say when they were last fetched and never block a page.
- Never invented facts. If something is unknown, say "ask" or leave it out. Say where times and phone numbers come from.
- Plain words. Buttons say what happens. No marketing words, no exclamation marks, no emoji. Indian English, ₹, km, 24-hour times.
- Every page has its loading, empty, error, no-GPS and no-network state. Everything works by keyboard and with a screen reader.
- Looks: `src/ui/base.css` and `src/ui/kit.tsx`. Yellow (`--rail`) is only for trains and stations. `--sea` is for the main action and
  what is chosen. No gradients, no glass, no cards inside cards, no pills everywhere, no coloured strip at the side of a box, no small capitals
  above headings. Lists are plain rows with hairlines. One main button per page. Day and night both matter.
- Few moving parts: Preact, signals, MapLibre. No other libraries without a strong reason.

## What it does by itself, and when it asks
- **Location on opening** (`resumeLocation`): starts if it was allowed before. After a "no", every "Use GPS" button leads back to the question, or, when the
  phone no longer asks, to the exact setting. A recording that gets no location ends at once and says so.
- **On a train** (`src/trains/onboard.ts`, `riding.ts`): "Did you get off?" comes at once at the stop you named, at the last stop, or more than 9 km from
  the line; at any other stop after ten minutes without getting further. It only asks, because the wake-up alarm hangs on the ride. "No" keeps it quiet for 15 minutes.
- **Search** (`src/trains/search.ts` for stations, `src/places/data.ts` for places, `src/core/fuzzy.ts`): old names (Alleppey, Calicut), spelling slips and kinds
  of places ("atm", "bike rental") all find something.
- **Last train** (`src/trains/plan.ts`): shown there and back, until two at night, without a change.
- **After a call to a stay** (`src/trip/calls.ts`, `src/places/callnote.tsx`) it asks what they said and keeps the answer beside the place.
- **A new version** (`src/app/offline.ts`): fetched in the background; "Use it" switches at once, and one that is already waiting is taken on the next opening.
- **Train times that change on a date** are in the data twice (`until`, `since`); every page picks by the day of travel, and a night train's weekday turns at midnight.

- **The wake-up alarm** belongs to the train and the day it was set on. It stays quiet until that train has left, also when another run of the same train is on its way.
- **Pictures** (`src/places/photos.ts`) come from Wikimedia Commons while there is a network, with the photographer and licence on them, and stay on the phone
  once seen. Without one a painted board stands in its place, never an empty box. No script here loads them in bulk: that waits for a yes on what contact address to give.

## Discover
Follow a railway, the shore or a road, or look around a part of the map; the places come in the order you would meet them. `src/places/discover.tsx`.
- `src/core/along.ts` measures along a line, `src/places/follow.ts` makes the line, `src/places/along.ts` collects what lies beside it (railway 15 km, shore 9, road 1.2 to 5)
  and gives each place to the stop nearest to it. At a stop the best comes first (`worth`: written about, known, close to the stop); on a road the order is the way itself.
- **"Worth a stop" is a promise** (`worthIt`): only what somebody wrote about or photographed, or a beach, fort, lighthouse, museum or waterfall. The many small
  temples, churches and parks of the map are under Sights. The first three of a stop are not all of one kind.
- Over 5 km from the stop it goes under "Further off, by road from X". Under each board: the next unreserved train there without a change.
- The list leads and the map follows: the card at the top is the one with the red frame. A tap on a mark brings its card, a tap on a station board brings the stop.
- At the top of the list, and after another kind was chosen, the map shows the whole line; further down it shows the place at the top of the list and its stop.
- **One place, one entry.** Guides, sights, the map's places and the official lists name the same place differently. `isSame` in `src/places/data.ts` joins them; shops, stays and
  bars are joined only when the name agrees, because two of them do stand at one spot.
- **Doubt is shown.** What was found in one source only says "Not confirmed, phone first". What is closed, demolished, private or not open to visitors is taken out
  (`content/sights-out.json`, `pipeline/sights_gone.py`, `pipeline/sane.py`), not labelled.
- **Drinks**: government shops, motels and toddy shops come from the official lists, each with its date (`src/places/drinks.tsx`). There is no public list of Kerala's bars. Dry days: `src/core/dry.ts`.

## An iPhone is not Chrome
Chrome hides all of these, so any change to the panel, the map, fields, gestures or permissions is tried in the iOS simulator, as a Home Screen app:
1. A scroller with `pointer-events: none` never scrolls by touch.
2. Two fingers on the map zoom the whole page, unless `touch-action: pan-x pan-y` is set on the page and `gesturestart` is prevented.
3. Moving the panel on `pointerdown` makes the tap land on what slides under the finger. A field moves it on `focus` (`src/ui/kit.tsx`).
4. Safari may fetch a new service worker before the page's code runs, so look at `reg.installing` and `reg.waiting` too, not only `updatefound`.
5. A Home Screen app forgets the location permission at each cold start and says "prompt". Compass is a second question, asked only on a tap.
6. After a "Don't Allow" it asks again only on a fresh page; after two it refuses silently within milliseconds. Only Settings > Apps > Safari > Location lifts that.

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
`tickets` · `words` · `boats?show=stands|metro` · `copy` · `drinks` · `ride` · `festivals` · `discover` · `discover/rail/<CODE>/<CODE>` · `discover/coast/<town>/<town>` ·
`discover/road/<lat>,<lon>/<name>?by=cycle&from=<lat>,<lon>,<name>` · `discover/pick`; `?show=beach|see|do|drink|eat|stay|ride` keeps one kind.

Look at a page: `node scripts/look.mjs out.png "trains/from/ALLP" --at=9.4981,76.3388 [--dark] [--wide] [--tap="Text"]` with the dev server on port 5190. It never loads photographs from Wikimedia.
