import { LonLat, haversine } from './geo';
import { Place, PlaceKind } from './places';

/**
 * Community Discovery Feed (local demo). Photo-first posts about public places, by area and kind.
 *
 * Every post here is a SAMPLE, labelled as one on screen: the places are real and public, the
 * photos are reviewed Wikimedia Commons photos credited to their real authors (or a labelled
 * illustration while a photo is still under review), and the captions were written for the demo,
 * not by members. Nothing is published. A real post would carry only a public place, a caption,
 * a credit and a photo with its location data removed: never a route, a trip, live location or
 * the poster's home area. Distances are worked out on the phone.
 */
export type Region = 'hills' | 'fleurieu' | 'coast' | 'barossa' | 'elsewhere';
export const REGIONS: Record<Region, string> = {
  hills: 'Adelaide Hills', fleurieu: 'Fleurieu Peninsula', coast: 'Adelaide coast', barossa: 'Barossa & north', elsewhere: 'Elsewhere',
};

/** A rough South Australian region for a public place (shown as a filter; never anyone's address). */
export function regionOf([lon, lat]: LonLat): Region {
  if (lat < -36.5 || lat > -33.8 || lon < 137.8 || lon > 139.8) return 'elsewhere';
  if (lat < -35.2) return 'fleurieu';
  if (lat > -34.72 && lon > 138.75) return 'barossa';
  if (lon >= 138.635) return 'hills';
  return 'coast';
}

export interface CommunityPost {
  id: string;
  place: Pick<Place, 'id' | 'kind' | 'name' | 'lonlat' | 'source' | 'info'> & { also?: PlaceKind[] };
  caption: string;
  credit: string; // who shared it (a sample says so)
  region: Region;
  sample: true;
  /** curated photo id (src/data/curatedPlaces.json), when there is one */
  photoId?: string;
}

const S = (id: string, name: string, kind: PlaceKind, lonlat: LonLat, caption: string, photoId?: string): CommunityPost => ({
  id: `sample:${id}`,
  place: { id: `curated:${id}`, kind, name, lonlat, source: 'curated', info: {} },
  caption, credit: 'Sample post for testing', region: regionOf(lonlat), sample: true, ...(photoId ? { photoId } : {}),
});

/** Sample posts: real public places, demo captions (plain facts about each place, no invented experiences). */
export const SAMPLE_POSTS: CommunityPost[] = [
  S('morialta-first-falls', 'First Falls, Morialta', 'waterfall', [138.7215, -34.899], 'The first of Morialta’s three falls, a short walk up the gorge from the main car park. Best after rain.', 'morialta-first-falls'),
  S('mount-lofty-summit', 'Mount Lofty Summit', 'lookout', [138.7085, -34.978], 'The highest point of the Mount Lofty Ranges, with the Flinders Column and a view across Adelaide to the gulf.', 'mount-lofty-summit'),
  S('mount-lofty-botanic-garden', 'Mount Lofty Botanic Garden', 'garden', [138.717, -34.984], 'Cool-climate gardens on the eastern slope of the ranges. The autumn colour draws a crowd.', 'mount-lofty-botanic-garden'),
  S('waterfall-gully-second-falls', 'Second Falls, Waterfall Gully', 'waterfall', [138.6795, -34.9705], 'Above First Falls on the track towards Mount Lofty: a steeper climb, and quieter.', 'waterfall-gully-second-falls'),
  S('windy-point', 'Windy Point Lookout', 'lookout', [138.6325, -35.0], 'A lookout on Belair Road over the whole of the Adelaide plains. Popular at dusk.', 'windy-point'),
  S('hallett-cove-cp', 'Hallett Cove Conservation Park', 'reserve', [138.505, -35.076], 'A boardwalk along the cliffs past the Sugarloaf, with ancient glacial rock on show.', 'hallett-cove-cp'),
  S('port-willunga', 'Port Willunga', 'beach', [138.465, -35.262], 'A long beach under ochre cliffs, with the old jetty’s posts still standing in the water.', 'port-willunga'),
  S('second-valley', 'Second Valley', 'beach', [138.22, -35.51], 'A small sheltered cove and jetty on the Fleurieu coast.', 'second-valley'),
  S('granite-island', 'Granite Island', 'reserve', [138.632, -35.565], 'Walk across the causeway from Victor Harbor and around the island’s granite boulders.', 'granite-island'),
  S('torrens-gorge', 'Torrens Gorge', 'lookout', [138.77, -34.86], 'Gorge Road follows the river through the gorge: pull in at a lay-by for the view.', 'torrens-gorge'),
  S('kaiser-stuhl', 'Kaiser Stuhl Conservation Park', 'reserve', [139.015, -34.57], 'A rocky ridge above the Barossa with walking trails through the scrub.', 'kaiser-stuhl'),
  S('fort-glanville', 'Fort Glanville', 'heritage', [138.483, -34.851], 'A colonial-era fort on the Semaphore foreshore, with open days run by volunteers.', 'fort-glanville'),
];

export interface FeedFilter { region: Region | 'all'; kind: PlaceKind | 'all'; nearFirst: boolean }

/** Posts to show, nearest first when the phone knows roughly where it is (worked out on the phone). */
export function feed(posts: CommunityPost[], f: FeedFilter, here: LonLat | null): (CommunityPost & { distance: number | null })[] {
  return posts
    .filter((p) => (f.region === 'all' || p.region === f.region) && (f.kind === 'all' || p.place.kind === f.kind || (p.place.also ?? []).includes(f.kind)))
    .map((p) => ({ ...p, distance: here ? haversine(here, p.place.lonlat) : null }))
    .sort((a, b) => (f.nearFirst && a.distance != null && b.distance != null ? a.distance - b.distance : 0));
}
