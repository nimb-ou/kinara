# Where the information comes from

The app shows the short form of this under Trip, "About the information". Dates are when the copy was made.

| What | Source | Copy | Licence and notes |
|---|---|---|---|
| Map | Protomaps basemap from OpenStreetMap | 29 Dec 2026 | © OpenStreetMap contributors, ODbL. Town and region level for the south, street level from Karwar to Kanyakumari, lowland Kerala, and along the lines from Bengaluru |
| Roads and paths for directions | OpenStreetMap (Geofabrik extract) | 28 Dec 2026 | ODbL. Travel times are estimates by kind of road |
| Places | Overture Maps `2026-12-16.0` places, plus OpenStreetMap | Dec 2026 | Overture places: CDLA Permissive 2.0 and Apache 2.0 by source; OpenStreetMap: ODbL. Phone numbers are as listed there. A place can have closed or moved |
| Town guides | Written for this app from the pages named under each town | Dec 2026 | Own words. Prices, where given, are from booking pages and change. "Also in the open listings" means the phone number appears there too; nobody has been called |
| Long-distance trains, all India | Trains at a Glance 2026, Indian Railways | valid from 1 Jan 2026 | Official timetable book |
| Local trains (MEMU, passenger, DEMU) and some expresses in Kerala, Tamil Nadu, Karnataka, Goa, Puducherry | A public December 2026 timetable index collected by a third party | Dec 2026 | Not official, no stated licence. Compared with the official book on trains in both: 82% of stops agree within 5 minutes |
| Local trains elsewhere | data.gov.in timetable | 2017 | Old. The app says so on each train |
| Railway lines | OpenStreetMap | Sept 2026 | ODbL |
| Which coaches are unreserved | General rule by kind of train | | MEMU, DEMU and passenger trains are unreserved. Mail and express trains normally carry general coaches. No list per train was found, so the app says "normally" |
| Bus stand numbers, boat times, ticket rules | Official sites where possible, each with its link | Dec 2026 | See `content/move.json` |
| Weather, waves | Open-Meteo, when there is a network | live | CC BY 4.0. The position is rounded to about a kilometre before asking |
| Sunrise and sunset | Computed on the phone | | |
| Letters and icons | Anek (Ek Type), Noto Sans; Phosphor icons | | SIL OFL 1.1; MIT |

**Southern Railway starts a new timetable on 1 January 2027.** News reports speak of new trains, new numbers and some earlier or
later times. The station-by-station book was not out on 29 December 2026, so the app says so near train times and links to the
official running status (NTES). When the new book is out, run `pipeline/trains.py` again with it.

Not used: RailRadar, NTES or other railway back ends, Google Maps data, text or pictures copied from booking sites.
