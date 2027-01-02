import { ImageSourcePropType } from 'react-native';
import type { Steps } from '../core/bySteps';
import { LonLat } from '../core/geo';
import { Aside } from '../core/opening';
import { Place, genericName, isSuggestable, placeLabel } from '../core/places';
import { suitability } from '../core/quality';
import { asPlace, catalogueIn, inSeason, photoTaste, verified } from './catalogue';
import { Discovery } from './discoveries';
import { catalogueGallery, curatedPhoto, fileKey, photoName } from './placeGallery';
import { PhotoStop } from './tripStories';

/** A photo that can stand on the map: somewhere they have been and photographed, or a checked place with a licensed photo. */
export interface Stem { id: string; lonlat: LonLat; image: ImageSourcePropType; name: string; /** open this place */ place?: Place; /** somebody has looked at its photo and it makes you want to go: only then is it the one to go and light up next */ lovely?: boolean; /** or go here */ to?: string; /** the pin this stands in for */ pin?: string; /** the one place to go and light up next: a small card set to the side of it, clear of their roads and of names */ next?: Aside & { width: number; height: number; /** the name without its photo, where there is less room */ plain?: boolean; /** no clear room for a card at all: only its dot, and the sky says what it is */ dot?: boolean } }

/** Their own photos first: a pin with a picture, then a stop on a trip. */
export function ownStems(pins: readonly Discovery[], stops: readonly PhotoStop[]): Stem[] {
  return [
    ...pins.flatMap((d): Stem[] => { const uri = d.photos.find((p) => p.local)?.local; return uri ? [{ id: `own:${d.id}`, lonlat: [d.lon, d.lat], image: { uri }, name: d.title, to: `/discovery/${d.id}`, pin: d.id }] : []; }),
    ...stops.map((s): Stem => ({ id: `stop:${s.id}`, lonlat: s.lonlat, image: { uri: s.uri }, name: s.name ?? 'Your photo stop', to: `/trip/${s.boardId}` })),
  ];
}

const LOVELY = new Set((require('../data/feedLooks.json') as { good: string[] }).good); // looked at one by one, for the Feed
const known = new Map<string, { stem: Stem; score: number } | null>();
function look(e: ReturnType<typeof catalogueIn>[number]) {
  if (known.has(e.id)) return;
  known.set(e.id, null);
  if (!e.name || !verified(e)) return;
  const p = asPlace(e), own = curatedPhoto(p), photo = own ?? catalogueGallery(p)[0], score = suitability(p, !!own, isSuggestable, genericName);
  if (photo && Number.isFinite(score)) known.set(e.id, { stem: { id: e.id, lonlat: e.lonlat, image: photo.asset ?? { uri: photo.uri }, name: placeLabel(p), place: p, lovely: !!photo.asset || LOVELY.has(fileKey(photo.key)) || photoTaste(photoName(photo)) === 'best' }, score: score + (own ? 2 : 0) });
}
type Bounds = [number, number, number, number];
/** Has every place in this view been looked at once? If not, `stemSteps` first: a whole city of them in one go holds the app up. */
export const stemsKnown = (bounds: Bounds) => catalogueIn(bounds).every((e) => known.has(e.id));
/** Looks at each place in view the first time it is met: which photo, and how worth going to. */
export function* stemSteps(bounds: Bounds): Steps<true> { for (const e of catalogueIn(bounds)) if (!known.has(e.id)) { look(e); yield; } return true; }
/** Checked places in view that have a photo we may show, the most worth going to first. */
export function placeStems(bounds: Bounds): Stem[] {
  const out: { stem: Stem; score: number }[] = [];
  for (const e of catalogueIn(bounds)) {
    look(e);
    const k = known.get(e.id);
    if (k && inSeason(e)) out.push(k);
  }
  return out.sort((a, b) => b.score - a.score).map((x) => x.stem);
}
