# Where the information comes from

The app shows the short form of this under Trip, "About the information". Dates are when the copy was made.

| What | Source | Copy | Licence and notes |
|---|---|---|---|
| Map | Protomaps basemap from OpenStreetMap | 29 Dec 2026 | © OpenStreetMap contributors, ODbL. Town and region level for the south, street level from Karwar to Kanyakumari, lowland Kerala, and along the lines from Bengaluru |
| Roads and paths for directions | OpenStreetMap (Geofabrik extract) | 28 Dec 2026 | ODbL. Travel times are estimates by kind of road |
| Places | Overture Maps `2026-12-16.0` places, plus OpenStreetMap | Dec 2026 | Overture places: CDLA Permissive 2.0 and Apache 2.0 by source; OpenStreetMap: ODbL. Phone numbers are as listed there. A place can have closed or moved. Of 152,000 listed places about 16,000 are left out (`pipeline/sane.py`): student hostels, old Oyo listings without a working number, places pinned far from the town in their name, clinics listed as hospitals or kayaking, the same house twice. Numbers shared by eight or more houses are marked as booking lines |
| Town guides | Written for this app from the pages named under each town | Dec 2026 | Own words. Prices, where given, are from booking pages and change. Beside each number the app says where it was seen: on the place's own website, on Kerala Tourism's list, on two separate pages, or only in open listings |
| Trains: times and running days | RailGrid India (https://github.com/134shubhamyadav/railgrid-india), a copy of the railway's enquiry data | Nov and Dec 2026 | Not official, no stated licence. Express trains of all India, local trains that stop in the south. One-season specials are left out |
| Check and correction of those times | South Western Railway, "Revised timings" list of 23 Dec 2026, the column with the existing times (`content/swr2027.json`) | 29 Dec 2026 | Official. 1,918 times in both: 1,804 equal to the minute, 54 within 2 minutes, 60 further apart. The official time is used when it is within an hour |
| Second look at Kerala | etrain.info, confirmtkt.com, railyatri.in, read once by hand | 30 Dec 2026 | 337 trains, 4,801 stops in Kerala: 4,648 equal to the minute on the first site. Of the 19 trains with a stop more than 5 minutes apart, the other two sites had the app's time in all but one; that stop (16128 at Chirayinkeezhu) was corrected (`content/stops.json`) |
| New times from 1 January 2027 | The same list, the column with the new times; 7 times from newspapers (`content/press2027.json`) | 29 Dec 2026 | 395 trains, for 3 of them the timetable copy already had other times under the new number. A row is used only when the existing time printed beside it is ours. Stops between two known ones are moved along and marked as estimates |
| New train numbers | South Western Railway's list (52), Southern Railway's superfast list (8), the rest from news reports (`src/trains/renum.ts`) | Dec 2026 | |
| Names of trains, kilometres | Trains at a Glance 2026, Indian Railways | valid from 1 Jan 2026 | Official book. Its times are not used: too many had changed since it was printed. Names as people write them: `content/train-names.txt` |
| Railway lines | OpenStreetMap | Sept 2026 | ODbL |
| Which coaches are unreserved | Kind of train; for 74 pairs a page about that very train, most often Wikipedia, seen from Jan 2025 on (`content/coaches.json`, with the quoted line) | Dec 2026 | MEMU, DEMU and passenger trains are unreserved. "Has general coaches" needs such a page; "usually has" goes by the kind of train |
| Stays approved by the state | Kerala Tourism, "Where to stay" (`content/approved.json`) | 29 Dec 2026 | Official list with number, address and the date until which the class is valid |
| Sights | Wikidata (CC0) and OpenStreetMap (ODbL), one sentence from Wikipedia (CC BY-SA 4.0) | Dec 2026 | 1,434 sights (`pipeline/sights*.py`). Left out: what Wikidata gives a date of closing or demolition, and four found closed to visitors (`content/sights-out.json`) |
| Photographs | Wikimedia Commons, each under its own free licence (CC0, CC BY, CC BY-SA, public domain) | Dec 2026, addresses only | 1,371 photographs, one per sight (`pipeline/photos.py`). The app loads them from Commons in its standard sizes when they are looked at, names who took them and links to the page. Nothing is copied into this repository |
| Government drink shops | Bevco (warehouse pages, shop locations), Consumerfed (page of Aug 2022), KTDC motels, TASMAC for Kanniyakumari less the shops closed in 2026, Mahe's licence list of 15 Dec 2025 | Nov and Dec 2026 | Official lists (`pipeline/licensed.py`). No public list exists of Kerala's bars, beer parlours and clubs, or of Karnataka's shops: those are open listings and say so |
| Toddy shops | Kerala, G.O.(Ms) No. 89/2023/Taxes, less the groups unsold or cancelled on 31 Jan 2026 | Dec 2026 | The licences ran to 31 March 2026. No newer list was found, and the app says so on every shop |
| Things to do, bicycle and scooter hire | The providers' own pages or official ones, each linked (`pipeline/things.py`) | Dec 2026 | Often only the locality is known. Nobody was phoned |
| Festivals | Kerala Tourism's digital event calendar 2027, Karnataka Tourism's events page | Dec 2026 | Dates can move; the app says to ask there |
| Bus stand numbers, boat times, ticket rules | Official sites where possible, each with its link | Dec 2026 | See `content/move.json` |
| Weather, waves | Open-Meteo, when there is a network | live | CC BY 4.0. The position is rounded to about a kilometre before asking |
| Sunrise and sunset | Computed on the phone | | |
| Letters and icons | Anek (Ek Type), Noto Sans; Phosphor icons | | SIL OFL 1.1; MIT |

**A new timetable starts on 1 January 2027.** South Western Railway has published its new times stop by stop; Southern Railway, which
runs the trains in Kerala and Tamil Nadu, had not on 30 December 2026. The app changes to the known new times by itself on that day and
says over every list in the south that the rest are December's. When the new times appear in RailGrid's copy, run the steps in
`README.md` again.

**Town guides, checked on 30 December 2026.** Every website named in a guide was opened and every phone number looked for on it
(`pipeline/check_guide.py`, `content/checks.json`). Places that could not be shown to exist or to be open were taken out (109), wrong
numbers corrected (`content/fixes.json`, each with its reason). 16 activities stay in with the words "not confirmed": no page of their own
showed in December 2026 that they still run. Nobody was phoned.

Not used: RailRadar, NTES or other railway back ends, Google Maps data, text or pictures copied from booking sites. Openverse is not used either: its robots file asks programs to stay out.
