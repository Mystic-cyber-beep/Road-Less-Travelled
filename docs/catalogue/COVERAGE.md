# Discovery catalogue coverage (built 2026-12-24)

Exact counts from `src/data/catalogue.json`, produced by `tools/catalogue/ingest.ts` (photos and the merge rules can be refreshed on their own with `tools/catalogue/photos-run.ts`). Candidates are map entries that passed the app's rules; corroborated ones are also in Wikidata or Wikipedia; reviewed ones were checked for this app. Pilot regions (outside South Australia) are not claimed as verified.

## Photo coverage: before and after this build

A photo here is an openly licensed Wikimedia Commons file (CC0, public domain, CC BY or CC BY-SA, as Commons reports it) tied to the exact place by its Wikidata item's own image, by its Commons category with the place named in the file, or by being taken close by with the place named in the file. No stock or generated images. "Reviewed" photos were looked at by a person (tools/catalogue/reviews.json); the rest are matched by those rules only.

|  | Before | After |
| --- | --- | --- |
| Catalogue places (one per destination) | 1192 | 1192 |
| Places with at least one photo | 167 (14%) | 164 (14%) |
| Corroborated/reviewed (promoted) places | 259 | 259 |
| Promoted places with a photo | 99 (38%) | 99 (38%) |
| South Australian places with a photo | 119 of 783 | 115 of 783 |
| Nature places (not businesses) with a photo | 166 of 694 | 163 of 694 |
| Places with more than one photo | 85 | 85 |
| Photos in all | 358 | 357 |
| Photos reviewed by a person | 0 | 0 |

### The places named after the Samsung review

| Place | Catalogue entry | Photos before | Photos after | How matched |
| --- | --- | --- | --- | --- |
| Semaphore Park Beach | osm:w75687584 | 0 | 0 | – |
| West Lakes Shore Beach | osm:w75687585 | 1 | 1 | search |
| Tennyson Beach | osm:w75687586 | 0 | 0 | – |
| Semaphore Jetty | osm:w29222191 | 1 | 4 | item, category |
| Largs Bay Jetty | osm:w29222198 | 1 | 1 | nearby |
| Grange Jetty | part of Grange Beach | 1 | 1 | nearby |
| Grange Beach | osm:w23173471 | 1 | 1 | nearby |
| Henley Beach Jetty | part of Henley Beach | 3 | 3 | p18, category |
| Henley Beach | osm:n250734877 | 3 | 3 | p18, category |
| Brighton Jetty | osm:w29222096 | 4 | 4 | nearby |
| Glenelg Jetty | osm:w29222079 | 1 | 1 | nearby |
| Greenfields Wetlands | osm:r1530651 | 1 | 1 | search |

## By region and tier

| Region | Total | Reviewed | Corroborated | Candidate | Openly licensed photo | Photo reviewed | Official site checked |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Adelaide & the coast | 150 | 0 | 22 | 128 | 21 | 0 | 61 |
| Adelaide Hills | 77 | 0 | 23 | 54 | 8 | 0 | 11 |
| Fleurieu Peninsula | 118 | 0 | 39 | 79 | 17 | 0 | 13 |
| Barossa & Gawler | 21 | 0 | 2 | 19 | 4 | 0 | 2 |
| Clare Valley & Mid North | 18 | 0 | 1 | 17 | 3 | 0 | 1 |
| Yorke Peninsula | 50 | 0 | 9 | 41 | 7 | 0 | 4 |
| Kangaroo Island | 82 | 0 | 28 | 54 | 14 | 0 | 3 |
| Murray River & Riverland | 60 | 0 | 15 | 45 | 4 | 0 | 3 |
| Limestone Coast | 75 | 0 | 26 | 49 | 10 | 0 | 4 |
| Flinders Ranges | 40 | 0 | 9 | 31 | 13 | 0 | 5 |
| Eyre Peninsula | 92 | 0 | 35 | 57 | 14 | 0 | 4 |
| Yarra Valley & Dandenongs (pilot) | 162 | 0 | 16 | 146 | 12 | 0 | 40 |
| Great Ocean Road (pilot) | 104 | 0 | 23 | 81 | 26 | 0 | 4 |
| Bali: Ubud & the north (pilot) | 143 | 0 | 11 | 132 | 11 | 0 | 4 |
| **All** | 1192 | 0 | 259 | 933 | 164 | 0 | 159 |

## By region and kind

| Region | lookout | waterfall | beach | reserve | garden | heritage | thrift | cafe | market | farm |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Adelaide & the coast | 9 | 0 | 11 | 18 | 2 | 1 | 45 | 60 | 4 | 0 |
| Adelaide Hills | 9 | 0 | 0 | 17 | 1 | 7 | 12 | 25 | 0 | 6 |
| Fleurieu Peninsula | 18 | 3 | 31 | 22 | 0 | 0 | 16 | 25 | 3 | 0 |
| Barossa & Gawler | 3 | 0 | 0 | 2 | 0 | 1 | 8 | 6 | 1 | 0 |
| Clare Valley & Mid North | 7 | 0 | 0 | 1 | 0 | 2 | 4 | 4 | 0 | 0 |
| Yorke Peninsula | 8 | 0 | 24 | 9 | 0 | 0 | 7 | 2 | 0 | 0 |
| Kangaroo Island | 25 | 1 | 27 | 23 | 0 | 0 | 1 | 5 | 0 | 0 |
| Murray River & Riverland | 18 | 1 | 1 | 16 | 1 | 1 | 11 | 8 | 0 | 3 |
| Limestone Coast | 25 | 0 | 11 | 25 | 0 | 0 | 5 | 9 | 0 | 0 |
| Flinders Ranges | 25 | 3 | 0 | 7 | 0 | 1 | 1 | 3 | 0 | 0 |
| Eyre Peninsula | 25 | 1 | 28 | 24 | 0 | 0 | 12 | 2 | 0 | 0 |
| Yarra Valley & Dandenongs (pilot) | 25 | 14 | 0 | 15 | 1 | 1 | 37 | 60 | 2 | 7 |
| Great Ocean Road (pilot) | 25 | 25 | 26 | 2 | 1 | 0 | 5 | 19 | 1 | 0 |
| Bali: Ubud & the north (pilot) | 25 | 25 | 9 | 2 | 0 | 3 | 0 | 60 | 15 | 4 |
| **All** | 247 | 73 | 168 | 183 | 6 | 17 | 164 | 288 | 26 | 20 |

One entry per destination: 4 entries fold in other map records of the same place (their ids are kept as aliases), and 4 carry related points (a jetty on its beach) with their own positions.

Chains and fast food are left out of op-shop, café, market and farm-gate entries (brand tags plus a maintained list). Leaving them out does not make the rest "independent": that label needs a reviewer's source.
