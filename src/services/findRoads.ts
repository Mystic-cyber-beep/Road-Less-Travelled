import * as FileSystem from 'expo-file-system/legacy';
import { Dropped, FoundRoad, Joined, Square, SquareRoads, covered, inArea, joinRoads, readSquare, roadId, squareOk, squaresAround, stretches } from '../core/findRoads';
import { LonLat, bboxOf, expandBBox } from '../core/geo';
import { DIRT_ROADS, dirtLine } from '../data/dirtRoads';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { breather, inSteps } from './pauses';
import { squaresAt } from './stamp';

export type { FoundRoad } from '../core/findRoads';
/**
 * Dirt roads in an area somebody chose, anywhere in the world, worked out on the phone from the same free map the app draws
 * (core/findRoads.ts). Only the addresses of squares about 8 km across are asked for; where the middle is, what was found and every
 * road somebody has driven stay here. What was read from a square is kept in the phone's cache, so the same area costs the map's
 * owners nothing the next time and works with no reception.
 *
 * It looks outwards in rings and stops as soon as it has ENOUGH, so a wide circle is not always looked through to its edge:
 * `aboutFind` says how far it got, and whether anything was missing.
 */
/** The most asked for in one go, how many at once, and when there is enough to choose from. */
export const MOST_ASKED = 120, AT_ONCE = 4, ENOUGH = 30;
/** Squares looked at before counting what there is, and the few more that finish roads running off the edge of them. */
const BATCH = 12, FINISH = 12, MOST_SHOWN = 40;
const KEEP_MS = 120 * 86_400_000, FILE_MS = 12_000, MOST_BYTES = 3_000_000, MOST_KEPT = 800, REST_MS = 5 * 60_000;
/** Mostly driven already: less than half of it would be new. */
const MOSTLY_NEW = 50;
const DIR = () => `${FileSystem.cacheDirectory}road-finder-1/`;

export interface AboutFind {
  /** some of the map couldn't be asked for (no reception, or the free service said not now): only what is on the phone, and the checked roads, were looked through */
  offline: boolean;
  /** how far out from the middle it has looked everywhere, in km: less than asked for when there was enough before that, or part was missing */
  reachedKm: number;
  /** squares read from the map just now, and how big they were; squares already on the phone; squares that couldn't be had */
  asked: number; bytes: number; kept: number; missing: number;
  /** left out because people are kept out of part of them, or because no surface is marked */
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

const nameOf = ([x, y]: Square) => `${x}_${y}`;
async function keptSquare(q: Square): Promise<{ at: number; q: SquareRoads } | null> {
  try { const j = JSON.parse(await FileSystem.readAsStringAsync(`${DIR()}${nameOf(q)}.json`)); return Number.isFinite(j?.at) && squareOk(j.q) ? j : null; } catch { return null; }
}
/** One square of the map, or null if it can't be had. The free service saying no is taken as no: nothing more is asked for five minutes, or as long as it says. */
async function getSquare(address: string, [x, y]: Square, signal?: AbortSignal): Promise<Uint8Array | null> {
  const c = new AbortController(), stop = () => c.abort(), timer = setTimeout(stop, FILE_MS);
  signal?.addEventListener('abort', stop);
  try {
    const url = address.replace('{z}', '12').replace('{x}', String(x)).replace('{y}', String(y)), r = await fetch(url, { signal: c.signal });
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
  try { const all = await FileSystem.readDirectoryAsync(DIR()); if (all.length > MOST_KEPT) for (const f of all.filter((n) => !used.has(n.replace('.json', ''))).slice(0, all.length - MOST_KEPT / 2)) await FileSystem.deleteAsync(DIR() + f, { idempotent: true }); } catch { /* the phone clears it itself in the end */ }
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
  const about: AboutFind = { offline: false, reachedKm: 0, asked: 0, bytes: 0, kept: 0, missing: 0, dropped: { private: 0, notKnown: 0 }, unsaid: {} };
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

  let address: string | null | undefined, failed = 0;
  const got = new Map<string, { at: Square; q: SquareRoads }>(), used = new Set<string>();
  const look = async (at: Square) => {
    const k = nameOf(at); if (used.has(k) || stopped()) return; used.add(k);
    const kept = await keptSquare(at);
    if (kept && Date.now() - kept.at < KEEP_MS) { about.kept++; got.set(k, { at, q: kept.q }); return; }
    // one refusal, or three in a row that don't come, is the end of asking
    let bytes: Uint8Array | null = null;
    if (Date.now() >= restUntil && failed < 3 && about.asked < MOST_ASKED + FINISH) {
      if (address === undefined) address = await squaresAt().catch(() => null);
      if (stopped()) return;
      if (address) { about.asked++; bytes = await getSquare(address, at, signal); if (bytes) { failed = 0; about.bytes += bytes.length; } else failed++; } else failed = 3;
    }
    let q: SquareRoads | null = null;
    if (bytes) try { q = await inSteps('finding roads', readSquare(bytes, at), stopped); } catch { /* not a right square */ }
    if (stopped()) return;
    if (q) FileSystem.writeAsStringAsync(`${DIR()}${k}.json`, JSON.stringify({ at: Date.now(), q })).catch(() => {});
    else if (kept) { q = kept.q; about.kept++; } // older than we like, and far better than nothing
    if (q) got.set(k, { at, q }); else { about.missing++; about.offline = true; }
  };
  const lookAll = async (list: Square[]) => { let i = 0; await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (i < list.length && !stopped()) await look(list[i++]); })); };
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
      const pct = await driven(`${r.name}:${r.line.length}:${r.line[0]}:${r.line[r.line.length - 1]}`, r.line);
      if (fits(pct)) out.push({ r, id: roadId(r), pct });
    }
    return out;
  };

  const rings = squaresAround(center, km), todo = rings.slice(0, MOST_ASKED); let good: Good[] = [], i = 0;
  while (i < todo.length && !stopped()) {
    await lookAll(todo.slice(i, i + BATCH).map((s) => s.at)); i += BATCH;
    if (i < todo.length && i % (2 * BATCH) && i > BATCH) continue; // working it all out again is the phone's own time: every other batch
    const now = await choose(); if (!now) return give([]);
    good = now; if (good.length + mine.length >= ENOUGH) break;
  }
  if (stopped()) return give([]);
  // roads that run off the edge of what was looked at: a few squares more, so they are given whole
  const more = new Map(good.slice(0, MOST_SHOWN).flatMap((g) => g.r.on).map((q) => [nameOf(q), q] as const));
  if (more.size) { await lookAll([...more.values()].slice(0, FINISH)); good = (await choose()) ?? []; }
  if (stopped()) return give([]);
  const gap = rings.find((s) => !got.has(nameOf(s.at))); about.reachedKm = Math.round(Math.min(km, gap ? gap.km : km));
  void tidy(used);

  const ids = new Set<string>();
  const list = [...mine.filter((m) => fits(m.road.newPct)).map((m) => ({ score: 0.6 + m.road.dirtPct / 500, road: m.road })),
    ...good.map(({ r, id, pct }) => { let own = id; for (let n = 2; ids.has(own); n++) own = `${id}:${n}`; ids.add(own); if (r.unsaid) about.unsaid[own] = r.unsaid;
      return { score: r.score, road: { id: own, name: r.name, lonlats: r.line, km: Math.round(r.km * 10) / 10, dirtPct: r.dirt, checked: false, newPct: pct } }; })];
  return give(list.sort((a, b) => b.score - a.score).slice(0, MOST_SHOWN).map((x) => x.road));
}
