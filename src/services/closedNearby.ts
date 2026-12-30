import { needs4wd } from '../core/gemFit';
import { fileKey } from './placeGallery';
import { needsBoat, waterBetween } from '../core/closer';
import { haversine } from '../core/geo';
import { Place, PlaceKind, THEMED_KINDS, mergeSamePlaces } from '../core/places';
import { store } from '../state/store';
import { asPlace, catalogueIn } from './catalogue';
import { closureFor } from './closures';
import { arrivalFor, curatedFor, curatedNear, plannerNote } from './curation';
import { visitNote } from './catalogue';
import { boxAround } from './places';
import { photoOf } from './closer';
import { isRecommendable, verdictFor } from './recommend';

export interface OpenNearby { place: Place; /** metres from the closed place, in a straight line */ away: number }

const WITHIN_KM = 60;
/** What feels like what: water for water, a view for a view. */
const FEEL: PlaceKind[][] = [['beach', 'waterfall'], ['lookout', 'beach', 'scenic'], ['reserve', 'waterfall', 'lookout', 'beach'], ['garden', 'reserve'], ['picnic', 'reserve', 'garden'], ['camp', 'reserve', 'beach']];
const alike = (a: PlaceKind, b: PlaceKind) => (a === b ? 0 : FEEL.some((f) => f.includes(a) && f.includes(b)) ? 6 : 20);

/**
 * "Open and close by": two or three well-checked places with no closure we know of, near the closed place (not near
 * the person), alike where possible. Never one that is itself closed or partly closed, needs a boat, or needs a
 * four-wheel drive unless they have said they have one.
 */
export function openNearby(closed: Pick<Place, 'id' | 'name' | 'lonlat' | 'kind'>, n = 3): OpenNearby[] {
  const at = closed.lonlat, fourWd = !!store.get().settings.allow4wd;
  const pool = mergeSamePlaces([...curatedNear(at, WITHIN_KM), ...catalogueIn(boxAround(at, WITHIN_KM)).map(asPlace)].filter((p) => p.name && !p.route && (!THEMED_KINDS.includes(p.kind) || p.kind === closed.kind)), haversine);
  const cur = curatedFor(closed as Place), kinds = [closed.kind, ...((cur?.kinds ?? []) as PlaceKind[])].filter((k) => k !== ('area' as any));
  const list: (OpenNearby & { score: number; key: string | null })[] = [];
  for (const place of pool) {
    const away = haversine(at, place.lonlat);
    if (away < 300 || away > WITHIN_KM * 1000 || !isRecommendable(place) || closureFor(place) || waterBetween(at, place.lonlat)) continue;
    const own = arrivalFor(place), c = curatedFor(place), access = `${(c ? plannerNote(c).access : null) ?? visitNote(place) ?? ''} ${place.info.access ?? ''}`;
    if (needsBoat(`${access} ${place.info.description ?? ''}`) || (!fourWd && (needs4wd(access) || own?.vehicle === '4wd'))) continue;
    const photo = photoOf(place);
    list.push({ place, away, key: photo ? fileKey(photo.key) : null, score: away / 1000 + Math.min(...kinds.map((k) => alike(k, place.kind))) + (photo ? 0 : 25) + (verdictFor(place) === 'verified' ? 0 : 30) });
  }
  const out: OpenNearby[] = [], used = new Set<string>();
  for (const { place, away, key } of list.sort((a, b) => a.score - b.score)) {
    if (key && used.has(key)) continue;
    if (key) used.add(key);
    out.push({ place, away });
    if (out.length >= n) break;
  }
  return out;
}
