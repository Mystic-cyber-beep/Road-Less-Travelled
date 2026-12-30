# Staged places: Bali and New Zealand, 30 December 2026

These places were **waiting for the lead to check**; the second round below says which are now in the app. The records are in `tools/catalogue/staging/indonesia.json` and `new-zealand.json`. The rules and the meaning of each status are in [STAGING.md](STAGING.md). The queue came from [the wave 2 research pack](INTERNATIONAL_PILOTS_WAVE2_2026-12-30.md).

## Second round, 30 December 2026: pages opened

`www.indonesia.travel` and `www.doc.govt.nz` could be opened this time, so everything in this section was read on the official page, and for New Zealand with DOC’s live alerts. Way-in points come from OpenStreetMap, matched to the directions on the page. The first round’s notes below are kept as they were.

**Now in the app** (`src/data/worldPicks.json`): 8 new places in Bali and 19 in New Zealand, and 33 existing picks corrected with visiting details, whole-walk times and car parks. Sanur Beach, Taman Ayun, The Grove, Wainui Falls, Wharariki and Cape Farewell left the waiting list this way.

**No photos were added**: Wikimedia Commons and Openverse both answered "too many requests", so the search stopped there.

**Third round, 30 December:** 18 more are in the app. Ubud gains Museum Puri Lukisan, Neka Art Museum and ARMA (their hours come from the map, and each note says so; allow about 45 minutes inside, so they suit a little over an hour, not one hour). Queenstown gains the Lake Dispute Walkway and Peregrine Loop. Ten short, easy New Zealand stops were added: Rainbow Falls, Manginangina Kauri Walk, Whakapapa Nature Walk, Aratiatia Rapids, Roaring Billy Falls, Ōkārito Wetland Walk, Lake Gunn Nature Walk, Alpine Nature Walk, Hawkes Lookout and Lake Rotoroa Nature Walk. Nantucket gains three small town parks. Two more are waiting: North Head (gate times and parking) and the Waiotapu Boardwalk (which car park). Left out because the official page says they are closed: Bowen Falls Walk and the boardwalk at Carter Scenic Reserve.

**Waiting in Bali**

| Place | What is missing |
| --- | --- |
| Museum Subak Masceti | Hours are known; it needs a map point for the entrance. |
| Museum Le Mayeur, Sanur | The official page was read but gives no opening hours or price, and the place’s own site was not reachable. |
| Museum Bali, Denpasar | The official page was read but gives no opening hours or price, and the place’s own site was not reachable. |
| Segara Ayu Beach, Sanur | Good details, but it is the same sand as Sanur Beach, 750 m away. Decide whether it should be its own place. |
| Seseh Beach | It needs a map point for the beach and somewhere to park. |
| Pura Batu Ngaus and Cemagi Beach | Only motorbike parking is mapped, and the page does not say whether visitors may enter the temple. |
| Nungnung Waterfall | It needs the car park point, the price, and the time the steps take. |
| Yeh Pulu reliefs | No official page of its own was found; it needs hours, price and the way in. |

**Waiting around Queenstown and Auckland** (`new-zealand-lakes-auckland.json`)

| Place | What is missing |
| --- | --- |
| Mt Crichton Loop Track | Wait until the bridge is replaced. |
| Okura Bush Walkway | It needs the Stillwater car park point and the time for the open half. |
| Rangitoto Summit Track | The app cannot yet count ferry times, so it would promise an outing that does not fit. |

**Auckland is still thin.** DOC looks after little inside the city. The maunga, the city parks and the regional parks need `www.aucklandcouncil.govt.nz` and `www.maunga.nz`, both blocked here. Queenstown Gardens needs `www.qldc.govt.nz`.

## First round

**How it was checked.** Every official website we tried was blocked, so **no page was opened**: facts come from search summaries read on 30 December. Points marked "our record" come from OpenStreetMap or Wikidata data already in the app. Wikimedia was off limits, so **no photo was looked at**; authors and licences are as the pack gave them. **Current track alerts were not read**, for any place.

**Totals (all 15 pack records, plus the one on hold):** 6 ready to check, 9 need more, 1 rejected. Sayuri is counted under "needs more" but sits in the file’s "skipped" list, because the checker has no café kind.

## Bali

| Place | Status | Way in | Why this status |
| --- | --- | --- | --- |
| Campuhan Ridge Walk | Ready to check (improves `curated:campuhan-ridge-walk`) | Lane beside the Warwick Ibah hotel, off Jalan Raya Campuhan, Ubud. On foot only: no cars or motorbikes on the path. | Improves a place the app already has: national tourism confirms free public access and the way in, and the app’s start point now has a second record 34 m away. Keep the app’s own pin. Parking still needs checking. |
| Jatiluwih Rice Terraces | Ready to check (improves `pick:jatiluwih`) | Visitor parking area in Jatiluwih village, Penebel, Tabanan. Buy the ticket at the counter, then walk: no cars or motorbikes on the field trails. | Improves a place the app already has. The operator confirms hours, tickets and trails, and the car park point has a second record 80 m away. The app’s main pin is about 370 m north of the car park: use the car park. Check it is the one beside the ticket counter. |
| Penglipuran Village and bamboo forest | Ready to check (improves `pick:penglipuran`) | Village car park outside the ticket gate, Kubu, Bangli. Vehicles stay there; walk in from the gate. | Improves a place the app already has: national tourism and public radio agree that cars park outside the gate, and the car park and village points agree within 65 m (both from OpenStreetMap; two other records also agree). Read the ticket rules before adding. |
| Sanur Beach and coastal path | Needs more (improves `pick:sanur-beach`) | Public beach entrance on Jalan Danau Buyan, Sanur (not through a hotel). No map point for it yet. | The app’s point is rounded and about 250 m from the only other record. It needs a map point for the public entrance on Jalan Danau Buyan and its car park. |
| Pura Taman Ayun | Needs more (improves `pick:taman-ayun`) | Temple entrance on Jalan Ayodya, Mengwi. Where visitors’ cars park is not settled. | The temple point is good (two records within 30 m) but sources disagree on where cars park. Confirm that the car park already in our record is the visitors’ one. |
| Taman Ujung Water Palace | Needs more | Main gate beside the car park and ticket office, Tumbu, Karangasem. The other gates are not for visitors. | Strong entry waiting on one thing: its three map records are 170 to 230 m apart, so it needs a map point for the main gate and car park. |
| Ngurah Rai mangrove boardwalk, Suwung Kauh | Rejected | None checked | On hold in the pack and still is: nobody confirms the boardwalk has reopened. The Batu Lumbang mangrove area nearby was taking visitors in March 2026 and is worth its own research. |

**Food and markets** (not counted by the checker):

- **Sayuri Healing Food, Ubud**: No map point found from any map record, and the staging checker has no café kind yet. Plant-based café; HappyCow last confirmed it fully vegan in May 2022. The pack found the menu mostly gluten-free but listing gluten and soy: never call it safe for allergies or coeliac disease. Hours differ on its own pages: 8 am to 10 pm or 11 pm.
- **Moksa, Sayan, Ubud**: No map point, and sources disagree on whether it is fully vegan or also uses dairy and honey. Hours not found. Plant-based restaurant with its own permaculture garden.
- **Ubud organic farmers’ market**: Not staged: no source newer than 2024, and the Wednesday site is given as three different places.
- **Sindhu night market, Sanur**: Not staged: only travel-seller guides, which disagree on the street and hours; no official page found.

## Golden Bay/Mohua

| Place | Status | Way in | Why this status |
| --- | --- | --- | --- |
| Te Waikoropupū Springs | Ready to check (improves `pick:te-waikoropupu-springs`) | Springs car park at the end of Te Waikoropupū Springs Road: State Highway 60 north from Tākaka, then Pupu Valley Road. About 7 km, sealed. | Improves a place the app already has: DOC confirms the car park, the accessible loop and the no-contact rule. The app’s main pin is about 150 m north-east of the car park, on the far side from the springs: move it. |
| Abel Tasman National Monument | Ready to check | Signposted car park on Abel Tasman Drive, a short way past the Port Tarakohe boat harbour towards Ligar Bay. The monument is a five-minute walk. | DOC gives a signposted car park and an easy track, and the pack’s missing second record is now found: land-survey names and Wikipedia agree within 50 m. The pin is the monument: put the arrival pin on the car park. |
| Pupu Hydro Walkway | Ready to check | Car park at the end of Pupu Valley Road, about 9 km from Tākaka, next to the turbine house. On the road to the springs, turn right just before the bridge over the Waikoropupū River. Do not drive on to the walkway’s 4WD track. | DOC and a local trail guide agree on the car park and the turn before the bridge; three records agree within 125 m. Read DOC’s current alert first, because the lower track is in poor shape. |
| The Grove Scenic Reserve | Needs more | Small car park and picnic area on Rocklands Road, about 1 km from Clifton: turn off Abel Tasman Drive into Clifton Road, then Rocklands Road. | Strong entry waiting on one thing: all three map points, which agree within 80 m, come from travel sites we may only compare with. It needs one open map record (OpenStreetMap or LINZ). |
| Labyrinth Rocks Park | Needs more | Park entrance on Scott Road, Motupipi, about 2 km from Tākaka. Street number is given as both 45 and 36. | No open map record, the street number is unsettled, and the only council page on access and parking dates from 2010. |
| Wainui Falls | Needs more | Signposted car park at Wainui Bay, about 300 m after the Wainui River bridge on Abel Tasman Drive, 20 km from Tākaka. Its exact map point is not settled. | The waterfall is well mapped, but it is more than 1 km from the road and the two car park points are 260 m apart. Drivers need the car park, not the falls. |
| Wharariki Beach | Needs more (improves `pick:wharariki-beach`) | Car park at the end of Wharariki Road, past the holiday park, then about 1 km (20 minutes) on foot over farm paddocks and through coastal forest. No map point for the car park yet. | Already in the app, but with no arrival point at all: its pin is on the beach, about 1 km past the end of the road. It needs the car park mapped. |
| Cape Farewell lookout | Needs more | Cape Farewell road-end car park: turn right off Wharariki Road at the sign, then about 200 m on foot. No settled map point. | Four map records spread over more than 1 km along a cliff edge. A pin on the headland could lead people towards unfenced cliffs, so it must wait for the car park or platform point. |

**Food and markets** (not counted by the checker):

- **The Wholemeal Café, Tākaka**: Well sourced but no map point found, and the staging checker has no café kind yet. Open daily 7.30 am to 3 pm on its own site; other listings differ. Many vegetarian and some vegan dishes, with gluten-free items labelled: not a promise for allergies or coeliac disease.
- **Tākaka Village Market**: Season not settled (weekly all year, October to April, or monthly in winter), no map point, and the checker has no market kind yet. Saturdays, about 9 am to 1.30 pm: food, produce, crafts and music.
- **Mussel Inn, Onekaka**: Not staged: closes for about six weeks each winter with no dates found, and gluten-free food not confirmed.

## What to tell people, whatever the status

- **Te Waikoropupū Springs:** sacred. Never touch the water, and no dogs.
- **Wainui Falls:** dry weather only. Do not cross the stream during or just after heavy rain.
- **Wharariki Beach:** DOC advises against swimming. Stay 20 m from seals. No dogs.
- **Cape Farewell:** stay behind the platform fence. Never route anyone along Farewell Spit.
- **Pupu Hydro Walkway:** keep children away from the water race. Never send a car up the 4WD track.
- **Penglipuran:** people live there. Closed for Nyepi.
- **Sayuri:** the menu lists gluten and soy. Never call it allergy safe.

The pack’s drive (Tākaka, Pōhara, the monument, Ligar Bay, Wainui) is not staged: it needs the Wainui car park point and a check of current road closures.

## Faults found in our own data

None of these was changed: they are in files this team does not own.

- **Truman Track** (`pending:truman-track`): the pin is about 4.7 km too far south, on the wrong side of Punakaiki. Around Us and Wikivoyage both give about -42.0941, 171.3433; DOC says it is north of the visitor centre. **Pin corrected 30 December.**
- **Lake Matheson** (`pending:lake-matheson`): about 5 km too far east, near Fox Glacier. The app’s own pick (-43.438, 169.963) matches Wikipedia: drop the waiting-list copy. **Pin corrected 30 December.**
- **Te Waikoropupū Springs** (`pick:te-waikoropupu-springs`): main pin about 150 m from the car park, on the far side from the springs.
- **Jatiluwih** (`pick:jatiluwih`): main pin about 370 m from its own car park. A second copy waits as `pending:jatiluwih`, 225 m from the car park.
- **Wharariki Beach** (`pick:wharariki-beach`): no arrival point, so directions aim at the sand about 1 km past the road end.
- **Sanur Beach** (`pick:sanur-beach`): a rounded point, about 250 m from the other record, with an arrival car park about 570 m away.
- **Campuhan Ridge Walk:** in the app and also waiting as `pending:campuhan-ridge`, 256 m apart. Drop the waiting-list copy.

## Websites that would settle the most

Tried once and blocked: `www.doc.govt.nz`, `www.nelsontasman.nz`, `mapcarta.com`, `www.goldenbaynz.co.nz`, `www.indonesia.travel`, `jatiluwih.id`, `disparda.baliprov.go.id`, `balitourismboard.or.id`, `denpasartourism.com`, `sayurihealingfood.com`.

- `www.doc.govt.nz` alone covers 7 of the 8 New Zealand records: alerts, dog rules and walk times.
- An OpenStreetMap or LINZ map lookup is what would move The Grove, Wainui Falls, Wharariki, Cape Farewell, Sanur and Taman Ujung to "ready": each is waiting on a car park or entrance point.
