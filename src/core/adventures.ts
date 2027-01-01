import { Steps, straight } from './bySteps';
import { Zone, hideZone } from './hidden';
import { apartSteps, clearPartsSteps } from './homeArea';
import { LonLat, haversine, lengthSteps, simplifySteps } from './geo';
import { PlaceKind } from './places';
import { Region, regionOf } from './community';

/**
 * Shared adventures: a route someone found worth following, written up as a separate route
 * template (public start, ordered public stops, the scenic stretches that matter, a finish).
 * Never a recorded journey: no times, speeds, identity or full GPS history.
 *
 * In this test build every shared adventure is an EDITORIAL SAMPLE (labelled on screen), built
 * only from public places with reviewed photos. Personal drafts made from a journey stay on the
 * phone; nothing is published.
 */
export interface AdventureStop {
  id: string;
  name: string;
  kind: PlaceKind;
  lonlat: LonLat;
  /** minutes to allow at the stop */
  stopMin: number;
  /** can be skipped without spoiling the route */
  optional?: boolean;
  /** reached on foot from the previous point (not a place to drive to) */
  onFoot?: boolean;
  /** curated photo id (src/data/curatedPlaces.json) */
  photoId?: string;
  note: string;
  /** a scenic stretch to drive on the way TO this stop, in driving order (directions follow it) */
  via?: LonLat[];
  viaName?: string;
}

export interface SharedAdventure {
  id: string;
  title: string;
  activity: 'drive' | 'walk';
  theme: 'hills' | 'coast' | 'nature' | 'country';
  start: { name: string; lonlat: LonLat };
  stops: AdventureStop[];
  /** loops come back to the start; otherwise the finish is the last stop */
  loop: boolean;
  /** a scenic stretch on the way back to the start (loops only), in driving order */
  returnVia?: LonLat[];
  returnViaName?: string;
  summary: string;
  road: string;
  cautions: string[];
  heroPhotoId: string;
  credit: string;
  sample: boolean;
  /** when a person last checked the route and its stops (ISO date); older than a year → a caution */
  checked?: string;
  /** personal draft, on this phone only (never published in this build) */
  draft?: boolean;
  /** a draft's simplified line, trimmed (empty: it was made an older way that showed too much, and couldn't be made again); samples are drawn from their stops */
  line?: LonLat[];
}

/** Every point the route passes, in order: start, each scenic stretch and stop, then the finish. */
export function routePoints(a: SharedAdventure, skip: Set<string> = new Set(), forDirections = false): LonLat[] {
  if (a.line) return a.line; // none left on it: there is no route to show, or to be taken along
  const pts: LonLat[] = [a.start.lonlat];
  for (const s of a.stops) {
    if (s.optional && skip.has(s.id)) continue;
    if (forDirections && s.onFoot) continue;
    pts.push(...(s.via ?? []), s.lonlat);
  }
  if (a.loop) pts.push(...(a.returnVia ?? []), a.start.lonlat);
  return pts;
}

const WINDING = 1.35; // roads are longer than straight lines between points
const KMH = { drive: 45, walk: 4 };

/**
 * Rough distance and time, from straight lines between the route's points (an ESTIMATE, labelled
 * as one: real roads and traffic differ, and the route isn't checked against a road router yet).
 */
/**
 * Cautions to show, with a reminder when the route hasn't been checked for over a year (roads
 * close, cafés shut, tracks wash out). A route never checked says so too.
 */
export function routeCautions(a: SharedAdventure, now = Date.now()): string[] {
  const out = [...a.cautions];
  const at = a.checked ? Date.parse(a.checked) : NaN;
  if (a.draft) return out;
  if (!Number.isFinite(at)) out.push('Nobody has checked this route yet: check roads and opening before you go');
  else if (now - at > 365 * 86_400_000) out.push(`Last checked ${new Date(at).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}: things may have changed, check roads and opening before you go`);
  return out;
}

export function estimate(a: SharedAdventure, skip: Set<string> = new Set()): { km: number; moveMin: number; stopMin: number; totalMin: number } {
  const pts = routePoints(a, skip, true); // walks within a stop are in its time
  let m = 0;
  for (let i = 1; i < pts.length; i++) m += haversine(pts[i - 1], pts[i]);
  const km = (m / 1000) * (a.line?.length ? 1 : WINDING);
  const moveMin = Math.round((km / KMH[a.activity]) * 60);
  const stopMin = a.stops.filter((s) => !(s.optional && skip.has(s.id))).reduce((t, s) => t + s.stopMin, 0);
  return { km: Math.round(km * 10) / 10, moveMin, stopMin, totalMin: moveMin + stopMin };
}

export function regionOfAdventure(a: SharedAdventure): Region {
  return regionOf(a.start.lonlat);
}

/**
 * Directions in Google Maps, as ordered legs. The Google Maps app takes up to nine waypoints
 * (mobile web only three), and it chooses its own roads BETWEEN them, so the scenic stretches are
 * given as waypoints too. Longer routes are split into legs: each leg starts where the person is
 * (the end of the previous leg) and no point is ever dropped.
 */
export function directionLegs(points: LonLat[], maxWaypoints = 9): { waypoints: LonLat[]; destination: LonLat }[] {
  const per = maxWaypoints + 1;
  const legs: { waypoints: LonLat[]; destination: LonLat }[] = [];
  for (let i = 0; i < points.length; i += per) {
    const chunk = points.slice(i, i + per);
    legs.push({ waypoints: chunk.slice(0, -1), destination: chunk[chunk.length - 1] });
  }
  return legs;
}

/** The points to give Google Maps, in order (a draft: its start, a few points along it, its end). */
export function directionPoints(a: SharedAdventure, skip: Set<string> = new Set()): LonLat[] {
  if (a.line) {
    const l = a.line;
    if (l.length <= 10) return l;
    const n = 8; // evenly along the line, so Google follows roughly the same way
    return [l[0], ...Array.from({ length: n }, (_, i) => l[Math.round(((i + 1) * (l.length - 1)) / (n + 1))]), l[l.length - 1]];
  }
  return dedupePoints(routePoints(a, skip, true));
}

/** Points closer together than this add nothing to directions (the same place twice). */
export function dedupePoints(points: LonLat[], minM = 60): LonLat[] {
  const out: LonLat[] = [];
  for (const p of points) if (!out.length || haversine(out[out.length - 1], p) >= minM) out.push(p);
  return out;
}

// ─────────────────────────────── private drafts from a recorded journey

export interface DraftInput {
  /** the journey's points in order (times and speeds are never used) */
  track: LonLat[];
  /** metres removed from the start and from the end */
  trimStartM: number;
  trimEndM: number;
  /** that end was moved to a public place somebody chose, so only what is nearer the private end than that place is hidden */
  startPublic?: boolean;
  endPublic?: boolean;
  /** this phone's own number (services/hideSecret.ts) */
  secret: string;
  /** both sides of every long stop on the way (core/hidden.ts, pausesSteps) */
  pauses?: LonLat[];
}
const PAUSE_HIDE_M = 1000;

/** Index along a track where `m` metres have been covered (from the start, or from the end). */
function cut(track: LonLat[], m: number, fromEnd: boolean): number {
  if (m <= 0) return fromEnd ? track.length - 1 : 0;
  let d = 0;
  if (!fromEnd) {
    for (let i = 1; i < track.length; i++) { d += haversine(track[i - 1], track[i]); if (d >= m) return i; }
    return track.length - 1;
  }
  for (let i = track.length - 2; i >= 0; i--) { d += haversine(track[i + 1], track[i]); if (d >= m) return i; }
  return 0;
}

/**
 * The line others would see: trimmed at both ends, simplified (about 25 m), with no timestamps.
 * A route that comes back past its own start or finish is hidden there too: the longest stretch clear of both is kept.
 * Null when the trims leave too little route to be worth sharing.
 */
export const draftLine = (d: DraftInput): LonLat[] | null => straight(draftSteps(d));
/** The same with places to stop. */
export function* draftSteps({ track, trimStartM, trimEndM, startPublic, endPublic, secret, pauses = [] }: DraftInput): Steps<LonLat[] | null> {
  if (track.length < 2) return null;
  const a = cut(track, trimStartM, false);
  const b = cut(track, trimEndM, true);
  if (b - a < 2) return null;
  const first = track[0], last = track[track.length - 1];
  // round a private end, the same as on everything else shared; up to a public place, only what is nearer than it
  const exact = [startPublic ? { c: first, r: haversine(first, track[a]) - 1 } : null, endPublic ? { c: last, r: haversine(last, track[b]) - 1 } : null].filter((z) => z != null && z.r > 0) as Zone[];
  const zones = [...(startPublic || !(trimStartM > 0) ? [] : [hideZone(first, trimStartM, secret)]), ...(endPublic || !(trimEndM > 0) ? [] : [hideZone(last, trimEndM, secret)]), ...pauses.map((p) => hideZone(p, PAUSE_HIDE_M, secret))];
  const parts = yield* apartSteps(yield* clearPartsSteps(track.slice(a, b + 1), exact), zones);
  if (!parts.length) return null;
  let best = parts[0], far = yield* lengthSteps(best);
  for (const p of parts.slice(1)) { const m = yield* lengthSteps(p); if (m > far) { best = p; far = m; } }
  const line = yield* simplifySteps(best, 25);
  let m = 0;
  for (let i = 1; i < line.length; i++) m += haversine(line[i - 1], line[i]);
  return m >= 1000 ? line : null;
}

/** Length of a track in metres. */
export function trackLength(track: LonLat[]): number {
  let m = 0;
  for (let i = 1; i < track.length; i++) m += haversine(track[i - 1], track[i]);
  return m;
}

/**
 * Trim that makes the route start (or, `fromEnd`, finish) at the point of the track nearest a
 * public place: the place replaces a private endpoint such as home. Null when the track never
 * passes within `withinM` of it.
 */
export function trimToPlace(track: LonLat[], place: LonLat, fromEnd: boolean, withinM = 400): number | null {
  let best = -1, bestD = Infinity;
  track.forEach((p, i) => { const d = haversine(p, place); if (d < bestD) { bestD = d; best = i; } });
  if (best < 0 || bestD > withinM) return null;
  let m = 0;
  if (!fromEnd) for (let i = 1; i <= best; i++) m += haversine(track[i - 1], track[i]);
  else for (let i = track.length - 1; i > best; i--) m += haversine(track[i], track[i - 1]);
  return m;
}
