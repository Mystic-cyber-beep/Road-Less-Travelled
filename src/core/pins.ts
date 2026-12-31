import { LonLat, haversine } from './geo';
import { idsOf, samePlace } from './canonical';
import { isSecret } from './postWords';
import { PLACE_KINDS, Place, PlaceKind, PlaceSource, THEMED_KINDS } from './places';
import {
  Outing, OutingCandidate, OutingPrefs, OutingStop, budgetMinutes, cautionsFor, fmtBudget, fmtDuration, legEstimate, notability,
  bestOrder, recompute, sameStop, visitFor, whyGo,
} from './outings';

/**
 * My Pins: ONE organiser for places you want to go. Named boards ("Bali 2027", "Local hidden
 * gems", "Want to go") hold pins; a pin is one real public place (or one shared route), stored
 * once and placed on as many boards as you like (many-to-many), never duplicated. Each pin keeps
 * where it came from (a place card, a feed post, a shared route, or the older Want to go list),
 * the place's canonical id and every alias, and its coordinates, so it always opens the same place.
 *
 * A board can stay a dream board, get an optional itinerary (days with pins in order, and an
 * unassigned bucket), or be turned into a real outing for the time you have ("Plan from this
 * board"). Everything here is pure: storage is in services/pins.ts.
 */

/** A pin's place kind: the app's place kinds, plus a named town, suburb or island from a post. */
export type PinKind = PlaceKind | 'area';

/** What a pin remembers about its place: enough to find its photo, show it on the map and plan with it. */
export interface PinPlace {
  id: string;
  name: string;
  kind: PinKind;
  lonlat: LonLat;
  aliases?: string[];
  aka?: string[];
  wikidata?: string;
  wikipedia?: string;
  context?: string;
  description?: string;
  source?: PlaceSource;
}

/** A post in the feed, as much as pinning needs (the feed's own type is richer). */
export interface PostPinPlace { id: string; name: string; kind: string; lonlat: LonLat }

/**
 * Something you can pin. Screens build one of these and hand it to `<PinButton source={…} />` or
 * `openPinPicker(source)`.
 *  - place: any place card (Discoveries, catalogue, map sheet, planner stop)
 *  - post: a feed post (its public place, and its photo while the post is still published)
 *  - route: a shared adventure (its id; `place` is its hero stop, for the photo and map)
 */
export type PinSource =
  | { kind: 'place'; place: Place }
  | { kind: 'post'; postId: string; place: PostPinPlace; photo?: string | null; credit?: string | null }
  | { kind: 'route'; routeId: string; title: string; place: Place };

export type PinOrigin = 'place' | 'post' | 'route' | 'wish';

export interface Pin {
  /** where the drive to it ends (its car park): worked out while planning a day, never saved */
  arrival?: LonLat;
  id: string;
  place: PinPlace;
  origin: PinOrigin;
  postId?: string | null;
  routeId?: string | null;
  /** a shared route's title (the place is its hero stop) */
  title?: string | null;
  /** the Want to go entry it was moved over from (that entry is kept, untouched) */
  discoveryId?: string | null;
  /** a feed post's photo, only while the post is published; cleared if it's withdrawn */
  photo?: string | null;
  credit?: string | null;
  note?: string | null;
  visitedAt?: number | null;
  /** its post was withdrawn: the place is kept, privately; the post's photo and words are not */
  withdrawn?: boolean;
  createdAt: number;
}

export interface BoardStart { name: string; lonlat: LonLat; pinId?: string }

export interface Board {
  id: string;
  name: string;
  coverPinId?: string | null;
  country?: string | null;
  region?: string | null;
  startsAt?: number | null;
  endsAt?: number | null;
  /** "someday": no dates, and that's fine */
  someday?: boolean;
  /** where outings from this board start (a hotel area, a town): never assumed to be home */
  start?: BoardStart | null;
  /** 'wish': the board the old Want to go list moved into */
  system?: 'wish' | null;
  createdAt: number;
  updatedAt: number;
}

/** A pin on a board, with its optional place in the itinerary (no day = unassigned). */
export interface BoardEntry { boardId: string; pinId: string; addedAt: number; dayId: string | null; ord: number }
export interface BoardDay { id: string; boardId: string; label: string; ord: number }

export const pinLabel = (p: Pick<Pin, 'place' | 'title' | 'origin'>) => (p.origin === 'route' && p.title ? p.title : p.place.name);

/**
 * A place everybody can find, by its own id: never somebody's own spot, a link's, or one from a search (it can be a house).
 * Not by a Wikidata item: an own spot learns that from a public place beside it, and still has the person's own coordinates.
 */
export const isPublic = (p: { id: string }) => /^(osm|scenic|curated|card|pick):/.test(p.id);
/**
 * May this pin be offered to anybody else? A Want to go entry never as it is, even at a public place: its name is the
 * person's own words (services/sharedBoards.ts gives it the place's real name first).
 */
export const isPublicPin = (p: Pick<Pin, 'origin' | 'place'>) => p.origin !== 'wish' && isPublic(p.place);

/** The kind used for photos, planning and samePlace (a town or island counts as a heritage stop). */
export const placeKindOf = (k: PinKind | string): PlaceKind => (k in PLACE_KINDS ? (k as PlaceKind) : 'heritage');

/** A pin as a Place, for photos, the map and the planner. */
export function pinAsPlace(p: Pin): Place {
  const pl = p.place;
  return {
    id: pl.id, kind: placeKindOf(pl.kind), name: pl.name, lonlat: pl.lonlat, source: pl.source ?? 'osm',
    info: pl.description ? { description: pl.description } : {},
    ...(pl.aliases?.length ? { aliases: pl.aliases } : {}), ...(pl.aka?.length ? { aka: pl.aka } : {}),
    ...(pl.wikidata ? { wikidata: pl.wikidata } : {}), ...(pl.wikipedia ? { wikipedia: pl.wikipedia } : {}),
    ...(pl.context ? { context: pl.context } : {}),
  };
}

/** The place a source is about, as a pin remembers it (public facts only). */
export function sourcePlace(src: PinSource): PinPlace {
  if (src.kind === 'post') {
    const p = src.place;
    return { id: p.id, name: p.name, kind: (p.kind in PLACE_KINDS ? p.kind : 'area') as PinKind, lonlat: [p.lonlat[0], p.lonlat[1]] };
  }
  const p = src.place;
  return {
    id: p.id, name: p.name ?? PLACE_KINDS[p.kind].label, kind: p.kind, lonlat: [p.lonlat[0], p.lonlat[1]],
    ...(p.aliases?.length ? { aliases: [...p.aliases] } : {}), ...(p.aka?.length ? { aka: [...p.aka] } : {}),
    ...(p.wikidata ? { wikidata: p.wikidata } : {}), ...(p.wikipedia ? { wikipedia: p.wikipedia } : {}),
    ...(p.context ? { context: p.context } : {}), ...(p.info?.description ? { description: p.info.description } : {}),
    source: p.source,
  };
}

/**
 * A sample post says 'place-photo' for a picture that is the place's own licensed one. That isn't a photo of the post's:
 * the pin shows it as any pin of that place does, with who took it and where it is from.
 */
export const postPhoto = (p: { photo?: string | null; credit?: string | null }) => (p.photo && p.photo !== 'place-photo' ? { photo: p.photo, credit: p.credit ?? null } : { photo: null, credit: null });

/** A new pin for a source. */
export function newPin(src: PinSource, id: string, now: number): Pin {
  return {
    id, place: sourcePlace(src), origin: src.kind, createdAt: now,
    ...(src.kind === 'post' ? { postId: src.postId, ...postPhoto(src) } : {}),
    ...(src.kind === 'route' ? { routeId: src.routeId, title: src.title } : {}),
  };
}

const asCanon = (p: PinPlace): Place => ({ id: p.id, kind: placeKindOf(p.kind), name: p.name, lonlat: p.lonlat, source: 'osm', info: {}, aliases: p.aliases, wikidata: p.wikidata });

/** Two places that are one destination: the same id or alias, the same Wikidata item, or the same name close by (core/canonical rules). */
export function samePinPlace(a: PinPlace, b: PinPlace): boolean {
  if (isSecret(a) !== isSecret(b)) return false; // a secret spot has the town's name and position, and isn't the town
  const ia = idsOf(a), ib = idsOf(b);
  if (ia.some((x) => ib.includes(x))) return true;
  return samePlace(asCanon(a), asCanon(b), haversine);
}

/**
 * The pin a source already is, if any (so pinning twice never makes a second pin):
 * a route by its id; a post by its id, or by its place; a place by its canonical ids and aliases.
 */
export function findPin(pins: Pin[], src: PinSource): Pin | null {
  if (src.kind === 'route') return pins.find((p) => p.origin === 'route' && p.routeId === src.routeId) ?? null;
  if (src.kind === 'post') {
    const byPost = pins.find((p) => p.postId === src.postId);
    if (byPost) return byPost;
    if (isSecret(src.place)) return null; // two secret spots by one town are two places: only the post says which
  }
  const pl = sourcePlace(src);
  return pins.find((p) => p.origin !== 'route' && samePinPlace(p.place, pl)) ?? null;
}

/**
 * An existing pin, given another source for the same place: it learns the new id as an alias, and a
 * post's photo when it has none, also when the post it had before is gone. Returns the same object when nothing changes.
 */
export function absorb(pin: Pin, src: PinSource): Pin {
  if (src.kind === 'route') return pin;
  const pl = sourcePlace(src);
  let next = pin;
  const known = idsOf(pin.place);
  const newIds = idsOf(pl).filter((x) => !known.includes(x));
  if (newIds.length) next = { ...next, place: { ...next.place, aliases: [...(next.place.aliases ?? []), ...newIds] } };
  if (src.kind === 'post' && !next.photo && postPhoto(src).photo) next = { ...next, postId: src.postId, ...postPhoto(src), withdrawn: false }; // a photo always goes with its own post
  if (!next.place.wikidata && pl.wikidata) next = { ...next, place: { ...next.place, wikidata: pl.wikidata } };
  return next;
}

/**
 * The post a pin came from was withdrawn (or is no longer published): keep a safe, private
 * reference to the public place only. Its photo, credit and post link go.
 */
export function scrubWithdrawn(pin: Pin): Pin {
  if (!pin.postId && !pin.photo) return pin;
  return withoutPost(pin);
}
const withoutPost = (pin: Pin): Pin => ({ ...pin, photo: null, credit: null, postId: null, withdrawn: true });

/** The pin for a post that has just gone (reported, blocked, taken down), saved from a page still open on it: the place only. What another post gave it stays. */
export function pinGone(found: Pin | null, src: PinSource & { kind: 'post' }, id: string, now: number): Pin {
  const p = found ? absorb(found, { ...src, photo: null }) : newPin(src, id, now);
  return p.postId === src.postId || (!p.postId && !p.photo) ? withoutPost(p) : p;
}

/** Every pin from a post that is no longer available, scrubbed (others unchanged). */
export function reconcilePosts(pins: Pin[], available: (postId: string) => boolean): Pin[] {
  return pins.map((p) => (p.postId && !available(p.postId) ? scrubWithdrawn(p) : p));
}

// ——— The old Want to go list ———

/** A Want to go entry (Discoveries) as the app stored it. */
export interface WishEntry { id: string; title: string; category: string; lat: number; lon: number; note?: string | null; created_at: number; wish?: boolean }

/** The place kind for a saved place's category (Discoveries). */
export const kindForCategory = (c: string): PlaceKind => CATEGORY_KIND[c] ?? 'reserve';
const CATEGORY_KIND: Record<string, PlaceKind> = {
  beach: 'beach', waterfall: 'waterfall', lookout: 'lookout', picnic: 'picnic', walk: 'reserve', camp: 'camp', history: 'heritage', food: 'cafe', wildlife: 'reserve',
};

/**
 * A Want to go entry as a pin. Its own id stays as an alias ("wish:<id>"), and when the entry was
 * saved from a known map place (`ref`), that place's id is the pin's id, so pinning the same
 * place again later finds it.
 */
export function wishPin(d: WishEntry, id: string, ref?: { id: string; kind?: string; wikidata?: string } | null): Pin {
  const kind: PinKind = ref?.kind && ref.kind in PLACE_KINDS ? (ref.kind as PlaceKind) : CATEGORY_KIND[d.category] ?? 'reserve';
  const wid = `wish:${d.id}`;
  return {
    id, origin: 'wish', discoveryId: d.id, note: d.note ?? null, createdAt: d.created_at,
    place: { id: ref?.id ?? wid, name: d.title, kind, lonlat: [d.lon, d.lat], ...(ref?.id ? { aliases: [wid] } : {}), ...(ref?.wikidata ? { wikidata: ref.wikidata } : {}) },
  };
}

// ——— Itinerary ———

export interface ItineraryGroup { day: BoardDay | null; entries: BoardEntry[] }

/** The board as days (in order, each with its pins in order) and then the unassigned pins. */
export function itinerary(entries: BoardEntry[], days: BoardDay[]): { days: ItineraryGroup[]; unassigned: BoardEntry[] } {
  const byOrd = (a: BoardEntry, b: BoardEntry) => a.ord - b.ord || a.addedAt - b.addedAt;
  const ds = [...days].sort((a, b) => a.ord - b.ord);
  const known = new Set(ds.map((d) => d.id));
  return {
    days: ds.map((d) => ({ day: d, entries: entries.filter((e) => e.dayId === d.id).sort(byOrd) })),
    unassigned: entries.filter((e) => !e.dayId || !known.has(e.dayId)).sort(byOrd),
  };
}

/** Renumber a group 0, 1, 2… in the given order. */
const renumber = (all: BoardEntry[], group: BoardEntry[]) => {
  const ord = new Map(group.map((e, i) => [e.pinId, i]));
  return all.map((e) => (ord.has(e.pinId) ? { ...e, ord: ord.get(e.pinId)! } : e));
};

/** Move a pin earlier (-1) or later (+1) within its day (or within the unassigned pins). */
export function moveEntry(entries: BoardEntry[], days: BoardDay[], pinId: string, by: -1 | 1): BoardEntry[] {
  const it = itinerary(entries, days);
  const group = [...it.days.map((g) => g.entries), it.unassigned].find((g) => g.some((e) => e.pinId === pinId));
  if (!group) return entries;
  const i = group.findIndex((e) => e.pinId === pinId), j = i + by;
  if (j < 0 || j >= group.length) return renumber(entries, group);
  const g = [...group];
  [g[i], g[j]] = [g[j], g[i]];
  return renumber(entries, g);
}

/** Put a pin on a day (at the end of it), or back with the unassigned pins (dayId null). */
export function assignDay(entries: BoardEntry[], days: BoardDay[], pinId: string, dayId: string | null): BoardEntry[] {
  const target = dayId && days.some((d) => d.id === dayId) ? dayId : null;
  const it = itinerary(entries, days);
  const group = target ? it.days.find((g) => g.day?.id === target)!.entries : it.unassigned;
  const last = group.filter((e) => e.pinId !== pinId).reduce((m, e) => Math.max(m, e.ord), -1);
  return entries.map((e) => (e.pinId === pinId ? { ...e, dayId: target, ord: last + 1 } : e));
}

/** A day's rough time: straight-line legs between its stops in order (from the start, when given), and time at each. */
export function dayEstimate(stops: { lonlat: LonLat; kind: PinKind }[], start?: LonLat | null, effort: OutingPrefs['effort'] = 'moderate'): { km: number; driveMin: number; visitMin: number; totalMin: number; legs: { km: number; min: number }[] } {
  let prev = start ?? null, km = 0, drive = 0, visit = 0;
  const legs: { km: number; min: number }[] = [];
  for (const s of stops) {
    if (prev) { const l = legEstimate(prev, s.lonlat); legs.push(l); km += l.km; drive += l.min; } else legs.push({ km: 0, min: 0 });
    visit += visitFor(placeKindOf(s.kind), { effort }, false);
    prev = s.lonlat;
  }
  if (start && prev && stops.length) { const back = legEstimate(prev, start); km += back.km; drive += back.min; }
  return { km, driveMin: drive, visitMin: visit, totalMin: drive + visit, legs };
}

// ——— Where to start planning ———

/** The middle of the pins (for the map and for choosing a start). */
export function centreOf(pts: LonLat[]): LonLat | null {
  if (!pts.length) return null;
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}

/** Further than this from the board's pins, "here" is the wrong place to start (a trip somewhere else). */
export const LOCAL_START_KM = 150;

/**
 * Where an outing from this board starts: the board's own start (a hotel area, a town) when it has
 * one; your location when the board's places are within reach of it; otherwise the pin nearest the
 * middle of the board (a trip elsewhere is planned THERE, never from the phone's location).
 */
export function chooseStart(board: Pick<Board, 'start'>, pins: Pin[], here: LonLat | null): { from: LonLat; name: string; pinId?: string; why: 'board' | 'here' | 'pin' } | null {
  if (board.start) return { from: board.start.lonlat, name: board.start.name, pinId: board.start.pinId, why: 'board' };
  const places = pins.map((p) => p.place);
  if (here && places.some((p) => haversine(here, p.lonlat) / 1000 <= LOCAL_START_KM)) return { from: here, name: 'Your location', why: 'here' };
  const c = centreOf(places.map((p) => p.lonlat));
  if (!c) return here ? { from: here, name: 'Your location', why: 'here' } : null;
  const pin = [...pins].sort((a, b) => haversine(c, a.place.lonlat) - haversine(c, b.place.lonlat))[0];
  return { from: pin.place.lonlat, name: pin.place.name, pinId: pin.id, why: 'pin' };
}

// ——— Plan from this board ———

export interface BoardPlanInput {
  boardId: string;
  boardName: string;
  from: LonLat;
  startName: string;
  /** the pin the outing starts at (it's the start, not a stop) */
  startPinId?: string;
  /** a one-way plan: where it finishes (leave out to come back to the start) */
  finish?: { lonlat: LonLat; name: string };
  /** the pins to choose from (the ones you ticked) */
  pins: Pin[];
  /** catalogue places near the pins, for ONE optional worthwhile extra (leave out for none) */
  extras?: OutingCandidate[];
  prefs: OutingPrefs;
}

export interface Omitted { pinId: string; name: string; reason: string }

export interface BoardPlan {
  outing: Outing | null;
  /** pins in the outing, in order */
  included: string[];
  omitted: Omitted[];
  /** the extra, when one was added */
  extra: OutingCandidate | null;
  budgetMin: number;
  /** plain words when nothing fits */
  note?: string;
}

const MAX_DAY_KM = 200;
const asCandidate = (p: Pin): OutingCandidate => ({ ...pinAsPlace(p), exploredKmNear: 0, ...(p.arrival ? { curated: { access: '', arrival: p.arrival } } : {}) });

/**
 * A real outing from the board's pins that fits the time you have, there and back: as many pins as
 * fit (nearest-insertion order, so the drive stays short), one of them the destination (the
 * furthest), and optionally ONE worthwhile place nearby that isn't on the board, clearly labelled
 * as an extra. Pins that don't fit are listed with the reason. Times are straight-line estimates
 * (outings.legEstimate), the same ones the planner uses; never over the budget.
 */
export function planFromBoard(input: BoardPlanInput): BoardPlan {
  const budget = budgetMinutes(input.prefs);
  const prefs: OutingPrefs = { ...input.prefs, newRoads: false };
  const omitted: Omitted[] = [];
  // one way: if the drive to the finish alone is longer than the time, say so rather than plan
  if (input.finish) {
    const d = legEstimate(input.from, input.finish.lonlat);
    if (d.min > budget) return { outing: null, included: [], omitted, extra: null, budgetMin: budget,
      note: `The drive from ${input.startName} to ${input.finish.name} alone is about ${fmtDuration(d.min)} (an estimate), more than ${fmtBudget(budget)}. Allow more time, or choose a nearer finish.` };
  }
  const pool: Pin[] = [];
  for (const p of input.pins) {
    if (p.id === input.startPinId) continue; // the start itself
    if (p.origin === 'route') { omitted.push({ pinId: p.id, name: pinLabel(p), reason: 'A shared route: open it to follow its own stops' }); continue; }
    if (p.place.kind === 'scenic') { omitted.push({ pinId: p.id, name: pinLabel(p), reason: 'A scenic drive: open it on the map to drive it' }); continue; }
    // the same place pinned twice (e.g. from a post and from its place card): one stop
    const twin = pool.find((q) => samePinPlace(q.place, p.place) || sameStop(pinAsPlace(q), pinAsPlace(p)));
    if (twin) { omitted.push({ pinId: p.id, name: pinLabel(p), reason: `The same place as ${pinLabel(twin)}: planned once` }); continue; }
    pool.push(p);
  }
  const stopFor = (c: OutingCandidate, main: boolean, extra = false): OutingStop => ({
    place: c, visitMin: visitFor(c.kind, prefs, main), legKm: 0, legMin: 0, main,
    why: extra ? ['A worthwhile extra nearby, not on your board: skip it if you like', ...whyGo(c, prefs).slice(0, 2)] : whyGo(c, prefs).slice(0, 2),
    cautions: cautionsFor(c, prefs), ...(extra ? { extra: true } : {}),
  });

  // pins that can't fit even on their own
  const fits: Pin[] = [];
  for (const p of pool) {
    const km = haversine(input.from, p.place.lonlat) / 1000;
    const solo = recompute(input.from, [stopFor(asCandidate(p), true)], input.finish?.lonlat);
    if (solo.totalMin <= budget) { fits.push(p); continue; }
    const each = legEstimate(input.from, p.arrival ?? p.place.lonlat).min;
    omitted.push({
      pinId: p.id, name: pinLabel(p),
      reason: km > MAX_DAY_KM ? `About ${Math.round(km)} km away in a straight line: too far for an outing from ${input.startName}`
        : each * 2 > budget * 0.6 ? `About ${fmtDuration(each)} each way: too far for ${fmtBudget(budget)}`
        : `Needs about ${fmtDuration(solo.totalMin)} with time to look around (${fmtDuration(each)} each way): more than ${fmtBudget(budget)}`,
    });
  }

  // cheapest insertion: keep adding the pin that adds the least time while it all still fits
  let order: OutingStop[] = [];
  const rest = [...fits];
  // the destination (the furthest pin, never the extra) gets the full visit time; the others are stops on the way
  const withMain = (stops: OutingStop[]): OutingStop[] => {
    const pinStops = stops.filter((s) => !s.extra);
    if (!pinStops.length) return stops;
    const far = pinStops.reduce((m, s) => (haversine(input.from, s.place.lonlat) > haversine(input.from, m.place.lonlat) ? s : m), pinStops[0]);
    return stops.map((s) => (s.extra ? s : s === far ? (s.main ? s : stopFor(s.place, true)) : s.main ? stopFor(s.place, false) : s));
  };
  const best = (stop: OutingStop) => {
    let b: { stops: OutingStop[]; total: number } | null = null;
    for (let i = 0; i <= order.length; i++) {
      const stops = withMain([...order.slice(0, i), stop, ...order.slice(i)]);
      const total = recompute(input.from, stops, input.finish?.lonlat).totalMin;
      if (!b || total < b.total) b = { stops, total };
    }
    return b!;
  };
  while (rest.length) {
    const tries = rest.map((p) => ({ p, ...best(stopFor(asCandidate(p), false)) })).sort((a, b) => a.total - b.total);
    const pick = tries[0];
    if (pick.total > budget) break;
    order = pick.stops;
    rest.splice(rest.indexOf(pick.p), 1);
  }
  for (const p of rest) omitted.push({ pinId: p.id, name: pinLabel(p), reason: `Didn’t fit with the others in ${fmtBudget(budget)}: plan it another time, or allow more time` });

  if (!order.length) {
    return { outing: null, included: [], omitted, extra: null, budgetMin: budget,
      note: pool.length ? `None of these pins fits in ${fmtBudget(budget)} from ${input.startName}. Allow more time, or start somewhere closer.` : 'Choose at least one pin to plan with.' };
  }

  // one optional extra: a worthwhile place close to the route, not on the board, that still fits
  let extra: OutingCandidate | null = null;
  if (input.extras?.length) {
    const pinned = input.pins.map((p) => p.place);
    const near = (c: OutingCandidate) => order.some((s) => haversine(s.place.lonlat, c.lonlat) < 3000) || haversine(input.from, c.lonlat) < 3000;
    const options = input.extras
      .filter((c) => c.name && !THEMED_KINDS.includes(c.kind) && c.kind !== 'scenic' && c.kind !== 'camp' && !c.route)
      .filter((c) => !pinned.some((p) => samePinPlace(p, sourcePlace({ kind: 'place', place: c }))))
      .filter((c) => (notability(c) + (c.photo ? 0.3 : 0)) >= 0.45 && near(c))
      .map((c) => ({ c, q: notability(c) + (c.photo ? 0.3 : 0), ...best(stopFor(c, false, true)) }))
      .filter((x) => x.total <= budget)
      .sort((a, b) => b.q - a.q || a.total - b.total);
    if (options[0]) { order = options[0].stops; extra = options[0].c; }
  }

  // the best driving order for the stops chosen (no zig-zag), each keeping its role
  order = withMain(bestOrder(input.from, order, input.finish?.lonlat ?? input.from));
  let r = recompute(input.from, order, input.finish?.lonlat);
  // the destination gets a little more time than a stop on the way: if that tips it over, drop the extra, then the last pin added
  while (r.totalMin > budget && order.length > 1) {
    const drop = order.find((s) => s.extra) ?? [...order].reverse().find((s) => !s.main)!;
    order = order.filter((s) => s !== drop);
    if (drop.extra) extra = null;
    else omitted.push({ pinId: input.pins.find((p) => p.place.id === drop.place.id)!.id, name: drop.place.name ?? '', reason: `Didn’t fit with the others in ${fmtBudget(budget)}: plan it another time, or allow more time` });
    r = recompute(input.from, order, input.finish?.lonlat);
  }
  if (r.totalMin > budget) {
    const only = order[0];
    omitted.push({ pinId: input.pins.find((p) => p.place.id === only.place.id)!.id, name: only.place.name ?? '', reason: `Needs about ${fmtDuration(r.totalMin)} with time to look around: more than ${fmtBudget(budget)}` });
    return { outing: null, included: [], omitted, extra: null, budgetMin: budget, note: `None of these pins fits in ${fmtBudget(budget)} from ${input.startName}. Allow more time, or start somewhere closer.` };
  }
  const included = r.stops.filter((s) => !s.extra).map((s) => input.pins.find((p) => p.place.id === s.place.id)!.id);
  const outing: Outing = {
    id: `board:${input.boardId}:${r.stops.map((s) => s.place.id).join('+')}`,
    title: input.boardName,
    style: `From your board · ${included.length} pin${included.length === 1 ? '' : 's'}${extra ? ' + 1 extra' : ''}`,
    ...r,
    budgetMin: budget,
    newRoads: 'familiar',
    score: 0,
    startName: input.startName,
    boardId: input.boardId,
    ...(input.finish ? { finish: input.finish, directMin: legEstimate(input.from, input.finish.lonlat).min } : {}),
  };
  return { outing, included, omitted, extra, budgetMin: budget };
}
