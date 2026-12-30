import type { LonLat } from '../core/geo';
import { keptLine } from '../core/journeyDays';
import { mergeToLines } from '../core/explore';
import { TripRow, cutOut, holes, longest, mayShow, newRoad, tripName, worthACard } from '../core/tripCard';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { ownPlaces } from './ownPlaces';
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
  name: string | null;
  /** the way, and the parts of it that were roads they had never been on */
  way: LonLat[][]; fresh: LonLat[][];
  /** the public places they stopped at that are clear of the start, the end and home */
  stops: { id: string; name: string; kind: string; lonlat: LonLat }[];
  photos: string[];
}
type Row = TripRow & { id: string; started_at: number; role: string | null; route: string | null; places: string | null; photos: string | null };
const COLS = 'id, started_at, ended_at, status, activity, purpose, distance_m, new_m, role, route, places, photos';
const photosOf = (r: Row) => { try { return (JSON.parse(r.photos || '[]') as { local?: string }[]).flatMap((p) => (p.local ? [p.local] : [])); } catch { return []; } };

export async function tripCard(id: string): Promise<TripCard | null> {
  const db = await getDb(), me = store.get().me.id;
  const r = await db.getFirstAsync<Row>(`SELECT ${COLS} FROM journeys WHERE id = ? AND user_id = ?`, id, me);
  if (!r || !mayShow(r)) return null;
  const line = keptLine(r), own = await ownPlaces();
  // where other trips began and finished: somewhere they keep coming back to is left out too
  const rest = await db.getAllAsync<{ route: string | null }>("SELECT route FROM journeys WHERE user_id = ? AND id != ? AND route IS NOT NULL ORDER BY started_at DESC LIMIT 300", me, id);
  const others = rest.flatMap((x) => { const l = keptLine(x); return l.length ? [l[0][0], l[l.length - 1][l[l.length - 1].length - 1]] : []; });
  const hs = holes({ ends: line.length ? [line[0][0], line[line.length - 1][line[line.length - 1].length - 1]] : [], own: [own.home, own.work].flatMap((x) => (x ? [x.lonlat] : [])), others });
  const pieces = newRoad(r) ? await db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ? AND first_journey = ?', me, id) : [];
  const seen = await db.getAllAsync<{ place_id: string; name: string | null; kind: string; lat: number | null; lon: number | null }>('SELECT place_id, name, kind, lat, lon FROM place_stops WHERE user_id = ? AND journey_id = ? ORDER BY at', me, id);
  const open = seen.flatMap((s) => (s.name && s.lat != null && s.lon != null && isPublic({ id: s.place_id }) ? [{ id: s.place_id, name: s.name, kind: s.kind, lonlat: [s.lon, s.lat] as LonLat }] : []))
    .filter((s) => tripName([s], [], hs) !== null);
  let towns: string[] = [];
  try { towns = r.places ? JSON.parse(r.places) : []; } catch { /* the card has no town on it */ }
  return {
    id: r.id, at: r.started_at, passenger: r.role === 'passenger', walk: r.activity === 'walk', figure: newRoad(r), name: tripName(open, towns, hs),
    way: cutOut(line, hs), fresh: cutOut(mergeToLines(pieces.map(rowToPiece)), hs, 60), stops: open, photos: photosOf(r),
  };
}
export const cardRoad = (c: Pick<TripCard, 'way'>) => longest(c.way);

/** The trips that have something to show for themselves, newest first. */
export async function tripsWithCards(most = 6): Promise<string[]> {
  const rows = await (await getDb()).getAllAsync<Row>(`SELECT ${COLS} FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 60`, store.get().me.id);
  return rows.filter((r) => worthACard(r, photosOf(r).length)).slice(0, most).map((r) => r.id);
}
/** The trip somebody was on at that moment (up to half an hour after it ended), from the photo's own date. */
export async function tripAt(at: number): Promise<string | null> {
  const r = await (await getDb()).getFirstAsync<Row>(`SELECT ${COLS} FROM journeys WHERE user_id = ? AND started_at <= ? AND ended_at >= ? ORDER BY started_at DESC LIMIT 1`, store.get().me.id, at, at - 30 * 60_000);
  return r && mayShow(r) ? r.id : null;
}

/** A photo picked for a card: drawn afresh, so where it was taken and the camera's details are not in the copy. No copy, no card: the original is never used instead. */
export async function cleanPhoto(uri: string): Promise<{ uri: string; ratio: number }> {
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const ctx = ImageManipulator.manipulate(uri);
  let img = await ctx.renderAsync();
  if (Math.max(img.width, img.height) > 2048) { ctx.resize(img.width >= img.height ? { width: 2048 } : { height: 2048 }); img = await ctx.renderAsync(); }
  const out = await img.saveAsync({ compress: 0.86, format: SaveFormat.JPEG });
  return { uri: out.uri, ratio: img.height ? img.width / img.height : 1.5 };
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
  for (const a of r.assets) photos.push(await cleanPhoto(a.uri));
  return { photos, trip, at: first };
}
