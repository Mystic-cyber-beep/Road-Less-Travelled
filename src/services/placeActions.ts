import { router } from 'expo-router';
import { Linking } from 'react-native';
import { Place, PLACE_KINDS, placeLabel } from '../core/places';
import { googleMapsUrl } from '../core/router';
import { store } from '../state/store';

/** "Save for later": opens the new-discovery screen pre-filled, as a wishlist place. */
export function savePlaceForLater(place: Place) {
  router.push({
    pathname: '/discovery/[id]',
    params: { id: 'new', lat: String(place.lonlat[1]), lon: String(place.lonlat[0]), title: placeLabel(place), category: PLACE_KINDS[place.kind].discovery, wish: '1',
      ...(place.wikidata || place.wikipedia ? { ref: JSON.stringify({ id: place.id, kind: place.kind, wikidata: place.wikidata, wikipedia: place.wikipedia }) } : {}) },
  });
}

export function directionsTo(place: Place) {
  Linking.openURL(googleMapsUrl(place.lonlat, { navigate: true })).catch(() => {});
}

export function showPlaceOnMap(place: Place) {
  store.set({ focus: { lonlat: place.lonlat, zoom: 15, at: Date.now() } });
  router.navigate('/');
}
