# Staged places: 30 December 2026

These places are **waiting for the lead to check, except those marked “In the app data”.** The records are in `tools/catalogue/staging/` (one file per region), the rules in `tools/catalogue/staging.ts`, and the test in `src/services/__tests__/catalogueStaging.test.ts`. The queue came from [the international starter pack](INTERNATIONAL_PILOTS_2026-12-30.md), plus gaps near our testers.

**How it was checked.** Official websites could not be opened from here, so every fact comes from a search summary of the page, not the page itself. Map points come from Wikidata, Wikipedia, OpenStreetMap/GeoNames (through Mapcarta) and US Geological Survey names, also as search summaries. Wikimedia Commons and Openverse both refused the first request of the second round (too many requests from this shared address), so we stopped. **No photo was looked at** and most photo licences are unconfirmed. The "why go" lines are our own words from general knowledge.

- **Ready to check**: an official source backed by another publisher, a map point that a second record agrees with, a known way in, and no closure found.
- For cafés, op shops, markets and farms, "ready" also means the record says what is known about opening days. Where guides disagree, the days are marked unconfirmed.
- **Needs more**: worth having, but something important is missing (the reason says what).
- **Rejected**: not safe or not clear enough to suggest.

**Before adding any "ready" place:** open its official page and re-read the hours and closures; put the arrival pin on the entrance or car park; look at a photo with its licence, or add it without one.

**Totals:** 46 now in the app data, 12 ready to check, 84 need more, 3 rejected.

**Lead check, 30 December (evening).** 13 official sites were opened. Six new places joined the next build, without photos: Barrenjoey Lighthouse, West Head Lookout, Abel Tasman National Monument, Pupu Hydro Walkway, Torvdalshalsen and Eggum rest area. Visiting details were corrected for Te Waikoropupū Springs, Jatiluwih and Penglipuran. Two notes from the search summaries were wrong and are fixed: Barrenjoey does have toilets at the lighthouse, and Plitvice says its Upper Lakes are open. The Egyptian Museum, Coptic Museum, Manial Palace and Brant Point pages opened and agree, but stay out until their areas have enough checked places to be useful. The rest still need their official page opened.

**Australian places team, 30 December (late).** National Parks SA, state tourism (southaustralia.com) and NSW National Parks pages opened from the build machine, so 40 Australian places were read in full and joined the app data. Still blocked: the Adelaide Hills, Mount Barker, Port Adelaide Enfield, Holdfast Bay and Mitcham councils, Walking SA, visitnsw.com, and the address NSW park closures load from (api-prd.nswparks.cloud). Wikidata and Commons answered 429 at the first request and were left alone, so no new photo was looked at.

**Morocco and Egypt, 30 December (night).** The official pages opened, and 21 places joined the app's data: 10 in and around Marrakech and 11 in Cairo. Their tables below show only what was staged before; the three from each that went in are marked. Still waiting: 8 for Morocco (1 more rejected) and 8 for Egypt. Two are close: the **Grand Egyptian Museum** and **Al-Azhar Park** need only their own official pages (`gem.eg`, `cairo.gov.eg`), which could not be opened from here. New in the queue: MACAAL, Cactus Thiemann, Jardin des Arts, Agdal Gardens, Baron Empain Palace, Gayer-Anderson Museum and Dahshur, each with what is missing in its record. A second round the same day added six more: Musée Yves Saint Laurent, Le Jardin Secret and MACAAL in Marrakech; Bayt al-Suhaymi, the Mosque of Amr ibn al-As and Baron Empain Palace in Cairo. Waiting now: 7 for Morocco, and 7 for Egypt counting the Grand Egyptian Museum and Al-Azhar Park.

**Australian places team, second round (30 December).** 74 more places read on their official page and added to the app data (listed in CURATION.md), including 25 from this list. OpenStreetMap points came from the vector tiles the app's own map uses (tiles.openfreemap.org), because the Nominatim search refused this address. Holdfast Bay, Adelaide Hills Council, visitnsw.com, National Parks SA, NSW National Parks and state tourism opened. Mount Barker, Port Adelaide Enfield and Mitcham councils answer with a robot check (left alone), Walking SA drops the connection, and the Blue Mountains council site doesn't answer. Also read or looked for, and waiting on a map point within 160 m or a missing fact: Black Hill, Sturt Gorge, Puckeys Estate, the Illawarra and Blackheath rhododendron gardens, Lewis Yarlupurka O'Brien Reserve, Sherry Park, Lenswood Centennial Park, Bridgewater Recreation Reserve, Witton Bluff, and the St Kilda shore.

## South Australia gaps

23 in the app data, 0 ready to check, 38 need more, 0 rejected. Places that went straight into the app data (never staged) are listed in CURATION.md.

| Place | Status | Way in | Why this status |
| --- | --- | --- | --- |
| Laratinga Wetlands | **In the app data** | Main car park on Bald Hills Road, by the picnic area | Official page opened 30 December; details in the app data as `pick:laratinga-wetlands`. |
| Mount Barker Summit | **In the app data** | Car park on Mount Summit Road, open in daylight | Official page opened 30 December; details in the app data as `pick:mount-barker-summit`. |
| Mount Lofty Summit | **In the app data** | Summit car park, Mount Lofty Summit Road | Official page opened 30 December; details in the app data as `pick:mount-lofty-summit`. |
| The Cedars, Hahndorf | **In the app data** | 68 Heysen Road, Hahndorf | Official page opened 30 December; details in the app data as `pick:the-cedars`. |
| Mount George Conservation Park | Needs more | Picnic area car park, Mount George Road | Only the middle of the park has a map point; the car park needs one. 30 December: the park page opened (1.5 hour ridge loop, free, dogs only in the recreation zone, Tiersmen Bridge closed). Its pin and the tourism pin are about 700 m apart, so the car park still needs a checked point. 30 December, second round: the nearest OpenStreetMap car park is about 280 m from the pin. |
| Garden Island boardwalk | Needs more | End of Grand Trunkway, over the Torrens Island bridge | No exact map point for the boardwalk, and no recent notice that it is in good repair (it is not council land). 30 December: still waiting. The only official page that opens describes the ships’ graveyard kayak trail, not the boardwalk. The council page (www.cityofpae.sa.gov.au) is blocked from the build machine. Never suggest the restricted parts of Torrens Island. 30 December, second round: the island’s foreshore is in the app data (pick:garden-island-foreshore) from the dolphin sanctuary page. The boardwalk itself is still waiting: the council site now answers with a robot check, which we don’t try to get past. |
| Hindmarsh Falls | **In the app data** | Car park at the end of Hindmarsh Falls Road, Hindmarsh Valley | Official page opened 30 December; details in the app data as `pick:hindmarsh-falls`. |
| The Organic Market and Cafe | **In the app data** | 5 Druid Avenue, Stirling | Official page opened 30 December; details in the app data as `pick:organic-market-cafe-stirling`. |
| Willunga Farmers Market | **In the app data** | Willunga High School, Main Road, Willunga | Official page opened 30 December; details in the app data as `pick:willunga-farmers-market`. |
| Beerenberg Farm | **In the app data** | Farm car park | Official page opened 30 December; details in the app data as `pick:beerenberg-farm`. |
| Stirling Market | Needs more | Druid Avenue, Stirling, on foot from the village | No map point for the closed part of Druid Avenue (it is beside The Organic Market). January 2027 date not confirmed. 30 December: the state tourism page opened: fourth Sunday, 9 am to 3 pm, next listed 28 February 2027, none in January. Still needs a second map point for Druid Avenue. |
| Adelaide Hills Farmers Market | Needs more | 23 Mann Street, Mount Barker | No map point for Mann Street, and no official page found. The winter location is not settled. |
| Veggie Vie Hahndorf | Needs more | 13-15 Mount Barker Road, Hahndorf (another guide says 16 McHenry Street) | No map point, no page from the café itself, and two different addresses. |
| Vinnies Mount Barker | Needs more | 79 Gawler Street, Mount Barker | No map point for the shop itself. |
| Old Gum Tree Reserve, Glenelg North | **In the app data** | Reserve car park off Macfarlane Street | Official page opened 30 December; details in the app data as `pick:old-gum-tree-reserve`. |
| Clipper Ship City of Adelaide | **In the app data** | Car park at Dock 2, Honey Street | Official page opened 30 December; details in the app data as `pick:city-of-adelaide-clipper`. |
| HMAS Hobart Memorial Lookout, Normanville | **In the app data** | Lookout car park | Official page opened 30 December; details in the app data as `pick:hmas-hobart-lookout`. |
| Windy Point Lookout | Needs more | No arrival point checked yet | No official page for the public lookout could be opened: www.mitchamcouncil.sa.gov.au is blocked. The map point is already in the app (OpenStreetMap). 30 December, second round: still waiting: www.mitchamcouncil.sa.gov.au answers with a robot check, and no other official page describes the public lookout. |
| Glenelg Jetty | Needs more | No arrival point checked yet | Reopening after the repairs is not confirmed: www.holdfast.sa.gov.au is blocked. Glenelg Beach is in the app with a note about the jetty. 30 December, second round: the council’s New Year page (www.holdfast.sa.gov.au) closes the jetty from 12 pm on 31 December and reopens it by 4 am on 1 January 2027, so it should be back in use after the repairs. Glenelg Beach in the app no longer says it is shut. No separate card: it is the same spot as the beach. |
| Old Norton Summit Road | Needs more | No arrival point checked yet | No official page describing the road as a drive was found on a site that opens, and it needs a checked point on the road itself. |
| Morialta Conservation Park | **In the app data** | Stradbroke Road car park, beside the playspace | Official page opened 30 December; details in the app data as `pick:morialta-cp`. |
| Cobbler Creek Recreation Park | **In the app data** | Playground car park, corner of Bridge and Smith Roads | Official page opened 30 December; details in the app data as `pick:cobbler-creek-rp`. |
| Anstey Hill Recreation Park | **In the app data** | Gate 3 car park, Perseverance Road | Official page opened 30 December; details in the app data as `pick:anstey-hill-rp`. |
| Brownhill Creek Recreation Park | **In the app data** | Car park at the bottom of the valley, Mitcham | Official page opened 30 December; details in the app data as `pick:brownhill-creek-rp`. |
| Black Hill Conservation Park | Needs more | No arrival point checked yet | Already in the app from map data. The entrance needs a checked point: the official pins are about 560 m apart. 30 December, third round: the page is read (a 1.25 km track with views from the Maryvale Road centre; no dogs), but no car park or entrance in the map data is near its pin. Heavy rain has damaged tracks. |
| Para Wirra Conservation Park | Needs more | No arrival point checked yet | Already in the app from map data. The entrance needs a checked point: the official pins are several kilometres apart. 30 December, second round: no OpenStreetMap entrance or car park within 160 m of either pin (the nearest car park is about 770 m away). 30 December, third round: the nearest car park in the map data is still far from the pin. The goldfields walks at its northern edge are in the app as Barossa Goldfields Trail. |
| Scott Creek Conservation Park | Needs more | No arrival point checked yet | Already in the app from map data. The mine car park needs a checked point. 30 December, second round: the OpenStreetMap car park for Almanda Mine is about 230 m from the park’s pin: just outside our rule. 30 December, third round: no nearer car park found: about 230 m, outside our 160 m rule. |
| Sturt Gorge Recreation Park | Needs more | No arrival point checked yet | Already in the app from map data. The street entrance needs a checked point: the official pins are about 2 km apart. |
| Lobethal Bushland Park | **In the app data** | Trailhead car park, 25 Kenton Valley Road | Official page opened 30 December; details in the app data as `pick:lobethal-bushland`. |
| Onkaparinga River Recreation Park, Perrys Bend | **In the app data** | Perrys Bend car park, River Road | Official page opened 30 December; details in the app data as `pick:onkaparinga-river-rp`. |
| Whispering Wall | Needs more | No arrival point checked yet | The tourism pin is about 600 m from the wall itself in other listings: the car park needs a checked point. 30 December, second round: the nearest OpenStreetMap point is about 580 m from the pin. |
| Herbig Family Tree | **In the app data** | At the map point; see the visiting details | Official page opened 30 December; details in the app data as `pick:herbig-family-tree`. |
| Happy Valley Reservoir | Needs more | No arrival point checked yet | Already in the app from map data. The entrance needs a second map point. 30 December, second round: the nearest OpenStreetMap car park is about 380 m from the pin. |
| Oaklands Wetland | **In the app data** | Wetland car park | Official page opened 30 December; details in the app data as `pick:oaklands-wetland`. |
| Fort Glanville Conservation Park | Needs more | No arrival point checked yet | The tourism pin is about 2 km from the fort’s position in the app: needs an arrival point. Only worth offering on its open days. |
| Old Government House, Belair | Needs more | No arrival point checked yet | State tourism says it closes in July and August; the park page does not. Needs a map point of its own. |
| Joy of Flora Cafe | **In the app data** | At the map point; see the visiting details | Official page opened 30 December; details in the app data as `pick:joy-of-flora`. |
| My Dead Grandpa | **In the app data** | At the map point; see the visiting details | Official page opened 30 December; details in the app data as `pick:my-dead-grandpa`. |
| Echunga Trading Co | **In the app data** | At the map point; see the visiting details | Official page opened 30 December; details in the app data as `pick:echunga-trading-co`. |
| Morgan’s Vintage, Strathalbyn | **In the app data** | At the map point; see the visiting details | Official page opened 30 December; details in the app data as `pick:morgans-vintage`. |
| Adelaide Showground Farmers’ Market | Needs more | No arrival point checked yet | Already in the app from map data. The tourism pin and the map point are about 650 m apart: the right gate needs checking. |
| Woodside Providore | Needs more | No arrival point checked yet | The page says open seven days with the kitchen closing at 3 pm, but its hours table shows shorter holiday hours to 3 January 2027 and no Friday. Read it again after the holidays. |
| Little Para Reservoir Reserve | Needs more | No arrival point checked yet | No OpenStreetMap entrance or car park near the pin. The page itself steers visitors from further away to Hope Valley, which is in the app: keep this one for people who live close by. |
| Glenelg Air Raid Shelter | Needs more | No arrival point checked yet | Open two hours a month: only worth offering once the app can suggest places by date. |
| Semaphore Jetty | Needs more | No arrival point checked yet | Whether the whole jetty is open is not confirmed: the council site (www.cityofpae.sa.gov.au) answers with a robot check. Semaphore Beach in the app says so. |
| Talisker Conservation Park and mine ruins | Needs more | No arrival point checked yet | CLOSED. The app no longer suggests it. Read both pages again before that changes. |
| Deep Creek National Park | Needs more | No arrival point checked yet | PARTLY CLOSED, read 30 December. The waterfall, Deep Creek Circuit and Aaron Creek are shut; Stringybark and the Forest Circuit are open. The app shows both and doesn't suggest the park. |
| Kyeema Conservation Park | Needs more | No arrival point checked yet | The car park is on Woodgate Hill Road about 3 km from Brookman Road, but it is not in the map data, so we have no exact point. |
| Mylor Conservation Park | Needs more | No arrival point checked yet | The page has no parking or walk details. |
| Montacute Conservation Park | Needs more | No arrival point checked yet | The nearest gate in the map data is about 200 m from the pin, and the page lists no walks. |
| Warren Conservation Park | Needs more | No arrival point checked yet | No car park or entrance in the map data within 160 m of the official pin. |
| Kaiserstuhl Conservation Park | Needs more | No arrival point checked yet | No car park or entrance in the map data within 160 m of the official pin. |
| Mount Billy Conservation Park | Needs more | No arrival point checked yet | No gate in the map data within 160 m of the official pin. |
| Uleybury Native Wildlife Sanctuary | Needs more | No arrival point checked yet | Not somewhere to send anyone without a booking, and prices are not on the page. |
| Prospect Hill Historical Museum | Needs more | No arrival point checked yet | Open three hours a week: only worth offering once the app can suggest places by date. |
| Witton Bluff Base Trail | Needs more | No arrival point checked yet | The official pin is in a shopping street, not at either end of the path. |
| Nakurami Kondoli Whale Lookout, Kings Beach | Needs more | No arrival point checked yet | The car park in the map data is 169 m from the pin and the lookout 212 m: just outside our 160 m rule. |
| Fishery Beach | Needs more | No arrival point checked yet | No car park in the map data near the pin, and it is close to the area closed after fire. Confirm the road is open first. |
| Inman River Trail, Kent Reserve | Needs more | No arrival point checked yet | The page doesn’t say whether 8 km is one way or return, or how long to allow. |
| Marion Coastal Walkway | Needs more | No arrival point checked yet | The nearest car park in the map data is about 200 m from the pin. |
| Angove Conservation Park | Needs more | No arrival point checked yet | No walks, parking or facilities on the page; the nearest car park in the map data is about 235 m away. |

## New South Wales gaps

11 in the app data, 3 ready to check, 8 need more, 0 rejected. Places that went straight into the app data (never staged) are listed in CURATION.md.

| Place | Status | Way in | Why this status |
| --- | --- | --- | --- |
| Barrenjoey Lighthouse | **In the app data** | Governor Phillip Park car park, Palm Beach, then on foot | Official page opened 30 December; details in the app data as `pick:barrenjoey-lighthouse`. |
| Norah Head Lighthouse | Ready to check | 40 Bush Street, Norah Head; park outside the gate | The reserve operator and a local guide agree; map records match (they may share an origin). |
| Australian Botanic Garden Mount Annan | Ready to check | Main entrance, 362 Narellan Road, Mount Annan | Operator and NSW Government agree on free public entry; map records agree within 35 m (they may share an origin). |
| Tacking Point Lighthouse | Needs more | Car park, Lighthouse Road, Port Macquarie | Three map records are 300 to 560 m apart: check against the map before adding. |
| Fairfax Walk, North Head | **In the app data** | Fairfax car park, end of North Head Scenic Drive | Official page opened 30 December; details in the app data as `pick:fairfax-walk`. |
| Bald Hill Lookout | **In the app data** | Lookout car park | Official page opened 30 December; details in the app data as `pick:bald-hill-lookout`. |
| Carriageworks Farmers Market | Ready to check | 245 Wilson Street, Eveleigh | NSW Government and Time Out agree on day, time and place; two map points agree within 45 m (they may share an origin). The summer break is not confirmed. |
| West Head Lookout | **In the app data** | Car park at the end of West Head Road, Ku-ring-gai Chase | Official page opened 30 December; details in the app data as `pick:west-head-lookout`. |
| Somersby Falls | Needs more | Somersby Falls picnic area car park, Brisbane Water National Park | The only open map point is rounded, and the car park has none. Not confirmed that the track fully reopened after the 2026 works. 30 December: the walk and visitor pages opened ($8 a car, 7 am to 8 pm in daylight saving, 0.8 km return), but current closures load from api-prd.nswparks.cloud, which is blocked: still not known whether the track fully reopened after the 2026 works. |
| Shields Orchard, Bilpin | Needs more | 2270 Bells Line of Road, Bilpin | No map point. Season opening for 2027 not announced. |
| Cape Solander | Needs more | No arrival point checked yet | Two map points agree within 10 m. Waiting on whether the works affect the lookout: current closures load from a blocked address (api-prd.nswparks.cloud). |
| Robertson Lookout, Mount Keira | **In the app data** | At the map point; see the visiting details | Official page opened 30 December; details in the app data as `pick:robertson-lookout-keira`. |
| Byarong Park, Mount Keira | **In the app data** | Picnic area car park | Official page opened 30 December; details in the app data as `pick:byarong-park`. |
| Jamberoo Lookout | **In the app data** | Lookout car park | Official page opened 30 December; details in the app data as `pick:jamberoo-lookout`. |
| Stockton Sandspit, Newcastle | Needs more | No arrival point checked yet | One map point only. 30 December, second round: still no arrival point: no car park in the map data near the pin. |
| Yuelarbah Track, Glenrock | **In the app data** | Burwood Road car park | Official page opened 30 December; details in the app data as `pick:yuelarbah-track`. |
| Arabanoo Lookout, Dobroyd Head | **In the app data** | At the map point; see the visiting details | Official page opened 30 December; details in the app data as `pick:arabanoo-lookout`. |
| Bungoona Lookout, Royal National Park | **In the app data** | Car park by the park office, Audley | Official page opened 30 December; details in the app data as `pick:bungoona-lookout`. |
| Hawkesbury Lookout | **In the app data** | Lookout car park, Hawkesbury Road | Official page opened 30 December; details in the app data as `pick:hawkesbury-lookout`. |
| Merewether Ocean Baths | Needs more | No arrival point checked yet | No OpenStreetMap point within 160 m of the pin. |
| Newcastle Ocean Baths | Needs more | No arrival point checked yet | No OpenStreetMap point within 160 m of the pin. |
| Hunter Wetlands Centre | Needs more | No arrival point checked yet | Entry price and opening hours are not on the page that opens. |

## Nantucket, Massachusetts

**Second round, 30 December:** the Town of Nantucket pages could be opened. Brant Point, Sanford Farm, Tupancy Links and Cisco Beach are now in the app, with eight new places (`picks-us-nantucket` in `src/data/worldPicks.json`). Still waiting: 6 need more, 1 rejected.

| Place | Status | Way in | Why this status |
| --- | --- | --- | --- |
| Sankaty Head Light | Needs more | 122 Baxter Road, Siasconset | The lighthouse was moved back from the cliff in 2007 (general knowledge, and noted in the starter pack) and no source says whether these map points are from before or after. A pin on the old spot would be at the cliff edge. Parking, and whether Baxter Road is open all the way, not confirmed. |
| Squam Swamp | Needs more | Wauwinet Road, about 1.5 miles along, just past Pocomo Road | No map point. Hunting season dates not confirmed: this matters for autumn and winter walks. |
| West End Overlook | Needs more | Dirt road off Eel Point Road, Madaket | No map point and no second independent source. |
| Whaling Museum roof deck | Needs more | 13 Broad Street | Prices are on the Town page; opening hours need nha.org. |
| Low Beach | Needs more | Dirt road off Ocean Avenue, Siasconset | The car park is described but not mapped. |
| Altar Rock | Needs more | Dirt road from Polpis Road | No map point, and nothing says whether an ordinary car can manage the road. |
| Sconset Bluff Walk | Rejected | None checked | Active cliff erosion, and no source says how much of the path is safe and open today. |

## Marrakech, Ourika and Azilal

1 ready to check, 6 need more, 1 rejected.

| Place | Status | Way in | Why this status |
| --- | --- | --- | --- |
| Jardin Majorelle | **In the app** | Rue Yves Saint Laurent, Guéliz, Marrakech | Operator and regional tourism agree on the place, address and public entry; two open map records agree within 15 m. |
| Menara Gardens | **In the app** | Reached by Avenue de la Ménara; exact public gate not settled | The entrance needs a map pin: one guide says the northern gate, another the corner of Avenue Bab Jdid. Opening hours conflict, even on the tourism office’s own pages. |
| Cyber Parc Arsat Moulay Abdeslam | **In the app** | Off Avenue Mohammed V; gate not settled | Only one precise map point. No official page could be read for hours or the entrance. |
| Le Jardin Secret | Needs more | 121 Rue Mouassine, in the medina: walk in, no cars | No open map record found: the only coordinates (about 31.6309, -7.9900) come from commercial travel guides. |
| Jemaa el-Fna | Needs more | Open square: arrive on foot | No source confirms what is open to walkers today after the rebuilding works. |
| Jardin Bio-Aromatique d’Ourika | Needs more | About km 34 on the Ourika road, Tnine Ourika | No map point found. Hours, price and seasonal closing not confirmed by the operator. |
| Ouzoud Falls | Needs more | Car park beside Tanaghmeilt village (one travel guide only) | The pin is the waterfall in the gorge. It needs the car park at the top, by Tanaghmeilt village, confirmed. Only one open map record. |
| Ourika Valley drive to Setti Fatma | Rejected | None checked | It is a drive, not a place, with no checked route or arrival point. Repeated flash floods and rockfall closures: not something the app should suggest without live road information. |

## Cairo and Giza

5 ready to check, 3 need more, 0 rejected.

| Place | Status | Way in | Why this status |
| --- | --- | --- | --- |
| Grand Egyptian Museum | Ready to check | El Remayah Square, Cairo–Alexandria Desert Road, Giza | Operator and the State Information Service agree on public entry and booking; map records agree. |
| Egyptian Museum, Tahrir Square | **In the app** | North side of Tahrir Square, downtown Cairo | Ministry page and a 2026 guide agree it is open; two map records agree within 30 m. |
| Coptic Museum | **In the app** | 3 Mar Girgis Street, Old Cairo | Ministry and the Coptic Church agree on the address; three map records agree within 40 m. |
| Manial Palace Museum | **In the app** | 1 El Saray Street, Manial, Rhoda Island | Ministry, a Cairo guide and a ticket seller agree on address and hours; two map records agree within 55 m (they may share an origin). |
| Al-Azhar Park | Ready to check | Salah Salem Street, El-Darb El-Ahmar | The governorate and the park agree on hours and public entry; a second map record agrees within 20 m. |
| Cairo Citadel | Needs more | From Salah Salem Street; gate not settled | The visitor gate is not confirmed, and the pin sits in the middle of a walled hill. |
| Saqqara | Needs more | Ticket entrance near the Imhotep Museum: no map point | The pin is the Step Pyramid, not the ticket office. Drivers need the entrance. |
| Giza Pyramids | Needs more | New visitor centre, Cairo–Fayoum Road: no map point | No checked map point for the new visitor centre. A pin on the pyramids would send people to the closed gate, so this must not go in yet. |

## Wrong points found in our own data

Corrected on 30 December: Mount Barker Summit (about 4 km out) and Laratinga Wetlands (1.6 km) in the waiting list, and Mount Lofty Summit (about 430 m) in the app's own list.

Settled, waiting for the lead to fix:

- **Windy Point Lookout** in `curatedPlaces.json` (`near` [138.6325, -35]) is about 2.4 km too far east. Use the point already in our catalogue, **[138.60594, -35.0004]**. A separate map record, [Windy Point Recreation Park](https://mapcarta.com/28668514) (also [on Wikidata](https://www.wikidata.org/wiki/Q21935826)), is about 110 m from it, and both are listed as under 600 m from Lynton station. The old point is beside Belair station instead. **Corrected 30 December.**
- **Hindmarsh Falls** in the waiting list says a 1.2 km, 30 minute walk. The sources say 200 to 300 m return.

## Biggest gaps for our testers

- **Adelaide Hills:** The Cedars (one more map record) and Mount George (car park pin) are closest. Neither Laratinga nor Mount Barker Summit has a usable photo yet. Beerenberg only needs an open map point; Stirling Market and the Mount Barker market need one too.
- **New South Wales:** our picks are mostly waterfalls, lookouts and national parks. Barrenjoey, West Head, Mount Annan and Carriageworks help around Sydney, but there is no plant-based café or op shop there yet, and nothing in the far west.
- **Nantucket:** 15 places are now in the app. Sankaty Head and Squam still need their owners’ pages.
- **Marrakech:** covered in and near the city since tonight. Ouzoud Falls and the Ourika garden still need a car park.
- **Cairo:** well covered, but the pyramids must wait for a pin on the new visitor centre: a pin on the pyramids leads to the closed gate.

## Official sites that would settle the most

Exact names, best first. "Seen blocked" means a request from here was refused; the others are assumed blocked, not tested. Opening these pages is what turns "ready to check" into checked.

| Site | What it would settle | Seen blocked |
| --- | --- | --- |
| `www.parks.sa.gov.au` | Mount Lofty, Mount George, the new Hindmarsh Valley park | Yes |
| `www.nationalparks.nsw.gov.au` | West Head, Barrenjoey, Somersby Falls, Fairfax Walk | Yes |
| `www.mountbarker.sa.gov.au` | Laratinga, Mount Barker Summit, The Cedars | Not tested |
| `southaustralia.com` | Beerenberg, Willunga, The Organic Market, Mount Barker Summit | Not tested |
| `egymonuments.gov.eg` | Five Cairo and Giza places | Yes |
| `engage.ahc.sa.gov.au` | Stirling Market dates and road closure | Not tested |
| `www.nsw.gov.au` | Carriageworks, Mount Annan, Barrenjoey, Tacking Point | Not tested |
| `www.nantucketlandbank.org` | Sanford Farm, Cisco Beach, West End Overlook | Not tested |
| `nantucketconservation.org` | Sanford Farm, Squam Swamp, Tupancy Links | Yes |
| `visitmarrakech.com` | Menara, Majorelle, Le Jardin Secret | Yes |
| `visitvictorharbor.com` | Hindmarsh Falls | Not tested |
| `willungafarmersmarket.com.au` | Holiday market dates | Not tested |
| `beerenberg.com.au` | Shop hours and picking season | Not tested |
| `carriageworks.com.au` | Summer break dates | Not tested |
| `gem.eg` | Grand Egyptian Museum and Giza visitor centre | Yes |
| `sconsettrust.org` | Sankaty Head pin after the move | Yes |
| `www.nantucket-ma.gov` | Brant Point, Cisco Beach parking | Yes |
| `www.vinnies.org.au` | Mount Barker shop hours | Not tested |
| `www.jardinmajorelle.com` | Closing time | Not tested |
| `azharpark.com` | Hours and prices | Not tested |

These give facts, not map points. The missing pins need an open map: `nominatim.openstreetmap.org` is now allowed (one small lookup a second at most).
