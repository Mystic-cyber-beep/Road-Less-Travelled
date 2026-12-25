import { LonLat } from '../core/geo';

/**
 * Scenic drives (test list, South Australia). Real, public, sealed roads that are worth driving
 * for their own sake. Points are approximate places on the road itself, used only as directions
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
  /** what to check first: surface, closures, seasons, ferries */
  check?: string;
}

export const SCENIC_DRIVES: ScenicDrive[] = [
  // ---- Founder research 25 Dec (official tourism pages, paraphrased; waypoints from Wikidata) ----
  { id: 'scenic:route-31-coastal', name: 'Route 31 Coastal Drive', region: 'Adelaide’s southern coast', country: 'AU', terrain: 'coast', km: 31, waypoints: 'towns',
    from: [138.4750, -35.1190], to: [138.4480, -35.3300], via: [[138.4670, -35.1500], [138.4800, -35.2230], [138.4650, -35.2660], [138.4540, -35.2810]],
    why: 'The marked coastal route from O’Sullivan Beach to Sellicks Beach: Port Noarlunga’s reef, the Maslin and Port Willunga cliffs, and Aldinga’s long beach',
    source: { label: 'South Australian Tourism Commission: Route 31 Coastal Drive', url: 'https://southaustralia.com/products/adelaide/attraction/route-31-coastal-drive' },
    section: { name: 'Port Willunga to Sellicks Beach', from: [138.4650, -35.2660], to: [138.4480, -35.3300], via: [[138.4540, -35.2810]], km: 9 },
    check: 'Follow the Route 31 signs; parts run through suburbs. Driving on Aldinga and Sellicks beaches has its own rules and tide limits.' },
  { id: 'scenic:route-52-hills-seascapes', name: 'Hills & Seascapes Discovery Drive (Route 52)', region: 'Fleurieu Peninsula', country: 'AU', terrain: 'hills', km: 85, waypoints: 'towns',
    from: [138.3859, -35.5220], to: [138.3170, -35.4500], via: [[138.3558, -35.5641], [138.1980, -35.5700], [138.1870, -35.5244], [138.2330, -35.5500]],
    why: 'A loop through the southern Fleurieu hills to the coast: Torrens Vale, Parawa’s high country, Delamere, then down to Rapid Bay, Second Valley and Normanville',
    source: { label: 'South Australian Tourism Commission: Hills and Seascapes Discovery Drive, Route 52', url: 'https://southaustralia.com/products/fleurieu-peninsula/attraction/hills-and-seascapes-discovery-drive-tourist-route-52' },
    section: { name: 'Rapid Bay, Second Valley and Normanville', from: [138.1870, -35.5244], to: [138.3170, -35.4500], via: [[138.2330, -35.5500]], km: 20 },
    check: 'Hill roads with some narrow, winding sections. Stops like Ingalalla Falls and Tapanappa Lookout aren’t added until their parking is checked. Check fire danger and road conditions first.' },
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
  { id: 'scenic:greenhill-road', name: 'Greenhill Road to Summertown', from: [138.6600, -34.9450], to: [138.7270, -34.9590], via: [], km: 10, terrain: 'hills',
    why: 'Climbs from the edge of the city into the hills, with views back over Adelaide' },
  { id: 'scenic:summit-road', name: 'Summit Road over Mount Lofty', from: [138.7065, -34.9925], to: [138.7260, -34.9590], via: [[138.7085, -34.9780]], km: 7, terrain: 'hills',
    why: 'Runs along the top of the ranges past Mount Lofty Summit, between Crafers and Summertown' },
  { id: 'scenic:norton-summit-road', name: 'Norton Summit Road', from: [138.6820, -34.9150], to: [138.7240, -34.9235], via: [], km: 6, terrain: 'hills',
    why: 'A winding climb through the foothills from Magill to Norton Summit' },
  { id: 'scenic:coast-glenelg-seacliff', name: 'The coast road, Glenelg to Seacliff', from: [138.5120, -34.9800], to: [138.5170, -35.0330], via: [[138.5150, -35.0170]], km: 7, terrain: 'coast',
    why: 'Follows the seafront past Brighton’s jetty, with the sea beside you most of the way' },
];
