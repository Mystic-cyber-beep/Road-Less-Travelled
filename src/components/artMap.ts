import type { Place, PlaceKind } from '../core/places';
import type { Motif, PaletteName } from './art';

/** Which illustration stands in for a photo, by built-in place kind and discovery category. */
export const PLACE_ART: Record<PlaceKind, { motif: Motif; palette: PaletteName }> = {
  lookout: { motif: 'peaks', palette: 'dusk' },
  waterfall: { motif: 'waterfall', palette: 'ocean' },
  beach: { motif: 'coast', palette: 'ocean' },
  picnic: { motif: 'picnic', palette: 'meadow' },
  reserve: { motif: 'forest', palette: 'forest' },
  camp: { motif: 'camp', palette: 'night' },
  garden: { motif: 'leaf', palette: 'berry' },
  heritage: { motif: 'town', palette: 'desert' },
  scenic: { motif: 'longroad', palette: 'meadow' },
  thrift: { motif: 'chest', palette: 'berry' },
  cafe: { motif: 'cafe', palette: 'desert' },
  market: { motif: 'town', palette: 'gold' },
  farm: { motif: 'country', palette: 'meadow' },
};

export const CATEGORY_ART: Record<string, { motif: Motif; palette: PaletteName }> = {
  beach: { motif: 'coast', palette: 'ocean' },
  waterfall: { motif: 'waterfall', palette: 'ocean' },
  lookout: { motif: 'peaks', palette: 'dusk' },
  picnic: { motif: 'picnic', palette: 'meadow' },
  walk: { motif: 'forest', palette: 'forest' },
  revisit: { motif: 'heart', palette: 'berry' },
  gem: { motif: 'gem', palette: 'berry' },
  food: { motif: 'cafe', palette: 'desert' },
  camp: { motif: 'camp', palette: 'night' },
  history: { motif: 'town', palette: 'desert' },
  wildlife: { motif: 'leaf', palette: 'meadow' },
  other: { motif: 'compass', palette: 'gold' },
};
export const categoryArt = (id: string) => CATEGORY_ART[id] ?? CATEGORY_ART.other;

/** Varied fallback art: each place gets one of a few scenes for its kind, always the same one. */
const VARIANTS: Record<PlaceKind, { motif: Motif; palette: PaletteName }[]> = {
  lookout: [{ motif: 'peaks', palette: 'dusk' }, { motif: 'summit', palette: 'gold' }, { motif: 'hills', palette: 'desert' }],
  waterfall: [{ motif: 'waterfall', palette: 'ocean' }, { motif: 'waterfall', palette: 'forest' }, { motif: 'waterfall', palette: 'meadow' }],
  beach: [{ motif: 'coast', palette: 'ocean' }, { motif: 'coast', palette: 'dusk' }, { motif: 'coast', palette: 'gold' }],
  picnic: [{ motif: 'picnic', palette: 'meadow' }, { motif: 'picnic', palette: 'gold' }, { motif: 'leaf', palette: 'meadow' }],
  reserve: [{ motif: 'forest', palette: 'forest' }, { motif: 'trailhead', palette: 'meadow' }, { motif: 'leaf', palette: 'forest' }],
  camp: [{ motif: 'camp', palette: 'night' }, { motif: 'camp', palette: 'forest' }, { motif: 'night', palette: 'night' }],
  garden: [{ motif: 'leaf', palette: 'berry' }, { motif: 'leaf', palette: 'meadow' }, { motif: 'picnic', palette: 'berry' }],
  heritage: [{ motif: 'town', palette: 'desert' }, { motif: 'books', palette: 'gold' }, { motif: 'town', palette: 'dusk' }],
  scenic: [{ motif: 'longroad', palette: 'meadow' }, { motif: 'road', palette: 'dusk' }, { motif: 'hills', palette: 'forest' }],
  thrift: [{ motif: 'chest', palette: 'berry' }, { motif: 'gem', palette: 'gold' }],
  cafe: [{ motif: 'cafe', palette: 'desert' }, { motif: 'cafe', palette: 'berry' }],
  market: [{ motif: 'town', palette: 'gold' }, { motif: 'picnic', palette: 'meadow' }],
  farm: [{ motif: 'country', palette: 'meadow' }, { motif: 'hills', palette: 'gold' }],
};
export function placeArt(p: Pick<Place, 'id' | 'kind'>): { motif: Motif; palette: PaletteName } {
  const list = VARIANTS[p.kind] ?? [PLACE_ART[p.kind]];
  let h = 0;
  for (let i = 0; i < p.id.length; i++) h = (h * 31 + p.id.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}
