import type { Steps } from '../core/bySteps';
import { LonLat, haversine, projectToSegment } from '../core/geo';
import { keptLine } from '../core/journeyDays';
import { mergeToLines } from '../core/explore';
import type { RoadBit } from '../core/driveTurns';
import { areaOf, joinedSteps } from '../core/hidden';
import { apartSteps, homeZones } from '../core/homeArea';
import { AT_M, Broken, shareStopsSteps } from '../core/shareStops';
import { HIDE_M, Hole, SLACK_M, TripRow, alongSteps, cutOutSteps, figureOf, holes, longStraight, longest, mayShow, middleTowns, newRoad, oftenSteps, thinSteps, tripName, worthACard } from '../core/tripCard';
import { Fix, wayDrivenSteps } from '../core/wayDriven';
import { measureTrip } from '../core/recordedLines';
import { OWN, getDb } from '../data/db';
import { store } from '../state/store';
import { knownPlaceName } from './geocode';
import { hideSecret } from './hideSecret';
import { ownPlaces } from './ownPlaces';
import { inSteps, yieldToUI } from './pauses';
import { copyToShare } from './photoSafety';
import { boxAround, cachedPlaces } from './places';
import { isPublic } from './stamp';
import { rowToPiece } from './stats';
import { endsAndPauses, tripEnds } from './tripEnds';

/**
 * A finished trip as a postcard. Made on the phone when it is looked at, kept nowhere and sent nowhere. Only what
 * core/tripCard.ts lets through leaves this file: there is no uncut line in what it returns.
 */
export interface TripCard {
  id: string; at: number; passenger: boolean; walk: boolean;
  /** "11 km", as the trip's page says it; null when it isn't known, or there was none */
  figure: string | null;
  /** the words after it: "I'd never driven before", or no more than the page says */
  tail: string | null;
  name: string | null;
  /** the way, and the parts of it that were roads they had never been on */
  way: LonLat[][]; fresh: LonLat[][];
  /** the public places they stopped at that are clear of the start, the end and home */
  stops: { id: string; name: string; kind: string; lonlat: LonLat }[];
  photos: string[];
  /** the towns on the way, but never the first or the last */
  towns: string[];
  /** the same lines, plainer, for keeping with a post */
  kept: { way: LonLat[][]; fresh: LonLat[][] };
}
type Row = TripRow & { id: string; started_at: number; role: string | null; route: string | null; places: string | null; photos: string | null };
const COLS = 'id, started_at, ended_at, status, activity, purpose, distance_m, new_m, role, route, places, photos';
const photosOf = (r: Row) => { try { return (JSON.parse(r.photos || '[]') as { local?: string }[]).flatMap((p) => (p.local ? [p.local] : [])); } catch { return []; } };

const MINE = `journey_id = ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN}`;
/**
 * The way as it was recorded, position by position: the saved line keeps only the bends, and there a long straight road looks just like a
 * gap in the recording. Null when the positions aren't on this phone; the saved line is all there is then.
 */
const everyStep = async (id: string, walk: boolean): Promise<LonLat[][] | null> => (await everyFix(id, walk))?.map((l) => l.map((x) => x.p)) ?? null;
async function everyFix(id: string, walk: boolean): Promise<Fix[][] | null> {
  const rows = await (await getDb()).getAllAsync<{ seg: number; t: number; lat: number; lon: number; acc: number | null; speed: number | null; heading: number | null }>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE ${MINE} ORDER BY t`, id);
  const segs = new Map<number, typeof rows>(), out: Fix[][] = [];
  await yieldToUI();
  for (const r of rows) { const l = segs.get(r.seg); if (l) l.push(r); else segs.set(r.seg, [r]); }
  for (const l of segs.values()) { await yieldToUI(); const part = (await inSteps('measuring a trip', measureTrip(l, walk, 4)))!.clean.map((p): Fix => ({ t: p.t, p: [p.lon, p.lat] })); if (part.length > 1) out.push(part); }
  return out.length ? out : null;
}
const endsOf = (l: LonLat[][]): LonLat[] => (l.length ? [l[0][0], l[l.length - 1][l[l.length - 1].length - 1]] : []);

/** What must be left out of a trip before any of its way is shown, and the way itself. `every`: as it was recorded, even where the saved line would do. No number of this phone's own: nothing can be hidden, so nothing may be shown. */
async function whatToHide(r: Row, every = false): Promise<{ secret: string | null; steps: LonLat[][]; hs: Hole[]; unsure: boolean; /** what those hide */ always: LonLat[]; /** its positions are here */ here: boolean }> {
  const id = r.id, line = keptLine(r), own = await ownPlaces(), secret = await hideSecret().catch(() => null); // without it home can't be hidden: no map, and no place, on this one
  const all = every || longStraight(line) ? await everyStep(id, r.activity === 'walk') : null, steps = all ?? line;
  let hs: Hole[] = [], unsure = false, always: LonLat[] = [], here = !!all;
  if (secret) {
    // the ends of all that is drawn, not only of the saved line, and both sides of a long stop. With no positions to tell how long, every break in the line
    const found = await endsAndPauses(id), ends = [...endsOf(line), ...(steps === line ? [] : endsOf(steps)), ...found.ends, ...found.stood, ...(found.none ? line.flatMap((l) => [l[0], l[l.length - 1]]) : [])];
    unsure = found.unsure; here &&= !found.none; // it stood somewhere on the way, and where can't be told any more: no map
    // where other trips began and finished: somewhere they keep coming back to is left out too
    const all = await tripEnds(), others = all.trips.filter((x) => x.id !== id).slice(0, 300).flatMap((x) => x.ends), usual = (await inSteps('measuring a trip', oftenSteps([...others, ...ends])))!;
    const theirs = [...[own.home, own.work].flatMap((x) => (x ? [x.lonlat] : [])), ...all.spots];
    hs = holes({ secret, ends, own: theirs, usual }); always = [...ends, ...theirs, ...usual];
  }
  return { secret, steps, hs, unsure, always, here };
}
/** Paused and on again within this; and a road is at a stop when it is as near as this. */
const PAUSED_M = 150, ROAD_M = 15;
/** A stop on a drive being passed on, as it is listed for the person themselves. None of this is sent. */
export interface Stopped { id: string; at: LonLat; /** the public place they were at; null when this phone doesn't know */ name: string | null; /** the public place or the town nearby */ near: string | null; minutes: number; /** metres along the trip */ along: number; canShow: boolean; shown: boolean; /** pressed to be shown, and left out all the same: too near another one */ still: boolean; /** there is no road to it on the map, so showing it shows their own way in */ noRoad: boolean }
export interface SharedWay { parts: LonLat[][]; /** of the whole trip */ metres: number; hidden: Hole[]; photos: string[]; stops: Stopped[]; /** they stood somewhere for a moment, and the line goes past it */ past: boolean; /** some was left out because nothing was recorded there */ gaps: boolean; /** the map's roads it was on */ bits: RoadBit[] }
/**
 * The way of a finished drive for somebody else to follow (services/sharedDrives.ts): the same things left out as on its postcard, by the same
 * rule, but along the roads themselves and not the phone's positions (core/wayDriven.ts); and every stop on it (core/shareStops.ts), but for those in `show` that may be.
 */
export async function wayToShare(id: string, show: string[] = []): Promise<SharedWay | 'gone' | 'work' | 'walk' | 'unfinished' | 'away'> {
  const db = await getDb(), me = store.get().me.id, r = await db.getFirstAsync<Row>(`SELECT ${COLS} FROM journeys WHERE id = ? AND user_id = ?`, id, me);
  if (!r) return 'gone';
  if (!r.ended_at || r.status === 'recording' || r.status === 'paused') return 'unfinished';
  if (!mayShow(r)) return 'work';
  if (r.activity === 'walk') return 'walk';
  const { secret, steps, hs, always, here, unsure } = await whatToHide(r, true);
  if (!secret) throw new Error('nothing can be hidden');
  if (!here || unsure) return 'away'; // only the line is left of it: where it stopped can't be told
  const at = (x: { lat: number; lon: number }): LonLat => [x.lon, x.lat], rows = await db.getAllAsync<{ seg: number; t: number; lat: number; lon: number; acc: number | null }>(`SELECT seg, t, lat, lon, acc FROM points WHERE ${MINE} ORDER BY t`, id);
  await yieldToUI();
  const ends = [...(await tripEnds()).trips.filter((x) => x.id !== id).flatMap((x) => x.ends), ...(await unsorted(me, id))];
  const bits = (await db.getAllAsync<{ way_id: number; lon1: number; lat1: number; lon2: number; lat2: number; name: string | null; unsealed: number }>('SELECT e.way_id, e.lon1, e.lat1, e.lon2, e.lat2, e.name, e.unsealed FROM journey_pieces jp JOIN explored e ON e.piece_id = jp.piece_id AND e.user_id = ? WHERE jp.journey_id = ?', me, id))
    .map((x): RoadBit => ({ a: [x.lon1, x.lat1], b: [x.lon2, x.lat2], name: x.name, unsealed: !!x.unsealed, way: x.way_id }));
  const runs = (await everyFix(id, false)) ?? [], each: Fix[][] = [];
  await inSteps('measuring a trip', (function* (): Steps<void> {
    const all: Fix[][] = [];
    // paused and on again from about there is one way: where it broke off would say where they stood
    for (const l of runs) { const was = all[all.length - 1]; if (was && haversine(was[was.length - 1].p, l[0].p) <= PAUSED_M) was.push(...l); else all.push(l.slice()); }
    for (const l of all) { let n = 0; for (const part of yield* joinedSteps(l.map((x) => x.p))) { each.push(l.slice(n, n + part.length)); n += part.length; } }
  })());
  // and where it can't be one, neither side may be where the line ends
  const broken = each.slice(1).map((l, i): Broken => [each[i][each[i].length - 1], l[0]]);
  const { stops: found, past } = (await inSteps('measuring a trip', shareStopsSteps(rows.map((x) => ({ t: x.t, p: at(x), acc: x.acc, seg: x.seg })), ends, always, bits, broken)))!;
  const round = (l: typeof found) => homeZones(l.flatMap((s) => s.spots), HIDE_M + SLACK_M, secret);
  // one that lies inside what is always left out could never be seen on the line, so nobody is asked about it
  const never = areaOf([...hs, ...round(found.filter((s) => !s.canShow))]), may = new Set(found.filter((s) => s.canShow && ![s.at, ...s.sides].some((p) => never.has(p))).map((s) => s.id));
  const shown = new Set(show.filter((x) => may.has(x))), hidden = [...hs, ...round(found.filter((s) => !shown.has(s.id)))], own = endsOf(steps);
  const parts = (await inSteps('measuring a trip', (function* (): Steps<LonLat[][]> {
    return yield* apartSteps(yield* wayDrivenSteps(each, bits, found.flatMap((s) => s.times), found.filter((s) => s.deep && shown.has(s.id)).map((s) => s.at)), hidden);
  })()))!;
  const stops: Stopped[] = [];
  for (const s of found) if (!s.gap && !own.some((p) => haversine(p, s.at) < AT_M)) {
    const canShow = may.has(s.id), on = shown.has(s.id), seen = on && parts.some((l) => l.some((p, i) => i > 0 && projectToSegment(s.at, l[i - 1], p).dist < 150));
    stops.push({ id: s.id, at: s.at, minutes: Math.round(s.ms / 60_000), along: s.along, canShow, shown: on, still: on && !seen, noRoad: canShow && [s.at, ...s.sides].some((p) => !bits.some((b) => projectToSegment(p, b.a, b.b).dist <= ROAD_M)), ...(canShow ? await placeAt(s.at, s.sides) : { name: null, near: null }) });
  }
  return { parts, metres: r.distance_m, hidden, photos: photosOf(r), stops, past: past.some((p) => parts.some((l) => l.some((q, i) => i > 0 && projectToSegment(p, l[i - 1], q).dist < 60))), gaps: found.some((x) => x.gap), bits };
}
/** Where trips that haven't been sorted out yet began and ended. */
async function unsorted(me: string, but: string): Promise<LonLat[]> {
  const db = await getDb(), out: LonLat[] = [];
  for (const j of await db.getAllAsync<{ id: string }>('SELECT id FROM journeys WHERE user_id = ? AND route IS NULL AND id <> ?', me, but)) for (const way of ['ASC', 'DESC']) { const p = await db.getFirstAsync<{ lat: number; lon: number }>(`SELECT lat, lon FROM points WHERE journey_id = ? ORDER BY t ${way} LIMIT 1`, j.id); if (p) out.push([p.lon, p.lat]); }
  return out;
}
/** What is there by what this phone already has. Nobody is asked. It is called by a place's name only when they were right at it and nothing is nearer: the house next door to a café isn't the café. */
const AT_PLACE_M = 25, NEAR_PLACE_M = 200;
async function placeAt(p: LonLat, sides: LonLat[]): Promise<{ name: string | null; near: string | null }> {
  const all = cachedPlaces(boxAround(p, 0.3), true).map((x) => ({ x, d: haversine(x.lonlat, p) })).filter((y) => y.d <= NEAR_PLACE_M).sort((a, b) => a.d - b.d), open = all.find((y) => y.x.name && isPublic(y.x));
  if (open && open === all[0] && [p, ...sides].every((q) => haversine(open.x.lonlat, q) <= AT_PLACE_M)) return { name: open.x.name, near: null };
  return { name: null, near: open?.x.name ?? (await knownPlaceName(p).catch(() => null)) };
}

export async function tripCard(id: string): Promise<TripCard | null> {
  const db = await getDb(), me = store.get().me.id;
  const r = await db.getFirstAsync<Row>(`SELECT ${COLS} FROM journeys WHERE id = ? AND user_id = ?`, id, me);
  if (!r || !mayShow(r)) return null;
  const { secret, steps, hs, unsure } = await whatToHide(r);
  const pieces = secret && newRoad(r) ? await db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ? AND first_journey = ?', me, id) : [];
  const seen = await db.getAllAsync<{ place_id: string; name: string | null; kind: string; lat: number | null; lon: number | null }>('SELECT place_id, name, kind, lat, lon FROM place_stops WHERE user_id = ? AND journey_id = ? ORDER BY at', me, id);
  const open = (secret ? seen : []).flatMap((s) => (s.name && s.lat != null && s.lon != null && isPublic({ id: s.place_id }) ? [{ id: s.place_id, name: s.name, kind: s.kind, lonlat: [s.lon, s.lat] as LonLat }] : []))
    .filter((s) => tripName([s], [], hs) !== null);
  let towns: string[] = [];
  if (secret) try { towns = r.places ? JSON.parse(r.places) : []; } catch { /* the card has no town on it */ }
  const first = await db.getFirstAsync<{ n: number; at: number | null }>("SELECT COUNT(*) AS n, MIN(started_at) AS at FROM journeys WHERE user_id = ? AND status = 'complete' AND COALESCE(activity, 'drive') != 'walk' AND started_at < ?", me, r.started_at);
  const says = figureOf(r, r.role === 'passenger', { drives: first?.n ?? 0, days: first?.at ? (r.started_at - first.at) / 86_400_000 : 0 });
  // a long drive's line is cut and thinned a little at a time: this is also asked while its lamps are coming on
  const { way, fresh, kept } = (await inSteps('measuring a trip', (function* (): Steps<Pick<TripCard, 'way' | 'fresh' | 'kept'>> {
    const way = yield* cutOutSteps(secret && !unsure ? steps : [], hs), fresh = yield* alongSteps(mergeToLines(pieces.map(rowToPiece)), way);
    return { way, fresh, kept: { way: yield* thinSteps(way, hs, 400), fresh: yield* thinSteps(fresh, hs, 400) } };
  })()))!;
  return {
    id: r.id, at: r.started_at, passenger: r.role === 'passenger', walk: r.activity === 'walk', figure: says?.figure ?? null, tail: says?.tail ?? null, name: tripName(open, towns, hs),
    way, fresh, stops: open, photos: photosOf(r), towns: middleTowns(towns), kept,
  };
}
export const cardRoad = (c: Pick<TripCard, 'kept'>) => longest(c.kept.way);

/** Of these trips, the first whose postcard has something on it once its ends and home are left out: a map, or a photo. */
export async function firstCard(ids: string[]): Promise<string | null> {
  for (const id of ids) { const c = await tripCard(id).catch(() => null); if (c && (c.way.length || c.photos.length)) return id; }
  return null;
}

/** The trips that have something to show for themselves, newest first. */
export async function tripsWithCards(most = 6): Promise<string[]> {
  const rows = await (await getDb()).getAllAsync<Row>(`SELECT ${COLS} FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 60`, store.get().me.id);
  return rows.filter((r) => worthACard(r, photosOf(r).length)).slice(0, most).map((r) => r.id);
}
/** The newest few finished trips, for asking once whether the last one should be a postcard. */
export async function lastTrips(): Promise<(TripRow & { id: string; photos: number; started_at: number; ready: number | null })[]> {
  const rows = await (await getDb()).getAllAsync<Row & { ready: number | null }>(`SELECT ${COLS}, updated_at AS ready FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 8`, store.get().me.id);
  return rows.map((r) => ({ ...r, photos: photosOf(r).length }));
}
/** The trip somebody was on at that moment (up to half an hour after it ended), from the photo's own date. */
export async function tripAt(at: number): Promise<string | null> {
  const r = await (await getDb()).getFirstAsync<Row>(`SELECT ${COLS} FROM journeys WHERE user_id = ? AND started_at <= ? AND ended_at >= ? ORDER BY started_at DESC LIMIT 1`, store.get().me.id, at, at - 30 * 60_000);
  return r && mayShow(r) ? r.id : null;
}

/** Photos from the phone, and the trip they were taken on. Only a photo's date is read, to find that trip; its position never is. */
export async function pickForCard(): Promise<{ photos: { uri: string; ratio: number }[]; trip: string | null; /** when the first one was taken, if it says */ at: number | null } | null> {
  const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
  const { takenFrom } = require('../core/tripStory') as typeof import('../core/tripStory');
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, exif: true, allowsMultipleSelection: true, selectionLimit: 4, orderedSelection: true });
  if (r.canceled || !r.assets?.length) return null;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let trip: string | null = null, first: number | null = null;
  for (const a of r.assets) { const at = takenFrom(a.exif as any, zone)?.at; first ??= at ?? null; if (at && !trip) trip = await tripAt(at); }
  const photos = [];
  for (const a of r.assets) photos.push(await copyToShare(a.uri));
  return { photos, trip, at: first };
}
