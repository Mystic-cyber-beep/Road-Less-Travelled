import { LonLat, haversine } from '../core/geo';
import { EXACT, SURE, foldName, indexPlaces, matchPlaces } from '../core/placeMatch';
import { spellingsFor } from '../core/townNames';
import { matchCatalogue, regionLabel } from './catalogue';
import { Place, SearchOptions, roughly, searchPlaces } from './geocode';

/**
 * Searching for somewhere to go: the places already in the app (at once, offline, forgiving of
 * spelling) together with the map search. A name that isn't quite what was typed is only ever
 * offered as a similar name: nothing here chooses a place, and nothing starts directions.
 */
export interface FoundPlace extends Place {
  /** one of the app's own places (its id is the catalogue's) */
  ours?: boolean;
  /** only a similar name to what was typed */
  close: boolean;
  /** metres from the person, when the phone knows where they are */
  distance: number | null;
}
export interface Found {
  list: FoundPlace[];
  /** something is called what was typed (or starts with it); otherwise ask the person to check */
  sure: boolean;
  /** other spellings the person may have meant, to look up only if they ask */
  spellings: string[];
}
type Scored = { place: Place & { ours?: boolean }; score: number; close: boolean };
export interface LookedUp { list: Place[]; spellings: string[] }

/** How well each map result's name fits what was typed: 0 when it doesn't (often the same place's name in another language). */
function scoreAll(typed: string, list: Place[]): Scored[] {
  const m = new Map(matchPlaces(indexPlaces(list, (p) => [p.name], (p) => [p.detail, ...Object.values(p.address ?? {})]), typed, list.length).map((x) => [x.item, x]));
  return list.map((place) => ({ place, score: m.get(place)?.score ?? 0, close: m.get(place)?.close ?? false }));
}

const samePlaceTwice = (a: Place, b: Place) => (!!a.osm && !!b.osm && a.osm.type === b.osm.type && a.osm.id === b.osm.id) || (foldName(a.name) === foldName(b.name) && haversine(a.lonlat, b.lonlat) < 3000);

/**
 * The map search, and when nothing it finds is called what was typed, once more under the likeliest
 * spelling. Never more than two requests to the type-ahead service for one search.
 */
export async function lookUp(typed: string, near?: LonLat, o?: SearchOptions): Promise<LookedUp> {
  const list = await searchPlaces(typed, near, o);
  if (scoreAll(typed, list).some((x) => x.score >= SURE)) return { list, spellings: [] };
  const [first, ...spellings] = spellingsFor(typed);
  if (!first) return { list, spellings };
  // the first answer still stands if the second one fails
  // (the second spelling is ours, not theirs, so it never goes further than the type-ahead service)
  const more = await searchPlaces(first, near, { signal: o?.signal }).catch((): Place[] => { if (o?.signal?.aborted) throw new Error('Search stopped'); return []; });
  return { list: [...more, ...list.filter((p) => !more.some((x) => samePlaceTwice(x, p)))], spellings };
}

// ——— answers kept while the app is open (never written to the phone: it would be a history of searches) ———
const kept = new Map<string, { at: number; r: LookedUp }>();
const HOUR = 3_600_000;
export const forgetSearches = () => kept.clear();

export async function searchMap(typed: string, near?: LonLat, o?: SearchOptions): Promise<LookedUp> {
  const at = near ? roughly(near) : null, key = `${typed.trim().toLowerCase()}|${at ? `${at.lat},${at.lon}` : ''}`;
  const had = kept.get(key);
  if (had && Date.now() - had.at < HOUR && (had.r.list.length || !o?.pressed)) return had.r;
  const r = await lookUp(typed.trim(), near, o);
  if (kept.size >= 40) kept.delete(kept.keys().next().value!);
  kept.set(key, { at: Date.now(), r });
  return r;
}

/** What the app itself knows by that name. Works offline. */
export function searchApp(typed: string): Scored[] {
  return matchCatalogue(typed, 8).map(({ item: e, score, close }) => {
    const osm = /^osm:([nwr])(\d+)$/.exec(e.id);
    return { score, close, place: { ours: true, id: e.id, name: e.name ?? '', detail: regionLabel(e), lonlat: e.lonlat as LonLat, kind: e.kind, ...(osm ? { osm: { type: osm[1].toUpperCase(), id: Number(osm[2]) } } : {}) } };
  });
}

/**
 * One list, best first. The name exactly as typed leads, then names that start with it or hold its
 * words. Similar names are only listed when nothing fits better. Between equals the map search's own
 * order is kept (it knows a city from a hamlet), then places in the app, nearest first.
 * `map` is null while its answer is still coming, or when it can't be reached.
 */
export function blend(typed: string, app: Scored[], map: LookedUp | null, me?: LonLat | null): Found {
  const away = (p: Place) => (me ? haversine(me, p.lonlat) : null);
  const online = map ? scoreAll(typed, map.list) : [];
  const own = app.filter((a) => !online.some((x) => samePlaceTwice(x.place, a.place)))
    .sort((a, b) => b.score - a.score || (me ? away(a.place)! - away(b.place)! : 0));
  const all = [...online, ...own];
  const sure = all.some((x) => x.score >= SURE);
  const group = (x: Scored) => (x.score >= EXACT ? 3 : x.score >= SURE ? 2 : x.close ? 1 : 0);
  const list = all
    .filter((x) => !(sure && x.close))
    .map((x, i) => ({ x, i }))
    .sort((a, b) => group(b.x) - group(a.x) || (group(a.x) === 1 ? b.x.score - a.x.score : 0) || a.i - b.i)
    .map(({ x }) => ({ ...x.place, close: x.close, distance: away(x.place) }));
  return { list, sure, spellings: sure ? [] : map?.spellings ?? [] };
}
