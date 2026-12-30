# How Kinara looks, and why

**Who and where.** One person travelling alone along the coast from Gokarna to Kanyakumari: on an unreserved train, on a platform in the sun, on a hired bicycle, at night looking for a room. One hand, bright light, often no network. The question is nearly always "what is near, where do I get off, how do I get there".

**Their world.** The yellow station board with black letters. Words painted by hand on walls and boards beside the coast road: BAR, MEALS, കള്ള്, HOME STAY. Lighthouse bands. Turquoise water, paddy land, sand.

**The one memorable thing.** The station board. In every list of places a big yellow board says where to get off the train for them. Everything else stays quiet so that it can be seen.

## Chosen, 30 December 2026
Three directions were drawn for the Discover page. Chosen: map above, list below, the station board as the heading that stays while its places pass.
- **Map and list are one.** Each shows what the other is at. The edge between them can be pulled.
- **Painted boards** (`src/ui/sign.tsx`) stand where there is no photograph. They say what the place is, in the way such boards look along the road. For drinks they are also the marks on the map, because a toddy shop is found by its board.
- **Photographs** are of the place itself, free to use and credited, or there is none. Never a picture that only looks like it.

## Rules
- **Colours have jobs** (`src/ui/base.css`). Yellow `--rail`: trains and stations, nothing else. `--sea`: the main action. Red `--mark`: the place you are looking at, on the map and in the list. Ink outlines: everything you can tap that is not the main action. Yellow never carries white text.
- **Map:** water `#6accc7`, land `#f2f2df`, sand `#fbe9b0`; at night both go dark and the boards stay yellow.
- **Shape:** square like enamel signs, 4 px corners. Ink outlines and no shadows, no gradients, no glass, no cards inside cards.
- **Type:** Anek Latin and Anek Malayalam, one family for both scripts, made in India. Boards are wide and heavy, names narrow and heavy, text plain. Local names are in the local script, never decoration.
- **One main button** on a page. Everything else is quiet.
- **Words:** what a person would say. Distances in kilometres and minutes on foot. What is not confirmed says so where you read it, not in small print.
- **Motion** only shows what your tap changed. Reduced Motion is respected.

## Rejected
- A picture-led grid like a booking site: half the places have no free photograph, and it hides where they are.
- Kathakali, elephants and temple patterns: a tourist brochure, not the road.
- Numbers and ratings from other sites: not ours to use, and not checked.
- A guide tab apart from the map: people think of a stretch of line, not of a list of towns.
