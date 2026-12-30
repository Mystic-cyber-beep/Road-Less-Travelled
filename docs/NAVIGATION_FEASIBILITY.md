# Directions inside the app: what it would take

Written 30 December 2026. All sources were read that day. Those marked † were read as search summaries, because the pages themselves couldn't be opened from the build machine. **Check † prices and terms on the live page before deciding anything.** No accounts, keys or sign-ups were made.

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

A route preview, a next-turn screen and the logic behind them (`src/core/navigation.ts`, `src/services/routing.ts`, `src/app/nav`) exist on the search team's branch. They follow a made-up route with made-up GPS in automated tests: turns, wrong turns, weak or lost signal, new routes and arrival. **They have never run on a phone or a road.** They are off unless a test build sets `EXPO_PUBLIC_NAVIGATION=1`, and no route service is chosen, so today the preview says so and offers the maps apps. Still missing: a route service (owner's decision); voice (needs `expo-speech`, not installed); keeping the screen on (`expo-keep-awake`, not set up); directions with the screen off, which stop for now; and traffic or hazard data.

## Limits that don't move

- **No police, RBT or camera reports, and no routing around them.** Hazards only: roadworks, closures, flooding, congestion and weather.
- **No truck, caravan-height, towing or NDIS suitability claims.** We have no checked data for bridge heights, weights or access.
- **Nothing to tap while driving.** The app already hides controls from a moving driver. Guidance would have to be spoken, set up before leaving, and changed only when stopped or by a passenger.
- **Learner and P1 drivers** in South Australia may not use any phone function while driving, even hands-free. Queensland bans it for those under 25.†[12] Directions would have to say so.
- **Closed, private and unsealed roads** need a clear warning, because map data can be wrong or old.
- **Before real drivers use it:** wrong turns, no signal, tunnels, U-turns, a flat battery and a phone call, tested on both phones with a passenger holding the phone. None of this has been tested.

## Sources (read 30 December 2026)

1. † wiki.openstreetmap.org/wiki/Overpass_API · 2. github.com/komoot/photon (README) · 3. † stadiamaps.com/pricing and stadiamaps.com/products/routing-navigation · 4. github.com/stadiamaps/ferrostar (LICENSE.txt; guide: React Native, platform support) · 5. github.com/valhalla/valhalla (README) · 6. github.com/Rallista/valhalla-mobile (LICENSE.md, README) · 7. † developers.google.com/maps/documentation/navigation (iOS and Android policies, FAQ) · 8. † developers.google.com/maps/billing-and-pricing/pricing · 9. † mapbox.com/pricing · 10. github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy (now an older policy; it points to routing.openstreetmap.de for current rules) · 11. † data.sa.gov.au, "Roadworks, Incidents, Road Closures and Detours Real-time Information" · 12. † dit.sa.gov.au/towardszerotogether and qld.gov.au (mobile phones)

OpenStreetMap data itself allows commercial use with credit ("© OpenStreetMap contributors"), which the app already shows. Efforts are guesses by the development team, not quotes.
