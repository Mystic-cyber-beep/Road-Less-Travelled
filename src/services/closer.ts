import { driveWords, easeOf, effort, firstLine, footMin, hoursSaid, mixed, needsBoat, walkWords, waterBetween } from '../core/closer';
import { BBox, LonLat, decodePolyline, haversine, projectToSegment } from '../core/geo';
import { needs4wd } from '../core/gemFit';
import { sunsetAfter } from '../core/headBack';
import { dayState, openOnArrival } from '../core/hours';
import { DEFAULT_PREFS, cautionsFor, legEstimate } from '../core/outings';
import { Place, THEMED_KINDS, whyGo } from '../core/places';
import { getDb, kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { asPlace, catalogueIn, visitNote, visitWalk } from './catalogue';
import { seaLineFor } from './seaNote';
import { idsOf, mergeSteps } from '../core/canonical';
import { breather, inSteps } from './pauses';
import { ownPhotos } from './contributions';
import { arrivalFor, curatedFor, curatedNear, plannerNote } from './curation';
import { GalleryPhoto, catalogueGallery, curatedPhoto, fileKey } from './placeGallery';
import { boxAround } from './places';
import { loadReports } from './placeReports';
import { verdictFor } from './recommend';

/**
 * "Closer than you think": checked places near here that aren't on this person's map yet. The first is the easiest
 * of them to get to right now; then those with a real, licensed photo, nearest first. Worked out on the phone from the bundled places and their own recordings: nobody is asked
 * where they are, and nothing about where they have or haven't been leaves the phone.
 */
export interface Closer {
  place: Place; min: number; when: string; line: string; /** null: nobody has a photo we may use yet, so it is drawn from the map (components/PlacePicture) */ photo: GalleryPhoto | null;
  /** what to know before setting out */
  notes: string[];
  arrival: string | null;
  /** minutes on foot, when it is a short walk */
  foot: number | null;
  /** how easy it is, where somebody has checked: "Free", "Open now"; and the two that count against it, a fee and the dark */
  easy: string[];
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
  const db = await getDb(), out: LonLat[][] = [], rest = breather();
  let last = '';
  for (;;) {
    const rows = await db.getAllAsync<{ id: string; route: string | null }>(
      "SELECT id, route FROM journeys WHERE user_id = ? AND activity = 'walk' AND status = 'complete' AND id > ? ORDER BY id LIMIT 25", store.get().me.id, last);
    for (const r of rows) { await rest(); for (const enc of (r.route ? JSON.parse(r.route) : []) as string[]) {
      const line = decodePolyline(enc);
      if (line.some(([x, y]) => x >= b.minLon && x <= b.maxLon && y >= b.minLat && y <= b.maxLat)) out.push(line);
    } }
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
  const rest = breather(), paths: { l: LonLat[]; w: number; s: number; e: number; n: number }[] = [];
  for (const l of walks) { await rest(); let w = 180, s = 90, e = -180, n = -90; for (const [x, y] of l) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; } paths.push({ l, w, s, e, n }); }
  const near = new Set<string>();
  for (const p of places) {
    await rest();
    const R = hitOf(p), ps = at(p);
    let yes = [p.id, ...(p.aliases ?? [])].some((i) => ids.has(i)) || ps.some((q) => spots.some((s) => haversine(q, s) < R));
    if (!yes) for (const q of ps) {
      const dy = R / 111_320, dx = dy / Math.max(0.2, Math.cos((q[1] * Math.PI) / 180));
      const rows = await db.getAllAsync<{ lon1: number; lat1: number; lon2: number; lat2: number }>(
        'SELECT lon1, lat1, lon2, lat2 FROM explored WHERE user_id = ? AND lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ?', me, q[1] - dy, q[1] + dy, q[0] - dx, q[0] + dx);
      if (rows.some((r) => projectToSegment(q, [r.lon1, r.lat1], [r.lon2, r.lat2]).dist < R)) { yes = true; break; }
      // measured only where a walk comes by: every step of every walk, for every place, held the app for many seconds
      const [w, s, e, n] = [q[0] - dx * 1.01, q[1] - dy * 1.01, q[0] + dx * 1.01, q[1] + dy * 1.01];
      if (paths.some((a) => a.w <= e && a.e >= w && a.s <= n && a.n >= s && a.l.some((x, i) => {
        if (!i) return false;
        const z = a.l[i - 1];
        return (x[0] >= w || z[0] >= w) && (x[0] <= e || z[0] <= e) && (x[1] >= s || z[1] >= s) && (x[1] <= n || z[1] <= n) && projectToSegment(q, z, x).dist < R;
      }))) { yes = true; break; }
    }
    if (yes) near.add(p.id);
  }
  return (p) => near.has(p.id);
}

/** The photo that would lead: one we already hold the licence and author for. Nobody is asked for another. */
export const photoOf = (p: Place): GalleryPhoto | null => curatedPhoto(p) ?? catalogueGallery(p)[0] ?? null;

/** `all`: every one of them out to FAR_MIN, nearest first, for a page that picks its own. */
export async function closerPlaces(here: LonLat, now = Date.now(), all = false): Promise<CloserAnswer> {
  await loadReports().catch(() => []);
  const km = 110, box = boxAround(here, km);
  const pool = (await inSteps('map places', mergeSteps([...curatedNear(here, km), ...catalogueIn(box).map(asPlace)].filter((p) => p.name && !p.route && !THEMED_KINDS.includes(p.kind)), haversine)))!, pause = breather();
  const fourWd = store.get().settings.allow4wd;
  const good: (Closer & { kind: string; effort: number })[] = [], mine = await ownPhotos().catch(() => []);
  for (const p of pool) {
    await pause();
    // where they are standing is no discovery, and the sea is not a road
    if (haversine(here, p.lonlat) < hitOf(p) || waterBetween(here, p.lonlat)) continue;
    const way = arrivalFor(p), min = legEstimate(here, way?.lonlat ?? p.lonlat).min;
    // only ones somebody has read up on for the app: a name and a type is no reason to send anyone
    if (min > FAR_MIN || verdictFor(p) !== 'verified') continue;
    const own = photoOf(p) ? null : mine.find((c) => idsOf(p).includes(c.placeId));
    const photo: GalleryPhoto | null = photoOf(p) ?? (own ? { key: own.id, uri: own.local, credit: `Photo: ${own.creditName}, kept on this phone`, short: `© ${own.creditName}` } : null);
    const cur = curatedFor(p), note = cur ? plannerNote(cur) : null, access = note?.access ?? visitNote(p) ?? p.info.access;
    if (needsBoat(`${access ?? ''} ${p.info.description ?? ''}`) || (!fourWd && (needs4wd(access) || way?.vehicle === '4wd'))) continue;
    const sea = seaLineFor(p), notes = [access, sea, note?.walk && `The walk: ${note.walk}`, ...cautionsFor(p, DEFAULT_PREFS)].filter((x): x is string => !!x && x !== `Access: ${access}`);
    // what they'd find, setting out now. Somewhere that will be shut is no place to send anyone
    const foot = footMin(haversine(here, way?.lonlat ?? p.lonlat)), there = now + (foot ?? min) * 60_000;
    const told = [access, note?.walk, p.info.description].filter(Boolean).join('. '), hours = p.info.hours ?? hoursSaid(access) ?? undefined;
    if (!openOnArrival(hours, new Date(there))) continue;
    const open = dayState(hours, new Date(there)).state === 'open', sunset = sunsetAfter(p.lonlat, there), stay = visitWalk(p) ?? cur?.curation.walk?.min ?? 0;
    const dark = !open && (sunset === null || (sunset !== undefined && sunset < there + Math.max(30, stay) * 60_000));
    const ease = easeOf(told, p.info);
    if (cur?.curation.walk && cur.curation.walk.grade !== 'easy') ease.flat = false;
    const easy = [ease.free ? 'Free' : ease.free === false && 'Has a fee', ease.flat && 'Flat', ease.wheels && 'Suits wheelchairs', open && 'Open now', ease.toilets && 'Toilets', dark && 'Best in daylight'].filter((x): x is string => !!x);
    good.push({ place: p, kind: p.kind, min, foot, easy, effort: effort({ foot, min, ease, walk: stay, open, dark, unsure: p.kind === 'heritage' && !open }), when: foot ? walkWords(foot) : driveWords(min), line: firstLine(cur?.curation.why ?? p.info.description ?? whyGo(p)), photo, notes: [...new Set(notes)].slice(0, sea ? 5 : 4), arrival: way?.label ?? null });
  }
  const been = await beenNear(here, good.map((g) => g.place));
  const fresh = good.filter((g) => !been(g.place)), close = fresh.filter((g) => g.min <= NEAR_MIN);
  if (all) return { list: fresh.map(({ kind: _k, effort: _e, ...c }) => c).sort((a, b) => a.min - b.min), been: good.length - fresh.length, further: !close.length && fresh.length > 0 };
  const seen = new Set<string>(), list: Closer[] = [];
  const pick = close.length ? close : fresh;
  // the one that asks the least goes first, photo or not
  const first = [...pick].sort((a, b) => a.effort - b.effort || a.min - b.min)[0], rest = pick.filter((x) => x !== first);
  for (const g of [...(first ? [first] : []), ...mixed(rest.filter((x) => x.photo)), ...mixed(rest.filter((x) => !x.photo))]) {
    if (g.photo) {
      const k = fileKey(g.photo.key);
      if (seen.has(k)) continue; // never one photo for two places
      seen.add(k);
    }
    const { kind, effort: _, ...c } = g;
    list.push(c);
    if (list.length >= (close.length ? 20 : 5)) break;
  }
  return { list, been: good.filter((g) => g.min <= NEAR_MIN).length - close.length, further: !close.length && list.length > 0 };
}
