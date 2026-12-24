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

CURATION_COUNTS_PLACEHOLDER
