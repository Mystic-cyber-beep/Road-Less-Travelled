import { LonLat, haversine } from './geo';
import { PLACE_KINDS, Place, PlaceKind, THEMED_KINDS, isChain, placeLabel } from './places';
import { baseName, samePlace } from './canonical';
import { dayName, dayState } from './hours';

/**
 * A+ Adventure Planner: whole outings, not a random destination.
 *
 * An outing is one destination that's genuinely worth the trip, plus (when there's time) a few
 * different stops on the way, in driving order, with an honest estimate of the whole outing:
 * there, the stops, time at each, and home again. Every "why go" line comes from facts the map
 * holds (its kind, its notes, a Wikipedia article, a fee tag, which roads you've driven), never
 * invented scenery, opening hours or access. When nothing good fits, it says so and offers
 * honest ways to widen the search instead of a filler suggestion.
 */

export type OutingTime = 'short' | 'half' | 'day';
export type Interest = 'hills' | 'scenic' | 'coast' | 'views' | 'water' | 'bush' | 'picnic' | 'history' | 'gardens' | 'thrift' | 'food' | 'cafes' | 'markets';
export type Diet = 'vegan' | 'vegetarian' | 'gluten_free';
export type Effort = 'easy' | 'moderate' | 'active';

export interface OutingPrefs {
  time: OutingTime;
  interests: Interest[]; // empty = anything good
  effort: Effort;
  stepFree: boolean; // prefer places mapped as wheelchair accessible; flag unknown ones
  sealedOnly: boolean; // a 2WD outing: no campgrounds or backcountry places; road surface still to check
  newRoads: boolean; // favour areas you haven't explored
  surprise?: boolean;
  /** the day of the outing (ms, local): op shops, markets and cafés known to be closed that day are left out */
  day?: number;
  /** cafés: only those the map says serve this (optional, private, never sent anywhere) */
  diet?: Diet;
}

export const DIETS: Record<Diet, { label: string; tag: 'vegan' | 'vegetarian' | 'gluten_free' }> = {
  vegan: { label: 'Vegan', tag: 'vegan' }, vegetarian: { label: 'Vegetarian', tag: 'vegetarian' }, gluten_free: { label: 'Gluten-free', tag: 'gluten_free' },
};

export const DEFAULT_PREFS: OutingPrefs = { time: 'half', interests: [], effort: 'moderate', stepFree: false, sealedOnly: false, newRoads: true };

export const OUTING_TIMES: Record<OutingTime, { label: string; detail: string; maxMin: number; minKm: number; maxKm: number; stops: number }> = {
  short: { label: 'An hour or two', detail: 'Up to about 2 hours, there and back', maxMin: 135, minKm: 3, maxKm: 28, stops: 1 },
  half: { label: 'Half a day', detail: 'About 3 to 5 hours, there and back', maxMin: 300, minKm: 10, maxKm: 70, stops: 2 },
  day: { label: 'A whole day', detail: 'About 5 to 9 hours, there and back', maxMin: 540, minKm: 30, maxKm: 150, stops: 3 },
};

/**
 * Hilly country, from evidence the map holds: a mapped elevation, a hills scenic drive, or a name
 * that says hill, mount, range or gorge (waterfalls are in hilly country by nature).
 */
export function hilly(c: Place): boolean {
  if (c.route) return c.route.terrain === 'hills';
  if (c.kind === 'waterfall') return true;
  if ((c.info.ele ?? 0) >= 250) return true;
  return /\b(mount|mt|hills?|ranges?|gorge|summit|peak|gully|valley)\b/i.test(`${c.name ?? ''} ${c.context ?? ''}`);
}

/** Themed days (businesses): op shops, cafés, markets and farm gates. */
export const THEMED_INTERESTS: Interest[] = ['thrift', 'cafes', 'markets', 'food'];
export const isThemedDay = (p: { interests: Interest[] }) => p.interests.some((i) => THEMED_INTERESTS.includes(i));
/** The choices offered on screen, in order. */
export const VISIBLE_INTERESTS: Interest[] = ['hills', 'scenic', 'coast', 'views', 'water', 'bush', 'picnic', 'history', 'gardens', 'thrift', 'cafes', 'markets'];
export const INTERESTS: Record<Interest, { label: string; icon: string; kinds: PlaceKind[]; match?: (c: Place) => boolean }> = {
  hills: { label: 'Hills & mountains', icon: 'triangle', kinds: ['lookout', 'waterfall', 'reserve', 'picnic', 'scenic', 'garden'], match: hilly },
  scenic: { label: 'Scenic drives', icon: 'car-sport', kinds: ['scenic'] },
  coast: { label: 'Coast', icon: 'umbrella', kinds: ['beach'] },
  views: { label: 'Lookouts', icon: 'eye', kinds: ['lookout'] },
  water: { label: 'Waterfalls', icon: 'water', kinds: ['waterfall'] },
  bush: { label: 'Bush walks', icon: 'leaf', kinds: ['reserve'] },
  picnic: { label: 'Picnics', icon: 'restaurant', kinds: ['picnic'] },
  history: { label: 'History', icon: 'library', kinds: ['heritage'] },
  gardens: { label: 'Gardens', icon: 'flower', kinds: ['garden'] },
  thrift: { label: 'Op shops & vintage', icon: 'shirt', kinds: ['thrift'] },
  cafes: { label: 'Cafés & foodie', icon: 'cafe', kinds: ['cafe'] },
  markets: { label: 'Markets & farm gates', icon: 'basket', kinds: ['market', 'farm'] },
  // older saved choice (before cafés and markets were separate): still understood, not offered
  food: { label: 'Markets, farm gates & cafés', icon: 'basket', kinds: ['market', 'farm', 'cafe'] },
};

export const EFFORTS: Record<Effort, { label: string; detail: string; visit: number }> = {
  easy: { label: 'Easy', detail: 'Short strolls', visit: 0.75 },
  moderate: { label: 'Some walking', detail: 'Up to an hour on foot', visit: 1 },
  active: { label: 'Active', detail: 'Longer walks', visit: 1.4 },
};

/** Typical time spent at each kind of place (minutes), before the effort setting. */
export const VISIT_MIN: Record<PlaceKind, number> = { waterfall: 60, lookout: 20, beach: 60, heritage: 45, garden: 60, picnic: 45, reserve: 50, camp: 30, scenic: 0, thrift: 30, cafe: 40, market: 60, farm: 30 };

/** How much a kind of place is a reason to go on its own (destinations), versus a good stop on the way. */
const APPEAL: Record<PlaceKind, number> = { waterfall: 1, lookout: 0.9, beach: 0.9, heritage: 0.8, garden: 0.8, picnic: 0.35, reserve: 0.3, camp: 0.2, scenic: 0.85, thrift: 0.8, cafe: 0.4, market: 0.85, farm: 0.75 };

/** Stops that go well with a destination: something different to do on the same outing. */
const GOES_WITH: Record<PlaceKind, PlaceKind[]> = {
  beach: ['lookout', 'picnic', 'heritage', 'garden', 'scenic'],
  waterfall: ['picnic', 'lookout', 'garden', 'heritage', 'scenic'],
  lookout: ['picnic', 'waterfall', 'beach', 'heritage', 'garden', 'scenic'],
  heritage: ['picnic', 'lookout', 'beach', 'garden', 'scenic'],
  garden: ['picnic', 'lookout', 'heritage', 'waterfall', 'scenic'],
  picnic: ['lookout', 'waterfall', 'beach', 'scenic'],
  reserve: ['picnic', 'lookout', 'waterfall', 'scenic'],
  camp: ['lookout', 'waterfall'],
  scenic: ['waterfall', 'lookout', 'picnic', 'garden', 'beach'],
  // themed days: more of the same theme, a café, and something to look at
  thrift: ['thrift', 'cafe', 'market', 'lookout', 'garden'],
  cafe: ['thrift', 'market', 'farm', 'lookout', 'garden'],
  market: ['cafe', 'farm', 'thrift', 'lookout', 'picnic'],
  farm: ['farm', 'cafe', 'market', 'lookout', 'scenic', 'picnic'],
};

/** Kinds where a themed day wants several stops of the same kind (an op-shop crawl, farm gates). */
const REPEATABLE: PlaceKind[] = ['thrift', 'farm'];

/** A café that serves the chosen diet, by the map's tags ("only" = fully vegan, etc.). */
export function servesDiet(c: Place, d: Diet | undefined): boolean {
  if (!d || c.kind !== 'cafe') return true;
  const v = c.info.diet?.[DIETS[d].tag];
  return v === 'yes' || v === 'only' || (d === 'vegetarian' && /^(yes|only)$/.test(c.info.diet?.vegan ?? ''));
}

/** Known to be closed on the outing's day (themed places only; unknown hours are kept, with a caution). */
export function closedThatDay(c: Place, day: number | undefined): boolean {
  if (day == null || !THEMED_KINDS.includes(c.kind)) return false;
  return dayState(c.info.hours, new Date(day)).state === 'closed';
}

export interface OutingCandidate extends Place {
  exploredKmNear: number;
  /** has a reviewed real photo: preferred as a destination */
  photo?: boolean;
}

export interface OutingStop {
  place: OutingCandidate;
  visitMin: number;
  legKm: number; // estimated road distance from the previous point
  legMin: number;
  why: string[];
  cautions: string[];
  main: boolean;
  /** scenic drives: driven from its `to` end back to the start */
  reversed?: boolean;
}

export interface Outing {
  id: string;
  title: string;
  style: string;
  stops: OutingStop[]; // in driving order; the main destination is one of them
  homeKm: number;
  homeMin: number;
  totalKm: number;
  driveMin: number;
  visitMin: number;
  totalMin: number;
  newRoads: 'mostly new' | 'some new' | 'familiar';
  score: number;
}

export interface OutingResult {
  outings: Outing[];
  searched: number;
  /** when nothing good fits: honest ways to widen the search */
  widen: string[];
}

const WINDING = 1.3;
/** Estimated road distance and time for a straight-line hop: country roads are quicker per km than town streets. */
export function legEstimate(a: LonLat, b: LonLat): { km: number; min: number } {
  const km = (haversine(a, b) / 1000) * WINDING;
  const kmh = km < 8 ? 35 : km < 30 ? 55 : 75;
  return { km, min: Math.max(3, Math.round((km / kmh) * 60)) };
}

export const roundMin = (m: number) => (m < 60 ? Math.round(m / 5) * 5 : Math.round(m / 15) * 15);
export function fmtDuration(min: number): string {
  const m = roundMin(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Does this place answer one of the chosen interests (any good place when none is chosen)? */
function wanted(c: Place, p: OutingPrefs): boolean {
  if (p.sealedOnly && c.kind === 'camp') return false;
  if (!servesDiet(c, p.diet)) return false;
  // businesses are only suggested for themed days, never as "anything good"
  if (THEMED_KINDS.includes(c.kind) && (!isThemedDay(p) || isChain(c))) return false;
  if (!p.interests.length) return true;
  const kinds = [c.kind, ...(c.also ?? [])];
  return p.interests.some((i) => INTERESTS[i].kinds.some((k) => kinds.includes(k)) && (!INTERESTS[i].match || INTERESTS[i].match!(c)));
}

/** Driving a scenic road itself: its length at a relaxed pace. */
export const scenicMin = (km: number) => Math.max(5, Math.round((km / 45) * 60));

/** Evidence that a place is worth the trip: things the map or Wikimedia actually say about it. */
export function notability(c: Place): number {
  return (c.wikidata ? 0.45 : 0) + (c.wikipedia ? 0.3 : 0) + (c.info.description ? 0.25 : 0) + (c.info.website ? 0.1 : 0) + ((c.also?.length ?? 0) > 0 ? 0.15 : 0);
}

/** Honest reasons to go, from facts only. */
export function whyGo(c: OutingCandidate, prefs: OutingPrefs): string[] {
  const why: string[] = [];
  if (c.route) {
    if (c.info.description) why.push(c.info.description);
    why.push(`About ${Math.round(c.route.km)} km of road: allow ${fmtDuration(scenicMin(c.route.km))} to drive it, with time to pull over`);
    if (prefs.newRoads && c.exploredKmNear < 0.5) why.push('A road you haven’t driven before');
    return why;
  }
  if (c.info.description) why.push(c.info.description.length > 140 ? c.info.description.slice(0, 137).trimEnd() + '…' : c.info.description);
  const kinds = [c.kind, ...(c.also ?? [])].map((k) => PLACE_KINDS[k].label.toLowerCase());
  why.push(`A public ${kinds.join(' and ')} on the map${c.context ? `, ${c.context}` : ''}`);
  if ((c.info.ele ?? 0) >= 250) why.push(`About ${c.info.ele} m above sea level`);
  if (c.wikipedia) why.push('Has its own encyclopedia article');
  if (prefs.newRoads && c.exploredKmNear < 0.2) why.push('Roads around here are all new to you');
  else if (prefs.newRoads && c.exploredKmNear < 1.5) why.push('Mostly roads you haven’t driven');
  if (c.info.fee === 'no') why.push('Free entry');
  if (c.info.wheelchair === 'yes') why.push('Mapped as wheelchair accessible');
  if (THEMED_KINDS.includes(c.kind)) why.push(...themedFacts(c, prefs));
  return why;
}

/** Facts the map holds about a business: shop type, diet tags, hours on the day. */
export function themedFacts(c: Place, prefs: Pick<OutingPrefs, 'day'>): string[] {
  const out: string[] = [];
  if (c.info.shop === 'charity') out.push('A charity op shop');
  else if (c.info.shop === 'second_hand') out.push('Second-hand goods');
  else if (c.info.shop === 'antiques') out.push('Antiques and vintage');
  const d = c.info.diet ?? {};
  if (d.vegan === 'only') out.push('Mapped as fully vegan');
  else if (d.vegan === 'yes') out.push('Vegan options on the map');
  else if (d.vegetarian === 'only') out.push('Mapped as fully vegetarian');
  else if (d.vegetarian === 'yes') out.push('Vegetarian options on the map');
  if (d.gluten_free === 'only') out.push('Mapped as gluten-free only');
  else if (d.gluten_free === 'yes') out.push('Gluten-free options on the map');
  if (d.organic === 'only' || d.organic === 'yes') out.push(d.organic === 'only' ? 'Mapped as organic (certification not checked)' : 'Some organic food (certification not checked)');
  if (prefs.day != null) {
    const s = dayState(c.info.hours, new Date(prefs.day));
    if (s.state === 'open') out.push(`Open ${dayName(new Date(prefs.day))} ${s.times}, says the map`);
  }
  return out;
}

export function cautionsFor(c: Place, prefs: OutingPrefs): string[] {
  const out: string[] = [];
  if (THEMED_KINDS.includes(c.kind)) {
    const known = prefs.day != null && dayState(c.info.hours, new Date(prefs.day)).state === 'open';
    out.push(known ? 'Hours change: check before you go' : c.info.hours ? `Hours on the map: ${c.info.hours} (couldn’t confirm the day: check before you go)` : 'Opening hours aren’t on the map: check before you go');
    if (c.info.diet?.gluten_free && c.info.diet.gluten_free !== 'no') out.push('Gluten-free options don’t mean no cross-contact: ask if you have coeliac disease or an allergy');
    if (c.kind === 'farm') out.push('Farm gate: buy at the shop only, and don’t go onto the farm itself unless invited');
    if (c.kind === 'market') out.push('Markets often run on set days only');
    return out;
  }
  if (c.route) {
    if (c.route.terrain === 'hills') out.push('Winding road: take it slowly and only stop where it’s safe to pull over');
    out.push('From the app’s test list of scenic drives: check the route in Google Maps before you go');
    if (prefs.sealedOnly && !c.route.sealed) out.push('Not all sealed');
    return out;
  }
  if (c.info.fee === 'yes') out.push('Entry fee may apply');
  if (c.info.hours) out.push(`Hours on the map: ${c.info.hours} (check before you go)`);
  if (c.info.access && c.info.access !== 'yes') out.push(`Access: ${c.info.access}`);
  if (prefs.stepFree && c.info.wheelchair !== 'yes') out.push(c.info.wheelchair === 'no' ? 'Mapped as not wheelchair accessible' : 'Step-free access not confirmed');
  if (prefs.sealedOnly) out.push('Road surface not checked: confirm it’s sealed');
  return out;
}

function visitFor(k: PlaceKind, prefs: OutingPrefs, main: boolean) {
  if (k === 'scenic') return 0;
  const base = VISIT_MIN[k] * EFFORTS[prefs.effort].visit * (main ? 1 : 0.8);
  return roundMin(Math.max(15, base));
}

/** How far along the way from a to b a point is (0 at a, 1 at b), and how far it sits off that line (km). */
function along(a: LonLat, b: LonLat, p: LonLat): { t: number; offKm: number } {
  const lat0 = (a[1] * Math.PI) / 180;
  const x = (q: LonLat) => [(q[0] - a[0]) * Math.cos(lat0) * 111.32, (q[1] - a[1]) * 110.57];
  const [bx, by] = x(b), [px, py] = x(p);
  const L2 = bx * bx + by * by || 1;
  const t = (px * bx + py * by) / L2;
  const tc = Math.max(0, Math.min(1, t));
  return { t, offKm: Math.hypot(px - tc * bx, py - tc * by) };
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

function styleOf(kinds: PlaceKind[]): string {
  const has = (k: PlaceKind) => kinds.includes(k);
  if (has('scenic') && has('waterfall')) return 'Scenic drive and a waterfall';
  if (has('scenic') && has('lookout')) return 'Scenic drive and views';
  if (has('scenic') && has('beach')) return 'Coast drive and beach';
  if (has('scenic')) return kinds.length > 1 ? 'Scenic drive day out' : 'Scenic drive';
  if (has('beach') && has('lookout')) return 'Coast and lookout';
  if (has('waterfall') && has('picnic')) return 'Waterfall walk and picnic';
  if (has('waterfall') && has('lookout')) return 'Waterfall and views';
  if (has('heritage') && has('beach')) return 'History by the sea';
  if (has('heritage')) return kinds.length > 1 ? 'History day out' : 'A slice of history';
  if (has('thrift') && has('cafe')) return 'Op-shop day with a café stop';
  if (has('thrift')) return 'Op-shop day';
  if ((has('market') || has('farm')) && has('cafe')) return 'Market, farm gate and café day';
  if (has('market') || has('farm')) return 'Market and farm-gate day';
  if (has('cafe')) return 'Café day out';
  if (has('garden')) return 'Gardens and fresh air';
  if (has('beach')) return 'Beach outing';
  if (has('waterfall')) return 'Waterfall outing';
  if (has('lookout')) return 'Lookout outing';
  return 'Day out';
}

/** Total of an outing's legs and visits, given stops in order (re-used after skipping or reordering). */
export function recompute(from: LonLat, stops: OutingStop[]): Pick<Outing, 'stops' | 'homeKm' | 'homeMin' | 'totalKm' | 'driveMin' | 'visitMin' | 'totalMin'> {
  let prev = from, km = 0, drive = 0, visit = 0;
  const out = stops.map((s) => {
    // a scenic drive: get to its nearer end, then drive the road itself
    const r = s.place.route;
    const start = r && haversine(prev, r.to) < haversine(prev, s.place.lonlat) ? r.to : s.place.lonlat;
    const end = r ? (start === r.to ? s.place.lonlat : r.to) : s.place.lonlat;
    const leg = legEstimate(prev, start);
    prev = end;
    km += leg.km + (r?.km ?? 0); drive += leg.min + (r ? scenicMin(r.km) : 0); visit += s.visitMin;
    return { ...s, legKm: leg.km, legMin: leg.min, ...(r ? { reversed: start === r.to } : {}) };
  });
  const home = legEstimate(prev, from);
  km += home.km; drive += home.min;
  return { stops: out, homeKm: home.km, homeMin: home.min, totalKm: km, driveMin: drive, visitMin: visit, totalMin: drive + visit };
}

/**
 * Build up to `n` outings from places near `from`. Candidates should already be public, named
 * places from the catalogue (the caller filters private and closed ones).
 */
/**
 * Two candidates that are one destination (records the merge didn't fold, e.g. from an old saved
 * list) or a jetty and its own beach: never two stops of one outing.
 */
function sameStop(a: Place, b: Place): boolean {
  if (samePlace(a, b, haversine)) return true;
  const ba = baseName(a.name);
  return a.kind === 'beach' && b.kind === 'beach' && ba.length >= 3 && ba === baseName(b.name) && haversine(a.lonlat, b.lonlat) < 1500;
}

export function buildOutings(from: LonLat, cands: OutingCandidate[], prefs: OutingPrefs, n = 3, seed = 1): OutingResult {
  const rand = rng(seed);
  const T = OUTING_TIMES[prefs.time];
  const named = cands.filter((c) => c.name && !(prefs.sealedOnly && c.kind === 'camp') && !closedThatDay(c, prefs.day) && servesDiet(c, prefs.diet)
    // businesses only on themed days
    && (!THEMED_KINDS.includes(c.kind) || (isThemedDay(prefs) && !isChain(c))));
  const dist = (c: Place) => Math.min(haversine(from, c.lonlat), c.route ? haversine(from, c.route.to) : Infinity) / 1000;

  // 1. destinations: worth the trip on their own, at a distance that fits the time
  const anchors = named
    .filter((c) => wanted(c, prefs))
    // a scenic road is the way there, not the place you're going (unless it's all you asked for)
    .filter((c) => c.kind !== 'scenic' || prefs.interests.every((i) => i === 'scenic'))
    .filter((c) => dist(c) >= T.minKm * 0.6 && dist(c) <= T.maxKm)
    .map((c) => {
      const d = dist(c);
      const fit = d < T.minKm ? d / T.minKm : 1 - 0.35 * Math.abs(d - (T.minKm + T.maxKm) / 2) / T.maxKm;
      const fresh = prefs.newRoads ? 1 / (1 + c.exploredKmNear / 1.5) : 0.5;
      const access = prefs.stepFree ? (c.info.wheelchair === 'yes' ? 0.3 : c.info.wheelchair === 'no' ? -1 : 0) : 0;
      // a café is a reason to go out when a café day is what you asked for
      const chosen = THEMED_KINDS.includes(c.kind) && prefs.interests.some((i) => THEMED_INTERESTS.includes(i) && INTERESTS[i].kinds.includes(c.kind)) ? Math.max(0, 0.8 - APPEAL[c.kind]) : 0;
      const quality = APPEAL[c.kind] + chosen + notability(c) + (c.photo ? 0.3 : 0) + (prefs.diet && c.kind === 'cafe' && c.info.diet?.[DIETS[prefs.diet].tag] === 'only' ? 0.45 : 0);
      return { c, quality, score: quality * 1.4 + fit * 0.8 + fresh * 0.6 + access + rand() * (prefs.surprise ? 0.9 : 0.35) };
    })
    // an ordinary reserve or picnic ground with nothing known about it isn't a reason for an outing
    .filter((a) => a.quality >= 0.75)
    .sort((x, y) => y.score - x.score);

  const outings: Outing[] = [];
  for (const a of anchors) {
    if (outings.length >= n) break;
    if (outings.some((o) => o.stops.some((s) => haversine(s.place.lonlat, a.c.lonlat) < 5000))) continue; // spread the ideas out
    const D = dist(a.c);

    // 2. stops on the way (or near the destination), of a different kind, worth a pause
    const goes = GOES_WITH[a.c.kind];
    const extras = named
      .filter((c) => !sameStop(c, a.c) && goes.includes(c.kind) && !(prefs.stepFree && c.info.wheelchair === 'no'))
      // with Hills chosen, stops on the way are in the hills too
      .filter((c) => !prefs.interests.includes('hills') || prefs.interests.length > 1 || hilly(c))
      .map((c) => ({ c, ...along(from, a.c.lonlat, c.lonlat) }))
      .filter((x) => haversine(x.c.lonlat, a.c.lonlat) > 700 && (
        (x.t > 0.15 && x.t < 1.15 && x.offKm < Math.max(3, D * 0.12))
        // or just past the destination: a short loop on from it
        || (x.t >= 1 && haversine(x.c.lonlat, a.c.lonlat) < Math.max(4000, D * 350))))
      .map((x) => ({ ...x, s: APPEAL[x.c.kind] * 0.6 + notability(x.c) + (prefs.newRoads ? 0.3 / (1 + x.c.exploredKmNear) : 0) - x.offKm * 0.05 + rand() * 0.25
        + (x.c.kind === 'scenic' && (prefs.interests.includes('scenic') || prefs.interests.includes('hills')) ? 0.6 : 0) + (x.c.photo ? 0.3 : 0)
        // a themed day: stops that fit the theme come first (a café is welcome on any of them)
        + (THEMED_KINDS.includes(x.c.kind) && wanted(x.c, prefs) ? 0.8 : 0) }))
      .sort((p, q) => q.s - p.s);

    const chosen: typeof extras = [];
    for (const e of extras) {
      if (chosen.length >= T.stops) break;
      const same = chosen.filter((k) => k.c.kind === e.c.kind).length + (e.c.kind === a.c.kind ? 1 : 0);
      if ((REPEATABLE.includes(e.c.kind) ? same >= 2 : chosen.some((k) => k.c.kind === e.c.kind)) || chosen.some((k) => haversine(k.c.lonlat, e.c.lonlat) < (THEMED_KINDS.includes(e.c.kind) ? 300 : 1500) || sameStop(k.c, e.c))) continue;
      chosen.push(e);
    }

    // 3. driving order: stops by how far along the way they are; the destination at its place
    const mk = (c: OutingCandidate, main: boolean): OutingStop => ({ place: c, visitMin: visitFor(c.kind, prefs, main), legKm: 0, legMin: 0, why: whyGo(c, prefs), cautions: cautionsFor(c, prefs), main });
    let order = [...chosen.map((e) => ({ t: e.t, stop: mk(e.c, false) })), { t: 1, stop: mk(a.c, true) }].sort((x, y) => x.t - y.t).map((x) => x.stop);
    let r = recompute(from, order);
    // 4. fit the time: drop the weakest extra stops until it fits; skip the destination if it never does
    while (r.totalMin > T.maxMin && order.length > 1) {
      const weakest = [...order].filter((s) => !s.main).sort((x, y) => notability(x.place) - notability(y.place))[0];
      order = order.filter((s) => s !== weakest);
      r = recompute(from, order);
    }
    if (r.totalMin > T.maxMin * 1.1) continue;
    if (prefs.time !== 'short' && r.totalMin < T.maxMin * 0.3 && order.length === 1 && chosen.length === 0) {
      // a long-time request answered with a quick trip: only if it's a really strong destination
      if (a.quality < 1.3) continue;
    }

    const kinds = order.map((s) => s.place.kind);
    const freshKm = order.reduce((m, s) => m + s.place.exploredKmNear, 0) / order.length;
    outings.push({
      id: `outing:${order.map((s) => s.place.id).join('+')}`,
      title: a.c.context && a.c.name ? `${a.c.name}, ${a.c.context.replace(/^near /, '')}` : placeLabel(a.c),
      style: styleOf(kinds),
      ...r,
      newRoads: freshKm < 0.3 ? 'mostly new' : freshKm < 2 ? 'some new' : 'familiar',
      score: a.score,
    });
  }

  const widen: string[] = [];
  if (!outings.length) {
    if (prefs.time !== 'day') widen.push('Allow more time: there may be something special a little further away.');
    if (prefs.interests.length) widen.push('Add another interest, or choose “Anything good”.');
    if (prefs.stepFree) widen.push('Few places here are mapped as step-free yet: try without that filter and check each place.');
    widen.push('Move the map to another area and try again.');
  }
  return { outings, searched: named.length, widen };
}

/** Google Maps directions for the whole outing (stops as waypoints, ending back home). */
export function outingWaypoints(o: Pick<Outing, 'stops'>): LonLat[] {
  return o.stops.flatMap((s) => {
    const r = s.place.route;
    if (!r) return [s.place.lonlat];
    const pts = [s.place.lonlat, ...r.via, r.to];
    return s.reversed ? pts.reverse() : pts;
  });
}
