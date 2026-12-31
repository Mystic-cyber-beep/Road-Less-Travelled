# Where the road map comes from: a choice for launch

Written 30 December 2026. **The prices were read from search summaries, because the pages themselves couldn't be opened from the build machine. Open each link and check before paying anything.** Nothing was signed up for, bought or chosen.

## The problem in one paragraph

The app draws its map from one place, and gets the *road details* (which street joins which, one-ways, banned turns) from another: free servers run by volunteers. They are used to work out directions, to mark roads you've explored, and for Surprise Me. On 30 December they took 47 to 96 seconds to answer, or said they were too busy. One of the two doesn't want paid apps at all [1]. That's fine for testing. It isn't fit for something people pay for.

## Recommendation

**Make our own copy of the roads, cut into small squares, and keep it on ordinary file storage. Australia first.** Then no busy server is in the way: the phone just downloads a small file. Probably a few dollars a month, and quite possibly nothing at first.

## Measured: all of South Australia (31 December, build server, run 52851718275)

138,731 roads, 117,162 paths and 4,693 banned turns came to **58 MB in 21,769 small files**, made in about a minute from one download. Nine trips, including Port Lincoln to Coffin Bay and Port Augusta to Quorn, gave the same route turn for turn as a road server on the same map. Each needed 0.2 to 1.5 MB. The guess for the whole wait on a phone is 1 to 3 seconds, against 47 seconds to several minutes from the free servers on 30 December. At this size, the first 10 GB being free would cover South Australia many times over; the number of downloads would cost before the storage does. Not tried yet: a real host, or a real phone.

## Inside the app: a first route with no server at all (31 December, built, test builds only)

A test build now carries part of that map: every road from the Barossa to Cape Jervis and across to Murray Bridge, and the main roads of all South Australia. So a first route near home asks nobody anything. `tools/roads/pack.ts` makes the one file, `src/services/shippedRoads.ts` reads just the squares a trip needs, and the phone's own newer roads win when it has some.

- **Size:** Adelaide to Victor Harbor alone, from an earlier copy of the map, is 5.0 MB. The whole file is guessed at 10 to 14 MB: the test build prints the real size. All of South Australia in full would be about 51 MB, too much for people who live elsewhere.
- **Not in it:** footpaths, so a first walking route still asks the road server. Small streets at the far end of a trip outside that area are asked for too.
- **Not in the code, and not in a normal build.** The file in the repository is empty. The test build puts in the newest "Road squares" run's map; with none to be had it carries on as before.
- **It gets older.** Its date is shown under "Good to know". A new app brings a new one.

How long a first route takes on a phone, worked out from the real roads of Adelaide on a computer made to count as 20 times slower. Work is the phone's own time, and pause is the longest it can't answer a press. Nobody has timed Kara's phone.

| Trip | Before: roads already saved, work / pause | Before: road server asked, work | Now: saved | Now: from inside the app | Now: road server asked |
|---|---|---|---|---|---|
| 5 km | 8.8 s / 7.8 s | 24.1 s, plus the wait | 4.6 s / 0.4 s | 7.5 s / 0.4 s, no wait | 8.4 s / 0.5 s, plus the wait |
| 20 km | 6.0 s / 5.4 s | 14.8 s, plus the wait | 4.4 s / 0.3 s | 7.9 s / 0.3 s, no wait | 8.1 s / 0.4 s, plus the wait |
| 60 km | 9.0 s / 8.2 s | 19.3 s, plus the wait | 7.8 s / 0.3 s | 9.5 s / 0.3 s, plus one small question at the edge of that map | 12.3 s / 0.5 s, plus the wait |

The wait for the free road servers was the real trouble: 266 s in all on the practice phone. The "before" server figures include a little of the pretend server's own work. A new way after a wrong turn takes 0.2 to 1.1 s. Every way of getting the roads gave the same route, turn for turn. The pretend trips are measured with a copy of the map for Adelaide to Victor Harbor, not the whole file.

## The choices

| | Allowed in a paid app? | Speed | Cost a month | The catch |
|---|---|---|---|---|
| **1. Our own squares (recommended)** | Yes, with "© OpenStreetMap contributors" shown, as now | Should be quick: a plain file download | Storage US$0.015 per GB, first 10 GB free; 10 million downloads free, then US$0.36 a million; no charge for data sent out [2] | We have to build it, and refresh it about once a month. New countries are added one at a time |
| **2. Rent a road server from Geofabrik,** a German OpenStreetMap company | Yes, that's what it is sold for | Not tried | €40 for 10,000 questions, €80 for 100,000, €160 for 1,000,000, before tax. **Paid a year ahead**, so €480 at least [3] | Our own server has to pass the questions on, so the key stays secret. Its other pages list different prices, so ask |
| **3. Private.coffee,** free, run by a non-profit | Its terms say yes, with a donation suggested [4] | People reported it slow and partly out of date in early 2026 [5] | Free | No promise it's up. Good as a spare, not as the only one |
| **4. A route service, Stadia Maps** | On a paid plan | Not tried | US$20 for about 50,000 routes, US$80 for about 375,000 [6] | It's told where people start and finish. It doesn't replace the roads needed for explored roads and Surprise Me |
| **5. Stay as we are** | **Not on overpass-api.de** [1] | Slow today | Free | Must stop before anything is sold |

**How far €40 goes:** a trip now needs one or two questions, plus a few for the streets beside it. So 10,000 questions is a few thousand first-time trips, less whatever the explored-roads map uses. A repeat of the same trip needs none for four months.

**Why the first one is so cheap:** the map data for the whole of Australia and Oceania, everything included, is about 1.5 GB [7]. Roads alone, in our own squares, should be a few GB at most. That's an estimate until one state is built and measured.

## If you say yes

1. Build South Australia's squares and measure the size and speed. This can be done on the build machine without spending anything.
2. You choose the storage account. That is the first thing that could cost money, and it waits for your yes.
3. The app asks our squares first, and Private.coffee only if a square is missing.
4. Then the rest of Australia, then each country as it's needed.

**Until then:** directions stay switched off in the version for the stores. In test builds, if there's no route within a minute, the app says so and offers Waze, Google Maps or Apple Maps.

## Step 1: built and tried, 30 December 2026

The builder (`tools/roads`) and the part of the app that reads the squares (`src/services/roadSquares.ts`) are written. **The app part is off**: no host is chosen, and a build setting alone can't switch it on. South Australia itself hasn't been built yet, because the map download is blocked from this machine. `.github/workflows/road-squares.yml` builds and measures it on GitHub's build server when someone starts it.

Tried on the Adelaide roads already here, about Salisbury to Victor Harbor, with both servers played by this computer:

- **Size:** 385 small files, about 8 MB in all, footpaths included. This sample has simpler shapes than the real map, so the real one will be bigger.
- **Routes:** seven trips gave the same way, turn for turn, as a road server on the same map. One was a country trip, Willunga to Victor Harbor.
- **Download for a trip:** 0.2 to 0.9 MB, a bit over half of what a road server sends.
- **Speed:** 0.2 to 1.1 seconds of work on this computer. With a made-up ordinary phone connection, 1 to 3 seconds in all. A phone is slower, and none has tried it.
- **If a square is missing, damaged, too big or the host is down,** the app asks today's road servers instead. Roads already on the phone are never removed.

**The host must** send `.rsq` files as plain bytes (`application/octet-stream`), without "Content-Encoding: gzip". A new set goes in its own folder; `latest.json` is changed last.

## Where this came from

1. [OpenStreetMap wiki, Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API): paid apps should use their own or a paid server; about 10,000 questions and 1 GB a day at most, and wait 30 seconds after being told it's busy.
2. [Cloudflare R2 prices](https://developers.cloudflare.com/r2/pricing/). An example of file storage, not a decision.
3. [Geofabrik, Overpass API](https://www.geofabrik.de/data/overpass-api.html).
4. [Overpass by Private.coffee](https://overpass.private.coffee/), read through [a copy](https://osm.hpi.de/overpass/index.html).
5. [OpenStreetMap forum, Overpass performance](https://community.openstreetmap.org/t/overpass-api-performance-issues/140598).
6. [Stadia Maps prices](https://stadiamaps.com/pricing/): 20 credits a route, 1,000,000 or 7,500,000 credits.
7. [Geofabrik downloads](https://download.geofabrik.de/).
