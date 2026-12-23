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
}

export const SCENIC_DRIVES: ScenicDrive[] = [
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
