import { driveWords, firstLine, mixed, needsBoat, waterBetween } from '../core/closer';
import { BBox, LonLat, decodePolyline, haversine, projectToSegment } from '../core/geo';
import { needs4wd } from '../core/gemFit';
import { DEFAULT_PREFS, cautionsFor, legEstimate } from '../core/outings';
import { Place, THEMED_KINDS, mergeSamePlaces, whyGo } from '../core/places';
import { getDb, kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { asPlace, catalogueIn, visitNote } from './catalogue';
import { idsOf } from '../core/canonical';
import { ownPhotos } from './contributions';
import { arrivalFor, curatedFor, curatedNear, plannerNote } from './curation';
import { GalleryPhoto, catalogueGallery, curatedPhoto, fileKey } from './placeGallery';
import { boxAround } from './places';
import { loadReports } from './placeReports';
import { verdictFor } from './recommend';

/**
 * "Closer than you think": checked places near here that aren't on this person's map yet, those with a real,
 * licensed photo first. Worked out on the phone from the bundled places and their own recordings: nobody is asked
 * where they are, and nothing about where they have or haven't been leaves the phone.
 */
export interface Closer {
  place: Place; min: number; when: string; line: string; /** null: nobody has a photo we may use yet, so it is drawn from the map (components/PlacePicture) */ photo: GalleryPhoto | null;
  /** what to know before setting out */
  notes: string[];
  arrival: string | null;
}
export interface CloserAnswer { list: Closer[]; /** checked places near here already on their map, or said to be */ been: number; /** nothing was within `NEAR_MIN`, so these are the nearest further out */ further: boolean }

export const NEAR_MIN = 45, FAR_MIN = 90;
const KEY = 'closer:been';
/** "I've been": kept on this phone only, and with no date, because the app wasn't there. */
export const saidBeen = () => kvGet<string[]>(KEY, []);
export async function sayBeen(id: string, yes = true): Promise<void> {
  const rest = (await saidBeen()).filter((x) => x !== id);
  await kvSet(KEY, yes ? [...rest, id] : rest);
}

/** Everything this phone knows about where its owner has been near here. */
export interface Been { spots: LonLat[]; ids: Set<string>; roads: [LonLat, LonLat][]; walks: LonLat[][] }

/** Their own recorded walks that come near this box. Never anyone else's. */
export async function myWalks(b: BBox): Promise<LonLat[][]> {
  const db = await getDb(), out: LonLat[][] = [];
  let last = '';
  for (;;) {
    const rows = await db.getAllAsync<{ id: string; route: string | null }>(
      "SELECT id, route FROM journeys WHERE user_id = ? AND activity = 'walk' AND status = 'complete' AND id > ? ORDER BY id LIMIT 25", store.get().me.id, last);
    for (const r of rows) for (const enc of (r.route ? JSON.parse(r.route) : []) as string[]) {
      const line = decodePolyline(enc);
      if (line.some(([x, y]) => x >= b.minLon && x <= b.maxLon && y >= b.minLat && y <= b.maxLat)) out.push(line);
    }
    if (rows.length < 25) return out;
    last = rows[rows.length - 1].id;
    await new Promise((r) => setTimeout(r, 0));
  }
}

const HIT = 250;
const hitOf = (p: Place) => (p.kind === 'reserve' ? 500 : HIT); // a park's point is its middle, not its gate

export async function beenNear(here: LonLat, places: Place[]): Promise<(p: Place) => boolean> {
  const db = await getDb(), me = store.get().me.id;
  const spots: LonLat[] = [], ids = new Set<string>(await saidBeen());
  for (const r of await db.getAllAsync<{ lat: number; lon: number }>('SELECT lat, lon FROM discoveries WHERE user_id = ? AND wish = 0', me)) spots.push([r.lon, r.lat]);
  for (const r of await db.getAllAsync<{ place_id: string; lat: number | null; lon: number | null }>('SELECT place_id, lat, lon FROM place_stops WHERE user_id = ?', me)) {
    ids.add(r.place_id);
    if (r.lat != null && r.lon != null) spots.push([r.lon, r.lat]);
  }
  const at = (p: Place): LonLat[] => { const a = arrivalFor(p); return a ? [p.lonlat, a.lonlat] : [p.lonlat]; };
  const [minLon, minLat, maxLon, maxLat] = boxAround(here, 130), walks = places.length ? await myWalks({ minLon, minLat, maxLon, maxLat }) : [];
  const near = new Set<string>();
  for (const p of places) {
    const R = hitOf(p), ps = at(p);
    let yes = [p.id, ...(p.aliases ?? [])].some((i) => ids.has(i)) || ps.some((q) => spots.some((s) => haversine(q, s) < R));
    if (!yes) for (const q of ps) {
      const dy = R / 111_320, dx = dy / Math.max(0.2, Math.cos((q[1] * Math.PI) / 180));
      const rows = await db.getAllAsync<{ lon1: number; lat1: number; lon2: number; lat2: number }>(
        'SELECT lon1, lat1, lon2, lat2 FROM explored WHERE user_id = ? AND lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ?', me, q[1] - dy, q[1] + dy, q[0] - dx, q[0] + dx);
      if (rows.some((r) => projectToSegment(q, [r.lon1, r.lat1], [r.lon2, r.lat2]).dist < R)) { yes = true; break; }
      if (walks.some((w) => w.some((x, i) => i > 0 && projectToSegment(q, w[i - 1], x).dist < R))) { yes = true; break; }
    }
    if (yes) near.add(p.id);
  }
  return (p) => near.has(p.id);
}

/** The photo that would lead: one we already hold the licence and author for. Nobody is asked for another. */
export const photoOf = (p: Place): GalleryPhoto | null => curatedPhoto(p) ?? catalogueGallery(p)[0] ?? null;

export async function closerPlaces(here: LonLat): Promise<CloserAnswer> {
  await loadReports().catch(() => []);
  const km = 110, box = boxAround(here, km);
  const pool = mergeSamePlaces([...curatedNear(here, km), ...catalogueIn(box).map(asPlace)].filter((p) => p.name && !p.route && !THEMED_KINDS.includes(p.kind)), haversine);
  const fourWd = store.get().settings.allow4wd;
  const good: (Closer & { kind: string })[] = [], mine = await ownPhotos().catch(() => []);
  for (const p of pool) {
    // where they are standing is no discovery, and the sea is not a road
    if (haversine(here, p.lonlat) < 700 || waterBetween(here, p.lonlat)) continue;
    const way = arrivalFor(p), min = legEstimate(here, way?.lonlat ?? p.lonlat).min;
    // only ones somebody has read up on for the app: a name and a type is no reason to send anyone
    if (min > FAR_MIN || verdictFor(p) !== 'verified') continue;
    const own = photoOf(p) ? null : mine.find((c) => idsOf(p).includes(c.placeId));
    const photo: GalleryPhoto | null = photoOf(p) ?? (own ? { key: own.id, uri: own.local, credit: `Photo: ${own.creditName}, kept on this phone`, short: `© ${own.creditName}` } : null);
    const cur = curatedFor(p), note = cur ? plannerNote(cur) : null, access = note?.access ?? visitNote(p) ?? p.info.access;
    if (needsBoat(`${access ?? ''} ${p.info.description ?? ''}`) || (!fourWd && (needs4wd(access) || way?.vehicle === '4wd'))) continue;
    const notes = [access, note?.walk && `The walk: ${note.walk}`, ...cautionsFor(p, DEFAULT_PREFS)].filter((x): x is string => !!x && x !== `Access: ${access}`);
    good.push({ place: p, kind: p.kind, min, when: driveWords(min), line: firstLine(cur?.curation.why ?? p.info.description ?? whyGo(p)), photo, notes: [...new Set(notes)].slice(0, 4), arrival: way?.label ?? null });
  }
  const been = await beenNear(here, good.map((g) => g.place));
  const fresh = good.filter((g) => !been(g.place)), close = fresh.filter((g) => g.min <= NEAR_MIN);
  const seen = new Set<string>(), list: Closer[] = [];
  const pick = close.length ? close : fresh;
  for (const g of [...mixed(pick.filter((x) => x.photo)), ...mixed(pick.filter((x) => !x.photo))]) {
    if (g.photo) {
      const k = fileKey(g.photo.key);
      if (seen.has(k)) continue; // never one photo for two places
      seen.add(k);
    }
    const { kind, ...c } = g;
    list.push(c);
    if (list.length >= (close.length ? 20 : 5)) break;
  }
  return { list, been: good.filter((g) => g.min <= NEAR_MIN).length - close.length, further: !close.length && list.length > 0 };
}
