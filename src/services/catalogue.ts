import { LonLat, haversine } from '../core/geo';
import { idsOf, namesOf, samePlace } from '../core/canonical';
import { EXACT, PlaceIndex, PlaceMatch, foldName, indexing, matchPlaces } from '../core/placeMatch';
import { Steps } from '../core/bySteps';
import { Place, PlaceKind, THEMED_KINDS } from '../core/places';
import { COUNTRIES } from '../core/postRegions';
import { careFor, closedLine, closureFor } from './closures';

/**
 * The bundled discovery catalogue (src/data/catalogue.json), built by tools/catalogue/ingest.ts
 * from OpenStreetMap, Wikidata and Commons for South Australian regions and pilots elsewhere.
 * Works offline. Each entry says how well it was checked (tier) and what evidence there is.
 */
export type CatalogueTier = 'reviewed' | 'corroborated' | 'candidate';
export interface CatalogueEvidence {
  osmEdited?: string;
  heritageListed?: boolean;
  site?: { ok: boolean; checked: string };
  review?: { place?: 'ok' | 'reject'; photo?: 'ok' | 'reject'; by: string; at: string; note?: string };
  independent?: { source: string; at: string };
  /** a Road Less Travelled pick (src/data/worldPicks.json): why it's worth going, and how it was confirmed to exist */
  pick?: { why: string; existsBy: string[]; hiddenGem: boolean; sun?: 'sunrise' | 'sunset'; sunWhy?: string; walkMin?: number; accessToCheck: boolean; at: string; /** the official page someone opened to check it: kept when the harvest runs again */ page?: string; /** the whole walk that page gives, there and back, in minutes */ walk?: number; /** minutes to allow there, when the usual time for its kind is far too short (our own allowance, for planning only) */ stay?: number; /** only reachable between these dates each year (MM-DD, both included): the safe part of its season, from its official page or, where that is silent on winter, a cautious one the access note explains */ open?: { from: string; to: string } };
}
/** Where to drive to (a car park), when one was checked: curated places carry their own. */
export interface CatalogueArrival { lonlat: [number, number]; label: string; vehicle: '2wd' | '4wd'; source: string; checked: string }
/**
 * An openly licensed Commons photo of this exact place. `match` says how it was tied to the place:
 * the Wikidata item's own photo (p18), a file in the item's Commons category (category), or a file
 * taken close by whose title, description or categories name the place (nearby). `reviewed`: a
 * person has looked at it for this app; the others are matched by those rules only.
 */
export interface CataloguePhoto {
  file: string; licence: string; author: string; thumb: string; reviewed: boolean;
  /** left out when it is the file's own Commons page (see commonsPage) */
  page?: string;
  licenceUrl?: string; match?: 'p18' | 'category' | 'nearby' | 'curated'; of?: string;
}
/** `photo` leads; `more` holds further photos of the same place. */
export interface CatalogueEntry extends Omit<Place, 'source'> { region: string; tier: CatalogueTier; evidence: CatalogueEvidence; photo?: CataloguePhoto; more?: CataloguePhoto[]; arrival?: CatalogueArrival }
export interface CatalogueRegion { id: string; name: string; state: string; country: string; pilot?: boolean }

let cache: { built: string; regions: CatalogueRegion[]; places: CatalogueEntry[]; byId: Map<string, CatalogueEntry> } | null = null;
export function catalogue() {
  if (!cache) {
    const raw = require('../data/catalogue.json');
    const picks = require('../data/worldPicks.json');
    const places: CatalogueEntry[] = mergePicks(raw.places ?? [], picks.places ?? []);
    // every id an entry answers to, so a save or photo keyed by an older record still finds it
    const byId = new Map<string, CatalogueEntry>();
    for (const e of places) for (const id of idsOf(e)) if (!byId.has(id)) byId.set(id, e);
    const regionIds = new Set((raw.regions ?? []).map((r: CatalogueRegion) => r.id));
    cache = { built: raw.built ?? '', regions: [...(raw.regions ?? []), ...(picks.regions ?? []).filter((r: CatalogueRegion) => !regionIds.has(r.id))], places, byId };
  }
  return cache;
}

/** The catalogue entry for a place (by its id or any id folded into it), if there is one. */
/**
 * Worldwide picks join the open-data catalogue, but a pick the catalogue already has (same item,
 * or the same place by the app's own rules) only lends it what it lacks: the reason to go,
 * photos it doesn't have yet (after its own), the car park. One entry per destination, never two.
 */
export function mergePicks(base: CatalogueEntry[], picks: CatalogueEntry[]): CatalogueEntry[] {
  if (!picks.length) return base;
  const out = [...base];
  // only the same Wikidata item, or a neighbour, can be the same place: looking through all of them for each took most of the opening
  const items = new Map<string, number>(), squares = new Map<string, number[]>(), sq = (p: LonLat, dx = 0, dy = 0) => `${Math.floor(p[0] / 0.06) + dx},${Math.floor(p[1] / 0.05) + dy}`;
  base.forEach((e, i) => { if (e.wikidata && !items.has(e.wikidata)) items.set(e.wikidata, i); const s = squares.get(sq(e.lonlat)); if (s) s.push(i); else squares.set(sq(e.lonlat), [i]); });
  for (const k of picks) {
    const me = asPlace(k);
    const item = (k.wikidata && items.get(k.wikidata)) ?? undefined, by = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => squares.get(sq(k.lonlat, x, y)) ?? [])).sort((a, b) => a - b);
    const near = by.find((i) => { const e = base[i]; return Math.abs(e.lonlat[1] - k.lonlat[1]) < 0.05 && Math.abs(e.lonlat[0] - k.lonlat[0]) < 0.06 && samePlace(asPlace(e), me, haversine); });
    const same = typeof item === 'number' && (near === undefined || item < near) ? base[item] : near === undefined ? undefined : base[near];
    if (!same) { out.push(k); continue; }
    const i = out.indexOf(same);
    // the entry's own photos lead; the pick's looked-at photos it doesn't have yet follow them
    const own = [...(same.photo ? [same.photo] : []), ...(same.more ?? [])];
    const had = new Set(own.map((p) => p.file.replace(/_/g, ' ')));
    const extra = [...(k.photo ? [k.photo] : []), ...(k.more ?? [])].filter((p) => !had.has(p.file.replace(/_/g, ' ')));
    const photos = [...own, ...extra];
    out[i] = {
      ...same,
      // the name on the place's official page comes first ("Ubud Monkey Forest"); the map's name still finds it
      ...(k.evidence.pick?.page && k.name && same.name && k.name !== same.name ? { name: k.name, aka: [...new Set([same.name, ...(same.aka ?? []), ...(k.aka ?? [])])] } : {}),
      aliases: [...new Set([...(same.aliases ?? []), k.id])],
      // on the map and read on its official page: no longer a map-only candidate
      ...(k.evidence.pick?.page && same.tier === 'candidate' ? { tier: k.tier } : {}),
      evidence: { ...same.evidence, pick: k.evidence.pick },
      // a pick read on the place's official page knows its fee, hours and access better than the map does
      info: k.evidence.pick?.page ? { ...same.info, ...k.info } : { ...k.info, ...same.info, description: same.info?.description ?? k.info?.description },
      ...(photos.length ? { photo: photos[0], ...(photos.length > 1 ? { more: photos.slice(1) } : { more: undefined }) } : {}),
      ...(k.arrival && (!same.arrival || k.evidence.pick?.page) ? { arrival: k.arrival } : {}),
    };
  }
  return out;
}

export function catalogueEntryFor(p: Pick<Place, 'id'> & { aliases?: string[] }): CatalogueEntry | null {
  const { byId } = catalogue();
  for (const id of idsOf(p)) {
    const e = byId.get(id);
    if (e) return e;
  }
  return null;
}

/**
 * The catalogue entry that is this place: by id first, else (a place reached another way: a live
 * map record, a feed post's tagged place, an older pin) the entry that is the same destination by
 * the merge rules (src/core/canonical.ts: same Wikidata item, or the same name close by). Never a
 * different place nearby. Remembered per place, so lists don't scan the catalogue on each render.
 */
const sameMemo = new Map<string, CatalogueEntry | null>();
export function catalogueSameAs(p: Pick<Place, 'id' | 'kind' | 'name' | 'lonlat'> & Partial<Pick<Place, 'aliases' | 'wikidata' | 'also' | 'feature'>>): CatalogueEntry | null {
  const direct = catalogueEntryFor(p);
  if (direct) return direct;
  if (!p.lonlat || !Number.isFinite(p.lonlat[0]) || !Number.isFinite(p.lonlat[1]) || (!p.name && !p.wikidata)) return null;
  const key = `${p.id}|${p.kind}|${p.name ?? ''}|${p.wikidata ?? ''}|${p.lonlat[0].toFixed(5)},${p.lonlat[1].toFixed(5)}`;
  if (sameMemo.has(key)) return sameMemo.get(key)!;
  const me = { ...p, source: 'osm', info: {} } as Place;
  let best: { e: CatalogueEntry; d: number } | null = null;
  for (const e of catalogue().places) {
    if (Math.abs(e.lonlat[1] - p.lonlat[1]) > 0.05 || Math.abs(e.lonlat[0] - p.lonlat[0]) > 0.06) continue;
    if (!samePlace(asPlace(e), me, haversine)) continue;
    const d = haversine(e.lonlat, p.lonlat);
    if (!best || d < best.d) best = { e, d };
  }
  if (sameMemo.size > 2000) sameMemo.clear();
  sameMemo.set(key, best?.e ?? null);
  return best?.e ?? null;
}

/** A Commons file's own page ("File:A b.jpg" → https://commons.wikimedia.org/wiki/File:A_b.jpg). */
export const commonsPage = (file: string) => `https://commons.wikimedia.org/wiki/${encodeURI(file.replace(/ /g, '_'))}`;

const norm = (file: string) => file.replace(/^File:/, '').replace(/_/g, ' ');
let looks: { lead: Record<string, string>; held: Set<string>; not: Set<string> } | null = null;
/** What somebody saw when they looked at a Commons photo for number plates and recognisable people (src/data/photoLooks.json). */
export function photoLook(file: string): 'held' | 'not looked at' | 'fine' {
  if (!looks) { const d = require('../data/photoLooks.json') as { lead: Record<string, string>; held: Record<string, string>; notLookedAt: string[] }; looks = { lead: d.lead, held: new Set(Object.keys(d.held)), not: new Set(d.notLookedAt) }; }
  const f = norm(file);
  return looks.held.has(f) ? 'held' : looks.not.has(f) ? 'not looked at' : 'fine';
}
let taste: { dull: Set<string>; best: Set<string> } | null = null;
/** Whether somebody thought it makes you want to go (src/data/photoLooks.json). A dull one never leads. */
export function photoTaste(file: string): 'best' | 'dull' | 'plain' {
  if (!taste) { const d = require('../data/photoLooks.json') as { dull: Record<string, string>; best: string[] }; taste = { dull: new Set(Object.keys(d.dull).map(norm)), best: new Set(d.best.map(norm)) }; }
  const f = norm(file);
  return taste.dull.has(f) ? 'dull' : taste.best.has(f) ? 'best' : 'plain';
}
/** The photo chosen to lead this place. */
export const isLead = (e: CatalogueEntry | null, file: string) => { photoLook(file); return !!e && looks!.lead[e.id] === norm(file); };
/** Every photo we have of it is held: its piece of map is shown, and no other photo is fetched. */
export const onlyHeldPhotos = (e: CatalogueEntry | null) => !!e?.photo && !cataloguePhotos(e).length;

/** The entry's photos: a chosen lead, then those looked at, then reviewed ones. Never one with a plate or a face that stands out. */
export function cataloguePhotos(e: CatalogueEntry | null): CataloguePhoto[] {
  if (!e) return [];
  const list = [...(e.photo ? [e.photo] : []), ...(e.more ?? [])];
  const shown = list.filter((c) => photoLook(c.file) !== 'held');
  const rank = (c: CataloguePhoto) => (isLead(e, c.file) ? 0 : photoLook(c.file) === 'fine' ? 2 : 4) + (c.reviewed ? 0 : 1);
  return shown.sort((a, b) => rank(a) - rank(b));
}

export const asPlace = (e: CatalogueEntry): Place & { cat: CatalogueEntry } => ({ ...e, source: 'osm', cat: e });

/** A place counts as verified for tagging and promotion when it was reviewed, is in an independent record, or its official site names it. */
export function verified(e: Pick<CatalogueEntry, 'tier' | 'evidence'>): boolean {
  return e.tier === 'reviewed' || e.tier === 'corroborated' || !!e.evidence.site?.ok;
}

export function catalogueIn([w, s, e, n]: [number, number, number, number]): CatalogueEntry[] {
  return catalogue().places.filter((p) => p.lonlat[0] >= w && p.lonlat[0] <= e && p.lonlat[1] >= s && p.lonlat[1] <= n);
}

/** How to visit, as someone read it on the place's official page. Null when nobody has opened that page. */
export function accessRead(p: Parameters<typeof catalogueSameAs>[0]): string | null {
  const e = catalogueSameAs(p), own = e?.evidence.pick?.page ? e.info.access ?? null : null;
  return [careFor(p), own].filter(Boolean).join(' ') || null;
}
/** The same in words alone, with anything closed first (lists, reading aloud). Screens show ClosedNote instead. */
export function visitNote(p: Parameters<typeof catalogueSameAs>[0]): string | null {
  const shut = closureFor(p);
  return [shut && closedLine(shut), accessRead(p)].filter(Boolean).join(' ') || null;
}

/** The whole walk there and back (minutes) given on that page, so the time for an outing includes it. */
export function visitWalk(p: Parameters<typeof catalogueSameAs>[0]): number | undefined {
  const k = catalogueSameAs(p)?.evidence.pick;
  return k?.page ? k.walk : undefined;
}

/** Minutes to allow there, when the usual time for its kind is wrong (a big museum, a whole town, a pocket park). */
export function visitStay(p: Parameters<typeof catalogueSameAs>[0]): number | undefined {
  const k = catalogueSameAs(p)?.evidence.pick;
  return k?.page ? k.stay : undefined;
}

/** Can it be reached at this time of year? True unless it has a season (`open`) and this isn't it. */
export function inSeason(e: Pick<CatalogueEntry, 'evidence'> | null, now = new Date()): boolean {
  const o = e?.evidence?.pick?.open;
  if (!o) return true;
  const day = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return o.from <= o.to ? day >= o.from && day <= o.to : day >= o.from || day <= o.to;
}

export interface CatalogueQuery { text?: string; region?: string; kinds?: PlaceKind[]; tier?: 'verified' | 'all'; photo?: boolean; near?: LonLat }
const STATES: Record<string, string> = { SA: 'South Australia', VIC: 'Victoria', NSW: 'New South Wales', QLD: 'Queensland', WA: 'Western Australia', TAS: 'Tasmania', NT: 'Northern Territory', ACT: 'Australian Capital Territory' };
/** "South Australia" for a region that says "SA". */
export const stateName = (r: { country: string; state: string }): string => (r.country === 'AU' ? STATES[r.state] ?? r.state : r.state);
/** "Adelaide Hills, SA": where an entry is, for telling places apart. */
export function regionLabel(e: Pick<CatalogueEntry, 'region'>): string {
  const r = catalogue().regions.find((x) => x.id === e.region);
  if (!r) return '';
  const name = r.name.replace(/ \((pilot|picks)\)$/, '');
  const wider = r.country === 'AU' ? r.state : COUNTRIES[r.country] ?? r.country;
  return wider && wider !== name ? `${name}, ${wider}` : name;
}

let names: PlaceIndex<CatalogueEntry> | null = null;
let sorting: Steps<PlaceIndex<CatalogueEntry>> | null = null;
/** One small step of sorting the names, shared by whoever needs them. True: all done. */
export function sortSome(): boolean {
  if (names) return true;
  if (!sorting) {
    const { places, regions } = catalogue();
    const where = new Map(regions.map((r) => [r.id, [r.name, r.state, r.country === 'AU' ? STATES[r.state] : '', COUNTRIES[r.country]]]));
    sorting = indexing(places, namesOf, (e) => where.get(e.region) ?? []);
  }
  const r = sorting.next(); if (r.done) { names = r.value; sorting = null; }
  return !!r.done;
}
/** Made once, the first time someone searches. */
function nameIndex(): PlaceIndex<CatalogueEntry> { while (!sortSome()); return names!; }
export const namesSorted = () => !!names;
/** Bundled places by name, forgiving of spelling, best first. A `close` one is only a similar name: show it as that. */
export const matchCatalogue = (text: string, limit = 50): PlaceMatch<CatalogueEntry>[] => matchPlaces(nameIndex(), text, limit);

const said = new Map<string, string>();
/** Everything a typed word may be found in: names and the description, spelling variants evened out. */
function wordsAbout(p: CatalogueEntry): string {
  let s = said.get(p.id);
  if (s === undefined) said.set(p.id, (s = foldName(`${namesOf(p).join(' ')} ${p.info.description ?? ''}`)));
  return s;
}

/** Names in any spelling variant (accents, apostrophes, spaces, Mt/Mount, harbour/harbor). Misspelt ones are matchCatalogue's job. */
export function searchCatalogue(q: CatalogueQuery, limit = 200): (CatalogueEntry & { distance: number | null })[] {
  const words = foldName(q.text).split(' ').filter(Boolean);
  const fits = (p: CatalogueEntry) => (!q.region || p.region === q.region) && (!q.kinds?.length || q.kinds.includes(p.kind) || (p.also ?? []).some((k) => q.kinds!.includes(k)))
    && (q.tier !== 'verified' || verified(p)) && (!q.photo || !!p.photo);
  const away = (p: CatalogueEntry) => (q.near ? haversine(q.near, p.lonlat) : null);
  if (words.length) {
    const sure = matchCatalogue(q.text!, Infinity).filter((m) => !m.close && fits(m.item));
    // exactly the name typed comes before places that only mention it
    const exact = new Set(sure.filter((m) => m.score >= EXACT).map((m) => m.item.id)), named = new Set(sure.map((m) => m.item.id));
    return catalogue().places
      .filter((p) => named.has(p.id) || (fits(p) && words.every((w) => wordsAbout(p).includes(w))))
      .map((p) => ({ ...p, distance: away(p) }))
      .sort((a, b) => Number(exact.has(b.id)) - Number(exact.has(a.id)) || nearestOrReviewed(a, b))
      .slice(0, limit);
  }
  return catalogue().places
    .filter(fits)
    .map((p) => ({ ...p, distance: away(p) }))
    .sort(nearestOrReviewed)
    .slice(0, limit);
}
/** For when `searchCatalogue` has nothing: places with a similar name, under the same filters. The person picks; they're never an answer. */
export function similarInCatalogue(q: CatalogueQuery, limit = 8): Ranked[] {
  if (foldName(q.text).length < 2) return [];
  const inside = new Set(searchCatalogue({ ...q, text: undefined }, Infinity).map((p) => p.id));
  return matchCatalogue(q.text!, 60).filter((m) => m.close && inside.has(m.item.id)).slice(0, limit)
    .map(({ item }) => ({ ...item, distance: q.near ? haversine(q.near, item.lonlat) : null }));
}
type Ranked = CatalogueEntry & { distance: number | null };
const nearestOrReviewed = (a: Ranked, b: Ranked) => (a.distance != null && b.distance != null ? a.distance - b.distance : (b.tier === 'reviewed' ? 1 : 0) - (a.tier === 'reviewed' ? 1 : 0));

/** Exact counts for the coverage screen. */
export function coverage() {
  const { regions, places } = catalogue();
  return regions.map((r) => {
    const xs = places.filter((p) => p.region === r.id);
    return {
      region: r, total: xs.length, reviewed: xs.filter((p) => p.tier === 'reviewed').length, verified: xs.filter(verified).length,
      photos: xs.filter((p) => p.photo).length, themed: xs.filter((p) => THEMED_KINDS.includes(p.kind)).length,
    };
  });
}
