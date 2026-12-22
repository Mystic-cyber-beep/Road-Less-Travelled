import type { PlaceKind } from '../core/places';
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
