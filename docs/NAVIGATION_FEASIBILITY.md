# Directions inside the app: what it would take

Written 30 December 2026. All sources were read that day. Those marked † were read as search summaries, because the pages themselves couldn't be opened from the build machine. **Check † prices and terms on the live page before deciding anything.** No accounts, keys or sign-ups were made.

> **Later the same day:** the owner wants people not to need Google Maps or Waze. The recommendation to put to her is in "One decision for launch" below. It replaces the one that follows, which was written first; the limits at the end still stand.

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

At 1,000 active people making 20 trips a month, 20,000 routes would fit B's $20 plan. Google's listed price for the same 20,000 would be about $475. Mapbox would be about $270.

## Safe to do first

1. **Overview before leaving**, while parked. Show the line, the distance, "about" a time, and the name of the arrival point. Say when that point hasn't been checked.
2. **One request per tap.** Don't store the start and end on a server, and list the provider in the privacy policy first.
3. **No line when there's no route.** Never draw a straight line that looks like a road, and never invent traffic.
4. **Hand off as now.** Our recording keeps going in the background.
5. **Later, public hazards.** South Australia publishes roadworks, closures and detours under Creative Commons Attribution.†[11] Show the time of each report. Other states and countries each need their own check.

## The prototype in the code (30 December, simulated only)

"Take me there" can open directions inside the app, by car (up to 150 km) or on foot (up to 12 km), in a test build made with `EXPO_PUBLIC_NAVIGATION=1`. It is never in a store build. The phone works the route out itself (`src/core/wayGraph.ts`, `src/core/phoneRoute.ts`), so there is no route service and no fee, nobody is told the start or the end, and a wrong turn gets a new route with no reception. A paid or self-run Valhalla can be plugged in instead; then the start is sent only on a tap, and new routes are asked for by themselves only if the person agreed before leaving.

**It has never run on a phone or a road.**

- **Roads and turns:** one-way streets, roundabout exits, slip roads by the name of the road they lead to, and banned turns where the map has them. A turn banned only at some hours is kept as always banned. Bans that run through a whole road, not one point, aren't understood and are left out. It doesn't know lanes, traffic, roadworks or closures, and there may be tolls and gates the map doesn't have.
- **Walking:** uses footpaths, and prefers them; avoids busy roads the map shows no footpath on.
- **"Roads I've never been on" and "Dirt roads welcome":** as much of either as fits in the extra time set in Profile. Only roads the map says are plainly open are chosen on purpose, so farm tracks and unnamed private roads are not. The preview says how much is unsealed, and that the map can't see today's surface.
- **Voice:** `expo-speech`, the phone's own voice; nothing is sent anywhere. On an iPhone music is turned down while it speaks. On Android the package can't do that, so it speaks over the music. On an iPhone in silent mode it may make no sound. It needs a new build; in an older one the words are on the screen only. The screen stays on while someone is guided (`services/keepAwake.ts`, no new package). With the screen off by hand, or another app in front, a phone gives the app no position of its own: guidance goes quiet and catches up when it is opened. While a trip is being recorded it carries on, voice included, from the positions kept for the recording. The recording never depends on it.
- **While the car moves nothing can be pressed**, the mute button included; the phone's volume buttons still work.

### Tried on real roads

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

**Recommended: one paid Stadia Maps plan for both routes and place search, US$20–80 a month, with the phone's own route finder kept for no reception.** Starter is $20 for 1,000,000 credits and Standard is $80 for 7,500,000.†[3] At the 20 credits listed for a route or a search in 2024, that is about 50,000 or 375,000 a month. Confirm first that Starter includes routing; if not, it is $80. It uses Valhalla, which the app already speaks, so moving to our own server later changes an address, not the app. The free road-data server still has to be replaced as well.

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

1. † wiki.openstreetmap.org/wiki/Overpass_API · 2. github.com/komoot/photon (README) · 3. † stadiamaps.com/pricing and stadiamaps.com/products/routing-navigation · 4. github.com/stadiamaps/ferrostar (LICENSE.txt; guide: React Native, platform support) · 5. github.com/valhalla/valhalla (README) · 6. github.com/Rallista/valhalla-mobile (LICENSE.md, README) · 7. † developers.google.com/maps/documentation/navigation (iOS and Android policies, FAQ) · 8. † developers.google.com/maps/billing-and-pricing/pricing · 9. † mapbox.com/pricing · 10. github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy (now an older policy; it points to routing.openstreetmap.de for current rules) · 11. † data.sa.gov.au, "Roadworks, Incidents, Road Closures and Detours Real-time Information" · 12. † dit.sa.gov.au/towardszerotogether and qld.gov.au (mobile phones) · 13. † hetzner.com and ovhcloud.com dedicated servers · 14. github.com/osm-search/Nominatim (installation guide) · 15. github.com/hyperknot/openfreemap (README) · 16. † openrouteservice.org (plans)

OpenStreetMap data itself allows commercial use with credit ("© OpenStreetMap contributors"), which the app already shows. Efforts are guesses by the development team, not quotes.
