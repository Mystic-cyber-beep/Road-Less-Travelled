# Directions inside the app: what it would take

Written 30 December 2026. All sources were read that day. Those marked † were read as search summaries, because the pages themselves couldn't be opened from the build machine. **Check † prices and terms on the live page before deciding anything.** No accounts, keys or sign-ups were made.

> **Later the same day:** the owner wants people not to need Google Maps or Waze. The recommendation to put to her is in "One decision for launch" below. It was rewritten on 31 December with prices for 100, 1,000 and 10,000 people, and replaces the one that follows, which was written first; the limits at the end still stand.

## Recommendation

Keep handing directions to Waze, Google Maps or Apple Maps. After the beta, add a **route overview** only: the line on our own map, distance, a rough time and the checked car park or entrance, with "Take me there" still opening the person's maps app. If families then ask to stay in the app, trial **Ferrostar with Valhalla** on a private test build, because it is made for the map and app framework we already use. Don't use Google's or Mapbox's navigation kits for now: Google's needs Google's own map, and both charge as use grows. Voice directions are a later project of months, not a feature for launch.

## What we have today

- **Map:** MapLibre with OpenStreetMap-based tiles. It can already draw a route line.
- **Our own route finder** (`src/core/router.ts`): runs on the phone, respects one-way and private roads, and prefers roads you haven't driven. It suits local loops. It has no turn restrictions, lane guidance, traffic or spoken directions, and its speeds are estimates. It isn't safe to use as turn-by-turn.
- **Road data:** downloaded in 5 km squares and kept on the phone. That is fine for an afternoon, but not for Adelaide to Melbourne.
- **Checked arrival points:** car parks and entrances for some places. "Take me there" already uses them on place cards. A place picked in **Search** goes to the place's own point, so an overview should look for the checked one first.
- **Handoff** (`src/services/navigation.ts`): sends coordinates only.

**Must change before selling anything:** the public road-data server `overpass-api.de` doesn't allow commercial apps (`docs/OWNER_DECISIONS.md`, `src/services/roadData.ts`). The OpenStreetMap wiki also sends commercial users to paid or self-run servers.†[1] The free place search (Photon) says its public server is for "very occasional searches" and asks others to run their own.[2] In-app navigation can't be built on either, and search itself needs a proper host before the app grows.

## The options

| | Commercial use | Worldwide | Offline | Running cost (US$) | Effort (rough guess) |
|---|---|---|---|---|---|
| **A. Keep the handoff** | Yes | Yes | The other app's own offline maps | Nothing | Done |
| **B. Route overview,** from a hosted Valhalla such as Stadia Maps | Paid plan only; the free plan is non-commercial†[3] | Wherever OpenStreetMap is good | The last route, if we keep it | $20 a month: 1,000,000 credits at 20 a route, about 50,000 routes†[3] | 1–2 weeks |
| **C. Ferrostar + hosted Valhalla:** turn-by-turn in our map | Ferrostar is BSD,[4] Valhalla is MIT[5] | As B | Follows the route once loaded; no new route without signal | As B, plus a route for every wrong turn | 2–3 months, then road testing |
| **D. C, with Valhalla on the phone** | MIT[6] | By downloaded region | **Yes, real rerouting.** The best fit for the outback | Storage and downloads; map builds each month | C plus 1–2 months |
| **E. Google Navigation SDK** | Yes, by contract; not for heavy vehicles without consent†[7] | Widest, with traffic | No offline mode; keeps the current trip†[7] | First 1,000 destinations a month free, then up to $25 per 1,000 (may be an old price)†[8] | 1–2 months. **Must show Google's map**, so our green roads would disappear while driving†[7] |
| **F. Mapbox Navigation SDK** | Yes, by contract | Wide, with traffic | Not checked | 100 people a month free, then $0.30 each†[9] | 2–3 months; replaces our map |

Ferrostar's guide covers React Native, MapLibre and Expo builds like ours,[4] but says the project isn't yet "stable". Nobody has tried it in this app. The public OSRM and Valhalla demo servers are not for a paid app: OSRM's can be withdrawn at any time and may not be put behind a paywall.[10]

At 1,000 active people making 20 trips a month, 20,000 routes would fit B's $20 plan. Google's listed price for the same 20,000 would be about $475. Mapbox would be about $1,790 (worked out again on 31 December, below).

## Safe to do first

1. **Overview before leaving**, while parked. Show the line, the distance, "about" a time, and the name of the arrival point. Say when that point hasn't been checked.
2. **One request per tap.** Don't store the start and end on a server, and list the provider in the privacy policy first.
3. **No line when there's no route.** Never draw a straight line that looks like a road, and never invent traffic.
4. **Hand off as now.** Our recording keeps going in the background.
5. **Later, public hazards.** South Australia publishes roadworks, closures and detours under Creative Commons Attribution.†[11] Show the time of each report. Other states and countries each need their own check.

## The prototype in the code (30 December, simulated only)

"Take me there" can open directions inside the app, by car (up to 150 km) or on foot (up to 12 km), in a test build made with `EXPO_PUBLIC_NAVIGATION=1`. It is never in a store build. The phone works the route out itself (`src/core/wayGraph.ts`, `src/core/phoneRoute.ts`), so there is no route service and no fee, nobody is told the start or the end, and a wrong turn gets a new route with no reception. A paid or self-run Valhalla can be plugged in instead; then the start is sent only on a tap, and new routes are asked for by themselves only if the person agreed before leaving.

**It has never run on a phone or a road.**

- **Roads and turns:** one-way streets, roundabout exits, slip roads by the name of the road they lead to, and banned turns where the map has them. A turn banned only at some hours is kept as always banned. Bans that run through a whole road (mostly "no U-turn" across the gap in a divided road) are kept too, and bollards and locked gates stop a car. Map squares made before January 2027 lack those two until the "Road squares" run is done again. It doesn't know lanes, traffic, roadworks or closures, and there may be tolls and gates the map doesn't have.
- **Walking:** uses footpaths, and prefers them; avoids busy roads the map shows no footpath on.
- **"Roads I've never been on" and "Dirt roads welcome":** as much of either as fits in the extra time set in Profile. Only roads the map says are plainly open are chosen on purpose, so farm tracks and unnamed private roads are not. The preview says how much is unsealed, and that the map can't see today's surface.
- **Voice:** our own small part, `modules/rlt-voice` (since 2 January): the phone's own voice, nothing sent anywhere. It speaks as guidance and asks for music to be turned down, or comes out of the phone's own speaker. A build without it falls back to `expo-speech`. On an iPhone in silent mode it may make no sound. It needs a new build; in an older one the words are on the screen only. The screen stays on while someone is guided (`services/keepAwake.ts`, no new package). With the screen off by hand, or another app in front, a phone gives the app no position of its own: guidance goes quiet and catches up when it is opened. While a trip is being recorded it carries on, voice included, from the positions kept for the recording. The recording never depends on it.
- **Stops on the way (2 January):** scenic drives, days out, loops and rides with stops go through the same page. A stop with a name is said ("Your stop: …"); a point that only keeps to a road is not. A new way still goes by the stops to come. Only a trip planned from somewhere else still opens another maps app.
- **The app closed on the way:** the way is kept on the phone until arriving, End, signing out, or two hours after it should have been over. The map then asks "Still going to …?".
- **After a wrong turn** it looks again as often as needed, 5 seconds apart. (It used to stop after six in ten minutes.)
- **Pulling up at the place, nothing can be pressed** until the car has stopped, the phone's Back included.
- **While the car moves nothing can be pressed**, the mute button included; the phone's volume buttons still work.

### Tried on real roads

The "Road squares" run also judges 41 named trips, and wrong turns along them, on the squares it has just made, with South Australia's real turn bans (`tools/roads/trips.sh`). The table is in the run's summary. The squares are kept even if a trip fails, and the run then ends red.

`REAL_ROADS=<file> npx jest services/__tests__/realRoads` runs it on a file of real roads. For Adelaide, from Salisbury to Victor Harbor, the roads, names, one-ways and surfaces came from OpenFreeMap's tiles (OpenStreetMap data). Those tiles have no speed limits, roundabouts or banned turns, so **the limits were made up by road type and the roundabouts found by shape**. Banned turns were tried on a real OpenStreetMap extract of north Bayreuth: 1,560 trips, none broke one of its 40, and 20 would have without them.

| Trip | Answer | Sensible? |
|---|---|---|
| City to Glenelg | 11.2 km, 19 min, West Terrace and Anzac Highway | yes |
| City to Hahndorf | 26.0 km, 27 min, Glen Osmond Road and the freeway | yes |
| Salisbury to Victor Harbor | 103 km, 92 min, the motorway, expressway and Victor Harbor Road | yes |
| Hahndorf to Willunga | 44 km, 37 min, through Meadows | yes |
| Myponga to Mount Compass, dirt welcome | 17 km with 10 km of dirt by Blockers Road, 4 min longer | yes |
| Henley to Semaphore | 9.6 km, 18 min | yes: 5 steps, where it used to say 19 |

Judged by reading them, not against another app. A simulated drive to Glenelg with a wrong turn got one new route and arrived.

On the development computer the longest of these (103 km) took 1.4 to 2.2 seconds the first time and about 0.2 for a new route; one reading takes under 20 ms. Every street of two Adelaides at once added 12 MB on top of the roads themselves and took 7 seconds to prepare. **A phone will be slower, and nobody has measured one**; nor has a full 150 km trip been run.

Messy places are checked by name with the same roads (`realRoads.test.ts`): Henley Square, Britannia roundabout, the O-Bahn entry, Port Road's crossovers, Gepps Cross and Hindmarsh Square. The rule (`settle` in `core/phoneRoute.ts`): turns within a few metres are judged by where they come out. Straight on along the same road is silent, on along another is "Continue on", otherwise it is one turn. A real stagger (into a named street and out of it) is still two.

### The walkthrough on pretend phones

**When the free road servers are slow** (30 December: 47 to 96 seconds an answer, and no route in three walkthroughs), nobody waits more than about a minute: the preview says there's no route yet and offers Waze, Google Maps and, on an iPhone, Apple Maps, with the place filled in, and "Keep trying". The city to Glenelg now takes 1 question to the server instead of 13. A walkthrough where that happens says FALLBACK, never PASS. A source for launch: `ROAD_DATA_OPTIONS.md`.

`tools/live-test/flows/22-directions.yaml` (run three times; no route in any of them, so the drive itself hasn't been seen on a pretend phone): records a drive and follows directions from the city to Glenelg together, on roads really downloaded, with a wrong turn while there's no signal, the phone locked for a while, arrival, and the trip kept compared with what the car drove. It measures the first route, a new route, and frames, and reads Android's own records for the voice. `[directions]` in the commit message runs only this. An iPhone simulator can't be locked, so there the app goes behind the home screen.

### Asking the road server for as little as possible

A trip up to 12 km uses the squares the explored-roads map keeps anyway, plus one tiny question about banned turns. A longer one uses those squares only at its two ends, and light squares of main roads between: 6 to 8 requests for the 103 km trip. Footpaths are asked for only by a walk. All of it is kept for four months, and nothing at all is asked for on the way. The free server is still for development only. OpenFreeMap's tiles, which may be used in a paid app, hold everything but banned turns and limits, so they are worth a look as a replacement.

### For other screens

- **Arriving** (`offerAt` in `services/guidance.ts`): one offer above a quiet Done. The road ended short: "Walk from here", with an arrow. A known place: "Send a postcard" in a build with Let's go. Otherwise "Add a photo". Pass `person: true` on a `Trip` for somebody being met or picked up, and there is no offer.
- **Closed places** say so before any way there (`components/ClosedFirst.tsx`, until the shared ClosedNote joins).

- `getRoute({ from, to, walk, heading, prefs: { fresh, dirt } })` in `services/routing.ts`: a route, or `NoRoute` saying why.
- `junctionAhead(here, heading, { after, within })` in `services/phoneRoutes.ts`: the next real choice of road, each with what to say (`left`, `right`, `straight`...), its name, whether it's dirt, and how much of it has never been driven. `after` skips one too close to choose at. Null at a dead end or with no roads saved. It fetches nothing. For "Left, right or straight".
- `pickUpSpot(at)`: the nearest place on a road to someone standing there, how far they'd walk, and its name. It doesn't know where stopping is allowed. Fetches nothing.
- `startGuidance(trip, route)` then `moveTo(newPlace)` in `services/guidance.ts`: a new way when the person being picked up has walked on. It answers false, and changes nothing, for a move under 30 m or while another route is being worked out: try again in a few seconds. For "Come and get me".

## One decision for launch

Rewritten 31 December 2026. **Kara decides. Nothing has been opened, bought or signed up for.**

**Recommended: our own road map, with the phone working out the route itself, as the test build does now.** A basic map comes inside the app, the rest is small files on ordinary file hosting. It costs about nothing at any of these sizes, no company is told where anybody is going, and it still works with no reception. What it can't do is live traffic. If people miss that, add Stadia Maps' traffic routes later: the app already speaks its language, so it means changing an address, not the app.

### What each would cost a month (US$)

Counted at 20 drives a person a month, plus one new route for every five drives. Real use will differ. All prices are †: the companies' own pages can't be opened from the build machine, so these came from search results showing those pages on 31 December. **Check the live page before deciding.**

| | 100 people | 1,000 people | 10,000 people | Live traffic | Who is told the trip |
|---|---|---|---|---|---|
| **Our own road map, route worked out on the phone** (Cloudflare R2: 10 GB and 10 million reads free, then $0.015 a GB and $0.36 a million) [17] | 0 | 0 | 0 to 5 | No | Nobody. The host sees which 5 km squares were downloaded |
| **Our own route server** for Australia (Valhalla on a 16 GB server, $96 each at DigitalOcean) [18] | 96, or 192 for two | 96 to 192 | 192 | No | Only us, so we'd have to look after it |
| **Stadia Maps** (20 credits a route; $20, $80 and $250 plans) [3] | 20 | 20 | 80 | Extra, below | Stadia Maps |
| **Stadia Maps with traffic** (80 credits a route) | 20 to 80 | 80 | 250 | Yes; Australia not checked | Stadia Maps |
| **Google Navigation SDK** (1,000 trips free, then $25 a 1,000, $20 above 100,000) [8] | 25 | 475 | 4,475 | Yes, the best | Google. Must use Google's map, so our green roads and look would go |
| **Mapbox Navigation SDK** (100 people and 1,000 trips free, then $0.30 a person and 8 cents a trip, falling to 4.8) [9] | 80 | 1,790 | 14,890 | Yes | Mapbox. Replaces our map |

Sums: 24 routes a person is 480 Stadia credits (4.8 million at 10,000 people). Drives are 2,000, 20,000 and 200,000. An earlier version of this page said Mapbox would be about $270 at 1,000 people; it had missed the charge for each trip.

- **A server is more than its price.** It needs updates, a new map each month, and somebody to fix it at night. Two are needed so that one failing doesn't stop everybody. Hetzner is cheaper (€16 to €30 for 16 to 32 GB, but its own pages disagree and prices rose in April and June) and mostly far from Adelaide.
- **The 10,000-person figure for our own map** allows 400 small files a person a month, 4 million reads. It is a guess: nobody has used it for a month yet.
- **What Kara would do** if she says yes: open a Cloudflare account in her own name, with a card and a spending alert. Then the app gets its address and the privacy policy gets a line about it (`ROAD_DATA_OPTIONS.md`).
- **Still needed whichever is chosen:** a paid or self-run place search, because the free one is only for light use.

### What it can't do yet

Google Maps and Waze do all of these. Ours doesn't, and the app says so under "Good to know" before setting off.

| | Now | What it would take |
|---|---|---|
| **Live traffic** | None. Arrival times are estimates and don't know about a jam | One of the paid services above |
| **Closed roads, roadworks, floods, fires** | Unknown to the route. Parks closed on their own official page are said before leaving | South Australia's public roadworks feed, once its terms are confirmed. A few weeks |
| **Speed limits** | Not shown (2 January). All we have is OpenStreetMap's, added by volunteers and often missing or old; Kara asked for official licensed figures only | An official figure. NSW publishes one; none was found for South Australia |
| **Lanes** | Never says which lane | Lane data is patchy in Australia, so months, and partly |
| **New roads** | Only as new as the map: the day is shown under "Good to know" | A new map each month |
| **No-turn signs at some hours** | Treated as always banned, or missing where the map hasn't got it | Slow improvement |

There are no speed camera, police or breath-testing features, and there won't be.

### Putting it in Kara's own Samsung version (not done: it needs her yes)

- **How:** run "Android APK" (`android.yml`) by hand with `app_commit` (the tested commit) and `directions` ticked. That sets `EXPO_PUBLIC_NAVIGATION=1` and puts the South Australian road map inside. It goes on the test branch's own page, over the top of the version she has; store builds can't have it.
- **Somebody who never asks for directions** sees one difference: the map's button says "Take me there", not "Navigate". The download is bigger by the road map.
- **Somebody who does** gets our page first, even if they chose Waze or Google before. Both are on that page, one press away. Choosing one under Profile → maps app puts it first again.
- **What could go wrong:** a banned turn or closed road the map doesn't have; a silent or late voice; outside the South Australian map, a slow or missing route (it then offers the other apps); battery and heat from the screen staying on.
- **By about 29 January 2027** the "Road squares" run must be done again: GitHub keeps its result 30 days, and a directions build fails without it.

### The free servers, for 12 testers and later (looked up 2 January 2027; the pages themselves couldn't be opened from here, so this is from search results and needs reading once more before anything is sold)

| | For | 12 testers, free | A paid app |
|---|---|---|---|
| OpenFreeMap | The map picture | Yes | Yes, with credit, no guarantee† |
| The road map inside the app | Routes near Adelaide and across its area | Yes, no server asked | Yes, with OpenStreetMap's credit |
| overpass-api.de | Roads outside that area | Yes, about 10,000 questions a day for everybody on one address† | No: run our own or pay† |
| overpass.private.coffee | The same, second choice | Yes† | Says any project; tell them first if it's large. No guarantee† |
| Photon (photon.komoot.io) | Search | Yes, light use† | Not to be relied on: may be slowed or cut off† |
| Nominatim | A search that is pressed, and names of places | Yes, one question a second† | Not for this: run our own or pay |

### If we ran everything ourselves, for the whole world

| Running our own instead | Licence | Size | Rough cost a month |
|---|---|---|---|
| Valhalla (routes) | MIT | No official world figure found; measure it on one country first | One 128 GB server, US$150–500; two for reliability, $300–1,000.†[13] An estimate from listed prices that disagreed with each other |
| Photon (search) | Apache 2.0[2] | World about 95 GB, twice that while updating, 64 GB memory; country extracts exist | On the same server |
| Nominatim | GPL | World 1 TB fast disk, 128 GB memory[14] | Not needed with Photon |
| OpenFreeMap (map only: no routes or search) | MIT[15] | About 90 GB | Its public server is free and allows commercial use, with no guarantee† |
| OpenRouteService, hosted free plan | n/a | 2,000 routes a day | **Not for commercial use** without an agreement†[16] |

**Hazard feeds.** None is connected.

| Region | Official feed | Licence | Key |
|---|---|---|---|
| South Australia | Roadworks, incidents, closures and detours (data.sa.gov.au)† [11] | CC BY; one mirror says "not specified", so confirm | None mentioned |
| New South Wales | Live Traffic Hazards: incidents, fires, floods, alpine, roadworks (opendata.transport.nsw.gov.au)† | CC BY, plus an acceptable-use policy | Free account and key, which must sit on our server |
| Norway | Statens vegvesen DATEX II† | NLOD, commercial use allowed with credit | Free, on request |

Road-map speed limits come from OpenStreetMap. NSW also publishes speed zones (CC BY†); none was found for South Australia.

## Limits that don't move

- **No police, RBT or camera reports, and no routing around them.** Hazards only: roadworks, closures, flooding, congestion and weather.
- **No truck, caravan-height, towing or NDIS suitability claims.** We have no checked data for bridge heights, weights or access.
- **Nothing to tap while driving.** The app already hides controls from a moving driver. Guidance would have to be spoken, set up before leaving, and changed only when stopped or by a passenger.
- **Learner and P1 drivers** in South Australia may not use any phone function while driving, even hands-free. Queensland bans it for those under 25.†[12] Directions would have to say so.
- **Closed, private and unsealed roads** need a clear warning, because map data can be wrong or old.
- **Before real drivers use it:** wrong turns, no signal, tunnels, U-turns, a flat battery and a phone call, tested on both phones with a passenger holding the phone. None of this has been tested.

## Sources (read 30 December 2026)

1. † wiki.openstreetmap.org/wiki/Overpass_API · 2. github.com/komoot/photon (README) · 3. † stadiamaps.com/pricing and stadiamaps.com/products/routing-navigation · 4. github.com/stadiamaps/ferrostar (LICENSE.txt; guide: React Native, platform support) · 5. github.com/valhalla/valhalla (README) · 6. github.com/Rallista/valhalla-mobile (LICENSE.md, README) · 7. † developers.google.com/maps/documentation/navigation (iOS and Android policies, FAQ) · 8. † developers.google.com/maps/billing-and-pricing/pricing · 9. † mapbox.com/pricing · 10. github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy (now an older policy; it points to routing.openstreetmap.de for current rules) · 11. † data.sa.gov.au, "Roadworks, Incidents, Road Closures and Detours Real-time Information" · 12. † dit.sa.gov.au/towardszerotogether and qld.gov.au (mobile phones) · 13. † hetzner.com and ovhcloud.com dedicated servers · 14. github.com/osm-search/Nominatim (installation guide) · 15. github.com/hyperknot/openfreemap (README) · 16. † openrouteservice.org (plans) · 17. † developers.cloudflare.com/r2/pricing · 18. † digitalocean.com/pricing/droplets (16 GB Basic; not confirmed for Sydney) and hetzner.com/cloud. Numbers 3, 8, 9, 17 and 18 were looked up again on 31 December

OpenStreetMap data itself allows commercial use with credit ("© OpenStreetMap contributors"), which the app already shows. Efforts are guesses by the development team, not quotes.
