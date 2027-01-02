import { router } from 'expo-router';
import type { LonLat } from '../core/geo';
import type { Spot } from '../core/mapSpot';
import { Place, PLACE_KINDS, placeLabel } from '../core/places';
import { openDirections } from './navigation';
import { curatedFor, arrivalFor } from './curation';
import { store } from '../state/store';
import { placeParam } from './placeGallery';
import { askClosed, wayToOpenPart } from './closedAsk';
import { closureFor } from './closures';

/** "Save for later": opens the new-discovery screen pre-filled, as a wishlist place. */
export function savePlaceForLater(place: Place) {
  router.push({
    pathname: '/discovery/[id]',
    params: { id: 'new', lat: String(place.lonlat[1]), lon: String(place.lonlat[0]), title: placeLabel(place), category: PLACE_KINDS[place.kind].discovery, wish: '1',
      ...(place.wikidata || place.wikipedia ? { ref: JSON.stringify({ id: place.id, kind: place.kind, wikidata: place.wikidata, wikipedia: place.wikipedia }) } : {}) },
  });
}

export function directionsTo(place: Place, told = false, walk = false) {
  // closed: say so before any route, and offer the way only when some of it is open
  const shut = told ? null : closureFor(place);
  if (shut) { askClosed({ place, info: shut, ...(!wayToOpenPart(place, shut) ? {} : { go: () => directionsTo(place, true, walk) }) }); return; }
  // a scenic drive: to its start, then along the road to its end
  const r = place.route;
  // a reviewed car park or entrance, when there is one, rather than the falls or the cliff edge
  const arrival = r ? null : arrivalFor(place);
  if (r) openDirections(r.to, { waypoints: [place.lonlat, ...r.via], names: [`The start of ${placeLabel(place)}`, ...r.via.map((_, i) => `Along the road ${i + 1}`), `The end of ${placeLabel(place)}`], told: true });
  else openDirections(arrival?.lonlat ?? place.lonlat, { told: true, names: [placeLabel(place)], place: placeParam(place), ...(walk ? { walk: true } : {}), ...(arrival ? { arrival: arrival.label } : {}) });
}

/** Go to the live map (not Home) from anywhere. */
export function openLiveMap() {
  store.set({ mapRequest: Date.now() });
  router.dismissTo('/');
}

/** One place on the map: its pin with its name, and its card under it, whatever the map was doing before. */
export const showPlaceOnMap = (place: Place) => showOnMap({ spots: [{ id: place.id, name: placeLabel(place), lonlat: place.lonlat, place }], place });
/**
 * Every "on the map" button goes through here, so each one says what is there as well as where. `at`: where to look when that has no
 * pin of its own (an area, a day's trips, a person who is on the map already).
 */
export function showOnMap(o: { spots?: Spot[]; place?: Place; title?: string; at?: LonLat; zoom?: number }) {
  const spots = o.spots ?? [], at = o.at ?? spots[0]?.lonlat; if (!at) return;
  store.set({ focus: { lonlat: at, zoom: o.zoom ?? 15, at: Date.now(), spots, place: o.place ?? null, ...(o.title ? { title: o.title } : {}) } });
  router.dismissTo('/');
}
