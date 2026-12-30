import { LonLat, haversine } from './geo';
import { PLACE_KINDS, Place, PlaceKind, THEMED_KINDS, isChain, placeLabel } from './places';
import { baseName, samePlace } from './canonical';
import { dayName, dayState } from './hours';
import { fmtKm } from './units';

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
  /** how much time you have for the whole outing, there and back (minutes, 15 min to 12 h) */
  minutes?: number;
  /** older saved choice (before the time scale): still read, and kept in step for older builds */
  time?: OutingTime;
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

/** Half a day: the default time budget (minutes). */
export const DEFAULT_BUDGET = 240;
// no `minutes` here, so `{ ...DEFAULT_PREFS, time: 'short' }` (older code and saved choices) still means 2 h
export const DEFAULT_PREFS: OutingPrefs = { time: 'half', interests: [], effort: 'moderate', stepFree: false, sealedOnly: false, newRoads: true };

/** The old fixed choices, as a time budget (saved preferences and plans from before the time scale). */
export const LEGACY_MINUTES: Record<OutingTime, number> = { short: 120, half: 240, day: 480 };

/**
 * The time scale: 5-minute steps from 15 min to an hour, quarter hours to 4 h, half hours to 8 h, then hourly to 12 h.
 * The scale moves by these steps; any whole number of minutes in range is still understood.
 */
export const MIN_BUDGET = 15;
export const MAX_BUDGET = 720;
export const BUDGET_STEPS: number[] = [
  ...Array.from({ length: 10 }, (_, i) => 15 + 5 * i), // 15 min … 1 h
  ...Array.from({ length: 12 }, (_, i) => 75 + 15 * i), // 1 h 15 … 4 h
  ...Array.from({ length: 8 }, (_, i) => 270 + 30 * i), // 4 h 30 … 8 h
  ...Array.from({ length: 4 }, (_, i) => 540 + 60 * i), // 9 h … 12 h
];

/** The nearest step on the scale. */
export function snapBudget(min: number): number {
  if (!Number.isFinite(min)) return DEFAULT_BUDGET;
  return BUDGET_STEPS.reduce((best, s) => (Math.abs(s - min) < Math.abs(best - min) ? s : best), BUDGET_STEPS[0]);
}
/** One step up or down the scale. */
export function stepBudget(min: number, dir: 1 | -1): number {
  const i = BUDGET_STEPS.indexOf(snapBudget(min));
  return BUDGET_STEPS[Math.max(0, Math.min(BUDGET_STEPS.length - 1, i + dir))];
}

/** The time budget in minutes, from the new field, or the old short/half/day choice. */
export function budgetMinutes(p: Pick<OutingPrefs, 'minutes' | 'time'>): number {
  if (typeof p.minutes === 'number' && Number.isFinite(p.minutes)) return Math.max(MIN_BUDGET, Math.min(MAX_BUDGET, Math.round(p.minutes)));
  return LEGACY_MINUTES[p.time as OutingTime] ?? DEFAULT_BUDGET;
}
/** The nearest old category, kept beside the minutes so the saved choice stays readable by older builds. */
export const legacyTime = (min: number): OutingTime => (min <= 180 ? 'short' : min <= 360 ? 'half' : 'day');

/**
 * Saved preferences (any version) made current: an old short/half/day choice becomes minutes,
 * nothing else is changed or dropped.
 */
export function normalizePrefs(saved: Partial<OutingPrefs> | null | undefined): OutingPrefs {
  const p = { ...DEFAULT_PREFS, ...(saved ?? {}) } as OutingPrefs;
  const minutes = saved && (typeof saved.minutes === 'number' || saved.time) ? budgetMinutes(saved) : DEFAULT_BUDGET;
  return { ...p, interests: Array.isArray(p.interests) ? p.interests : [], minutes, time: legacyTime(minutes) };
}
/** A new time budget, keeping the old field in step. */
export const withBudget = (p: OutingPrefs, minutes: number): OutingPrefs => ({ ...p, minutes, time: legacyTime(minutes) });

/** "45 min", "3 h", "4 h 30 min": exact, for the chosen budget. */
export function fmtBudget(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Parking, getting out and stretching your legs: a few minutes for each stop. */
export const ALLOWANCE_PER_STOP = 5;
/** The shortest useful time at a place (see visitFor). */
const MIN_VISIT = 15;

/** The longest straight-line distance (km) that an estimated drive of `min` minutes covers (inverse of legEstimate). */
export function reachKm(min: number, at?: LonLat): number {
  if (min <= 0) return 0;
  const { winding, speed } = roadPace(at);
  const r75 = (min * 75 * speed) / 60, r55 = (min * 55 * speed) / 60, r35 = (min * 35 * speed) / 60;
  const road = r75 >= 30 ? r75 : r55 >= 8 ? Math.min(r55, 30) : Math.min(r35, 8);
  return road / winding;
}

/**
 * What a time budget allows: how far to search, the distance a destination ideally sits at, the
 * least distance worth the drive, and how many extra stops there is room for.
 */
/** A destination whose reviewed walk, or the time it needs (a big museum), takes at least a third of the time (and 40 min): close by is fine then. */
export const walkFills = (c: { curated?: { walkMin?: number; stayMin?: number } }, budget: number) => Math.max(c.curated?.walkMin ?? 0, c.curated?.stayMin ?? 0) >= Math.max(40, budget / 3);

export function budgetShape(minutes: number): { minutes: number; maxKm: number; idealKm: number; minKm: number; stops: number } {
  return budgetShapeAt(minutes);
}
/** budgetShape for a start somewhere in particular: slower roads (Bali, Norway's fjords) reach less far. */
export function budgetShapeAt(minutes: number, at?: LonLat): { minutes: number; maxKm: number; idealKm: number; minKm: number; stops: number } {
  // there and back with the shortest useful visit and its allowance: the furthest a destination can be
  const oneWay = (minutes - MIN_VISIT - ALLOWANCE_PER_STOP) / 2;
  const maxKm = Math.min(150, reachKm(oneWay, at));
  // ideally about a fifth of the time each way, leaving room for the stops; past five hours, more time
  // means more stops rather than a destination ever further away (a full day isn't five hours in the car)
  const idealKm = Math.min(maxKm, reachKm(Math.min(minutes, 300) * 0.22, at));
  const minKm = idealKm * 0.3;
  const stops = minutes < 75 ? 0 : minutes < 150 ? 1 : minutes < 300 ? 2 : minutes < 540 ? 3 : 4;
  return { minutes, maxKm, idealKm, minKm, stops };
}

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

/** Known to be closed on the outing's day: a museum that opens on Sundays isn't offered for a Tuesday. Unknown hours are kept. */
export function closedThatDay(c: Place, day: number | undefined): boolean {
  if (day == null) return false;
  return dayState(c.info.hours, new Date(day)).state === 'closed';
}

export interface OutingCandidate extends Place {
  exploredKmNear: number;
  /** has a reviewed real photo: preferred as a destination */
  photo?: boolean;
  /** has a photo that would make somebody want to go: these stops come first, so a day is pictures and not drawings */
  pictured?: boolean;
  /**
   * a curated destination (src/data/curatedPlaces.json): checked by a reviewer, preferred over map-only
   * places. `walkMin`: the reviewed walk from the car park (return), counted in the time there;
   * `arrival`: a checked car park or entrance, where the drive goes instead of the place itself.
   */
  curated?: { access: string; walk?: string; walkMin?: number; /** minutes to allow there, when the usual time for its kind is wrong (a big museum, a pocket park) */ stayMin?: number; arrival?: LonLat };
}

/** How much more a curated, reviewed destination is worth than an equal map-only place. */
export const CURATED_BONUS = 0.5;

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
  /** planned from a pin board: a worthwhile place nearby that is NOT on the board (shown as an optional extra) */
  extra?: boolean;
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
  /** parking and getting out at each stop (older saved plans don't have it) */
  allowanceMin?: number;
  /** everything, there and back: driving + time at the stops (walking included) + allowance. An estimate. */
  totalMin: number;
  /** the time budget it was planned for (older saved plans don't have it) */
  budgetMin?: number;
  newRoads: 'mostly new' | 'some new' | 'familiar';
  score: number;
  /** where it starts and ends when that isn't simply "here" (a pin on a trip board, e.g. a place in Ubud) */
  startName?: string;
  /** planned from a pin board (its id) */
  boardId?: string;
  /**
   * a one-way plan: where it ends (somewhere other than the start). homeKm / homeMin are then the
   * last leg to here, and the totals are start → stops → finish. Older plans have none: round trips.
   */
  finish?: { lonlat: LonLat; name: string };
  /** one-way plans: the direct drive start → finish, for comparison (an estimate) */
  directMin?: number;
}

/** Is a plan (perhaps changed since) longer than the time budget it was made for? */
export const overBudget = (o: Pick<Outing, 'totalMin' | 'budgetMin'>) => o.budgetMin != null && o.totalMin > o.budgetMin;

export interface OutingResult {
  outings: Outing[];
  searched: number;
  /** when nothing good fits: honest ways to widen the search */
  widen: string[];
  /** the time budget used (minutes) */
  budgetMin?: number;
  /**
   * when nothing fits the budget: the quickest good outing found anyway, and the step on the
   * time scale that would allow it (longer, or shorter when everything good is close by)
   */
  alternative?: { title: string; totalMin: number; minutes: number; longer: boolean };
  /** one-way plans: the direct drive, and whether it alone is longer than the time you have */
  direct?: { km: number; min: number; tooLong: boolean };
}

const WINDING = 1.3;

/**
 * How roads go in a region, for straight-line estimates: how much longer the road is than the straight
 * line, and how fast it is compared with Australian country roads. Bali's roads wind over volcanoes
 * through villages (Ubud to Munduk, about 33 km apart, is well over an hour); Norway's follow fjords.
 * Rough, deliberately cautious factors, not routing: every time on screen still says it's an estimate.
 */
const PACES: { box: [number, number, number, number]; winding: number; speed: number }[] = [
  { box: [94, -11.5, 141.5, 6.5], winding: 1.5, speed: 0.45 }, // Indonesia (Bali, Lombok, Java…)
  { box: [4, 57.8, 31.5, 71.5], winding: 1.45, speed: 0.8 }, // Norway
  { box: [166, -47.6, 179, -34], winding: 1.4, speed: 0.9 }, // New Zealand
  { box: [13.3, 42.3, 19.5, 46.6], winding: 1.35, speed: 0.85 }, // Croatia
];
export function roadPace(at?: LonLat): { winding: number; speed: number } {
  if (at) for (const p of PACES) if (at[0] >= p.box[0] && at[0] <= p.box[2] && at[1] >= p.box[1] && at[1] <= p.box[3]) return p;
  return { winding: WINDING, speed: 1 };
}

/** Estimated road distance and time for a straight-line hop: country roads are quicker per km than town streets. */
export function legEstimate(a: LonLat, b: LonLat): { km: number; min: number } {
  const pace = roadPace([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  const km = (haversine(a, b) / 1000) * pace.winding;
  const kmh = (km < 8 ? 35 : km < 30 ? 55 : 75) * pace.speed;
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
  if (p.sealedOnly && (c.kind === 'camp' || c.route?.sealed === false)) return false;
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
    why.push(`About ${fmtKm(c.route.km * 1000, 0)} of road: allow ${fmtDuration(scenicMin(c.route.km))} to drive it, with time to pull over`);
    if (prefs.newRoads && c.exploredKmNear < 0.5) why.push('A road you haven’t driven before');
    return why;
  }
  const desc = aboutThePlace(c);
  if (desc) why.push(desc.length > 140 ? desc.slice(0, 137).trimEnd() + '…' : desc);
  if (c.curated) why.push(`A reviewed pick${c.curated.walk ? `: ${c.curated.walk}` : ''}`);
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

/**
 * The place's description, unless it describes something else: a Wikidata line such as "village in
 * Bali in Indonesia" on a beach is about the settlement, not a reason to go to the beach.
 */
export function aboutThePlace(c: Pick<Place, 'kind' | 'info'>): string | null {
  const d = c.info.description?.trim();
  if (!d) return null;
  if (/^(a |an )?(village|town|city|suburb|locality|hamlet|human settlement|regency|district|administrative)\b/i.test(d)) return null;
  return d;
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

export function cautionsFor(c: Place & { curated?: OutingCandidate['curated'] }, prefs: OutingPrefs): string[] {
  const out: string[] = c.curated?.access ? [c.curated.access] : [];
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
    out.push('From our own list of scenic drives: check the route on the map before you go');
    if (!c.route.sealed) out.unshift('Unsealed road: go in dry weather, and check its conditions first');
    return out;
  }
  // a big park mapped as an area: its pin is the middle, not a car park or an entrance
  if (c.kind === 'reserve' && !c.curated && /^osm:[rw]/.test(c.id)) out.push('A large park: the pin is its middle, not an entrance. Choose a walk and check where to park before you go');
  if (c.info.fee === 'yes') out.push('Entry fee may apply');
  if (c.info.hours) out.push(`Hours on the map: ${c.info.hours} (check before you go)`);
  if (c.info.access && c.info.access !== 'yes') out.push(`Access: ${c.info.access}`);
  if (prefs.stepFree && c.info.wheelchair !== 'yes') out.push(c.info.wheelchair === 'no' ? 'Mapped as not wheelchair accessible' : 'Step-free access not confirmed');
  if (prefs.sealedOnly) out.push('Road surface not checked: confirm it’s sealed');
  return out;
}

/** Time to plan at a place of this kind (minutes), for the chosen effort; a little less when it's a stop on the way. */
export function visitFor(k: PlaceKind, prefs: Pick<OutingPrefs, 'effort'>, main: boolean) {
  if (k === 'scenic') return 0;
  const base = VISIT_MIN[k] * EFFORTS[prefs.effort].visit * (main ? 1 : 0.8);
  return roundMin(Math.max(15, base));
}

/**
 * With less than an hour and a half, nobody spends an hour on the sand: about half the time is for being there (never under
 * 15 minutes), so half an hour is enough for a beach round the corner. Longer outings keep the usual times.
 */
const quickLook = (budget: number) => (budget >= 90 ? Infinity : Math.max(MIN_VISIT, Math.floor(budget / 10) * 5));

/**
 * Time to plan at a place: the time given for this place, or the usual time for its kind (visitFor), but never less than the reviewed
 * walk from the car park and back plus a little time at the place itself.
 */
export function stayFor(c: Pick<OutingCandidate, 'kind' | 'curated'>, prefs: Pick<OutingPrefs, 'effort'>, main: boolean, budget = MAX_BUDGET): number {
  const base = c.curated?.stayMin ?? Math.min(visitFor(c.kind, prefs, main), quickLook(budget));
  const walk = c.curated?.walkMin;
  return walk && c.kind !== 'scenic' ? Math.max(base, roundMin(walk + 15)) : base;
}

/** Where the drive to a stop ends: a checked car park or entrance when there is one, else the place. */
export const arrivalOf = (p: Pick<OutingCandidate, 'lonlat'> & { curated?: OutingCandidate['curated'] }): LonLat => p.curated?.arrival ?? p.lonlat;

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
export function recompute(from: LonLat, stops: OutingStop[], to: LonLat = from): Pick<Outing, 'stops' | 'homeKm' | 'homeMin' | 'totalKm' | 'driveMin' | 'visitMin' | 'allowanceMin' | 'totalMin'> {
  let prev = from, km = 0, drive = 0, visit = 0;
  const out = stops.map((s) => {
    // a scenic drive: get to its nearer end, then drive the road itself
    const r = s.place.route;
    const at = arrivalOf(s.place);
    const start = r && haversine(prev, r.to) < haversine(prev, s.place.lonlat) ? r.to : at;
    const end = r ? (start === r.to ? s.place.lonlat : r.to) : at;
    const leg = legEstimate(prev, start);
    prev = end;
    km += leg.km + (r?.km ?? 0); drive += leg.min + (r ? scenicMin(r.km) : 0); visit += s.visitMin;
    return { ...s, legKm: leg.km, legMin: leg.min, ...(r ? { reversed: start === r.to } : {}) };
  });
  // finishing at the last stop itself (a road trip's overnight stop): no drive left to do
  const home = haversine(prev, to) < 50 ? { km: 0, min: 0 } : legEstimate(prev, to);
  km += home.km; drive += home.min;
  const allowance = out.length * ALLOWANCE_PER_STOP;
  return { stops: out, homeKm: home.km, homeMin: home.min, totalKm: km, driveMin: drive, visitMin: visit, allowanceMin: allowance, totalMin: drive + visit + allowance };
}

/**
 * The driving order with the least total time (then the least distance), trying every order of up to
 * seven stops, so an outing never zig-zags: no driving the length of a scenic road only to come back
 * for a stop on it. Each stop keeps its role (destination, extra). Larger lists are returned as given.
 */
export function bestOrder(from: LonLat, stops: OutingStop[], to: LonLat = from): OutingStop[] {
  if (stops.length < 2 || stops.length > 7) return stops;
  const cost = (o: OutingStop[]) => { const r = recompute(from, o, to); return r.totalMin * 1000 + r.totalKm; };
  let best = stops, bestCost = cost(stops);
  const permute = (rest: OutingStop[], acc: OutingStop[]) => {
    if (!rest.length) { const c = cost(acc); if (c < bestCost - 1e-6) { best = acc; bestCost = c; } return; }
    for (let i = 0; i < rest.length; i++) permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, rest[i]]);
  };
  permute(stops, []);
  return best;
}

/** The same outing twice (the same stops, perhaps another one the "destination"): shown once. */
const stopsKey = (stops: OutingStop[]) => stops.map((s) => s.place.id).sort().join('+');

/**
 * Build up to `n` outings from places near `from` that fit the time budget, there and back.
 * Candidates should already be public, named places from the catalogue (the caller filters
 * private and closed ones). An outing never runs over the budget: when nothing good fits, the
 * result is empty, says why, and offers the nearest step on the time scale that would work.
 */
/**
 * Two candidates that are one destination (records the merge didn't fold, e.g. from an old saved
 * list) or a jetty and its own beach: never two stops of one outing.
 */
export function sameStop(a: Place, b: Place): boolean {
  if (samePlace(a, b, haversine)) return true;
  const ba = baseName(a.name);
  return a.kind === 'beach' && b.kind === 'beach' && ba.length >= 3 && ba === baseName(b.name) && haversine(a.lonlat, b.lonlat) < 1500;
}

export function buildOutings(from: LonLat, cands: OutingCandidate[], prefs: OutingPrefs, n = 3, seed = 1, finish?: LonLat): OutingResult {
  const budget = budgetMinutes(prefs);
  const named = cands.filter((c) => c.name && !(prefs.sealedOnly && (c.kind === 'camp' || c.route?.sealed === false)) && !closedThatDay(c, prefs.day) && servesDiet(c, prefs.diet)
    // businesses only on themed days
    && (!THEMED_KINDS.includes(c.kind) || (isThemedDay(prefs) && !isChain(c))));
  // a different finish: plan stops along the way there, never a loop back to the start
  if (finish && haversine(from, finish) > 1500) return buildOneWay(from, finish, named, prefs, budget, n, seed);
  const outings = planFor(from, named, prefs, budget, n, seed);

  const widen: string[] = [];
  let alternative: OutingResult['alternative'];
  if (!outings.length) {
    // is there a good outing at another step of the time scale? (closest to what you chose first)
    const others = BUDGET_STEPS.filter((m) => m !== budget).sort((x, y) => Math.abs(x - budget) - Math.abs(y - budget) || x - y);
    if (named.length) for (const m of others) {
      const o = planFor(from, named, prefs, m, 1, seed)[0];
      if (o) { alternative = { title: o.title, totalMin: o.totalMin, minutes: m, longer: m > budget }; break; }
    }
    if (alternative?.longer) widen.push(`Nothing worthwhile fits in ${fmtBudget(budget)}. The nearest good outing, ${alternative.title}, needs about ${fmtBudget(alternative.minutes)} there and back (an estimate).`);
    else if (alternative) widen.push(`The good places here are too close to fill ${fmtBudget(budget)}. ${alternative.title} fits in about ${fmtBudget(alternative.minutes)} there and back (an estimate).`);
    else if (!named.some((c) => haversine(from, c.lonlat) <= 150_000 || (c.route && haversine(from, c.route.to) <= 150_000)))
      widen.push(`No checked places worth the trip are known within about ${fmtKm(150_000, 0)} of here yet. Rather than pad the day with ordinary spots, the planner leaves it empty: search the map for this area, or start somewhere else.`);
    else if (budget < MAX_BUDGET) widen.push('Allow more time: there may be something special a little further away.');
    if (prefs.interests.length) widen.push('Add another interest, or choose “Anything good”.');
    if (prefs.stepFree) widen.push('Few places here are mapped as step-free yet: try without that filter and check each place.');
    widen.push('Move the map to another area and try again.');
  }
  return { outings, searched: named.length, widen, budgetMin: budget, ...(alternative ? { alternative } : {}) };
}

/** Which stop to leave out first when a day is too long. */
const worthKeeping = (c: OutingCandidate) => notability(c) + (c.pictured ? 0.6 : 0);

/** The smallest step on the time scale that is at least `min`. */
const stepAtLeast = (min: number) => BUDGET_STEPS.find((m) => m >= min) ?? MAX_BUDGET;

/**
 * One-way: start → worthwhile stops along the way → finish, all inside the time budget (the whole
 * trip: driving, time at the stops and a few minutes at each). Stops come from a corridor around the
 * direct line, in the order you reach them, so there is no backtracking. If the direct drive alone
 * is longer than the budget, nothing is invented: the result says so and suggests a realistic budget.
 */
function buildOneWay(from: LonLat, finish: LonLat, named: OutingCandidate[], prefs: OutingPrefs, budget: number, n: number, seed: number): OutingResult {
  const d = legEstimate(from, finish);
  if (d.min > budget) {
    const need = stepAtLeast(d.min + 15);
    return {
      outings: [], searched: named.length, budgetMin: budget, direct: { km: d.km, min: d.min, tooLong: true },
      alternative: { title: 'The direct drive', totalMin: d.min, minutes: need, longer: true },
      widen: [`The drive alone is about ${fmtDuration(d.min)} (${fmtKm(d.km * 1000, 0)}, an estimate), longer than the ${fmtBudget(budget)} you have. Allow about ${fmtBudget(need)}, or choose a nearer finish.`],
    };
  }
  const outings = oneWayWithin(from, finish, named, prefs, budget, n, seed);
  const widen: string[] = [];
  let alternative: OutingResult['alternative'];
  if (!outings.length) {
    const spare = budget - d.min;
    widen.push(`The drive alone is about ${fmtDuration(d.min)}, leaving about ${fmtDuration(spare)} for stops: nothing worthwhile fits along the way in that time.`);
    for (const m of BUDGET_STEPS.filter((x) => x > budget)) {
      const o = oneWayWithin(from, finish, named, prefs, m, 1, seed)[0];
      if (o) { alternative = { title: o.title, totalMin: o.totalMin, minutes: m, longer: true }; break; }
    }
    if (prefs.interests.length) widen.push('Add another interest, or choose “Anything good”.');
  }
  return { outings, searched: named.length, widen, budgetMin: budget, direct: { km: d.km, min: d.min, tooLong: false }, ...(alternative ? { alternative } : {}) };
}

function oneWayWithin(from: LonLat, finish: LonLat, named: OutingCandidate[], prefs: OutingPrefs, budget: number, n: number, seed: number): Outing[] {
  const rand = rng(seed);
  const direct = legEstimate(from, finish);
  const spare = budget - direct.min;
  if (spare < 20) return [];
  const T = budgetShape(spare);
  const cands = named
    .filter((c) => wanted(c, prefs) && !(prefs.stepFree && c.info.wheelchair === 'no'))
    .filter((c) => c.kind !== 'scenic' || prefs.interests.includes('scenic') || prefs.interests.includes('hills') || !prefs.interests.length)
    .map((c) => {
      const a = along(from, finish, c.lonlat);
      // roughly what the stop costs: the detour off the direct line and back, plus time there
      const detourMin = Math.round(legEstimate([0, 0], [(a.offKm / 111.32) * 2, 0]).min * (a.offKm < 0.5 ? 0.3 : 1));
      const chosen = THEMED_KINDS.includes(c.kind) && prefs.interests.some((i) => THEMED_INTERESTS.includes(i) && INTERESTS[i].kinds.includes(c.kind)) ? Math.max(0, 0.8 - APPEAL[c.kind]) : 0;
      const quality = APPEAL[c.kind] + chosen + notability(c) + (c.photo ? 0.3 : 0) + (c.curated ? CURATED_BONUS : 0);
      const fresh = prefs.newRoads ? 1 / (1 + c.exploredKmNear / 1.5) : 0.5;
      const cost = detourMin + stayFor(c, prefs, false, budget) + ALLOWANCE_PER_STOP;
      return { c, t: a.t, offKm: a.offKm, cost, quality, score: quality * 1.4 + fresh * 0.5 + (c.pictured ? 0.5 : 0) - (cost / Math.max(30, spare)) * 0.8 + rand() * (prefs.surprise ? 0.9 : 0.3) };
    })
    // on the way: between the ends (a little either side), and a detour the spare time allows
    .filter((x) => x.t > -0.05 && x.t < 1.05 && x.cost <= spare && x.quality >= 0.75)
    .sort((x, y) => y.score - x.score);

  const outings: Outing[] = [];
  const mk = (c: OutingCandidate, main: boolean): OutingStop => ({ place: c, visitMin: stayFor(c, prefs, main, budget), legKm: 0, legMin: 0, why: whyGo(c, prefs), cautions: cautionsFor(c, prefs), main });
  for (const a of cands) {
    if (outings.length >= n) break;
    // different ideas, not the same stops with another one called the destination
    if (outings.some((o) => o.stops.some((s) => haversine(s.place.lonlat, a.c.lonlat) < 5000))) continue;
    const picked: typeof cands = [a];
    const otherMains = outings.flatMap((o) => o.stops.filter((s) => s.main).map((s) => s.place.lonlat));
    for (const e of cands) {
      if (picked.length >= T.stops + 1) break;
      if (otherMains.some((m) => haversine(m, e.c.lonlat) < 5000)) continue; // another outing's destination
      if (picked.includes(e) || picked.some((k) => sameStop(k.c, e.c) || haversine(k.c.lonlat, e.c.lonlat) < 1500 || (!REPEATABLE.includes(e.c.kind) && k.c.kind === e.c.kind))) continue;
      picked.push(e);
    }
    let order = bestOrder(from, picked.sort((x, y) => x.t - y.t).map((x) => mk(x.c, x === a)), finish);
    let r = recompute(from, order, finish);
    while (r.totalMin > budget && order.length > 1) {
      const weakest = [...order].filter((s) => !s.main).sort((x, y) => worthKeeping(x.place) - worthKeeping(y.place))[0];
      order = bestOrder(from, order.filter((s) => s !== weakest), finish);
      r = recompute(from, order, finish);
    }
    if (r.totalMin > budget) continue; // never over the time you have
    if (outings.some((o) => stopsKey(o.stops) === stopsKey(r.stops))) continue;
    const freshKm = order.reduce((m, s) => m + s.place.exploredKmNear, 0) / order.length;
    outings.push({
      id: `oneway:${order.map((s) => s.place.id).join('+')}>${finish[0].toFixed(3)},${finish[1].toFixed(3)}`,
      title: a.c.context && a.c.name ? `${a.c.name}, ${a.c.context.replace(/^near /, '')}` : placeLabel(a.c),
      style: `On the way: ${styleOf(order.map((s) => s.place.kind)).replace(/^./, (ch) => ch.toLowerCase())}`,
      ...r, budgetMin: budget, directMin: direct.min,
      newRoads: freshKm < 0.3 ? 'mostly new' : freshKm < 2 ? 'some new' : 'familiar',
      score: a.score,
    });
  }
  return outings;
}

/** One destination worth the drive; or, where every good place is too close for that, several of them. */
function planFor(from: LonLat, named: OutingCandidate[], prefs: OutingPrefs, budget: number, n: number, seed: number): Outing[] {
  const out = planWithin(from, named, prefs, budget, n, seed);
  return out.length ? out : closeTogether(from, named, prefs, budget, n);
}

/** Two close stops this near each other are one stop (m). */
const CLOSE_STOPS_M = 300;
/** Close stops must fill at least this share of the time, or a shorter outing is suggested instead. */
const CLOSE_FILLS = 0.6;

/**
 * A small island or a compact town: no place is far enough away to be the outing, but a few of them
 * in a row are. Each stop keeps its own usual time (never stretched to fill), and the drive between
 * stops is the same offline estimate as everywhere else.
 */
function closeTogether(from: LonLat, named: OutingCandidate[], prefs: OutingPrefs, budget: number, n: number): Outing[] {
  const T = budgetShapeAt(budget, from);
  if (T.maxKm <= 0) return [];
  const worth = (c: OutingCandidate) => APPEAL[c.kind] + notability(c) + (c.photo ? 0.3 : 0) + (c.curated ? CURATED_BONUS : 0);
  let left = named
    .filter((c) => c.kind !== 'scenic' && wanted(c, prefs) && haversine(from, c.lonlat) / 1000 < T.minKm && !(prefs.stepFree && c.info.wheelchair === 'no') && worth(c) >= 0.75)
    .sort((a, b) => worth(b) - worth(a));
  const outings: Outing[] = [];
  while (outings.length < n && left.length > 1) {
    let stops: OutingStop[] = [], r = recompute(from, stops);
    for (const c of left) {
      if (stops.length >= T.stops + 2) break;
      if (stops.some((s) => sameStop(s.place, c) || haversine(s.place.lonlat, c.lonlat) < CLOSE_STOPS_M) || stops.filter((s) => s.place.kind === c.kind).length >= 2) continue;
      const main = !stops.length;
      const next = bestOrder(from, [...stops, { place: c, visitMin: stayFor(c, prefs, main, budget), legKm: 0, legMin: 0, why: whyGo(c, prefs), cautions: cautionsFor(c, prefs), main }]);
      const t = recompute(from, next);
      if (t.totalMin <= budget) { stops = next; r = t; }
    }
    if (stops.length < 2 || r.totalMin < budget * CLOSE_FILLS) break;
    const fresh = stops.reduce((m, s) => m + s.place.exploredKmNear, 0) / stops.length;
    outings.push({
      id: `outing:${stops.map((s) => s.place.id).join('+')}`, title: `${placeLabel(stops.find((s) => s.main)!.place)} and ${stops.length - 1} more close by`,
      style: styleOf(stops.map((s) => s.place.kind)), ...r, budgetMin: budget, newRoads: fresh < 0.3 ? 'mostly new' : fresh < 2 ? 'some new' : 'familiar', score: 1,
    });
    left = left.filter((c) => !stops.some((s) => s.place === c));
  }
  return outings;
}

/** The outings for one time budget (see buildOutings). */
function planWithin(from: LonLat, named: OutingCandidate[], prefs: OutingPrefs, budget: number, n: number, seed: number): Outing[] {
  const rand = rng(seed);
  const T = budgetShapeAt(budget, from);
  if (T.maxKm <= 0) return []; // not even time to drive somewhere and look around
  const dist = (c: Place) => Math.min(haversine(from, c.lonlat), c.route ? haversine(from, c.route.to) : Infinity) / 1000;

  // 1. destinations: worth the trip on their own, at a distance that fits the time
  const anchors = named
    .filter((c) => wanted(c, prefs))
    // a scenic road is the way there, not the place you're going (unless it's all you asked for)
    .filter((c) => c.kind !== 'scenic' || prefs.interests.every((i) => i === 'scenic'))
    // a close place still makes an outing when its own reviewed walk is the outing (Ubud's ridge walk)
    .filter((c) => (dist(c) >= T.minKm * 0.6 || walkFills(c, budget)) && dist(c) <= T.maxKm)
    .map((c) => {
      const d = dist(c);
      const fit = walkFills(c, budget) && d < T.minKm ? 0.9 : d < T.minKm ? d / T.minKm : 1 - 0.35 * Math.abs(d - T.idealKm) / T.maxKm;
      const fresh = prefs.newRoads ? 1 / (1 + c.exploredKmNear / 1.5) : 0.5;
      const access = prefs.stepFree ? (c.info.wheelchair === 'yes' ? 0.3 : c.info.wheelchair === 'no' ? -1 : 0) : 0;
      // a café is a reason to go out when a café day is what you asked for
      const chosen = THEMED_KINDS.includes(c.kind) && prefs.interests.some((i) => THEMED_INTERESTS.includes(i) && INTERESTS[i].kinds.includes(c.kind)) ? Math.max(0, 0.8 - APPEAL[c.kind]) : 0;
      const quality = APPEAL[c.kind] + chosen + notability(c) + (c.photo ? 0.3 : 0) + (c.curated ? CURATED_BONUS : 0) + (prefs.diet && c.kind === 'cafe' && c.info.diet?.[DIETS[prefs.diet].tag] === 'only' ? 0.45 : 0);
      return { c, quality, score: quality * 1.4 + fit * 0.8 + fresh * 0.6 + (c.pictured ? 0.5 : 0) + access + rand() * (prefs.surprise ? 0.9 : 0.35) };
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
      .filter((c) => !sameStop(c, a.c) && (goes.includes(c.kind) || (c.kind === 'reserve' && !!c.pictured && !THEMED_KINDS.includes(a.c.kind))) && !(prefs.stepFree && c.info.wheelchair === 'no'))
      // with Hills chosen, stops on the way are in the hills too
      .filter((c) => !prefs.interests.includes('hills') || prefs.interests.length > 1 || hilly(c))
      .map((c) => ({ c, ...along(from, a.c.lonlat, c.lonlat) }))
      .filter((x) => haversine(x.c.lonlat, a.c.lonlat) > 700 && (
        (x.t > 0.15 && x.t < 1.15 && x.offKm < Math.max(3, D * 0.12))
        // or just past the destination: a short loop on from it
        || (x.t >= 1 && haversine(x.c.lonlat, a.c.lonlat) < Math.max(4000, D * 350))))
      .map((x) => ({ ...x, s: APPEAL[x.c.kind] * 0.6 + notability(x.c) + (prefs.newRoads ? 0.3 / (1 + x.c.exploredKmNear) : 0) - x.offKm * 0.05 + rand() * 0.25
        + (x.c.kind === 'scenic' && (prefs.interests.includes('scenic') || prefs.interests.includes('hills')) ? 0.6 : 0) + (x.c.photo ? 0.3 : 0) + (x.c.pictured ? 1 : 0) + (x.c.curated ? CURATED_BONUS * 0.8 : 0)
        // a themed day: stops that fit the theme come first (a café is welcome on any of them)
        + (THEMED_KINDS.includes(x.c.kind) && wanted(x.c, prefs) ? 0.8 : 0) }))
      .sort((p, q) => q.s - p.s);

    const chosen: typeof extras = [];
    const otherMains = outings.flatMap((o) => o.stops.filter((s) => s.main).map((s) => s.place.lonlat));
    for (const e of extras) {
      if (chosen.length >= T.stops) break;
      if (otherMains.some((m) => haversine(m, e.c.lonlat) < 5000)) continue; // another outing's destination
      const same = chosen.filter((k) => k.c.kind === e.c.kind).length + (e.c.kind === a.c.kind ? 1 : 0);
      if ((REPEATABLE.includes(e.c.kind) ? same >= 2 : chosen.some((k) => k.c.kind === e.c.kind)) || chosen.some((k) => haversine(k.c.lonlat, e.c.lonlat) < (THEMED_KINDS.includes(e.c.kind) ? 300 : 1500) || sameStop(k.c, e.c))) continue;
      chosen.push(e);
    }

    // 3. driving order: stops by how far along the way they are; the destination at its place
    const mk = (c: OutingCandidate, main: boolean): OutingStop => ({ place: c, visitMin: stayFor(c, prefs, main, budget), legKm: 0, legMin: 0, why: whyGo(c, prefs), cautions: cautionsFor(c, prefs), main });
    let order = bestOrder(from, [...chosen.map((e) => ({ t: e.t, stop: mk(e.c, false) })), { t: 1, stop: mk(a.c, true) }].sort((x, y) => x.t - y.t).map((x) => x.stop));
    let r = recompute(from, order);
    // 4. fit the time: drop the weakest extra stops until it fits; skip the destination if it never does
    while (r.totalMin > budget && order.length > 1) {
      const weakest = [...order].filter((s) => !s.main).sort((x, y) => worthKeeping(x.place) - worthKeeping(y.place))[0];
      order = bestOrder(from, order.filter((s) => s !== weakest));
      r = recompute(from, order);
    }
    if (r.totalMin > budget) continue; // never over the time you have
    if (outings.some((o) => stopsKey(o.stops) === stopsKey(r.stops))) continue;
    if (budget > 150 && r.totalMin < budget * 0.3 && order.length === 1 && chosen.length === 0) {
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
      budgetMin: budget,
      newRoads: freshKm < 0.3 ? 'mostly new' : freshKm < 2 ? 'some new' : 'familiar',
      score: a.score,
    });
  }

  return outings;
}

/** Google Maps directions for the whole outing (stops as waypoints, ending back home). */
export function outingWaypoints(o: Pick<Outing, 'stops'>): LonLat[] {
  return o.stops.flatMap((s) => {
    const r = s.place.route;
    if (!r) return [arrivalOf(s.place)];
    const pts = [s.place.lonlat, ...r.via, r.to];
    return s.reversed ? pts.reverse() : pts;
  });
}
