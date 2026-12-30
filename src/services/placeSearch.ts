import { LonLat, haversine } from '../core/geo';
import { EXACT, SURE, foldName, indexPlaces, matchPlaces } from '../core/placeMatch';
import { COUNTRIES } from '../core/postRegions';
import type { Pin } from '../core/pins';
import { namesLike, spellingsFor } from '../core/townNames';
import { catalogue, catalogueEntryFor, matchCatalogue, regionLabel, stateName } from './catalogue';
import { Area, Place, SearchOptions, roughly, searchAreas, searchPlaces } from './geocode';

/**
 * Searching for somewhere to go: the person's saved places and the ones already in the app (at once,
 * offline, forgiving of spelling) together with the map search. A name that isn't quite what was typed is only ever
 * offered as a similar name: nothing here chooses a place, and nothing starts directions.
 */
export interface FoundPlace extends Place {
  /** one of the app's own places (its id is the catalogue's) */
  ours?: boolean;
  /** in My Pins. Saved names are matched on the phone and never sent anywhere */
  saved?: boolean;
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
type Scored = { place: Place & { ours?: boolean; saved?: boolean }; score: number; close: boolean };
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
    const r = catalogue().regions.find((x) => x.id === e.region);
    const address = r ? { countryCode: r.country, country: COUNTRIES[r.country], state: stateName(r) } : undefined;
    return { score, close, place: { ours: true, id: e.id, name: e.name ?? '', detail: regionLabel(e), lonlat: e.lonlat as LonLat, kind: e.kind, ...(address ? { address } : {}), ...(osm ? { osm: { type: osm[1].toUpperCase(), id: Number(osm[2]) } } : {}) } };
  });
}

/** The person's own saved places by that name, wherever they came from. */
export function searchSaved(typed: string, pins: readonly Pin[]): Scored[] {
  return matchPlaces(indexPlaces(pins, (p) => [p.place.name, p.title]), typed, 8).map(({ item: p, score, close }) => {
    const e = catalogueEntryFor(p.place as Parameters<typeof catalogueEntryFor>[0]);
    const osm = /^osm:([nwr])(\d+)$/.exec(p.place.id);
    return { score, close, place: { saved: true, ...(e ? { ours: true } : {}), id: e?.id ?? p.place.id, name: p.place.name, detail: e ? regionLabel(e) : '', lonlat: p.place.lonlat, kind: p.place.kind, ...(osm ? { osm: { type: osm[1].toUpperCase(), id: Number(osm[2]) } } : {}) } };
  });
}

/** Where a result is, in a line: whether it's saved, its region or address, how far. */
export const whereIs = (p: Pick<FoundPlace, 'saved' | 'detail'>, away?: string | null): string => [p.saved ? 'In My Pins' : null, p.detail, away].filter(Boolean).join(' · ');

/** How many saved and built-in places go before the map's: more would push a half-typed city off a short list. */
const FIRST = 3;
/** One slip in the name. */
const NEAR = 52;
/**
 * One list, best first. The name exactly as typed leads, then names that start with it or hold its
 * words. Similar names are only listed when nothing fits better. Between equals, saved places come
 * first, then the app's own (nearest first), then the map search's in its own order (it knows a city
 * from a hamlet).
 * `map` is null while its answer is still coming, or when it can't be reached.
 */
export function blend(typed: string, app: Scored[], map: LookedUp | null, me?: LonLat | null): Found {
  const away = (p: Place) => (me ? haversine(me, p.lonlat) : null);
  const online = map ? scoreAll(typed, map.list) : [];
  // the same place found twice is one result: it keeps the map's address, and our id and marks
  const taken = new Set<Scored>();
  const own = [...app].sort((a, b) => Number(!!b.place.saved) - Number(!!a.place.saved) || b.score - a.score || (me ? away(a.place)! - away(b.place)! : 0))
    .filter((a, i, l) => !l.slice(0, i).some((x) => x.place.id === a.place.id || samePlaceTwice(x.place, a.place)))
    .map((a): Scored => {
      const twin = online.find((x) => !taken.has(x) && samePlaceTwice(x.place, a.place));
      if (!twin) return a;
      taken.add(twin);
      return { place: { ...twin.place, id: a.place.id, ours: a.place.ours, saved: a.place.saved }, score: Math.max(a.score, twin.score), close: a.close && twin.close };
    });
  const rest = online.filter((x) => !taken.has(x) && !own.some((a) => samePlaceTwice(x.place, a.place)));
  const all = [...own, ...rest];
  const sure = all.some((x) => x.score >= SURE);
  const group = (x: Scored) => (x.score >= EXACT ? 3 : x.score >= SURE ? 2 : x.close ? 1 : 0);
  const ranked = all
    // when only a place in the app fits, the map's nearly-right names still follow it ("Kaima" is Kiama misspelt, and begins Kai Manahau)
    .filter((x) => !x.close || !sure || (x.score >= NEAR && !own.includes(x) && !all.some((y) => y.score >= EXACT || (y.score >= SURE && !own.includes(y)))))
    .map((x, i) => ({ x, i }))
    .sort((a, b) => group(b.x) - group(a.x) || (group(a.x) === 1 ? b.x.score - a.x.score : 0) || a.i - b.i)
    .map(({ x }) => x);
  const held = rest.length ? ranked.filter((x) => group(x) === 2 && own.includes(x)).slice(FIRST) : [];
  const list = [...ranked.filter((x) => group(x) >= 2 && !held.includes(x)), ...held, ...ranked.filter((x) => group(x) < 2)]
    .map((x): FoundPlace => ({ ...x.place, close: x.close, distance: away(x.place) }));
  return { list, sure, spellings: sure ? [] : map?.spellings ?? [] };
}

/**
 * Areas with a boundary (suburb, council, state), for measuring how much of one has been explored.
 * They come from the address service, so only ever from a press. A name it doesn't know is asked
 * for once more under its likeliest spelling, like every other search.
 */
export async function lookUpAreas(typed: string, signal?: AbortSignal): Promise<{ list: Area[]; sure: boolean; spellings: string[] }> {
  const list = await searchAreas(typed.trim(), { pressed: true, signal });
  const named = (l: Area[]) => matchPlaces(indexPlaces(l, (a) => [a.name]), typed, 1).some((m) => m.score >= SURE);
  if (named(list)) return { list, sure: true, spellings: [] };
  const likely = spellingsFor(typed);
  // "Yankal": the start of a name, which the address service doesn't know by itself
  const [first, ...spellings] = likely.length || list.length ? likely : namesLike(typed, 3);
  if (!first) return { list, sure: false, spellings };
  const more = await searchAreas(first, { pressed: true, signal }).catch((): Area[] => { if (signal?.aborted) throw new Error('Search stopped'); return []; });
  return { list: [...more, ...list.filter((a) => !more.some((m) => m.relationId === a.relationId))], sure: false, spellings };
}
