import { ImageSourcePropType } from 'react-native';
import { LonLat } from '../core/geo';
import { Aside } from '../core/opening';
import { Place, genericName, isSuggestable, placeLabel } from '../core/places';
import { suitability } from '../core/quality';
import { asPlace, catalogueIn, inSeason, verified } from './catalogue';
import { Discovery } from './discoveries';
import { catalogueGallery, curatedPhoto } from './placeGallery';
import { PhotoStop } from './tripStories';

/** A photo that can stand on the map: somewhere they have been and photographed, or a checked place with a licensed photo. */
export interface Stem { id: string; lonlat: LonLat; image: ImageSourcePropType; name: string; /** open this place */ place?: Place; /** or go here */ to?: string; /** the pin this stands in for */ pin?: string; /** the one place to go and light up next: a small card set to the side of it, clear of their roads and of names */ next?: Aside & { width: number; height: number; /** the name without its photo, where there is less room */ plain?: boolean; /** no clear room for a card at all: only its dot, and the sky says what it is */ dot?: boolean } }

/** Their own photos first: a pin with a picture, then a stop on a trip. */
export function ownStems(pins: readonly Discovery[], stops: readonly PhotoStop[]): Stem[] {
  return [
    ...pins.flatMap((d): Stem[] => { const uri = d.photos.find((p) => p.local)?.local; return uri ? [{ id: `own:${d.id}`, lonlat: [d.lon, d.lat], image: { uri }, name: d.title, to: `/discovery/${d.id}`, pin: d.id }] : []; }),
    ...stops.map((s): Stem => ({ id: `stop:${s.id}`, lonlat: s.lonlat, image: { uri: s.uri }, name: s.name ?? 'Your photo stop', to: `/trip/${s.boardId}` })),
  ];
}

const known = new Map<string, { stem: Stem; score: number } | null>();
/** Checked places in view that have a photo we may show, the most worth going to first. */
export function placeStems(bounds: [number, number, number, number]): Stem[] {
  const out: { stem: Stem; score: number }[] = [];
  for (const e of catalogueIn(bounds)) {
    if (!known.has(e.id)) known.set(e.id, (() => {
      if (!e.name || !verified(e)) return null;
      const p = asPlace(e), own = curatedPhoto(p), photo = own ?? catalogueGallery(p)[0], score = suitability(p, !!own, isSuggestable, genericName);
      return photo && Number.isFinite(score) ? { stem: { id: e.id, lonlat: e.lonlat, image: photo.asset ?? { uri: photo.uri }, name: placeLabel(p), place: p }, score: score + (own ? 2 : 0) } : null;
    })());
    const k = known.get(e.id);
    if (k && inSeason(e)) out.push(k);
  }
  return out.sort((a, b) => b.score - a.score).map((x) => x.stem);
}
