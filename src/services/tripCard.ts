import type { Steps } from '../core/bySteps';
import type { LonLat } from '../core/geo';
import { keptLine } from '../core/journeyDays';
import { mergeToLines } from '../core/explore';
import { TripRow, cutOutSteps, figureOf, holes, longStraight, longest, mayShow, middleTowns, newRoad, thinSteps, tripName, worthACard } from '../core/tripCard';
import { measureTrip } from '../core/recordedLines';
import { OWN, getDb } from '../data/db';
import { store } from '../state/store';
import { hideSecret } from './hideSecret';
import { ownPlaces } from './ownPlaces';
import { inSteps } from './pauses';
import { copyToShare } from './photoSafety';
import { isPublic } from './stamp';
import { rowToPiece } from './stats';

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
async function everyStep(id: string, walk: boolean): Promise<LonLat[][] | null> {
  const rows = await (await getDb()).getAllAsync<{ seg: number; t: number; lat: number; lon: number; acc: number | null; speed: number | null; heading: number | null }>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE ${MINE} ORDER BY t`, id);
  const segs = new Map<number, typeof rows>(), out: LonLat[][] = [];
  for (const r of rows) { const l = segs.get(r.seg); if (l) l.push(r); else segs.set(r.seg, [r]); }
  for (const l of segs.values()) { const part = (await inSteps('measuring a trip', measureTrip(l, walk, 4)))!.clean.map((p) => [p.lon, p.lat] as LonLat); if (part.length > 1) out.push(part); }
  return out.length ? out : null;
}
/** The first and last position there is of a trip, however poor: its line can begin and end short of them (a walk measured by its steps, times that were mended since). */
async function firstAndLast(id: string): Promise<LonLat[]> {
  const db = await getDb(), out: LonLat[] = [];
  for (const way of ['ASC', 'DESC']) { const p = await db.getFirstAsync<{ lon: number; lat: number }>(`SELECT lon, lat FROM points WHERE ${MINE} ORDER BY t ${way} LIMIT 1`, id); if (p) out.push([p.lon, p.lat]); }
  return out;
}
const endsOf = (l: LonLat[][]): LonLat[] => (l.length ? [l[0][0], l[l.length - 1][l[l.length - 1].length - 1]] : []);

export async function tripCard(id: string): Promise<TripCard | null> {
  const db = await getDb(), me = store.get().me.id;
  const r = await db.getFirstAsync<Row>(`SELECT ${COLS} FROM journeys WHERE id = ? AND user_id = ?`, id, me);
  if (!r || !mayShow(r)) return null;
  const line = keptLine(r), own = await ownPlaces(), secret = await hideSecret().catch(() => null); // without it home can't be hidden: no map, and no place, on this one
  // where other trips began and finished: somewhere they keep coming back to is left out too
  const rest = await db.getAllAsync<{ route: string | null }>("SELECT route FROM journeys WHERE user_id = ? AND id != ? AND route IS NOT NULL ORDER BY started_at DESC LIMIT 300", me, id);
  const others = (await inSteps('measuring a trip', (function* (): Steps<LonLat[]> { const out: LonLat[] = []; for (const x of rest) { yield; const l = keptLine(x); if (l.length) out.push(l[0][0], l[l.length - 1][l[l.length - 1].length - 1]); } return out; })()))!;
  const steps = longStraight(line) ? (await everyStep(id, r.activity === 'walk')) ?? line : line;
  // the ends of all that is drawn, not only of the saved line
  const hs = secret ? holes({ secret, ends: [...endsOf(line), ...(steps === line ? [] : endsOf(steps)), ...(await firstAndLast(id))], own: [...[own.home, own.work].flatMap((x) => (x ? [x.lonlat] : [])), ...(await (require('./gems') as typeof import('./gems')).myPrivateSpots())], others }) : [];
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
    const way = yield* cutOutSteps(secret ? steps : [], hs), fresh = yield* cutOutSteps(mergeToLines(pieces.map(rowToPiece)), hs, 60);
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
