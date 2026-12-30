# How Safar looks, and why

**Safar** (सफ़र) is the journey. Until 30 December 2026 the app was called Kinara, the shore, and its colour was the sea. Its inner names keep the old word (README.md says why).

**Who and where.** One person travelling alone along the coast from Gokarna to Kanyakumari: on an unreserved train, on a platform in the sun, on a hired bicycle, at night looking for a room. One hand, bright light, often no network. The question is nearly always "what is near, where do I get off, how do I get there".

**Their world.** The blue coach with a pale band along its barred windows; three white stripes at its end say that no reservation is needed. The yellow station board with black letters. Words painted by hand on walls and boards beside the coast road: BAR, MEALS, കള്ള്, HOME STAY. Turquoise water, paddy land, sand.

**The one memorable thing.** You look out of the general coach. The app stands on the side of a blue coach (the bar at the bottom of every page), the page you are on is the window lit in its pale band, and the yellow station board says where to get off. Everything else stays quiet so that this can be seen.

## Chosen, 30 December 2026
- **The coach** (`--coach`, `--band`): the bar at the bottom, the app's icon (the barred window with the coast behind it), and the white stripes beside "All unreserved" on a train's page. The stripes stand nowhere else, because on the railway they mean something.
- **A day is a line with stops**, like the one painted above a coach door. Trains are yellow squares on it, stays and places are rings, and the way between two stops stands beside the line.
- **Map and list are one.** Each shows what the other is at. The edge between them can be pulled.
- **Painted boards** (`src/ui/sign.tsx`) stand where there is no photograph. They say what the place is, in the way such boards look along the road. They are also the marks on the map in Discover and the pictures in the lists of places, so that every list belongs to the same road.
- **Photographs** are of the place itself, free to use and credited, or there is none. Never a picture that only looks like it. They are inside the app.

## Rules
- **Colours have jobs** (`src/ui/base.css`). Yellow `--rail`: trains and stations, nothing else. Coach blue `--main`: the main action and what can be tapped in a text. Pale `--band`: the page you are on, and the line of a day. Red `--mark`: the place you are looking at. In the list its picture has a red frame that says "On the map", on the map its board has the same frame and its name. Ink outlines: everything you can tap that is not the main action. Yellow never carries white text.
- **Map:** water `#6accc7`, land `#f2f2df`, sand `#fbe9b0`: the coast is outside the window and keeps its own colours. At night the land takes the blue of the panel, and the boards stay yellow.
- **Shape:** square like enamel signs, 4 px corners. Ink outlines and no shadows, no gradients, no glass, no cards inside cards.
- **Type:** Anek Latin and Anek Malayalam, one family for both scripts, made in India. Boards are wide and heavy, names narrow and heavy, text plain. Local names are in the local script, never decoration.
- **At most one main button** on a page. Everything else is quiet.
- **Words:** what a person would say. Distances from where you get off, not from where the line begins, and in minutes on foot up to 4 km. What is over 5 km from the station stands apart: "Further off, by road from Punnapra". What is not confirmed says so where you read it, not in small print.
- **No firm times for what is not known.** A way with a boat shows no time of arrival; the boat part is dotted on the map.
- **Motion** only shows what your tap changed. Reduced Motion is respected.

## Rejected
- A paper ticket as the frame of the trip: that is the look of Railgaddi, the sister project.
- Kilometre stones for distances: charming once, noise in every row.
- Yellow stripes instead of white ones: sources do not agree on what they mean. White ones on a blue coach mean unreserved in all of them.
- A picture-led grid like a booking site: half the places have no free photograph, and it hides where they are.
- Kathakali, elephants and temple patterns: a tourist brochure, not the road.
- Numbers and ratings from other sites: not ours to use, and not checked.
- Dots in the list to match marks on the map: they looked like buttons to choose from.
- A guide tab apart from the map: people think of a stretch of line, not of a list of towns.
