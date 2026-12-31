# Curated destinations: process, counts and what is still unverified

Road Less Travelled promotes a small set of genuinely worthwhile places above the wide map. This
document is the process for choosing and checking them, the exact current set, and an honest list
of what has not been verified yet. The data lives in `src/data/curatedPlaces.json` (entries with a
`curation` record); the rules are in `src/core/curated.ts`, `src/services/curation.ts` and the
tests in `src/services/__tests__/curation.test.ts`.

## What a curated destination is

A real, public place that is worth a trip on its own (a waterfall, hidden beach, short walk,
lookout or scenic road, a heritage village, a market) and that is lesser known than the obvious
city attractions, or a well-known place that is still exceptional and easy to miss. Not a suburb,
a car park, a shopping centre or a map pin with nothing known about it. Nothing private,
sensitive or unsafe to reach is curated; places on private land run as attractions say so.

Each entry records:

| Field | What it holds |
| --- | --- |
| `curation.lonlat` | the exact place (the falls, the beach, the lookout), from its OpenStreetMap record where there is one |
| `curation.placeId` | that map record's id (`osm:…`), so the curated record folds into the same card on the map and in the planner |
| `curation.region`, `country` | the featured region (the same regions as the catalogue, plus a New Zealand pilot) |
| `curation.why` | why it is worth going, in our own words (no copied reviews or marketing copy) |
| `curation.access` | fees, closures, tides, seasons and hazards, written as what to check before going |
| `curation.walk` | approximate walk from the car park (distance, minutes, grade), when there is one |
| `curation.evidence[]` | each source, its reference, the date it was checked, and its level (see below) |
| `file`, `photo` | the Wikimedia Commons photo and Commons' own record of it (author, licence, licence link, file page, thumbnail): fetched from the Commons API, never typed by hand |
| `reviewed`, `reviewedBy`, `reviewedAt` | who checked it and when; a development session is named as one, never as a person |

Evidence levels, strongest first: `official` (a parks/council/tourism/operator page), `wikidata`
(an independent record linked from the map), `map` (OpenStreetMap), `photo` (the Commons file,
its camera position and description, and the thumbnail looked at), `knowledge` (the reviewer's
general knowledge, always to be confirmed).

## The process

1. **Choose** a varied shortlist per region: hidden beach, short walk, waterfall, scenic road,
   lookout or picnic spot, heritage village, and an independent café, op shop or market only where
   there is real evidence it is independent and open.
2. **Pin the exact place** to its OpenStreetMap record in the bundled catalogue
   (`src/data/catalogue.json`), and take the coordinates from it. Where there is no record, set the
   coordinates from the photo's camera position and say so in the evidence.
3. **Corroborate** with the Wikidata item the map links to, and the official site where the
   catalogue build confirmed the page answers and names the place.
4. **Find a photo** on Wikimedia Commons: the place's Wikidata image, its Commons category, or a
   file taken close by that names the place. Only CC0, public domain, CC BY or CC BY-SA (as Commons
   reports it), no restrictions (personality rights, trademarks), never NC or ND.
5. **Look at the photo** (a thumbnail, downloaded and viewed): it must show this place, as a
   visitor would see it, without people as the subject, homes, number plates or private land.
   Prefer landscape photos of scenic kinds, which can also lead the Home "Photo of the week".
   Record what the photo shows in the evidence.
6. **Write** why it is worth going and what to check (access, fees, closures, tides, seasons,
   walk length and grade) in our own words.
7. **Record** the evidence with dates and levels, and mark the entry `reviewed` only when steps 2,
   4 and 5 were done. CI then bundles the photo with the app (`tools/curate-photos.mjs bundle`,
   which takes author and licence from Commons again); until then the app shows Commons'
   thumbnail of the same reviewed file.
8. **Re-check** each entry at least yearly, and at once when a member reports it closed or wrong.

Requests to Wikimedia use the User-Agent `RoadLessTravelledCatalogue/1.0` with the project's
repository link, small delays and back-off; no personal emails, no scraping of restricted sites,
no paid APIs.

## How the app uses them

- **Planner** (`src/services/outings.ts`): curated destinations near the start are added to the
  places it considers, fold into their map record, carry their `why` as the reason to go, and rank
  above an otherwise equal map-only place (`CURATED_BONUS` in `src/core/outings.ts`). Their access
  note leads the stop's cautions and the walk is shown. The wider catalogue and the live map stay
  complete: nothing else is hidden.
- **Featured picks and tiers**: a curated entry's reviewed photo counts as a reviewed photo
  (`curatedPhoto` in `src/services/placeGallery.ts`), so Home's "Where to next", the widget and the
  place cards prefer and label it as reviewed.
- **Photo of the week** (`src/core/spotlight.ts`): landscape photos of scenic curated places form
  the editorial rotation for the Home hero, per region, until moderated member photos take over.

## The current set (exact counts)

**27 curated destinations**, all reviewed: 25 in South Australia across 9 regions, 2 in Bali (pilot). Each has an openly licensed Wikimedia Commons photo that was looked at (20 are also in the Photo of the week rotation). They sit alongside 27 older photo-only entries in the same file (10 of them with a reviewed photo).

30 December: Semaphore, Henley and Brighton beaches added for short outings from the coast (their evidence is not in the totals below).

Places still being checked are listed in [STAGING.md](STAGING.md); they are not in the app.

By region and main kind:

| Region | waterfall | beach | lookout | reserve | heritage | Total |
| --- | --- | --- | --- | --- | --- | --- |
| Adelaide & the coast |  | 3 |  | 1 |  | 4 |
| Adelaide Hills |  |  |  | 1 |  | 1 |
| Fleurieu Peninsula | 1 | 3 |  | 2 | 1 | 7 |
| Barossa & Gawler |  |  | 2 |  |  | 2 |
| Clare Valley & Mid North |  |  |  |  | 1 | 1 |
| Yorke Peninsula |  |  |  | 1 |  | 1 |
| Kangaroo Island |  | 2 | 1 |  | 1 | 4 |
| Limestone Coast |  |  | 1 | 3 |  | 4 |
| Flinders Ranges |  |  | 1 |  |  | 1 |
| Bali (pilot) | 1 |  | 1 |  |  | 2 |
| **All** | 2 | 8 | 6 | 8 | 3 | **27** |

Evidence behind them: 26 knowledge, 24 photo, 22 map, 13 wikidata, 3 official records; 22 are pinned to their OpenStreetMap record, 13 to a Wikidata item, and 3 have an official page the catalogue build confirmed names the place.

### Read on their official page, 30 December (late)

40 Australian places in `src/data/worldPicks.json` with `evidence.pick.page`: the page was opened, the map point has a second source, and fee, hours, toilets, dogs and walk time are in our own words. Where the map data already had the place, the pick adds to that entry (one card), and its page facts win over the map's. No new photos: Wikimedia answered 429.

- **Adelaide and the coast**: Waterfall Gully, First Falls, Belair National Park, Marino Conservation Park, Shepherds Hill Recreation Park, Blackwood Forest Recreation Park, Glenthorne National Park, Tennyson Dunes, Glenelg Beach, Kingston Park and Tjilbruke Lookout, Adelaide Gaol, Carrick Hill, Adelaide Botanic Gardens, Wittunga Botanic Gardens, The Banksia Tree, Adelaide Central Markets.
- **Adelaide Hills**: Mount Lofty Summit Lookout, Mount Barker Summit, Laratinga Wetlands, Woorabinda Lake, Mount Lofty Botanic Garden, Totness Recreation Park, Mark Oliphant Conservation Park, The Cedars, Hahndorf, The Organic Market Cafe, FRED Eatery, Springwood Farm Berries.
- **Fleurieu**: Port Noarlunga Jetty, Horseshoe Bay, Hindmarsh Falls, Willunga Farmers Market.
- **New South Wales**: Govetts Leap Lookout, Wattamolla, Minnamurra Rainforest and Falls, Tomaree Head Summit Walk, Evans Lookout, Echo Point Lookout, Princes Rock Lookout, Bradleys Head, Crackneck Point Lookout.

### Second round, 30 December: closer to home

74 more, by the same rules: 46 in South Australia and 28 in New South Wales. Many are ordinary good places a few minutes away: playgrounds, short level paths, seats by the water. Seats, shade, toilets, parking, sealed or level paths and wheelchair use are stated only where the council, park or tourism page states them, and where a page lists no toilets the note says so. Big parks now lead to a checked car park instead of the middle of the park (`gemFinder` measures the drive to it too).

- **Adelaide and the coast**: Old Gum Tree Reserve, Clipper Ship City of Adelaide, Morialta Conservation Park, Cobbler Creek Recreation Park, Anstey Hill Recreation Park, Brownhill Creek Recreation Park, Garden Island Foreshore, Semaphore Beach, Henley Beach, Brighton Jetty, Angus Neill Reserve, Wattle Reserve, Hove, Wigley Reserve, Patawalonga Banks, Partridge House Gardens, Da Costa Reserve, Seaforth Park, Hope Valley Reservoir Reserve, Oaklands Wetland, Onkaparinga River Recreation Park, Jubilee Park Adventure Playground, My Dead Grandpa, Plant 4 Bowden, Petal and Leaf Cafe, Joy of Flora Cafe.
- **Adelaide Hills**: Beerenberg Farm, Steamroller Park, Lions Park, Bridgewater, Carripook Park, Keith Stephenson Park, Byethorne Park, Battunga Park, Macclesfield ANZAC Memorial Gardens, Lobethal Bushland Park, Chookarloo Walk, Kuitpo Forest, Cherry Bomb Cafe, Echunga Trading Co, Carob and Hare.
- **Fleurieu**: Hobart Memorial Lookout, Soldiers Memorial Gardens, Strathalbyn, Morgan’s Vintage, Nangawooka Flora Reserve, Bristow Smith Reserve, Starfish Park, Forktree Road Lookout, Carrickalinga.
- **Barossa**: Herbig Family Tree.
- **New South Wales**: Fairfax Walk, North Head, Arabanoo Lookout, Bungoona Lookout, Hawkesbury Lookout, Gordon Falls Lookout, Wentworth Falls Lake Reserve, Mount Blackheath Lookout, Mount Keira Lookout, Robertson Lookout, Mount Keira, Byarong Park, Mount Kembla Lookout, Belmore Basin, Wollongong Harbour, Wollongong Botanic Garden, Bald Hill Lookout, Sublime Point Lookout, Bulli Tops, Hill 60 Lookout, Port Kembla, Austinmer Beach, Jamberoo Lookout, Kiama Lighthouse and Blowhole Point, Saddleback Mountain Lookout, Fort Scratchley, Nobbys Lighthouse, King Edward Park, Newcastle Memorial Walk, Blackbutt Reserve, Yuelarbah Track, Glenrock, Grannies Pool, Blacksmiths, Warners Bay Foreshore Sculpture Trail.

The second Route 31 drive added in the first round was a copy of one already in the app, so it is gone; the older one now says it hasn't been driven with the app.

### Third round, 30 December: hidden corners of the Hills and down south

22 by the same rules, all in South Australia (20 new, and Aldinga Scrub and Mount Crawford Forest now read on an official page). No photo requests this round. Each note gives dogs, facilities, fire closures and an unsealed last stretch only where an official page states them.

- **Fleurieu**: Mount Magnificent, Cox Scrub and Bullock Hill Conservation Parks, Hindmarsh Valley National Park, Mount Bold Reservoir Lookout, Myponga Reservoir Reserve, Chapel Hill Picnic Ground, Aldinga Scrub (now Wangkuntila–Aldinga), Morgan's Beach, Tunkalilla Beach, Myponga Beach, Rapid Bay, Goolwa Beach, Glacier Rock, Starfish Hill viewing area.
- **Barossa and north**: Hale and Sandy Creek Conservation Parks, Barossa Goldfields Trail, Mount Crawford Forest, Kapunda Mine, Davidson Reserve.
- **Adelaide**: St Kilda shorebirds (Adelaide International Bird Sanctuary).
- **Tunkalilla Beach** has a very steep unsealed road that its page allows for ordinary cars only in dry weather, so the finder offers it only when four-wheel drive is chosen.
- **Checked curated destinations**: Horsnell Gully, Onkaparinga River National Park and Menglers Hill now have an official page, a car park and corrected walks.

**Closures (`src/data/closures.json`, read 30 December 2026):** Talisker is shut until further notice. Deep Creek is partly closed: the waterfall, the Deep Creek Circuit and Aaron Creek are shut, while Stringybark Campground, the Stringybark Loop and the Forest Circuit are open (an earlier version of this file said most of the park was shut, which was wrong). About twenty other South Australian parks are closed, partly closed, closed for a season or closed on set nights. Each entry has its reason, its official page and the day it was read.

A closed place stays on the map, in search, in Discover and on boards, with its photo, a plain note (`src/components/ClosedNote.tsx`) and two or three open places near it. Nothing suggests it: not the finder, planner, widget or photo of the week. "Take me there" shows the note first. An entry never expires by itself; after 60 days the card says to check it's open before going.

`node tools/catalogue/closures-check.mjs` re-reads the notices and lists what changed, for a person to act on. It never edits the list. New South Wales, New Zealand and Norway load their alerts separately and can't be read by it, so 104 of those pages have to be opened by hand; their cards say that alerts change daily.

**Unsealed and forest drives**: Brachina Gorge, Westall Way Loop, Wallingat, Way Way Creek, Myrtle Scrub, Moonpar, plus Coast to the Highlands (surface not stated). None has been driven with the app. Unsealed ones are left out of "Everyday car" plans. No official page that opens names an unsealed scenic drive in the Adelaide Hills or Fleurieu; the dirt roads near Adelaide come from the map instead (next). Still waiting: Route 50 (Goolwa) and the Barossa Heritage Drive (no list of stops), Narrung and Lake Albert Loop (no length), Sherwood Forest Drive (part of its route isn't clear on the map).

**Dirt roads near Adelaide** (`src/data/dirtRoads.ts`, 18, read 31 December 2026): Kara said six, none near Adelaide, wasn't good enough.
- **Source:** OpenStreetMap's own data, as the OpenFreeMap copy of 27 December 2026 has it (2,563 tiles opened, address in the file). Every 150 m along each named road: its class, its surface, any access limit, and how much is through mapped trees. One, Mawson Road, is also in Adelaide Hills Council's unsealed roads programmes for 2021-22 and 2023-24.
- **In:** classed minor or tertiary for its whole length (what the map calls a road, not a track or a service road), no access limit marked, mostly marked unpaved, starting within about 90 minutes of Adelaide by the app's own estimate, and something the map shows to go for. The percent unsealed is said on each, and so is any part with no surface marked.
- **What the map can't show:** a new gate, a closure, how steep or rough it is, or a "four-wheel drive only" mark (the tiles leave it out). Each page says first that nobody has driven it and that steepness, roughness and whether an ordinary car is fine are not known (`driven` in the file takes those words away), then to check conditions, and again after rain. 📋 A person should drive them.
- **Left out:** Scenic Road (part marked private), Razorback Road (only 38% unsealed), Old Sellicks Hill Road, Adams Gully and Snake Gully (partly tracks), Checker Hill, Martin Hill and Peters Creek (sealed), Tapanappa (beside Deep Creek, closed after fire), Chaunceys Line and Signal Flat (straight, with nothing on the map to go for).
- **Couldn't be opened:** the state's road data and most council sites, so no other council has confirmed any of them.
- **Pictures:** no photos were looked for. Each shows its own shape on the map, drawn on the phone.

### Waiting (asked for by the family, 30 December)

- **Garden Island boardwalk, Port Adelaide**: the island's foreshore is in the app; the boardwalk is not, because no official page about it can be opened. Never suggest the restricted parts of Torrens Island.
- **Windy Point**: only the restaurant's page opened. The council site answers with a robot check.
- **Glenelg Jetty**: should be back in use after the repairs. The council's New Year notice shuts it from 12 pm on 31 December and reopens it by 4 am on 1 January 2027. The Glenelg Beach card no longer says it is closed.
- **Semaphore Jetty**: whether all of it is open isn't confirmed; the Semaphore Beach card says so.
- **Old Norton Summit Road**: no official page found on a site that opens, and it needs a checked point on the road itself, or maps would send people up the main road instead.
- Mount Lofty Summit and Mount Barker Summit are now in (above), without new photos.
- The other waiting places, with what each one is missing, are in [STAGING.md](STAGING.md).

### Every curated destination

| Destination | Region | Kind | Walk | Photo (author, licence) | Evidence | Checked |
| --- | --- | --- | --- | --- | --- | --- |
| Hallett Cove Conservation Park | Adelaide & the coast | reserve/heritage/lookout | 2.2 km, moderate | [Hallett Cove Sugarloaf (48927310358).jpg](https://commons.wikimedia.org/wiki/File:Hallett_Cove_Sugarloaf_(48927310358).jpg) (Luke Anderson from Adelaide, Australia, CC BY 2.0) | knowledge, map, official, photo, wikidata | 2026-12-24 |
| Horsnell Gully Conservation Park | Adelaide Hills | reserve/heritage | 2 km, hard | [Horsnell Gully.JPG](https://commons.wikimedia.org/wiki/File:Horsnell_Gully.JPG) (Foraminifera, CC BY-SA 3.0) | official, knowledge, map, photo, wikidata | 2026-12-30 |
| Ingalalla Falls | Fleurieu Peninsula | waterfall | 0.6 km, easy | [Ingalalla Waterfalls.jpg](https://commons.wikimedia.org/wiki/File:Ingalalla_Waterfalls.jpg) (GGrudge, CC BY 2.0) | knowledge, map, photo, wikidata | 2026-12-24 |
| Ochre Point, Moana | Fleurieu Peninsula | reserve/beach/lookout | – | [Moana-Ochre-point-0857.jpg](https://commons.wikimedia.org/wiki/File:Moana-Ochre-point-0857.jpg) (Vmenkov, CC BY-SA 3.0) | knowledge, map, photo, wikidata | 2026-12-24 |
| Onkaparinga River National Park | Fleurieu Peninsula | reserve/lookout | 2.5 km, moderate | [Onkaparinga NP river.JPG](https://commons.wikimedia.org/wiki/File:Onkaparinga_NP_river.JPG) (Diceman, CC BY-SA 3.0) | official, knowledge, map, photo, wikidata | 2026-12-30 |
| Port Willunga | Fleurieu Peninsula | beach/heritage | – | [Port Willunga Old Jetty Sunset.jpg](https://commons.wikimedia.org/wiki/File:Port_Willunga_Old_Jetty_Sunset.jpg) (Nolham, CC BY-SA 4.0) | knowledge, photo | 2026-12-24 |
| Second Valley | Fleurieu Peninsula | beach | – | [Second Valley Beach (50074386452).jpg](https://commons.wikimedia.org/wiki/File:Second_Valley_Beach_(50074386452).jpg) (Luke Anderson from Adelaide, Australia, CC BY 2.0) | knowledge, photo | 2026-12-24 |
| Talisker Conservation Park (closed, not suggested) | Fleurieu Peninsula | heritage/reserve | 1.5 km, moderate | [Talisker Conservation Park open cut.JPG](https://commons.wikimedia.org/wiki/File:Talisker_Conservation_Park_open_cut.JPG) (Foraminifera, CC BY-SA 3.0) | official, knowledge, map, photo, wikidata | 2026-12-30 |
| Waitpinga Beach | Fleurieu Peninsula | beach | – | [Waitpinga Beach, early evening, looking east, Jan 2012.](https://commons.wikimedia.org/wiki/File:Waitpinga_Beach,_early_evening,_looking_east,_Jan_2012.jpg) (DarrylLawson, CC BY-SA 3.0) | knowledge, map, photo, wikidata | 2026-12-24 |
| Eden Valley Lookout | Barossa & Gawler | lookout | – | [Eden Valley Lookout.jpg](https://commons.wikimedia.org/wiki/File:Eden_Valley_Lookout.jpg) (Jeff Marquis, CC BY 2.0) | knowledge, map, photo | 2026-12-24 |
| Menglers Hill Lookout | Barossa & Gawler | lookout | – | [Afternoon light, Menglers Hill Lookout, Barossa Valley,](https://commons.wikimedia.org/wiki/File:Afternoon_light,_Menglers_Hill_Lookout,_Barossa_Valley,_South_Australia_(6178264796).jpg) (Rexness, CC BY-SA 2.0) | official, knowledge, map, photo | 2026-12-30 |
| Burra Monster Mine | Clare Valley & Mid North | heritage/lookout | – | [Burra Monster Mine, Burra, South Australia.jpg](https://commons.wikimedia.org/wiki/File:Burra_Monster_Mine,_Burra,_South_Australia.jpg) (Rabogna, CC BY-SA 4.0) | knowledge, map, photo | 2026-12-24 |
| Dhilba Guuranda-Innes National Park | Yorke Peninsula | reserve/beach/heritage | – | [Innes National Park.jpg](https://commons.wikimedia.org/wiki/File:Innes_National_Park.jpg) (Foraminifera, CC BY-SA 3.0) | knowledge, map, official, photo, wikidata | 2026-12-24 |
| Cape Willoughby Lighthouse | Kangaroo Island | heritage/lookout | – | [Cape Willoughby Light.jpg](https://commons.wikimedia.org/wiki/File:Cape_Willoughby_Light.jpg) (mrpbps, CC BY 2.0) | knowledge, map, photo, wikidata | 2026-12-24 |
| Hanson Bay | Kangaroo Island | beach | – | [Hanson Bay, Kangaroo Island.jpg](https://commons.wikimedia.org/wiki/File:Hanson_Bay,_Kangaroo_Island.jpg) (Drmobs, CC BY-SA 4.0) | knowledge, map, photo | 2026-12-24 |
| Little Sahara | Kangaroo Island | lookout | – | [Little Sahara (147321121).jpeg](https://commons.wikimedia.org/wiki/File:Little_Sahara_(147321121).jpeg) (Deborah Pickett, CC BY 3.0) | knowledge, map, photo | 2026-12-24 |
| Ravine des Casoars | Kangaroo Island | beach/reserve | 7.0 km, moderate | [Ravine Des Casoars - panoramio - Wikipedian.jpg](https://commons.wikimedia.org/wiki/File:Ravine_Des_Casoars_-_panoramio_-_Wikipedian.jpg) (Wikipedian, CC BY-SA 3.0) | knowledge, map, photo | 2026-12-24 |
| Canunda National Park | Limestone Coast | reserve/beach | – | [Mounce & Battye Rocks. Canunda National Park. South Aus](https://commons.wikimedia.org/wiki/File:Mounce_%26_Battye_Rocks._Canunda_National_Park._South_Australia.JPG) (Trotts, CC BY-SA 4.0) | knowledge, map, photo, wikidata | 2026-12-24 |
| Ewens Ponds | Limestone Coast | reserve | – | [Ewens Ponds.jpg](https://commons.wikimedia.org/wiki/File:Ewens_Ponds.jpg) (Luridation, CC BY-SA 4.0) | knowledge, map, official, photo, wikidata | 2026-12-24 |
| Naracoorte Caves National Park | Limestone Coast | reserve/heritage | – | [Naracoorte Caves National Park 1.jpg](https://commons.wikimedia.org/wiki/File:Naracoorte_Caves_National_Park_1.jpg) (Feral Arts, CC BY 2.0) | knowledge, map, photo, wikidata | 2026-12-24 |
| Robe Obelisk | Limestone Coast | lookout/heritage | 1.5 km, easy | [View of Robe coastline and Obelisk 20230214 2.jpg](https://commons.wikimedia.org/wiki/File:View_of_Robe_coastline_and_Obelisk_20230214_2.jpg) (DXR, CC BY-SA 4.0) | knowledge, map, photo | 2026-12-24 |
| Bunyeroo Valley Lookout and the Razorback | Flinders Ranges | lookout/scenic | – | [Bunyeroo Valley Lookout, Ikara-Flinders Ranges National](https://commons.wikimedia.org/wiki/File:Bunyeroo_Valley_Lookout,_Ikara-Flinders_Ranges_National_Park.jpg) (Afisch80, CC BY-SA 4.0) | knowledge, map, photo | 2026-12-24 |
| Banyumala Twin Waterfalls | Bali (pilot) | waterfall | 1.0 km, moderate | [Banyumala Waterfall.jpg](https://commons.wikimedia.org/wiki/File:Banyumala_Waterfall.jpg) (Made agus devayana, CC BY-SA 4.0) | knowledge, map, photo, wikidata | 2026-12-24 |
| Lake Tamblingan | Bali (pilot) | lookout/reserve | – | [Golden Sky At Tamblingan Lake (69070945).jpeg](https://commons.wikimedia.org/wiki/File:Golden_Sky_At_Tamblingan_Lake_(69070945).jpeg) (Goes Sena, CC BY 3.0) | knowledge, map, photo | 2026-12-24 |

## Examples

- **Second Valley** (Fleurieu Peninsula, beach): a tiny cove with a short jetty, rock pools and
  sheltered clear water. Photo: aerial view of the cove and jetty, *Second Valley Beach
  (50074386452).jpg* by Luke Anderson from Adelaide, Australia, CC BY 2.0, via Wikimedia Commons
  (camera position about 330 m from the jetty, from the air). Evidence: Commons record and thumbnail checked
  2026-12-24; reviewer's knowledge for access. No map record linked yet.
- **Dhilba Guuranda-Innes National Park** (Yorke Peninsula): the wreck on Ethel Beach, the old
  gypsum town of Inneston and cliff-top lookouts. Photo: the park road winding towards limestone
  cliffs and a lighthouse, *Innes National Park.jpg* by Foraminifera, CC BY-SA 3.0. Evidence:
  OpenStreetMap record osm:r541798 and Wikidata Q1234100 (catalogue build 2026-12-24); the
  official park page (parks.sa.gov.au) answered and named the park in the catalogue build's
  automated check on 2026-12-24; photo viewed 2026-12-24.
- **Banyumala Twin Waterfalls** (Bali pilot): two falls side by side into a jungle pool above
  Lovina. Photo: *Banyumala Waterfall.jpg* by Made agus devayana, CC BY-SA 4.0 (the Wikidata
  item's own image). Evidence: osm:n4423304495, Wikidata Q56392780, photo viewed 2026-12-24.
- **Bunyeroo Valley Lookout and the Razorback** (Flinders Ranges): the gravel road along the
  Razorback ridge towards the ABC Range. Photo: *Bunyeroo Valley Lookout, Ikara-Flinders Ranges
  National Park.jpg* by Afisch80, CC BY-SA 4.0, camera 70 m from the lookout's map record
  (osm:n432482333). The entry was moved from the Razorback Lookout record (950 m away) to the
  lookout the photo was actually taken from.

## What is still unverified, and what was rejected

- **Official pages were not read.** This environment cannot reach parks, council or tourism
  sites (only Wikimedia, Wikidata and a few developer hosts). Access, fee, season and walk notes
  are the reviewer's general knowledge, written as "check before going", and every entry says so
  in its evidence. Three entries (Hallett Cove, Innes, Ewens Ponds) have an official page that the
  catalogue build confirmed answers and names the place; that is a link check, not a reading.
  Before these are promoted in a public release, a person should confirm each against its
  official page (NPWS SA, the council or the operator) and record the date.
- **Wikidata was not re-fetched** (rate-limited throughout this session); Wikidata ids come from
  the map records in the bundled catalogue build of 2026-12-24.
- **Walk lengths and times are approximate** and from general knowledge, not measured.
- **Places without a map record** (Second Valley, Port Willunga) have coordinates from the reviewer and the photo's camera position; match them
  to OpenStreetMap records in the next catalogue build.
- **Not yet curated, because no suitable photo could be checked in this session** (Wikimedia
  rate-limited the session's network for hours, so only some thumbnails could be downloaded):
  40 write-ups are ready in `tools/catalogue/curation-pending.json` (not used by the app),
  including Hindmarsh Falls, Deep Creek Waterfall, Blowhole Beach, Rapid Bay, Port Noarlunga
  Reef, Stokes Bay, Little Blue Lake, Blue Lake, Alligator Gorge, Brachina Gorge, Kanyaka Station,
  Kaiserstuhl, Spring Gully, Mintaro, Big Bend on the Murray, Coffin Bay, Sekumpul, Jatiluwih,
  Campuhan Ridge, Willunga Farmers Market (whose own site did not pass the catalogue's automated
  check) and the New Zealand pilot. Each needs its photo looked at (`tools/curate-photos.mjs
  discover`) and the facts confirmed before it moves into `src/data/curatedPlaces.json`.
- **No second international pilot yet**: the New Zealand write-ups are ready but none of their
  photos could be fetched, so only Bali is curated outside Australia.
- **Rejected photos**: a truck carrying Edithburgh's old jetty pylons; a Marino panorama that is
  mostly suburban rooftops; a Remarkable Rocks "lookout panorama" in which the rocks can't be
  seen; open water off Vivonne Bay that could be anywhere; a Spring Gully photo with no
  machine-readable author. None of these places is curated with those photos.
- **No independent cafés, op shops or farm gates** are curated yet: without the operator's site
  or another source this session could read, "independent and open" can't be shown.
