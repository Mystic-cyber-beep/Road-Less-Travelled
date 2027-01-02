import { Diet, EatPart, Eats, KITCHEN, NUTS, dietWords, eatLine, mapNeeds } from '../core/eat';
import { LonLat, haversine } from '../core/geo';
import { Asked, Near, houseIn, tidyAddress } from '../core/nearWords';
import { EXACT, SURE, foldName, indexPlaces, matchPlaces } from '../core/placeMatch';
import { COUNTRIES } from '../core/postRegions';
import { fmtKm } from '../core/units';
import type { Pin } from '../core/pins';
import { isTown, namesLike, spellingsFor } from '../core/townNames';
import { catalogue, catalogueEntryFor, matchCatalogue, regionLabel, stateName, sortSome } from './catalogue';
import type { Steps } from '../core/bySteps';
import { inSteps } from './pauses';
import { NearFound, NearPlace, findNear, nearKept } from './nearby';
import { Area, Place, SearchOptions, roughly, searchAreas, searchPlaces } from './geocode';
import { onForget } from '../state/forget';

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
  /** found by what it is ("petrol"), not by its name */
  near?: boolean;
  /** somewhere to eat: what the map has of it, which part of the list it is in, and what it says of their needs */
  eats?: Eats; part?: EatPart; says?: string;
}
export interface Found {
  list: FoundPlace[];
  /** something is called what was typed (or starts with it); otherwise ask the person to check */
  sure: boolean;
  /** other spellings the person may have meant, to look up only if they ask */
  spellings: string[];
  /** the house number that was typed, when the map has the street and not the number */
  number?: string;
}
type Scored = { place: Place & { ours?: boolean; saved?: boolean }; score: number; close: boolean; /** the street of a house the map doesn't have */ street?: boolean };
export interface LookedUp { list: Place[]; spellings: string[] }

/** How well each map result's name fits what was typed: 0 when it doesn't (often the same place's name in another language). */
function scoreAll(typed: string, list: Place[]): Scored[] {
  const about = (p: Place) => [p.detail, ...Object.values(p.address ?? {}), STATES[p.address?.state ?? '']];
  const score = (words: string, of: Place[]) => new Map(matchPlaces(indexPlaces(of, (p) => [p.name], about), words, of.length).map((x) => [x.item, x]));
  const m = score(typed, list), asHouse = houseIn(typed), house = asHouse && !list.some((p) => foldName(p.name).startsWith(`${asHouse.number.toLowerCase()} `)) ? asHouse : null;
  // "12 Smith Street": the street itself is what was meant, when the map doesn't have the house
  const streets = house ? score(house.street, list.filter((p) => p.key === 'highway' && !/stop|crossing|signals/.test(p.kind))) : null;
  return list.map((place) => { const street = streets?.get(place); return street && !street.close ? { place, score: EXACT, close: false, street: true } : { place, score: m.get(place)?.score ?? 0, close: m.get(place)?.close ?? false }; });
}
/** How Australians write the state after a town. */
const STATES: Record<string, string> = { 'South Australia': 'SA', 'New South Wales': 'NSW', Victoria: 'VIC', Queensland: 'QLD', 'Western Australia': 'WA', Tasmania: 'TAS', 'Northern Territory': 'NT', 'Australian Capital Territory': 'ACT' };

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
onForget(forgetSearches);

export async function searchMap(typed: string, near?: LonLat, o?: SearchOptions): Promise<LookedUp> {
  const at = near ? roughly(near) : null, key = `${typed.trim().toLowerCase()}|${at ? `${at.lat},${at.lon}` : ''}`;
  const had = kept.get(key);
  if (had && Date.now() - had.at < HOUR && (had.r.list.length || !o?.pressed)) return had.r;
  const r = await lookUp(typed.trim(), near, o);
  if (kept.size >= 40) kept.delete(kept.keys().next().value!);
  kept.set(key, { at: Date.now(), r });
  return r;
}

let sorted: Promise<unknown> | null = null;
/** The same a little at a time, so the keyboard opens and every press is answered meanwhile (it held a practice phone up for 1.3 s). */
export const sortNames = (): Promise<unknown> => (sorted ??= inSteps('sorting names', (function* (): Steps<void> { while (!sortSome()) yield; })()).catch(() => { sorted = null; }));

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
    return { score, close, place: { saved: true, ...(e ? { ours: true } : {}), id: e?.id ?? p.place.id, /* what is found here can be sent to somebody (a meeting place, a postcard): never their own words for it */ name: e?.name ?? p.place.name, detail: e ? regionLabel(e) : '', lonlat: (e?.lonlat as LonLat | undefined) ?? p.place.lonlat, kind: p.place.kind, ...(osm ? { osm: { type: osm[1].toUpperCase(), id: Number(osm[2]) } } : {}) } };
  });
}

/** Where a result is, in a line: whether it's saved, its region or address, how far. */
export const whereIs = (p: Pick<FoundPlace, 'saved' | 'detail'>, away?: string | null): string => [p.saved ? 'In My Pins' : null, p.detail, away].filter(Boolean).join(' · ');

/** How many saved and built-in places go before the map's: more would push a half-typed city off a short list. */
const FIRST = 3;
const DISTANT = 150_000;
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
  if (me) nearestOfChain(ranked, me);
  // a place in the app on the far side of the country isn't what "Bunnings" means, when the map has them here
  const distant = (x: Scored) => !!me && !x.place.saved && away(x.place)! > DISTANT && rest.some((y) => group(y) === 2 && away(y.place)! < DISTANT);
  const mine = ranked.filter((x) => group(x) === 2 && own.includes(x));
  const held = rest.length ? [...mine.filter((x) => !distant(x)).slice(FIRST), ...mine.filter(distant)] : [];
  const list = [...ranked.filter((x) => group(x) >= 2 && !held.includes(x)), ...held, ...ranked.filter((x) => group(x) < 2)]
    .map((x): FoundPlace => ({ ...x.place, close: x.close, distance: away(x.place) }));
  const number = ranked[0]?.street ? houseIn(typed)?.number : undefined;
  return { list, sure, spellings: sure ? [] : map?.spellings ?? [], ...(number ? { number } : {}) };
}
/** Several shops of one name are the same answer in different places: the nearest is the one that's wanted. Two towns of one name aren't, so only for what isn't on the map as a place. */
function nearestOfChain(l: Scored[], me: LonLat) {
  const chains = new Map<string, number[]>();
  l.forEach((x, i) => { if (!x.place.ours && !x.place.saved && /^(shop|amenity|office|leisure|tourism|craft)$/.test(x.place.key ?? '')) { const k = foldName(x.place.name); chains.set(k, [...(chains.get(k) ?? []), i]); } });
  for (const at of chains.values()) if (at.length > 1) {
    const sorted = at.map((i) => l[i]).sort((a, b) => haversine(me, a.place.lonlat) - haversine(me, b.place.lonlat));
    at.forEach((i, k) => { l[i] = sorted[k]; });
  }
}

/** What the everyday words found ("petrol", "chemist in Hahndorf"), and what to say about it. */
export interface Things { what: Near; list: FoundPlace[]; /** the place it is near, when it isn't the person */ where?: string; reach: number; offline: boolean; nowhere?: boolean; busy?: boolean; needs?: Diet[]; said?: number; /** round where the map is looking, not round them */ round?: boolean }
const asThings = (what: Near, { list, ...f }: NearFound, me?: LonLat | null, where?: string): Things => {
  const now = new Date();
  return { what, ...(where ? { where } : {}), ...f, list: list.map((p) => { const distance = me ? haversine(me, p.lonlat) : null; return { ...p, ...(p.eats ? { detail: eatLine(p.eats, p.detail, distance, now) } : {}), close: false, distance }; }) };
};
/** Straight from the phone, while the map is asked. Nothing when a place was named: it has to be found first. */
export async function thingsKept(a: Asked, near: LonLat | null | undefined, me?: LonLat | null, round?: boolean): Promise<Things | null> {
  return a.near?.sure && !a.near.where && near ? { ...asThings(a.near.what, await nearKept(a.near.what, near), me), ...(round ? { round } : {}) } : null;
}
/** Null when it turns out to be somebody's name for a place: "bar" in "Barossa", or a town the map doesn't know. */
export async function findThings(a: Asked, o: SearchOptions & { near?: LonLat | null; me?: LonLat | null; round?: boolean }): Promise<Things | null> {
  if (!a.near) return null;
  const { what, where } = a.near;
  if (!where) return o.near ? { ...asThings(what, await findNear(what, o.near, o.signal), o.me), ...(o.round ? { round: true } : {}) } : { what, list: [], reach: 0, offline: false, nowhere: true };
  const map = await searchMap(where, o.near ?? undefined, { signal: o.signal }).catch((e): LookedUp | null => { if (o.signal?.aborted) throw e; return null; });
  // the likeliest spelling will do for finding the town: the answer says which one it looked in
  const at = blend(where, searchApp(where).filter((x) => !x.close), map, o.me).list.find((p) => !p.close || p.key === 'place');
  if (!at) { if (map) return null; throw new Error('Can’t reach the map search'); }
  return asThings(what, await findNear(what, at.lonlat, o.signal), o.me, at.name);
}
/** What was found by what it is, then what was found by name. `most` leaves room for the names under it. */
export function together(t: Things, by: Found | null): Found {
  let names: FoundPlace[] = by?.sure ? by.list.filter((p) => !p.close && !t.list.some((x) => x.id === p.id || samePlaceTwice(x, p))) : [];
  // with food needs, a place to eat found only by its name hasn't been looked at for them: it is never slipped in among those that have
  if (t.needs?.length) return { list: [...t.list.map((p) => ({ ...p, near: true })), ...names.filter((p) => p.kind !== 'cafe' && !(p.key === 'amenity' && /^(cafe|restaurant|fast_food|pub|bar|food_court|biergarten|ice_cream)$/.test(p.kind)) && !(p.key === 'shop' && p.kind === 'bakery')).map((p) => ({ ...p, part: 'named' as const }))], sure: true, spellings: [] };
  return { list: [...t.list.slice(0, names.length ? 6 : 12).map((p) => ({ ...p, near: true })), ...names], sure: true, spellings: [] };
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

/** The end of what was typed is a town the phone knows the name of. */
function shopAndTown(typed: string): { what: string; town: string } | null {
  const w = typed.split(/[\s,]+/).filter(Boolean);
  for (const k of [3, 2, 1]) if (w.length > k && w.slice(0, -k).join('').length > 2 && isTown(w.slice(-k).join(' '))) return { what: tidyAddress(w.slice(0, -k).join(' ')), town: w.slice(-k).join(' ') };
  return null;
}

/** The whole search for some words, telling the screen each time there's more. True: something couldn't be reached. */
export async function searchAll(asked: Asked, o: SearchOptions & { app: Scored[]; near?: LonLat | null; me?: LonLat | null; round?: boolean; tidy?: (list: Place[]) => Place[]; ask?: (typed: string, o: SearchOptions) => Promise<LookedUp> }, tell: (x: { names?: Found; things?: Things }) => void): Promise<boolean> {
  const { app, near, me, round, signal, pressed, tidy = (x: Place[]) => x, ask = (t: string, so: SearchOptions) => searchMap(t, near ?? undefined, so) } = o, name = asked.text, want = asked.near;
  let cut = false, sure = false;
  const find = async () => {
    try { const t = await findThings(asked, { near, me, round, signal }); if (signal?.aborted) return; if (t) tell({ things: t }); if (t?.offline) cut = true; } catch { cut = true; }
  };
  const look = async () => {
    let names: Found;
    try { const map = await ask(name, { signal, pressed }); names = blend(name, app, { ...map, list: tidy(map.list) }, me); } catch { names = blend(name, app, null, me); cut = true; }
    if (signal?.aborted) return;
    sure = names.sure; tell({ names });
  };
  await Promise.all([want?.only ? null : look(), want?.sure ? find() : null]);
  if (!want && !cut && !sure && !signal?.aborted) {
    // "bunnings gepps cross", "port rd hindmarsh": something by its name, near a town by its name. The map service only knows
    // the suburb it stands in, which is often the one next door
    const split = shopAndTown(name);
    if (split) try {
      const town = (await searchMap(split.town, near ?? undefined, { signal })).list.find((p) => p.key === 'place');
      if (town) {
        const l = (await searchMap(split.what, town.lonlat, { signal })).list.filter((p) => haversine(p.lonlat, town.lonlat) < 8000);
        const f = blend(split.what, [], { list: l, spellings: [] }, town.lonlat);
        if (f.sure && !signal?.aborted) { sure = true; tell({ names: { ...f, list: f.list.filter((p) => !p.close).map((p) => ({ ...p, distance: me ? haversine(me, p.lonlat) : null })) } }); }
      }
    } catch { cut = !signal?.aborted; }
  }
  // nothing is called that: perhaps it is "hahndorf toilets", or "toliets"
  if (want && !want.sure && !cut && !sure && !signal?.aborted) await find();
  return cut;
}

const far = (m: number) => fmtKm(m < 3000 ? Math.max(100, Math.floor(m / 100) * 100) : Math.floor(m / 1000) * 1000);
/** What to say over them, or instead of them. */
export function thingsNote(t: Things, price?: boolean, /** places called that are listed instead */ named?: boolean): string {
  const { what } = t, by = t.where ? ` near ${t.where}` : t.round ? ' near the middle of the map' : '', here = t.where ?? (t.round ? 'the middle of the map' : 'you'), cant = t.busy ? 'The map is busy just now' : 'Can’t reach the map just now';
  if (t.needs?.length && !t.nowhere) {
    const food = dietWords(mapNeeds(t.needs)), can = !food || t.list.some((p) => p.part === 'can' || p.part === 'nuts'), gf = `${t.needs.includes('nuts') ? ` ${NUTS}` : ''}${t.needs.includes('gluten_free') ? ` ${KITCHEN}` : ''}`;
    if (!t.list.length) return t.offline ? `${cant}, and no ${what.many} are on this phone for here.` : `The map has no ${what.many} ${food ? `that might do ${food} food ` : ''}within ${far(t.reach)} of ${here}.`;
    return `${t.offline ? `${cant}. These were already on this phone. ` : ''}${can ? `By what the map says${by}, nearest first. ${t.needs.includes('nuts') ? '' : 'Check with them.'}${gf}`.replace('  ', ' ') : `No ${what.many} say they have ${food} food${t.offline || !t.said ? '' : ` within ${far(t.said)} of ${here}`}.${gf}`}`;
  }
  if (t.nowhere) return `Turn on location to see ${what.many} near you, or add a town: “${what.one} in Hahndorf”.`;
  if (!t.list.length && named) return t.offline ? `${cant}. These have the word in their name.` : `The map marks no ${what.many} within ${far(t.reach)} of ${here}. These have the word in their name.`;
  if (!t.list.length) return t.offline ? `${cant}, and no ${what.many} are saved for ${t.where ?? 'here'}.` : `The map has no ${what.many} within ${far(t.reach)} of ${here}.`;
  return [t.offline ? `${cant}. These ${what.many}${by} were already on this phone.` : `${what.many[0].toUpperCase()}${what.many.slice(1)}${by}, nearest first.`, price ? 'The map doesn’t have prices.' : null, what.note].filter(Boolean).join(' ');
}
