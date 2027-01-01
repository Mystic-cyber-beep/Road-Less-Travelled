import * as FileSystem from 'expo-file-system/legacy';
import { Dropped, FoundRoad, Joined, Square, SquareRoads, ZOOM, closer, covered, dots, inArea, joinRoads, joinSquares, readSquare, roadId, squareOk, squaresAround, stretches } from '../core/findRoads';
import { LonLat, bboxOf, expandBBox } from '../core/geo';
import { DIRT_ROADS, dirtLine } from '../data/dirtRoads';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { isShut } from './closures';
import { breather, inSteps } from './pauses';
import { squaresAt } from './stamp';

export type { FoundRoad } from '../core/findRoads';
/**
 * Dirt roads in an area somebody chose, anywhere in the world, worked out on the phone from the same free map the app draws
 * (core/findRoads.ts). Only the addresses of squares about 8 km across are asked for; where the middle is, what was found and every
 * road somebody has driven stay here. What was read from a square is kept in the phone's cache, so the same area costs the map's
 * owners nothing the next time and works with no reception.
 *
 * It looks outwards in rings and stops, from half way, as soon as it has ENOUGH, so a wide circle is not always looked through to its edge. Then the
 * squares with the most dirt and the fewest names are read more closely. `aboutFind` says how far it got, and whether anything was missing.
 */
/** The most squares asked for in one go (the outwards look, then four each for the close ones), and how many at once. */
export const MOST_ASKED = 150, MOST_OUT = 76, MOST_CLOSE = 8, AT_ONCE = 4;
/** Past this much (unpacked), as over a big city, the closer look is left out: there is little dirt to find and a lot to fetch. */
const HEAVY = 4_000_000;
/** Enough to choose from: this many roads with this much dirt. */
export const ENOUGH = 30, LONG_KM = 4;
/** Squares looked at before counting what there is; the few more that finish roads running off the edge of them; dirt without a name that makes a square worth a closer look. */
const BATCH = 24, FINISH = 10, NAMELESS_M = 1000, MOST_SHOWN = 40;
const KEEP_MS = 120 * 86_400_000, FILE_MS = 12_000, MOST_BYTES = 3_000_000, MOST_KEPT = 800, REST_MS = 5 * 60_000;
/** Mostly driven already: less than half of it would be new. */
const MOSTLY_NEW = 50;
const DIR = () => `${FileSystem.cacheDirectory}road-finder-2/`;

export interface AboutFind {
  /** some of the map couldn't be asked for (no reception, or the free service said not now): only what is on the phone, and the checked roads, were looked through */
  offline: boolean;
  /** how far out from the middle it has looked everywhere, in km: less than asked for when there was enough before that, or part was missing */
  reachedKm: number;
  /** squares read from the map just now, and how big they were unpacked (about two thirds of that comes over the air); squares already on the phone; squares that couldn't be had */
  asked: number; bytes: number; kept: number; missing: number;
  /** left out because people are kept out of part of them, they are in a place known to be closed, or no surface is marked */
  dropped: Dropped;
  /** for roads not wholly marked: how much of each has no surface on the map, in percent, by id */
  unsaid: Record<string, number>;
}
const abouts = new WeakMap<FoundRoad[], AboutFind>();
/** What to say beside a list that findDirtRoads gave back. */
export const aboutFind = (roads: FoundRoad[]): AboutFind | null => abouts.get(roads) ?? null;

let restUntil = 0;
/** Tests only. */
export const forgetRest = () => { restUntil = 0; };

const nameOf = ([x, y]: Square) => `${x}_${y}`, closeOf = (q: Square) => `${nameOf(q)}-close`;
async function keptSquare(name: string): Promise<{ at: number; q: SquareRoads } | null> {
  try { const j = JSON.parse(await FileSystem.readAsStringAsync(`${DIR()}${name}.json`)); return Number.isFinite(j?.at) && squareOk(j.q) ? j : null; } catch { return null; }
}
/** One square of the map, or null if it can't be had. The free service saying no is taken as no: nothing more is asked for five minutes, or as long as it says. */
async function getSquare(address: string, zoom: number, [x, y]: Square, signal?: AbortSignal): Promise<Uint8Array | null> {
  const c = new AbortController(), stop = () => c.abort(), timer = setTimeout(stop, FILE_MS);
  signal?.addEventListener('abort', stop);
  try {
    const url = address.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y)), r = await fetch(url, { signal: c.signal });
    if (r.status === 404 || r.status === 204) return new Uint8Array(0); // open sea
    if (r.status === 403 || r.status === 429 || r.status >= 500) { const s = Number(r.headers?.get?.('retry-after')); restUntil = Date.now() + Math.min(3600_000, Math.max(REST_MS, Number.isFinite(s) ? s * 1000 : 0)); }
    if (!r.ok || (r.url && !r.url.startsWith('https://tiles.openfreemap.org/'))) return null;
    if (Number(r.headers?.get?.('content-length') ?? 0) > MOST_BYTES) return null;
    const b = new Uint8Array(await r.arrayBuffer());
    return b.length > MOST_BYTES ? null : b;
  } catch { return null; } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
}
/** The cache stays small: squares that weren't part of this look go first. */
async function tidy(used: Set<string>) {
  try { const all = await FileSystem.readDirectoryAsync(DIR()); if (all.length > MOST_KEPT) for (const f of all.filter((n) => !used.has(n.replace(/(-close)?\.json$/, ''))).slice(0, all.length - MOST_KEPT / 2)) await FileSystem.deleteAsync(DIR() + f, { idempotent: true }); } catch { /* the phone clears it itself in the end */ }
}

/** How much of a road this person hasn't driven, in percent. From the roads they have lit on this phone: nobody else's, and never a walk. */
function drivenCheck(stopped: () => boolean) {
  const me = store.get().me.id, had = new Map<string, number | null>(); let any: Promise<boolean> | null = null;
  return async (key: string, line: LonLat[]): Promise<number | null> => {
    if (had.has(key)) return had.get(key)!;
    let pct: number | null = null;
    try {
      const db = await getDb();
      // nothing recorded at all: this phone doesn't know where they have been
      if (await (any ??= db.getFirstAsync("SELECT 1 AS x FROM explored WHERE user_id IN (?, 'local') LIMIT 1", me).then(Boolean))) {
        const b = expandBBox(bboxOf(line), 1000), rows = await db.getAllAsync<{ lon1: number; lat1: number; lon2: number; lat2: number }>(
          "SELECT lon1, lat1, lon2, lat2 FROM explored WHERE user_id IN (?, 'local') AND lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ?", me, b.minLat, b.maxLat, b.minLon, b.maxLon);
        const part = await inSteps('finding roads', covered(line, rows.map((r) => ({ a: [r.lon1, r.lat1] as LonLat, b: [r.lon2, r.lat2] as LonLat })), 25), stopped);
        pct = part == null ? null : Math.round(100 * (1 - part));
      }
    } catch { /* not known, which is what null says */ }
    had.set(key, pct); return pct;
  };
}

/**
 * The best dirt roads in the circle, best first. It never throws: with no reception it gives what the phone has, and `aboutFind` of the
 * answer says so. Stopped by `signal`, the answer is an empty list.
 */
export async function findDirtRoads({ center, km, avoidDriven, signal }: { center: LonLat; km: number; avoidDriven: boolean; signal?: AbortSignal }): Promise<FoundRoad[]> {
  const about: AboutFind = { offline: false, reachedKm: 0, asked: 0, bytes: 0, kept: 0, missing: 0, dropped: { private: 0, tracks: 0, notKnown: 0, closed: 0 }, unsaid: {} };
  const give = (roads: FoundRoad[]) => { abouts.set(roads, about); return roads; }, stopped = () => !!signal?.aborted;
  if (stopped() || !center.every(Number.isFinite) || !(km > 0)) return give([]);
  const fits = (pct: number | null) => !avoidDriven || pct == null || pct >= MOSTLY_NEW, driven = drivenCheck(stopped), pause = breather();

  // the roads checked by hand: always there, with no reception too
  const mine: { road: FoundRoad; by: { a: LonLat; b: LonLat }[]; names: string }[] = [];
  for (const d of DIRT_ROADS) {
    await pause(); const line = dirtLine(`scenic:${d.id}`)!; if (!inArea(line, center, km)) continue;
    const newPct = await driven(d.id, line);
    mine.push({ road: { id: `scenic:${d.id}`, name: d.name, lonlats: line, km: d.km, dirtPct: d.dirt, checked: true, newPct }, by: stretches(line), names: d.name.toLowerCase() });
    if (d.unsaid) about.unsaid[`scenic:${d.id}`] = d.unsaid;
  }

  let address: string | null | undefined, asking: Promise<string | null> | undefined, failed = 0;
  const got = new Map<string, { at: Square; q: SquareRoads }>(), used = new Set<string>(), closely = new Set<string>();
  /** One square from the map, read; null if it can't be had. One refusal, or three in a row that don't come, is the end of asking. */
  const fresh = async (zoom: number, at: Square): Promise<SquareRoads | null> => {
    if (Date.now() < restUntil || failed >= 3 || about.asked >= MOST_ASKED) return null;
    if (address === undefined) address = await (asking ??= squaresAt().catch(() => null));
    if (!address) { failed = 3; return null; }
    if (stopped()) return null;
    about.asked++; const bytes = await getSquare(address, zoom, at, signal);
    if (!bytes) { failed++; return null; }
    failed = 0; about.bytes += bytes.length;
    try { return await inSteps('finding roads', readSquare(bytes, at, zoom), stopped); } catch { return null; } // not a right square
  };
  const keep = (name: string, q: SquareRoads) => FileSystem.writeAsStringAsync(`${DIR()}${name}.json`, JSON.stringify({ at: Date.now(), q })).catch(() => {});
  const look = async (at: Square) => {
    const k = nameOf(at); if (used.has(k) || stopped()) return; used.add(k);
    const close = await keptSquare(closeOf(at)), kept = close ?? await keptSquare(k), now = Date.now();
    if (kept && now - kept.at < KEEP_MS) { about.kept++; got.set(k, { at, q: kept.q }); if (close) closely.add(k); return; }
    const q = await fresh(ZOOM, at); if (stopped()) return;
    if (q) { void keep(k, q); got.set(k, { at, q }); } else if (kept) { about.kept++; got.set(k, { at, q: kept.q }); } // older than we like, and far better than nothing
    else { about.missing++; about.offline = true; }
  };
  /** The same square from the four closer ones: all of them or nothing. */
  const lookClose = async (at: Square) => {
    const k = nameOf(at); if (closely.has(k) || stopped()) return; closely.add(k);
    const four: SquareRoads[] = []; for (const c of closer(at)) { const q = await fresh(ZOOM + 1, c); if (!q) { if (!stopped() && failed) about.offline = true; return; } four.push(q); }
    const q = joinSquares(four); void keep(closeOf(at), q); got.set(k, { at, q });
  };
  const all = async (list: Square[], how: (q: Square) => Promise<void>) => { let i = 0; await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (i < list.length && !stopped()) await how(list[i++]); })); };
  await FileSystem.makeDirectoryAsync(DIR(), { intermediates: true }).catch(() => {});

  type Good = { r: Joined; id: string; pct: number | null };
  const choose = async (): Promise<Good[] | null> => {
    const j = await inSteps('finding roads', joinRoads([...got.values()]), stopped); if (!j) return null;
    about.dropped = j.dropped;
    const out: Good[] = [];
    for (const r of j.roads) {
      await pause(); if (stopped()) return null;
      if (!inArea(r.line, center, km)) continue;
      // one of the checked roads, found again: the checked one stands for it
      let same = false; for (const m of mine) if (m.names.includes(r.name.toLowerCase().replace(/ (road|track|lane)$/, '')) && ((await inSteps('finding roads', covered(r.line, m.by, 60), stopped)) ?? 0) > 0.3) { same = true; break; }
      if (same) continue;
      if (dots(r.line, 1000).some((p) => isShut({ id: '', name: r.name, lonlat: p }))) { about.dropped.closed++; continue; }
      const pct = await driven(`${r.name}:${r.line.length}:${r.line[0]}:${r.line[r.line.length - 1]}`, r.line);
      if (fits(pct)) out.push({ r, id: roadId(r), pct });
    }
    return out;
  };

  const rings = squaresAround(center, km), todo = rings.slice(0, MOST_OUT); let good: Good[] | null = null;
  for (let i = 0; i < todo.length; i += BATCH) {
    await all(todo.slice(i, i + BATCH).map((s) => s.at), look);
    // never before half way out: somebody who asks for 60 km doesn't want everything from the first 10
    if (i + BATCH < todo.length && todo[i + BATCH].km >= km / 2 && (good = await choose()) && good.filter((g) => g.r.dirtKm >= LONG_KM).length + mine.length >= ENOUGH) break;
    if (stopped()) return give([]);
  }
  // closer, twice: the squares where the best roads stop, if there is dirt there the far look has no name for; then where there is most of it
  for (let n = 0; n < 2 && about.bytes < HEAVY; n++) {
    if (!(good = await choose())) return give([]);
    const stops = new Map<string, number>(); for (const g of good.slice(0, MOST_SHOWN)) for (const q of g.r.ends) stops.set(nameOf(q), (stops.get(nameOf(q)) ?? 0) + g.r.score);
    await all([...got.entries()].filter(([k, s]) => s.q.d >= NAMELESS_M && !closely.has(k)).map(([k, s]) => ({ at: s.at, w: (stops.get(k) ?? 0) + s.q.d / 10_000 })).sort((a, b) => b.w - a.w).slice(0, MOST_CLOSE).map((x) => x.at), lookClose);
  }
  if (!(good = await choose())) return give([]);
  // roads that run off the edge of what was looked at: a few squares more, so they are given whole
  const more = new Map(good.slice(0, MOST_SHOWN).flatMap((g) => g.r.on).map((q) => [nameOf(q), q] as const));
  if (more.size) { await all([...more.values()].slice(0, FINISH), look); if (!(good = await choose())) return give([]); }
  if (stopped()) return give([]);
  const gap = rings.find((s) => !got.has(nameOf(s.at))); about.reachedKm = Math.round(Math.min(km, gap ? gap.km : km));
  void tidy(used);

  const ids = new Set<string>();
  const list = [...mine.filter((m) => fits(m.road.newPct)).map((m) => ({ score: 0.6 + m.road.dirtPct / 500, road: m.road })),
    ...good.map(({ r, id, pct }) => { let own = id; for (let n = 2; ids.has(own); n++) own = `${id}:${n}`; ids.add(own); if (r.unsaid) about.unsaid[own] = r.unsaid;
      return { score: r.score, road: { id: own, name: r.name, lonlats: r.line, km: Math.round(r.km * 10) / 10, dirtPct: r.dirt, checked: false, newPct: pct } }; })];
  return give(list.sort((a, b) => b.score - a.score).slice(0, MOST_SHOWN).map((x) => x.road));
}
