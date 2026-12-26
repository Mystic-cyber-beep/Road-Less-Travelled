# Discovery catalogue coverage (built 2026-12-26)

Exact counts from `src/data/catalogue.json`, produced by `tools/catalogue/ingest.ts` (photos and the merge rules can be refreshed on their own with `tools/catalogue/photos-run.ts`). Candidates are map entries that passed the app's rules; corroborated ones are also in Wikidata or Wikipedia; reviewed ones were checked for this app. Pilot regions (outside South Australia) are not claimed as verified.

## Photo coverage: before and after this build

A photo here is an openly licensed Wikimedia Commons file (CC0, public domain, CC BY or CC BY-SA, as Commons reports it) tied to the exact place by its Wikidata item's own image, by its Commons category with the place named in the file, or by being taken close by with the place named in the file. No stock or generated images. "Reviewed" photos were looked at by a person (tools/catalogue/reviews.json); the rest are matched by those rules only.

|  | Before | After |
| --- | --- | --- |
| Catalogue places (one per destination) | 2334 | 2334 |
| Places with at least one photo | 271 (12%) | 280 (12%) |
| Corroborated/reviewed (promoted) places | 489 | 489 |
| Promoted places with a photo | 199 (41%) | 208 (43%) |
| South Australian places with a photo | 115 of 785 | 115 of 785 |
| Nature places (not businesses) with a photo | 267 of 1370 | 276 of 1370 |
| Places with more than one photo | 91 | 116 |
| Photos in all | 472 | 546 |
| Photos reviewed by a person | 0 | 0 |

### The places named after the Samsung review

| Place | Catalogue entry | Photos before | Photos after | How matched |
| --- | --- | --- | --- | --- |
| Semaphore Park Beach | osm:w75687584 | 0 | 0 | – |
| West Lakes Shore Beach | osm:w75687585 | 1 | 1 | search |
| Tennyson Beach | osm:w75687586 | 0 | 0 | – |
| Semaphore Jetty | osm:w29222191 | 4 | 4 | item, category |
| Largs Bay Jetty | osm:w29222198 | 1 | 1 | nearby |
| Grange Jetty | part of Grange Beach | 2 | 2 | nearby, search |
| Grange Beach | osm:w23173471 | 2 | 2 | nearby, search |
| Henley Beach Jetty | part of Henley Beach | 3 | 3 | p18, category |
| Henley Beach | osm:r9095868 | 3 | 3 | p18, category |
| Brighton Jetty | osm:w29222096 | 6 | 6 | nearby, search |
| Glenelg Jetty | osm:w29222079 | 1 | 1 | nearby |
| Greenfields Wetlands | osm:r1530651 | 1 | 1 | search |

## By region and tier

| Region | Total | Reviewed | Corroborated | Candidate | Openly licensed photo | Photo reviewed | Official site checked |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Adelaide & the coast | 150 | 0 | 22 | 128 | 21 | 0 | 60 |
| Adelaide Hills | 77 | 0 | 23 | 54 | 8 | 0 | 11 |
| Fleurieu Peninsula | 118 | 0 | 39 | 79 | 17 | 0 | 12 |
| Barossa & Gawler | 21 | 0 | 2 | 19 | 4 | 0 | 2 |
| Clare Valley & Mid North | 19 | 0 | 1 | 18 | 3 | 0 | 1 |
| Yorke Peninsula | 50 | 0 | 9 | 41 | 7 | 0 | 4 |
| Kangaroo Island | 81 | 0 | 28 | 53 | 14 | 0 | 3 |
| Murray River & Riverland | 61 | 0 | 15 | 46 | 4 | 0 | 3 |
| Limestone Coast | 76 | 0 | 26 | 50 | 10 | 0 | 4 |
| Flinders Ranges | 40 | 0 | 9 | 31 | 13 | 0 | 5 |
| Eyre Peninsula | 92 | 0 | 35 | 57 | 14 | 0 | 4 |
| Yarra Valley & Dandenongs (pilot) | 162 | 0 | 16 | 146 | 12 | 0 | 33 |
| Great Ocean Road (pilot) | 104 | 0 | 23 | 81 | 26 | 0 | 2 |
| Bali: Ubud & the north (pilot) | 143 | 0 | 11 | 132 | 11 | 0 | 4 |
| Blue Mountains (pilot) | 147 | 0 | 28 | 119 | 13 | 0 | 15 |
| Hobart & kunanyi/Mt Wellington (pilot) | 171 | 0 | 33 | 138 | 14 | 0 | 20 |
| Sunshine Coast & hinterland (pilot) | 162 | 0 | 32 | 130 | 14 | 0 | 17 |
| Margaret River (pilot) | 60 | 0 | 17 | 43 | 7 | 0 | 7 |
| Queenstown, Arrowtown & Wānaka (pilot) | 77 | 0 | 14 | 63 | 4 | 0 | 22 |
| Coromandel Peninsula (pilot) | 81 | 0 | 20 | 61 | 5 | 0 | 3 |
| Dolomites: Val Gardena to Cortina (pilot) | 80 | 0 | 21 | 59 | 18 | 0 | 11 |
| Cinque Terre & Portovenere (pilot) | 87 | 0 | 22 | 65 | 13 | 0 | 5 |
| Split, Trogir & Omiš (pilot) | 161 | 0 | 26 | 135 | 21 | 0 | 7 |
| Plitvice Lakes (pilot) | 20 | 0 | 4 | 16 | 3 | 0 | 2 |
| Lofoten (pilot) | 58 | 0 | 9 | 49 | 3 | 0 | 9 |
| Geirangerfjord (pilot) | 36 | 0 | 4 | 32 | 1 | 0 | 1 |
| **All** | 2334 | 0 | 489 | 1845 | 280 | 0 | 267 |

## By region and kind

| Region | lookout | waterfall | beach | reserve | garden | heritage | thrift | cafe | market | farm |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Adelaide & the coast | 9 | 0 | 11 | 18 | 2 | 1 | 45 | 60 | 4 | 0 |
| Adelaide Hills | 9 | 0 | 0 | 17 | 1 | 7 | 12 | 25 | 0 | 6 |
| Fleurieu Peninsula | 18 | 3 | 31 | 22 | 0 | 0 | 16 | 25 | 3 | 0 |
| Barossa & Gawler | 3 | 0 | 0 | 2 | 0 | 1 | 8 | 6 | 1 | 0 |
| Clare Valley & Mid North | 8 | 0 | 0 | 1 | 0 | 2 | 4 | 4 | 0 | 0 |
| Yorke Peninsula | 8 | 0 | 24 | 9 | 0 | 0 | 7 | 2 | 0 | 0 |
| Kangaroo Island | 25 | 1 | 26 | 23 | 0 | 0 | 1 | 5 | 0 | 0 |
| Murray River & Riverland | 18 | 1 | 1 | 16 | 1 | 1 | 12 | 8 | 0 | 3 |
| Limestone Coast | 25 | 0 | 11 | 25 | 0 | 0 | 6 | 9 | 0 | 0 |
| Flinders Ranges | 25 | 3 | 0 | 7 | 0 | 1 | 1 | 3 | 0 | 0 |
| Eyre Peninsula | 25 | 1 | 28 | 24 | 0 | 0 | 12 | 2 | 0 | 0 |
| Yarra Valley & Dandenongs (pilot) | 25 | 14 | 0 | 15 | 1 | 1 | 37 | 60 | 2 | 7 |
| Great Ocean Road (pilot) | 25 | 25 | 26 | 2 | 1 | 0 | 5 | 19 | 1 | 0 |
| Bali: Ubud & the north (pilot) | 25 | 25 | 9 | 2 | 0 | 3 | 0 | 60 | 15 | 4 |
| Blue Mountains (pilot) | 25 | 25 | 2 | 19 | 0 | 8 | 28 | 40 | 0 | 0 |
| Hobart & kunanyi/Mt Wellington (pilot) | 16 | 10 | 40 | 9 | 0 | 2 | 30 | 60 | 3 | 1 |
| Sunshine Coast & hinterland (pilot) | 25 | 10 | 34 | 25 | 0 | 0 | 22 | 38 | 5 | 3 |
| Margaret River (pilot) | 11 | 1 | 19 | 11 | 0 | 1 | 3 | 12 | 0 | 2 |
| Queenstown, Arrowtown & Wānaka (pilot) | 25 | 6 | 6 | 1 | 1 | 1 | 4 | 29 | 2 | 2 |
| Coromandel Peninsula (pilot) | 18 | 3 | 36 | 1 | 0 | 0 | 6 | 14 | 1 | 2 |
| Dolomites: Val Gardena to Cortina (pilot) | 25 | 18 | 1 | 6 | 0 | 8 | 1 | 17 | 2 | 2 |
| Cinque Terre & Portovenere (pilot) | 12 | 1 | 29 | 5 | 0 | 15 | 0 | 22 | 3 | 0 |
| Split, Trogir & Omiš (pilot) | 20 | 0 | 40 | 1 | 1 | 18 | 2 | 60 | 15 | 4 |
| Plitvice Lakes (pilot) | 3 | 12 | 0 | 1 | 0 | 1 | 0 | 3 | 0 | 0 |
| Lofoten (pilot) | 10 | 7 | 8 | 9 | 0 | 0 | 0 | 22 | 0 | 2 |
| Geirangerfjord (pilot) | 10 | 20 | 0 | 4 | 0 | 0 | 0 | 2 | 0 | 0 |
| **All** | 448 | 186 | 382 | 275 | 8 | 71 | 262 | 607 | 57 | 38 |

One entry per destination: 82 entries fold in other map records of the same place (their ids are kept as aliases), and 5 carry related points (a jetty on its beach) with their own positions.

Chains and fast food are left out of op-shop, café, market and farm-gate entries (brand tags plus a maintained list). Leaving them out does not make the rest "independent": that label needs a reviewer's source.
