# The iPhone shell

`ios/Kinara.xcodeproj` is a thin SwiftUI app around one full-screen WKWebView. The web app in `dist/` is copied into the
bundle as the folder `web/` and served from `kinara://app/` by a WKURLSchemeHandler. The shell adds what a web page cannot do:
GPS and alarms with the screen locked, updates over the air, safe file copies, sharing.

## Serving files
`kinara://app/<path>` → newest update folder that has the file, else `web/` in the bundle. `/` → `index.html`.
Must support `Range: bytes=a-b` (reply 206, Content-Range, Accept-Ranges) by seeking in the file, never loading a whole map file.
Correct Content-Type (html, js, css, json, webmanifest, svg, png, woff2, pbf, gz as application/octet-stream with NO Content-Encoding).
Missing file → 404. A request that WebKit stopped must not be answered (that crashes).

## Page → shell
`await webkit.messageHandlers.kinara.postMessage({cmd, ...})`, answered with WKScriptMessageHandlerWithReply. Unknown cmd → error text.

| cmd | takes | answers |
|---|---|---|
| `hello` | | `{app, build, ios, web, from: "bundle" or "update"}` |
| `ready` | | `{}`: the page has started; ends the start-up watch below |
| `loc` | `on, precise` | `{state: "on","off","asking","denied"}`; fixes then arrive as `loc` events, at most one a second. GPS is at its best while Safar is in front; `precise` also asks for "Precise Location" when that is off |
| `heading` | `on` | `{}` |
| `track.start` | `id, kind` | `{ok}` |
| `track.pause` `track.resume` `track.stop` | `id` | `{ok}` |
| `track.points` | `id, from` | `{points: [[ms, lat, lon, acc, alt or null, speed or null], …], total}` from index `from` |
| `track.active` | | `{id, kind, started, paused}` or `null`; still right after the app was killed |
| `alarm.set` | `id, lat, lon, meters, title, body`, optional `eta` and `starts` (ms: when the train leaves; before that it does not ring for a stop you are still beside) | `{ok, sound: "alarm","notification","none"}` |
| `alarm.clear` | `id` | `{ok}` |
| `alarm.list` | | `{alarms: […]}` |
| `live.ride` | `no, name, start` (ms, 00:00 of its first day), `stops: [{name, lat, lon, arr, dep, km}, …]` from where you get on to the last one (ms, km along the line), `to` (which of them is yours), `line: [[lat, lon, km], …]`, `gone` | `{ok}` the train stands on the locked screen |
| `live.end` | | `{ok}` |
| `remind.set` | `id, title, body, at` (ms) | `{ok}` local notification |
| `remind.clear` | `id` | `{ok}` |
| `share` | `name, mime, text` or `base64` | `{ok}` share sheet with a real file; with an empty `name`, with the text itself |
| `open` | `url` | `{ok}` tel, sms, whatsapp, maps, comgooglemaps via the system; https in an in-app Safari sheet |
| `can` | `url` | `{ok}` whether an app can open it |
| `haptic` | `kind: select,tap,success,warning` | `{}` |
| `awake` | `on` | `{}` keep the screen on |
| `keep` | `key, json` (string) | `{ok}` written atomically to Application Support/keep/<key>.json |
| `kept` | `key` | `{json}` or `{json: null}` |
| `battery` | | `{level 0..1, charging}` |
| `update.check` | | `{current, latest, bytes, state: "none","available","offline"}` |
| `update.get` | | `{ok}`; then `update` events |
| `update.apply` | | reloads the page from the update |

## Shell → page
`window.kinaraNative?.(type, payload)`:
`loc {t, lat, lon, acc, alt, speed, course}` · `locstate {state}` · `heading {deg}` · `alarm {id}` (fired) · `go {path: "riding" or "record"}` (a tap on the locked screen) · `resume {}` (back in front) · `update {state: "downloading","ready","failed", done, total, version}`.

## Recording
CLLocationManager, When In Use permission, `allowsBackgroundLocationUpdates` while a track or alarm is on, no automatic pausing.
Every accepted fix (accuracy better than 50 m, newer than the last) is appended to `Documents/tracks/<id>.jsonl` straight away, so a
crash or a flat battery loses nothing. If iOS ends the app during a track, the next launch carries on with the same track.

## Station alarm
Wakes someone asleep on a train. Runs with the screen locked. On each fix, distance to the point; inside `meters` → fire once:
AlarmKit alarm (sounds in silent mode) if allowed, plus a notification, plus a looping sound until the app is opened.
Coarse accuracy while far away, best accuracy inside 8 km, so a day on the train does not drain the battery.
If `eta` is given, a backup alarm is always scheduled with the system (so it rings even if the app dies or GPS is lost),
and every fresh fix moves it to the new estimate (distance left at the average speed so far, minus 8 minutes, or `eta` if that is earlier).
Clearing the alarm, or firing it, cancels the backup.

## On the locked screen
Two Live Activities (Lock Screen and Dynamic Island), drawn by the second target `KinaraLive` (`ios/Live`, `app.kinara.trip.live`). What it draws is
in `ios/Shared`, and only the app fills it in: `Live.swift` keeps them, `Ride.swift` works out the train, `Meter.swift` a recording.
- **The train.** The page's JavaScript stands still while the phone is locked, so `src/trains/live.ts` hands the whole ride over once, again when it changes,
  and at each start. On each fix the shell finds the place on the line, the next stop, the delay and the new times, with the same sums as `src/trains/onboard.ts`.
  `sh ios/check/run.sh` compares the two on this Mac: **change them together**. The same goes for `Meter.swift` and `src/record/meter.ts`.
- It appears 90 minutes before the train leaves. For a later train iOS is asked to bring it then, with a notification, also if Safar is closed.
- It keeps location on as an alarm does, coarse, until it is over: some minutes at your stop, 90 minutes past the time, "leave this train", or swiped away.
- **Never old news as certain.** No fix for 2 minutes: the timetable with the last delay, and it says "By the timetable". If Safar itself is gone, iOS
  draws it anew at the `staleDate` (4 to 10 minutes after the last word): only your stop with its expected time, and when GPS last saw the train.
- iOS starts one only while Safar is in front, ends it after 8 hours, and lets it be turned off in Settings. Opened again after 4 hours, Safar starts it anew.
  After a restart the one that still stands there is found again; any others are ended.
- **The recording** needs nothing from the page: it follows `track.start` to `track.stop`.
- While location is in use in the background, iOS gives its own mark the first place in the Dynamic Island. Ours is then the small circle: the number of stops left.

## Text size
The page follows the phone's text size: 1 up to the usual size, then 1.05, 1.1, 1.15, and 1.2 for the accessibility sizes, at the start and when it changes.
The shell writes the scale into the page's `<meta name="viewport">`, so the page is laid out narrower (327 points at 1.2 on a 393 point phone). `WKWebView.pageZoom` was tried: the right side went off the screen.

## Updates over the air
`files.json` at the web root lists every file: `{"version": "…", "files": {"index.html": {"h": "<sha256 hex>", "n": 1234}, …}}`; the bundle has its own copy.
Check `https://nimb-ou.github.io/kinara/files.json` at launch and on `update.check` when online. Only files whose hash differs from
the bundle and the current update are downloaded, to a new folder under Application Support, each checked against its hash; the folder becomes current only when all
are there. It is used from the next launch or on `update.apply`. On mobile data, skip an automatic download above 15 MB.
**Start-up watch:** if the page has not sent `ready` within 15 seconds of loading an update, or the last start with it never became ready, drop the update, go back to the last version that did start (or the bundle) and reload.
The version is the one `npm run build` writes. Install only what is already published, so that the phone and the site have the same version.
