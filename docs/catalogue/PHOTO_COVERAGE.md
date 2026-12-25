# Photo coverage of the discovery catalogue (built 2026-12-24)

Exact counts from `src/data/catalogue.json` (one entry per destination), made by `tools/catalogue/report.ts` (`photoCoverage`). Every photo is an openly licensed Wikimedia Commons file that Commons itself reports as CC0, public domain, CC BY or CC BY-SA, credited to its author with a link to its page and licence. The app stores the reference and the credit, not the image: the phone loads Commons' own thumbnail and keeps it in its disk cache. No stock, generated, scraped or business photos.

A photo is tied to its exact place in one of these ways (`src/core/photoMatch.ts`):

- **p18**: the image of the place's own Wikidata item, linked from the map record.
- **item**: the image of a Wikidata item the map doesn't link, but which has the place's exact full name (two words or more) and stands within reach of it. Held to the strict rules below as well, because the link is ours, not the map's.
- **category**: a file in the Commons category of the place's Wikidata item whose own title or description names the place.
- **nearby**: a file taken close by (its own coordinates) whose title, description or categories name the place.
- **search**: a file whose title names the place and that was taken there (or says which state it is in).

Street scenes, buildings, people, plants and animals, signs, old archive pictures, maps and drawings are left out, and one picture is never given to two places. Featured destinations also carry a photo a person reviewed (`src/data/curatedPlaces.json`).

**This run (25 Dec 2026).** Before is the catalogue as committed before this run; after is the same 1,192 places, ids unchanged. Every Wikimedia answer was fetched once, politely (one request at a time, a pause that grows after each "slow down", Retry-After honoured; Commons answered 429 for long stretches) and cached, so the numbers can be reproduced without the network (`PHOTO_OFFLINE=1`). New this run: 63 places the map doesn't link to Wikidata were linked by exact full name and position (the *item* rule) and their images and Commons categories used; places without an item were looked up under a Commons category of their own full name; a name search qualified by state or island (such files must say where they were taken, and be there); a featured place's reviewed name ("Lake Tamblingan", "Cape Willoughby Lighthouse") also used to find more views of it; and a file in the place's own Commons category, titled as a view and taken right there, now counts. Stricter rules took away photos that showed an echidna, an egret, a dove, a whistler, a beetle, a lizard, a pea flower, a red gum, a eucalyptus and a ferry rather than the place, so the count of places with a photo is slightly lower but every one left is of the place. The count barely moves because Commons has no openly licensed photo, taken at the place and named for it, for most of the remaining places: of the 158 promoted places without a photo that have a Wikidata item, 2 have an image and 3 a Commons category, and a sample of the rest have no Commons category under their name at all. Growing further needs a person: reviewed contributions, or open government and tourism galleries whose terms allow commercial reuse, added through curatedPlaces.json after review.

## Summary

|  | Before | After |
| --- | --- | --- |
| Places with at least one photo | 167 of 1192 (14%) | 164 of 1192 (14%) |
| Promoted places (corroborated or reviewed) with a photo | 99 of 259 (38%) | 99 of 259 (38%) |
| Featured (curated, editorial) destinations with a reviewed photo | 24 of 24 (100%) | 24 of 24 (100%) |
| Featured destinations with two or more different views | 11 of 24 | 11 of 24 |
| Places with two or more different photos | 85 | 85 |
| Photos in all (distinct files) | 358 | 357 |

## By region

| Region | Places | With a photo, before | With a photo, after | Promoted with a photo, before | Promoted with a photo, after | 2+ photos, after |
| --- | --- | --- | --- | --- | --- | --- |
| Adelaide & the coast | 150 | 21 of 150 (14%) | 21 of 150 (14%) | 12 of 22 (55%) | 12 of 22 (55%) | 11 |
| Adelaide Hills | 77 | 8 of 77 (10%) | 8 of 77 (10%) | 8 of 23 (35%) | 8 of 23 (35%) | 6 |
| Fleurieu Peninsula | 118 | 17 of 118 (14%) | 17 of 118 (14%) | 13 of 39 (33%) | 13 of 39 (33%) | 10 |
| Barossa & Gawler | 21 | 4 of 21 (19%) | 4 of 21 (19%) | 1 of 2 (50%) | 1 of 2 (50%) | 1 |
| Clare Valley & Mid North | 18 | 3 of 18 (17%) | 3 of 18 (17%) | 1 of 1 (100%) | 1 of 1 (100%) | 0 |
| Yorke Peninsula | 50 | 7 of 50 (14%) | 7 of 50 (14%) | 2 of 9 (22%) | 2 of 9 (22%) | 2 |
| Kangaroo Island | 82 | 16 of 82 (20%) | 14 of 82 (17%) | 6 of 28 (21%) | 6 of 28 (21%) | 9 |
| Murray River & Riverland | 60 | 4 of 60 (7%) | 4 of 60 (7%) | 2 of 15 (13%) | 2 of 15 (13%) | 3 |
| Limestone Coast | 75 | 11 of 75 (15%) | 10 of 75 (13%) | 8 of 26 (31%) | 7 of 26 (27%) | 4 |
| Flinders Ranges | 40 | 14 of 40 (35%) | 13 of 40 (33%) | 5 of 9 (56%) | 5 of 9 (56%) | 8 |
| Eyre Peninsula | 92 | 14 of 92 (15%) | 14 of 92 (15%) | 8 of 35 (23%) | 8 of 35 (23%) | 8 |
| Yarra Valley & Dandenongs (pilot) | 162 | 12 of 162 (7%) | 12 of 162 (7%) | 9 of 16 (56%) | 9 of 16 (56%) | 7 |
| Great Ocean Road (pilot) | 104 | 26 of 104 (25%) | 26 of 104 (25%) | 16 of 23 (70%) | 16 of 23 (70%) | 11 |
| Bali: Ubud & the north (pilot) | 143 | 10 of 143 (7%) | 11 of 143 (8%) | 8 of 11 (73%) | 9 of 11 (82%) | 5 |
| **All** | 1192 | 167 of 1192 (14%) | 164 of 1192 (14%) | 99 of 259 (38%) | 99 of 259 (38%) | 85 |

## By category

| Category | Places | With a photo, before | With a photo, after | Promoted with a photo, after | 2+ photos, after |
| --- | --- | --- | --- | --- | --- |
| lookout | 247 | 38 of 247 (15%) | 36 of 247 (15%) | 1 of 4 (25%) | 19 |
| waterfall | 73 | 19 of 73 (26%) | 19 of 73 (26%) | 14 of 20 (70%) | 8 |
| beach | 168 | 40 of 168 (24%) | 40 of 168 (24%) | 17 of 47 (36%) | 20 |
| reserve | 183 | 60 of 183 (33%) | 59 of 183 (32%) | 58 of 172 (34%) | 31 |
| garden | 6 | 5 of 6 (83%) | 5 of 6 (83%) | 5 of 5 (100%) | 4 |
| heritage | 17 | 4 of 17 (24%) | 4 of 17 (24%) | 3 of 10 (30%) | 3 |
| thrift | 164 | 0 of 164 (0%) | 0 of 164 (0%) | 0 of 0 (–) | 0 |
| cafe | 288 | 0 of 288 (0%) | 0 of 288 (0%) | 0 of 0 (–) | 0 |
| market | 26 | 1 of 26 (4%) | 1 of 26 (4%) | 1 of 1 (100%) | 0 |
| farm | 20 | 0 of 20 (0%) | 0 of 20 (0%) | 0 of 0 (–) | 0 |

## How the photos were matched (after)

| Match | Photos |
| --- | --- |
| category | 139 |
| p18 | 91 |
| nearby | 83 |
| search | 35 |
| item | 9 |

## Licences (after)

| Licence, as Commons reports it | Photos |
| --- | --- |
| CC BY-SA 4.0 | 130 |
| CC BY-SA 3.0 | 97 |
| CC BY 2.0 | 39 |
| CC BY 3.0 | 37 |
| Public domain | 17 |
| CC BY 4.0 | 13 |
| CC BY-SA 2.0 | 13 |
| CC0 | 6 |
| CC BY 2.5 | 3 |
| CC BY-SA 2.0 de | 1 |
| CC BY-SA 2.5 | 1 |

## Featured destinations: views of each

| Destination | Different views, before | After |
| --- | --- | --- |
| Hallett Cove Conservation Park | 5 | 5 |
| Onkaparinga River National Park | 4 | 4 |
| Port Willunga | 1 | 1 |
| Second Valley | 1 | 1 |
| Ingalalla Falls | 1 | 1 |
| Waitpinga Beach | 3 | 3 |
| Horsnell Gully Conservation Park | 1 | 1 |
| Menglers Hill Lookout | 3 | 3 |
| Banyumala Twin Waterfalls | 4 | 4 |
| Bunyeroo Valley Lookout and the Razorback | 2 | 2 |
| Ewens Ponds | 1 | 1 |
| Lake Tamblingan | 2 | 4 |
| Dhilba Guuranda-Innes National Park | 2 | 1 |
| Robe Obelisk | 4 | 4 |
| Little Sahara | 4 | 5 |
| Naracoorte Caves National Park | 1 | 1 |
| Ochre Point, Moana | 1 | 1 |
| Talisker Conservation Park | 1 | 1 |
| Eden Valley Lookout | 1 | 1 |
| Burra Monster Mine | 1 | 1 |
| Ravine des Casoars | 4 | 4 |
| Cape Willoughby Lighthouse | 1 | 2 |
| Hanson Bay | 1 | 1 |
| Canunda National Park | 1 | 1 |

## Honest gaps

- 1028 places still have no photo and show a labelled illustration instead. Most are cafés and op shops (452): Commons rarely holds an openly licensed photo of a small business, and its identity and permission need a person's review, so none is matched automatically.
- 160 promoted places have no photo yet: Commons has no file of them that passes the rules (nothing near enough, or only plants, animals, signs and street scenes), or the lookup was rate-limited this run and a later run will try again.
- "Reviewed" means a person looked at the photo. Photos matched by the rules above are not marked reviewed until someone does (`tools/catalogue/reviews.json`).

### Promoted places still without a photo, by region

- **Adelaide & the coast** (10): Barker Inlet-St Kilda Aquatic Reserve, Blackwood Forest Recreation Park, Encounter Marine Park, Glenthorne National Park, O'Halloran Hill Recreation Park, Scott Creek Conservation Park, Shepherds Hill Recreation Park, St Kilda Beach, St Kilda-Chapman Creek Aquatic Reserve, Sturt Gorge Recreation Park
- **Adelaide Hills** (15): Angove Conservation Park, Chapel Hill Gold Diggings, Christmas Rush Mine, Echunga Mine, Ferguson Conservation Park, Giles Conservation Park, Greenhill Recreation Park, Kangaroo Reef Mine, Kenneth Stirling Conservation Park, Montacute Conservation Park, Mylor Conservation Park, New Rush Mine, Non Pariel Mine, Sugarloaf Hill, Warren Conservation Park
- **Fleurieu Peninsula** (26): Ballaparudda Beach, Basham Beach, Blowhole Beach, Boat Harbor Beach, Boomer Beach, Callawonga Beach, Cox Scrub Conservation Park, Currency Creek Game Reserve, Eric Bonython Conservation Park, Finniss Conservation Park, Knights Beach, Morgan's Beach, Mount Magnificent Conservation Park, Mud Islands Game Reserve, Murray Marine Park, Murray Multiple Use Zone, Myponga Conservation Park, Nangawooka Flora Reserve, Newland Head Conservation Park, Nixon-Skinner Conservation Park, Parsons Beach, Spring Mount Conservation Park, Tunkalilla Beach, Waitpinga Conservation Park, West Island Encounter Bay Aquatic Reserve, Yulte Conservation Park
- **Barossa & Gawler** (1): Hale Conservation Park
- **Yorke Peninsula** (7): Bird Islands Conservation Park, Coobowie Aquatic Reserve, Franklin Harbor Marine Park, Jolly Beach, Macs Beach, Tiddy Widdy Beach, Troubridge Hill Aquatic Reserve
- **Kangaroo Island** (22): American Beach, Beyeria Conservation Park, Brown Beach, Cape Bouguer Wilderness Protection Area, Cape Gantheaume Conservation Park, Cape Gantheaume Wilderness Protection Area, Cape Torrens Wilderness Protection Area, Cygnet Estuary Conservation Park, Dudley Conservation Park, King George Beach, Lashmar Conservation Park, Lesueur Conservation Park, Mount Taylor Conservation Park, Nepean Bay Conservation Park, Parndana Conservation Park, Ravine des Casoars Wilderness Protection Area, Simpson Conservation Park, Smith Beach, Snelling Beach, Southern Kangaroo Island Australian Marine Park, Vivonne Bay Conservation Park, Western Kangaroo Island Australian Marine Park
- **Murray River & Riverland** (13): Bakara Conservation Park, Billiatt Conservation Park, Billiatt Wilderness Protection Area, Cooltong Conservation Park, Loch Luna Game Reserve, Long Island Recreation Park, Maize Island Lagoon Conservation Park, Mantung Conservation Park, Moorook Game Reserve, Peebinga Conservation Park, Poonthie Ruwe Conservation Park, Roonka Conservation Park, Roonka Ruins
- **Limestone Coast** (19): Bangham Conservation Park, Beachport Conservation Park, Bernouilli Conservation Reserve, Big Heath Conservation Park, Bucks Lake Game Reserve, Butcher Gap Conservation Park, Custon Conservation Park, Geltwood Beach, Grass Tree Conservation Park, Guichen Bay Conservation Park, Gum Lagoon Conservation Park, Lake Robe Game Reserve, Little Dip Conservation Park, Lower South East Marine Park, Mary Seymour Conservation Park, Mount Scott Conservation Park, Nene Valley Conservation Park, Pine Hill Soak Conservation Park, Poocher Swamp Game Reserve
- **Flinders Ranges** (4): Lake Torrens National Park, Mount Brown Conservation Park, Nilpena Ediacara National Park, Winninowie Conservation Park
- **Eyre Peninsula** (27): Carappee Hill Conservation Park, Gunyah Beach, Hambidge Wilderness Protection Area, Heggaton Conservation Park, Hincks Wilderness Protection Area, Investigator Marine Park, Kulliparu Conservation Park, Lake Newland Conservation Park, Malgra Conservation Park, Mary Ellis Wreck Beach, Middlecamp Hills Conservation Park, Moody Tank Conservation Park, Morgans Landing, Pinkawillinie Conservation Park, Red Banks Beach, Rudall Conservation Park, Sensation Beach, Seven Mile Beach, Shelly Beach, Sleaford Mere Conservation Park, Tinah Beach, Tucknott Scrub Conservation Park, Venus Bay Conservation Park, Verran Tanks Conservation Park, Western Eyre Marine Park, Wharminda Conservation Park, Yeldulknie Conservation Park
- **Yarra Valley & Dandenongs (pilot)** (7): Avonsleigh Common Bushland Reserve, Burkes Lookout, Mount Toolebewong State Forest, Warranwood Reserve, William Ricketts Sanctuary, Wombolano Park, Yarra State Forest
- **Great Ocean Road (pilot)** (7): Addiscot Beach, Box Canyon Falls, Carisbrook Falls, Gorgeous Falls, Green Chasm Falls, Oren Falls, Station Beach
- **Bali: Ubud & the north (pilot)** (2): Gunung Tapak, Single Waterfall
