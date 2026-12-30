import * as C from '../core/communityPosts';
import { PostRegion, nearestRegionId, regionFromAddress, regionFromCatalogue } from '../core/postRegions';
import { catalogue, catalogueEntryFor } from './catalogue';
import { PlaceAddress } from './geocode';

/**
 * The region of a place being tagged in a post, worked out on the phone from the PLACE (never the
 * person). Inside the bundled catalogue's regions (South Australia, Victoria pilots, Bali) the
 * catalogue's travel region is used, so every post there shares one vocabulary (Fleurieu Peninsula,
 * Adelaide Hills…), with the map result's own suburb or town as the locality. Elsewhere the map
 * search result's own address gives country → state/province → city or town. Null when nothing
 * reliable is known: the post then shows "Region unknown" and appears under All world only.
 */
export function regionForTaggedPlace(place: Pick<C.PostPlace, 'id' | 'lonlat'>, address?: PlaceAddress | null, locality?: string): PostRegion | null {
  const fromMap = address ? regionFromAddress(address) : null;
  const { regions, places } = catalogue();
  // a real travel region ("Fleurieu Peninsula") before a picks group ("Fleurieu"), so posts from one area stay together
  const own = catalogueEntryFor({ id: place.id })?.region;
  const isGroup = (x: string) => x.startsWith('picks-');
  const id = own && !isGroup(own) ? own
    : nearestRegionId(place.lonlat, places.filter((x) => !isGroup(x.region))) ?? own ?? nearestRegionId(place.lonlat, places);
  const r = id ? regions.find((x) => x.id === id) : null;
  // a picks group ("New Zealand: South Island (picks)") gathers places across a whole state: it is
  // not a destination, so the place's own map address is used when there is one
  const group = !!r && r.id.startsWith('picks-');
  if (r && (!fromMap || (!group && fromMap.country === r.country.toUpperCase()))) {
    const loc = locality ?? address?.town ?? address?.village ?? address?.locality ?? (fromMap?.destination !== fromMap?.admin?.name ? address?.city : undefined);
    return regionFromCatalogue(r, loc ?? undefined);
  }
  if (fromMap) return locality && !fromMap.locality ? { ...fromMap, locality } : fromMap;
  return null;
}
