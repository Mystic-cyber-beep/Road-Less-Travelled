import { LonLat } from '../core/geo';
import { dirtDrives } from './dirtRoads';

/**
 * Scenic drives (South Australia, plus checked drives worldwide). Real, public roads that are worth driving
 * for their own sake: sealed, unless marked `unsealed`. Points are approximate places on the road itself, used only as directions
 * waypoints; times and distances are estimates. Each line of "why" is a plain fact about the road.
 * To be checked by Kara on a real outing; more regions once a reliable source is chosen.
 */
export interface ScenicDrive {
  id: string;
  name: string;
  from: LonLat; // [lon, lat]
  to: LonLat;
  via: LonLat[];
  km: number;
  terrain: 'hills' | 'coast' | 'country';
  why: string;
  /** where it is, for the Scenic drives collection (the South Australian test list is SA) */
  region?: string;
  country?: string;
  /** the official or other source the facts came from (paraphrased, never copied) */
  source?: { label: string; url: string };
  /**
   * 'road': points on the road itself; 'towns': the towns and places it passes through, in order
   * (maps picks the roads between them, so check the official route map)
   */
  waypoints?: 'road' | 'towns';
  /** a shorter section worth doing on its own when time is short */
  section?: { name: string; from: LonLat; to: LonLat; via: LonLat[]; km: number };
  /** all or part of it is unsealed, by its official page: left out of "Everyday car" plans */
  unsealed?: true;
  /** what to check first: surface, closures, seasons, ferries */
  check?: string;
  /** nobody from the app has been: what we can't say about it, first under "Good to know" */
  unseen?: string;
  /** the day its source was read, where that was written down */
  checked?: string;
}

export const SCENIC_DRIVES: ScenicDrive[] = [
  // ---- Worldwide (26 Dec): proposed from official tourism and road-authority pages (paraphrased);
  //      waypoints are the towns along the road, checked by the development session to about 1.5 km.
  //      Sources not re-read from the build machine: Kara to spot-check on a trip. ----
  { id: 'scenic:great-ocean-road', name: 'Great Ocean Road (B100), Torquay to Allansford', region: 'Great Ocean Road, Victoria', country: 'AU', terrain: 'coast', km: 243, waypoints: 'towns',
    from: [144.3180, -38.3310], to: [142.5900, -38.3850], via: [[143.9770, -38.5420], [143.6710, -38.7570], [143.3900, -38.6800], [143.1570, -38.6950], [142.8770, -38.6050]],
    why: 'Built by returned WWI soldiers as a memorial, the road clings to the cliffs past Lorne and Apollo Bay, climbs through the Otways rainforest, then runs along the limestone stacks of the Port Campbell coast.',
    source: { label: 'Visit Victoria: Great Ocean Road', url: 'https://www.visitmelbourne.com/regions/great-ocean-road' },
    section: { name: 'Princetown to Peterborough (the Twelve Apostles coast)', from: [143.1570, -38.6950], to: [142.8770, -38.6050], via: [[143.1050, -38.6650], [143.0710, -38.6470]], km: 32 },
    check: 'Very busy at holiday times; narrow and winding between Lorne and Apollo Bay. Landslips occasionally close sections: check VicTraffic first.' },
  { id: 'scenic:grand-pacific-drive', name: 'Grand Pacific Drive, Royal National Park to Kiama', region: 'Sydney south coast, NSW', country: 'AU', terrain: 'coast', km: 110, waypoints: 'towns',
    from: [151.0540, -34.0600], to: [150.8600, -34.6710], via: [[150.9820, -34.2090], [150.9700, -34.2530], [150.8930, -34.4250], [150.8550, -34.5600]],
    why: 'Through the forest of Royal National Park to Bald Hill lookout, then over the Sea Cliff Bridge that curves out around the cliffs, down the Illawarra coast to Kiama’s blowhole.',
    source: { label: 'Grand Pacific Drive (official site)', url: 'https://www.grandpacificdrive.com.au/' },
    section: { name: 'Stanwell Tops to Thirroul over the Sea Cliff Bridge', from: [150.9820, -34.2090], to: [150.9240, -34.3170], via: [[150.9700, -34.2530]], km: 15 },
    check: 'Royal National Park has an entry fee for vehicles stopping in the park; Lawrence Hargrave Drive is narrow and busy on weekends.' },
  { id: 'scenic:great-eastern-drive', name: 'Great Eastern Drive, Orford to St Helens', region: 'East coast, Tasmania', country: 'AU', terrain: 'coast', km: 176, waypoints: 'towns',
    from: [147.8730, -42.5590], to: [148.2400, -41.3210], via: [[147.9130, -42.5090], [148.0730, -42.1230], [148.2980, -41.8740], [148.2470, -41.4640]],
    why: 'Tasmania’s east coast: Spiky Bridge, Swansea, the side road to Freycinet and Wineglass Bay, Bicheno’s blowhole and the turn-off to the Bay of Fires.',
    source: { label: 'Great Eastern Drive (official site)', url: 'https://www.greateasterndrive.com.au/' },
    section: { name: 'Swansea to Bicheno', from: [148.0730, -42.1230], to: [148.2980, -41.8740], via: [], km: 40 },
    check: 'Allow extra time for the Freycinet side trip (Coles Bay Road, about 28 km each way). Wildlife on the road at dusk.' },
  { id: 'scenic:caves-road-margaret-river', name: 'Caves Road, Dunsborough to Augusta', region: 'Margaret River, Western Australia', country: 'AU', terrain: 'country', km: 110, waypoints: 'towns',
    from: [115.1050, -33.6150], to: [115.1590, -34.3140], via: [[115.0320, -33.6460], [115.0420, -33.9500], [115.0700, -34.1500], [115.1360, -34.3740]],
    why: 'A winding road behind the coast past Yallingup, wineries, the limestone caves and the tall karri trees of Boranup Forest, ending near Cape Leeuwin.',
    source: { label: 'Margaret River Busselton Tourism', url: 'https://www.margaretriver.com/' },
    section: { name: 'Boranup Drive through the karri forest', from: [115.0700, -34.1300], to: [115.0700, -34.1700], via: [], km: 14 },
    check: 'Boranup Drive is unsealed (usually fine for 2WD). Watch for kangaroos at dawn and dusk.' },
  { id: 'scenic:milford-road', name: 'Milford Road (SH94), Te Anau to Milford Sound', region: 'Fiordland, New Zealand', country: 'NZ', terrain: 'hills', km: 119, waypoints: 'towns',
    from: [167.7170, -45.4140], to: [167.9250, -44.6720], via: [[167.8300, -45.1900], [168.0120, -45.0730], [168.1100, -44.8220], [168.0210, -44.7650]],
    why: 'Along Lake Te Anau, up the Eglinton Valley past Mirror Lakes, over the Divide and through the Homer Tunnel to the walls and waterfalls of Milford Sound.',
    source: { label: 'Milford Road (NZ Transport Agency’s Milford Road site)', url: 'https://www.milfordroad.co.nz/' },
    section: { name: 'Te Anau to Mirror Lakes', from: [167.7170, -45.4140], to: [168.0120, -45.0730], via: [[167.8300, -45.1900]], km: 57 },
    check: 'No fuel past Te Anau. Avalanche risk in winter and spring: chains may be required and the road can close. Check NZTA road status.' },
  { id: 'scenic:no-geiranger-trollstigen', name: 'National Tourist Route Geiranger–Trollstigen', region: 'Møre og Romsdal, Norway', country: 'NO', terrain: 'hills', km: 104, waypoints: 'towns',
    from: [7.2070, 62.1010], to: [7.6900, 62.5670], via: [[7.1570, 62.1190], [7.1800, 62.2200], [7.2600, 62.2960], [7.6650, 62.4530]],
    why: 'Up the Eagle Road hairpins above Geirangerfjord, a ferry across Norddalsfjord, through Valldal’s strawberry valley, then down the eleven hairpins of Trollstigen to Åndalsnes.',
    source: { label: 'Norwegian Scenic Routes: Geiranger–Trollstigen', url: 'https://www.nasjonaleturistveger.no/en/routes/geiranger-trollstigen/' },
    section: { name: 'Trollstigen plateau and hairpins', from: [7.6650, 62.4530], to: [7.6900, 62.5000], via: [], km: 12 },
    check: 'Trollstigen is closed in winter, opens on a different date each spring and can close for work or rockfall: check it’s open before you go. The 104 km is the whole official route, which starts at Langvatnet, a little before Geiranger. Includes the Eidsdal–Linge ferry. Narrow hairpins; large vehicles have limits.' },
  { id: 'scenic:no-lofoten', name: 'National Tourist Route Lofoten (E10)', region: 'Lofoten, Norway', country: 'NO', terrain: 'coast', km: 230, waypoints: 'towns',
    from: [14.7900, 68.4100], to: [13.0030, 67.8790], via: [[14.5680, 68.2340], [13.6120, 68.1470], [13.1320, 67.9480], [13.0890, 67.9320]],
    why: 'Down the chain of Lofoten islands on bridges and causeways, past white beaches, fishing villages of red cabins and steep peaks straight out of the sea.',
    source: { label: 'Norwegian Scenic Routes: Lofoten', url: 'https://www.nasjonaleturistveger.no/en/routes/lofoten/' },
    section: { name: 'Hamnøy to Å', from: [13.1320, 67.9480], to: [13.0030, 67.8790], via: [[13.0890, 67.9320]], km: 12 },
    check: 'The 230 km is the whole official route, with its side roads, starting at Raftsundet; the main road alone is shorter. Busy in summer with narrow bridges and limited parking in villages; no wild parking on private land. Midnight sun late May to mid July.' },
  { id: 'scenic:it-amalfi-coast-ss163', name: 'Amalfi Coast Road (SS163), Positano to Vietri sul Mare', region: 'Campania, Italy', country: 'IT', terrain: 'coast', km: 50, waypoints: 'towns',
    from: [14.4850, 40.6280], to: [14.7270, 40.6720], via: [[14.5310, 40.6110], [14.6030, 40.6340], [14.6400, 40.6500], [14.6820, 40.6630]],
    why: 'A narrow road cut into the cliffs above the sea, linking Positano, Praiano, Amalfi, Atrani, Minori and Maiori.',
    source: { label: 'ANAS (Italian state roads)', url: 'https://www.stradeanas.it/' },
    section: { name: 'Positano to Amalfi', from: [14.4850, 40.6280], to: [14.6030, 40.6340], via: [[14.5310, 40.6110]], km: 17 },
    check: 'Very narrow with buses; summer traffic restrictions by number plate have applied to non-resident vehicles; parking is scarce and costly. Consider the bus or ferry in peak season.' },
  { id: 'scenic:hr-makarska-riviera', name: 'Adriatic coast road (D8), Omiš to Makarska', region: 'Dalmatia, Croatia', country: 'HR', terrain: 'coast', km: 40, waypoints: 'towns',
    from: [16.6900, 43.4440], to: [17.0220, 43.2970], via: [[16.7810, 43.4200], [16.9310, 43.3710], [16.9670, 43.3390]],
    why: 'The coast road under the Biokovo mountains, from the Cetina gorge at Omiš along pebble beaches and pine-shaded villages to Makarska.',
    source: { label: 'Hrvatske ceste (Croatian Roads)', url: 'https://hrvatske-ceste.hr/' },
    section: { name: 'Brela to Makarska', from: [16.9310, 43.3710], to: [17.0220, 43.2970], via: [[16.9670, 43.3390]], km: 15 },
    check: 'Heavy summer traffic; the Biokovo Skywalk road above Makarska is a separate toll road with limited vehicle numbers.' },
  // ---- Founder research 25 Dec (official tourism pages, paraphrased; waypoints from Wikidata) ----
  { id: 'scenic:route-31-coastal', name: 'Route 31 Coastal Drive', region: 'Adelaide’s southern coast', country: 'AU', terrain: 'coast', km: 31, waypoints: 'towns',
    from: [138.4750, -35.1190], to: [138.4480, -35.3300], via: [[138.4670, -35.1500], [138.4800, -35.2230], [138.4650, -35.2660], [138.4540, -35.2810]],
    why: 'The marked coastal route from O’Sullivan Beach to Sellicks Beach: Port Noarlunga’s reef, the Maslin and Port Willunga cliffs, and Aldinga’s long beach',
    source: { label: 'South Australian Tourism Commission: Route 31 Coastal Drive', url: 'https://southaustralia.com/products/adelaide/attraction/route-31-coastal-drive' },
    section: { name: 'Port Willunga to Sellicks Beach', from: [138.4650, -35.2660], to: [138.4480, -35.3300], via: [[138.4540, -35.2810]], km: 9 },
    check: 'Not yet driven with the app. Follow the Route 31 signs; parts run through suburbs. Driving on Aldinga and Sellicks beaches has its own rules and tide limits.' },
  { id: 'scenic:route-52-hills-seascapes', name: 'Hills & Seascapes Discovery Drive (Route 52)', region: 'Fleurieu Peninsula', country: 'AU', terrain: 'hills', km: 85, waypoints: 'towns',
    from: [138.3859, -35.5220], to: [138.3170, -35.4500], via: [[138.3558, -35.5641], [138.1980, -35.5700], [138.1870, -35.5244], [138.2330, -35.5500]],
    why: 'A loop through the southern Fleurieu hills to the coast: Torrens Vale, Parawa’s high country, Delamere, then down to Rapid Bay, Second Valley and Normanville',
    source: { label: 'South Australian Tourism Commission: Hills and Seascapes Discovery Drive, Route 52', url: 'https://southaustralia.com/products/fleurieu-peninsula/attraction/hills-and-seascapes-discovery-drive-tourist-route-52' },
    section: { name: 'Rapid Bay, Second Valley and Normanville', from: [138.1870, -35.5244], to: [138.3170, -35.4500], via: [[138.2330, -35.5500]], km: 20 },
    check: 'Hill roads with some narrow, winding sections. Parts of Deep Creek National Park and all of Talisker, off this route, were still closed after bushfire on 30 December 2026. Check fire danger and road conditions first.' },
  // ---- Unsealed and forest drives (30 Dec 2026): each page was opened and read; road junctions and
  //      towns come from OpenStreetMap. None has been driven with the app yet, and each says so. ----
  { id: 'scenic:brachina-gorge', name: 'Brachina Gorge Geological Trail', region: 'Flinders Ranges', country: 'AU', terrain: 'country', km: 20, waypoints: 'road', unsealed: true,
    from: [138.6860, -31.3157], to: [138.5265, -31.3375], via: [[138.6317, -31.3373], [138.5865, -31.3337], [138.5573, -31.3443]],
    why: 'Drive east to west through 130 million years of rock, with signs along the way, and look for yellow-footed rock-wallabies late in the day',
    source: { label: 'National Parks and Wildlife Service SA: Ikara–Flinders Ranges National Park', url: 'https://www.parks.sa.gov.au/parks/ikara-flinders-ranges-national-park' },
    check: 'Unsealed, with surfaces that change with the weather: the park says high-clearance two-wheel drives can use its public roads. Pay the park entry fee ($14.40 a car) before you arrive. Remote and very hot in summer, when many walks are closed. Check park alerts first. Not yet driven with the app.' },
  { id: 'scenic:westall-way-loop', name: 'Westall Way Loop, Streaky Bay', region: 'Eyre Peninsula', country: 'AU', terrain: 'coast', km: 32, waypoints: 'road', unsealed: true,
    from: [134.1904, -32.8775], to: [134.1676, -32.8966], via: [[134.1105, -32.8701], [134.0811, -32.8941], [134.0888, -32.9244], [134.1550, -32.9109]],
    why: 'A loop of wild coast from Sceale Bay Road: high cliffs, the Granites lagoon, the calm rock pools at Smooth Pool and the white Yanerbie dunes',
    source: { label: 'South Australian Tourism Commission: Westall Way Loop', url: 'https://southaustralia.com/products/eyre-peninsula/attraction/westall-way-loop-coastal-scenic-drive' },
    check: 'Unsealed, and may have rough sections: take it slowly. Keep well back from the cliff edges. Not yet driven with the app.' },
  { id: 'scenic:wallingat-forest', name: 'Wallingat Forest Drive', region: 'Barrington Coast, NSW', country: 'AU', terrain: 'country', km: 25, waypoints: 'road', unsealed: true,
    from: [152.4595, -32.3745], to: [152.4468, -32.3434], via: [[152.4005, -32.3178], [152.4259, -32.3033]],
    why: 'A loop under tall gums and cabbage palms near Forster, with picnic spots at Sugar Creek and by the Wallingat River',
    source: { label: 'NSW National Parks: Wallingat Forest drive', url: 'https://www.nationalparks.nsw.gov.au/things-to-do/driving-routes/wallingat-forest-drive' },
    check: 'Unsealed: the park says wet weather makes it unsuitable for ordinary cars. Narrow and two-way, shared with bikes, walkers and horses. The Boggy Creek bridge takes 3 tonnes at most. No pets. The map shows the park roads only roughly: follow the signs. Not yet driven with the app.' },
  { id: 'scenic:way-way-creek', name: 'Way Way Creek Road', region: 'Nambucca Valley, NSW', country: 'AU', terrain: 'country', km: 17, waypoints: 'road', unsealed: true,
    from: [152.9114, -30.7521], to: [152.9159, -30.7457], via: [[152.9009, -30.7603], [152.9276, -30.7910], [152.9389, -30.7525]],
    why: 'A short loop off the old highway south of Macksville, through tall rainforest and over creeks, with a picnic area at The Pines',
    source: { label: 'NSW National Parks: Way Way Creek Road drive', url: 'https://www.nationalparks.nsw.gov.au/things-to-do/driving-routes/way-way-creek-road-drive' },
    check: 'The page doesn’t say what the surface is, so treat it as unsealed and check after rain. Little phone reception. No pets in the park. Not yet driven with the app.' },
  { id: 'scenic:myrtle-scrub', name: 'Myrtle Scrub Scenic Drive', region: 'Cottan-Bimbang, NSW', country: 'AU', terrain: 'country', km: 14, waypoints: 'road', unsealed: true,
    from: [152.0148, -31.3358], to: [152.0601, -31.3893], via: [[152.0069, -31.3693], [152.0325, -31.3932]],
    why: 'Leave the Oxley Highway for half an hour of old-growth forest, with a picnic spot by the timber bridge at Cells River, and lyrebirds if you’re lucky',
    source: { label: 'NSW National Parks: Myrtle Scrub scenic drive', url: 'https://www.nationalparks.nsw.gov.au/things-to-do/driving-routes/myrtle-scrub-scenic-drive' },
    check: 'Unsealed, and slippery after rain: check the weather first. Little phone reception. No pets. It joins the highway at both ends. Not yet driven with the app.' },
  { id: 'scenic:moonpar-forest', name: 'Moonpar Forest Drive, Dorrigo', region: 'Dorrigo, NSW', country: 'AU', terrain: 'country', km: 75, waypoints: 'road', unsealed: true,
    from: [152.6215, -30.2696], to: [152.7120, -30.3400], via: [[152.6505, -30.2286], [152.6914, -30.1891], [152.7523, -30.2037], [152.7896, -30.2327]],
    why: 'A day out from Dorrigo through two national parks: tall forest, riverside picnics at Platypus Flat and short walks from the road',
    source: { label: 'NSW National Parks: Moonpar Forest drive', url: 'https://www.nationalparks.nsw.gov.au/things-to-do/driving-routes/moonpar-forest-drive' },
    check: 'The 75 km is the whole loop from Dorrigo; the park suggests 5 hours with stops. It can turn boggy in rain, and the Nymboida River bridge floods: check for closures first. No pets. Not yet driven with the app.' },
  { id: 'scenic:coast-to-highlands', name: 'Coast to the Highlands: Nowra to Marulan', region: 'South Coast and Southern Highlands, NSW', country: 'AU', terrain: 'hills', km: 100, waypoints: 'towns',
    from: [150.6000, -34.8741], to: [150.0090, -34.7112], via: [[150.5360, -34.7352], [150.4834, -34.6468], [150.3710, -34.5486], [150.2990, -34.6562], [150.1580, -34.6932]],
    why: 'Over the mountain from Nowra to Kangaroo Valley and Fitzroy Falls, then across the Highlands by Bundanoon',
    source: { label: 'NSW National Parks: Coast to the Highlands scenic drive', url: 'https://www.nationalparks.nsw.gov.au/things-to-do/driving-routes/coast-to-the-highlands-scenic-drive-kangaroo-valley' },
    check: 'About 100 km one way, 2 hours without stops. Parking fees apply at Fitzroy Falls ($4) and Bundanoon ($8). Little phone reception in the park. The page doesn’t give the road surface or say how steep it is. Not yet driven with the app.' },
  { id: 'scenic:nz-catlins', name: 'Southern Scenic Route: the Catlins', region: 'Otago and Southland', country: 'NZ', terrain: 'coast', km: 290, waypoints: 'towns',
    from: [170.5036, -45.8742], to: [168.3474, -46.4114], via: [[169.7396, -46.2368], [169.6670, -46.4500], [169.4692, -46.5596], [168.7980, -46.5740]],
    why: 'Dunedin to Invercargill the long way, through the Catlins: Balclutha, Owaka, Papatowai and Fortrose, with forest, waterfalls and wild coast',
    source: { label: 'Tourism New Zealand: Southern Scenic Route itinerary', url: 'https://www.newzealand.com/au/feature/south-island-southern-scenic-itinerary/' },
    section: { name: 'Owaka to Papatowai', from: [169.6670, -46.4500], to: [169.4692, -46.5596], via: [], km: 25 },
    check: 'A full day or two. Some side roads to the Catlins sights are gravel; check road and weather conditions (NZTA) first.' },
  { id: 'scenic:nz-southern-scenic-west', name: 'Southern Scenic Route: Invercargill to Te Anau', region: 'Southland and Fiordland', country: 'NZ', terrain: 'country', km: 200, waypoints: 'towns',
    from: [168.3474, -46.4114], to: [167.7172, -45.4141], via: [[167.6910, -46.1300]],
    why: 'West along the coast to Tuatapere, then north through the farmland and lakes towards Fiordland',
    source: { label: 'Tourism New Zealand: Southern Scenic Route itinerary', url: 'https://www.newzealand.com/au/feature/south-island-southern-scenic-itinerary/' },
    check: 'Long and remote in places: fuel up, and check conditions before heading into Fiordland.' },
  { id: 'scenic:no-atlantic-road', name: 'The Atlantic Road (Atlanterhavsvegen)', region: 'Møre og Romsdal', country: 'NO', terrain: 'coast', km: 8, waypoints: 'towns',
    from: [7.2964, 63.0047], to: [7.4431, 63.0133], via: [[7.3742, 63.0215]],
    why: 'One of Norway’s National Tourist Routes: about 8 km of road and bridges hopping across islands to the open sea, with Eldhusøya’s walkway and viewpoint halfway',
    source: { label: 'Norwegian Scenic Routes: Atlanterhavsvegen', url: 'https://www.nasjonaleturistveger.no/en/routes/atlanterhavsvegen/' },
    check: 'Exposed to the sea: in storms waves can break over the road. Check the Norwegian road authority’s traffic information first.' },

  { id: 'scenic:gorge-road', name: 'Gorge Road through the Torrens Gorge', from: [138.7115, -34.8695], to: [138.8170, -34.8415], via: [[138.7600, -34.8590]], km: 20, terrain: 'hills',
    why: 'Winds through the Torrens Gorge beside the river, from Athelstone to Cudlee Creek' },
  // Signed routes from the regional tourism page (30 Dec, asked for by the family): order and length
  // from the page as search results quote it (it can't be opened from the build machine) and
  // Wikipedia; town points from GeoNames and Wikipedia, so good to about 1 km.
  { id: 'scenic:onkaparinga-valley', name: 'Onkaparinga Valley Scenic Drive (B34), Hahndorf to Birdwood', region: 'Adelaide Hills', country: 'AU', terrain: 'hills', km: 34, waypoints: 'towns',
    from: [138.8078, -35.0286], to: [138.9648, -34.8183], via: [[138.8257, -34.9909], [138.8453, -34.9834], [138.8790, -34.9543]],
    why: 'Follows the valley from Hahndorf through Balhannah, Oakbank, Woodside, Charleston and Mount Torrens to Birdwood, past vineyards and roadside stalls',
    source: { label: 'Visit Adelaide Hills: Driving in the Adelaide Hills', url: 'https://www.visitadelaidehills.com.au/driving' },
    section: { name: 'Hahndorf to Woodside', from: [138.8078, -35.0286], to: [138.8790, -34.9543], via: [[138.8257, -34.9909], [138.8453, -34.9834]], km: 15 },
    check: 'A busy road between country towns: use the town car parks to stop. Check fire danger and road conditions first.' },
  { id: 'scenic:angas-river', name: 'Angas River Scenic Drive (B33), Stirling to Strathalbyn', region: 'Adelaide Hills', country: 'AU', terrain: 'hills', km: 38, waypoints: 'towns',
    from: [138.7160, -35.0042], to: [138.8925, -35.2598], via: [[138.7333, -35.0167], [138.7596, -35.0422], [138.7960, -35.1040], [138.8359, -35.1718]],
    why: 'South through the hills from Stirling by way of Aldgate, Mylor, Echunga and Macclesfield to the old river town of Strathalbyn',
    source: { label: 'Visit Adelaide Hills: Driving in the Adelaide Hills', url: 'https://www.visitadelaidehills.com.au/driving' },
    section: { name: 'Stirling to Echunga', from: [138.7160, -35.0042], to: [138.7960, -35.1040], via: [[138.7333, -35.0167], [138.7596, -35.0422]], km: 16 },
    check: 'Follow the B33 signs. Check fire danger and road conditions first.' },
  { id: 'scenic:torrens-valley', name: 'Torrens Valley Scenic Drive (B10), Tea Tree Gully to Mount Pleasant', region: 'Adelaide Hills', country: 'AU', terrain: 'hills', km: 37, waypoints: 'towns',
    from: [138.7265, -34.8209], to: [139.0510, -34.7730], via: [[138.8847, -34.8239], [138.9648, -34.8183]],
    why: 'Climbs out of the suburbs through Houghton and Inglewood, then follows the Torrens valley past Gumeracha and Birdwood to Mount Pleasant',
    source: { label: 'Visit Adelaide Hills: Driving in the Adelaide Hills', url: 'https://www.visitadelaidehills.com.au/driving' },
    section: { name: 'Gumeracha to Mount Pleasant', from: [138.8847, -34.8239], to: [139.0510, -34.7730], via: [[138.9648, -34.8183]], km: 19 },
    check: 'Few places to pull over between towns, so plan your stops in Gumeracha and Birdwood. Check fire danger and road conditions first.' },
  { id: 'scenic:greenhill-road', name: 'Greenhill Road to Balhannah', region: 'Adelaide Hills', from: [138.6600, -34.9450], to: [138.8257, -34.9909], via: [[138.7270, -34.9590], [138.7450, -34.9570]], km: 23, terrain: 'hills',
    why: 'Climbs from the edge of the city with views back over Adelaide, then winds through Summertown, Uraidla and Carey Gully to Balhannah',
    source: { label: 'Visit Adelaide Hills: Best Adelaide Hills Drives, Greenhill Road', url: 'https://www.visitadelaidehills.com.au/article/greenhill-road-drive' },
    section: { name: 'Greenhill Road to Summertown', from: [138.6600, -34.9450], to: [138.7270, -34.9590], via: [], km: 10 },
    check: 'Popular with cyclists: leave at least 1 m when passing, 1.5 m over 60 km/h.' },
  { id: 'scenic:summit-road', name: 'Summit Road over Mount Lofty', from: [138.7065, -34.9925], to: [138.7260, -34.9590], via: [[138.7085, -34.9780]], km: 7, terrain: 'hills',
    why: 'Runs along the top of the ranges past Mount Lofty Summit, between Crafers and Summertown' },
  { id: 'scenic:norton-summit-road', name: 'Norton Summit Road', from: [138.6820, -34.9150], to: [138.7240, -34.9235], via: [], km: 6, terrain: 'hills',
    why: 'A winding climb through the foothills from Magill to Norton Summit' },
  { id: 'scenic:coast-glenelg-seacliff', name: 'The coast road, Glenelg to Seacliff', from: [138.5120, -34.9800], to: [138.5170, -35.0330], via: [[138.5150, -35.0170]], km: 7, terrain: 'coast',
    why: 'Follows the seafront past Brighton’s jetty, with the sea beside you most of the way' },
  // ---- Dirt roads within about 90 minutes of Adelaide (31 Dec): src/data/dirtRoads.ts ----
  ...dirtDrives(),
];
