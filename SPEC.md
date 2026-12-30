# Safar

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
- **Pictures** (`src/places/photos.ts`) are from Wikimedia Commons, with the photographer and licence on them. Small copies (`public/p`, 800 wide, AVIF, about 76 MB)
  are part of the iPhone app and of the big offline files of the web app; the app itself never asks Wikimedia for anything. Where there is no free picture a painted board
  stands in its place, never an empty box. `pipeline/photos_get.py` fetches new ones slowly and gives this repository's address as contact (the owner agreed on 30 December 2026).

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
`discover/road/<lat>,<lon>/<name>?by=cycle&from=<lat>,<lon>,<name>` · `discover/pick` · `go` · `story`; `?show=beach|see|do|drink|eat|stay|ride` keeps one kind.

Look at a page: `node scripts/look.mjs out.png "trains/from/ALLP" --at=9.4981,76.3388 [--dark] [--wide] [--tap="Text"]` with the dev server on port 5190.

## Your trip (30 December 2026)

One trip holds trains, tickets, stays, places, notes and what a day has cost, and puts itself in order.

- **Add to my trip** on a train saves the run of that day. A ticket can also be typed or read from its booking message (`ticket`). Nothing is looked up with a PNR, and it never leaves the phone except in your own copy file.
- **My stay** (`mystay`) is a house Safar may not know: name, position (Google Maps link, two numbers, a plus code, a tap on the map, or "I'm there now"), nights, phone, note. Google's short links hold no position; the page says so.
- **Order** (`src/trip/ride.ts`): days by date, things by time. A train without a later thing stands before the place it leads to. A day begins at the bed of the night before. A train keeps its date when its day is moved.
- **The way** between two things is worked out on the offline road map: on foot up to 3 km, else by road. "About" marks a guess from the straight distance.
- **Reminders** (`bells`): 20:00 the evening before, time to set off (way + 20 minutes, or an hour before when no starting place is known), and ten minutes before arrival by the timetable when no station alarm is set. They ring only in the iPhone app; a browser says so.
- **Station alarm** (`src/trip/remind.ts`): the next train of the trip arms it from 36 hours before, unless you are on another train. Taken off by hand, it stays off.
- Times are looked up again whenever the timetable in the app changes. A train that no longer runs that day is marked, not removed.
- **December's times** (`unsure` in `src/trip/remind.ts`): a train of the trip on or after 1 January 2027 whose time is not among the published new ones says so on the Trip page, in the plan and in its reminders. A time typed from a ticket is taken as it is.
- On the plan's map a train is a solid line through its stops; dots join places as the crow flies.
- Two permission questions at once and iOS refuses one without a word: `alarm.set` and `remind.set` wait for each other (`src/app/native.ts`).
- The iOS 27.2 simulator cannot show AlarmKit's question (it always answers no). The alarm permission can only be checked on a real iPhone.

## Take me somewhere (30 December 2026)
For "I have this afternoon, where could I go?" Page `go?for=few|day|night&day=0-6&from=<CODE>`, engine `src/trains/outing.ts`, page `src/trains/outings.tsx`.
- An outing is an unreserved train without a change, a place somebody wrote about or photographed within 6 km of the station, and an unreserved train back the same day. "One night" has no train back.
- It starts from the nearest station, or a larger one of the same town, after the way there and ten minutes at the counter. The leave time keeps five minutes on the platform. A beach is left a quarter of an hour after sunset when that fits.
- Order: how good the place is, how much of the day is spent in the train, sunset at a beach. Beaches, forts and boats count more than the many temples. Each one differs from those before it in kind and place.
- When little is left of today it shows tomorrow and says so. December's times are marked as everywhere else.
- One tap puts train, place and train into the trip. Undo takes all three out.

**First screen:** the next thing of the trip stands there from 30 hours before, with the time to set off. The search also finds Safar's own pages by what one wants to do ("expenses", "pnr", "sos").
**Tell someone** (`src/trip/tell.ts`): a ready message about your train, before and during the ride. Safar only opens the share sheet; it sends nothing.

## The locked screen and the journey (30 December 2026)
**Train on the locked screen** (iPhone app only; `src/trains/live.ts`, `ios/Kinara/{Ride,Meter,Live}.swift`, `ios/Live/`, contract in `docs/native.md`): next stop, stops left, time at your stop, lateness. Without a position for two minutes it says "By the timetable". It appears 90 minutes before the train at the earliest and goes 3 minutes after arrival. A recording has its own card. Checked in the simulator, not yet on a real ride.
**My journey** (page `story`, `src/trip/story.tsx`, `src/trip/tale.ts`): a picture of what has happened so far, with the numbers and the days. Money and notes are never on the picture; the place where you still sleep is named only by its town.

## Big files in the web app
Map, roads and photographs are fetched together (`src/app/offline.ts`), but the map does not depend on the photographs: `compare` in `src/trip/files.ts` calls a set usable when its map and
road files are whole (`pics` when only photographs are missing). Otherwise one missing photograph would have made the next version drop a map that is on the phone.
Known limit: the iPhone app's updater (`ios/Kinara/Updates.swift`) fetches new files one after the other and starts again when another version is published meanwhile. With many new photographs, install with `ios/phone.sh` instead.
