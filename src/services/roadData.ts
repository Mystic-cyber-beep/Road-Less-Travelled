import { readAnswer, readList, writeList } from '../core/bigJson';
import { BBox, LonLat, bboxIntersects, bboxOf, expandBBox } from '../core/geo';
import { RoadNetwork, TILE_DEG, Way, overpassQuery, parseOverpass, tileBBox, tileKeyFor, tilesForBBox } from '../core/roads';
import { STORE } from '../config/release';
import { getDb, inTransaction, kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { busy } from './busy';
import { breather, yieldToUI } from './pauses';
import { TRACING, heldWhile, pieces, trace } from './trace';
import { getSquares, squaresDate, squaresOn } from './roadSquares';

/**
 * Road data comes from OpenStreetMap via the free Overpass API, fetched on demand for any
 * area (all of Australia, no rebuild needed for interstate trips) and cached on the phone
 * in 0.05° tiles (about 5 km square) so matching, Surprise Me and exploration routes work
 * offline afterwards.
 *
 * Speed matters here, so:
 *  - every tile is downloaded at most once (SQLite cache, refreshed after 120 days), and
 *    which tiles are cached is remembered in memory so panning never re-queries the database;
 *  - requests for the same tile are shared rather than repeated;
 *  - downloads go through one queue with priorities (what you asked for now > a drive being
 *    processed > background prefetch) and the tiles nearest the area you're looking at first;
 *  - parsed tiles stay in memory, and networks are built a tile at a time, yielding between
 *    tiles, so the screen stays responsive while roads load.
 *
 * (The green "unexplored" roads on the map don't use any of this: they come straight from
 * the basemap's vector tiles. This data is only needed for the things vector tiles can't do:
 * matching GPS to exact road pieces, legal-access rules, Surprise Me and routing.)
 */
// overpass-api.de's rules don't allow commercial apps, so the version for the stores never asks it: it has one
// server and no spare until there is one of our own (docs/OWNER_DECISIONS.md, docs/ROAD_DATA_OPTIONS.md).
const DE = 'https://overpass-api.de/api/interpreter', COFFEE = 'https://overpass.private.coffee/api/interpreter';
export const OVERPASS_ENDPOINTS = STORE ? [COFFEE] : [DE, COFFEE];

/** Walkthrough builds only: a made-up road server on the computer the phone is plugged into, which can be slow, answer with far too much, or not at all. */
const PRACTICE = 'http://localhost:8788/roads';
export function usePracticeRoads() { if (process.env.EXPO_PUBLIC_SAMPLE_DATA === '1') OVERPASS_ENDPOINTS.splice(0, 2, PRACTICE); }

const STALE_MS = 120 * 24 * 3600 * 1000;
export const USER_AGENT = 'RoadLessTravelled/1.0';

export const PRIORITY = { background: 0, normal: 1, now: 2 } as const;
export type Priority = (typeof PRIORITY)[keyof typeof PRIORITY];

let endpointIdx = 0;
/** A server that has just said it's too busy is left alone this long, as its rules ask, or longer if it says so. */
export const REST_MS = 30_000;
/** However long it asks for, it is tried again after this: a mistaken answer must not keep roads unlit for days. */
export const REST_MAX = 3600_000;
const restUntil = new Map<string, number>();
/** Kept on the phone too, with when it was said: closing the app is no reason to ask sooner, and a clock put back makes no rest longer. */
const RESTS = 'roads:rests';
let restsRead: Promise<void> | null = null;
let rests: Record<string, [number, number]> = {};
const readRests = () => (restsRead ??= (async () => {
  rests = await kvGet<typeof rests>(RESTS, {});
  for (const [url, [said, until]] of Object.entries(rests)) if (said <= Date.now()) restUntil.set(url, Math.max(Math.min(until, said + REST_MAX), restUntil.get(url) ?? 0));
})().catch(() => {}));
function restFor(url: string, ms: number) {
  saidBusyAt = Date.now();
  restUntil.set(url, Date.now() + ms);
  rests = { ...rests, [url]: [Date.now(), Date.now() + ms] };
  kvSet(RESTS, rests).catch(() => {});
}
/** How long until a road server may be asked again: 0 when one may be asked now. */
export async function roadsRest(): Promise<number> {
  await readRests();
  return Math.max(0, Math.min(...OVERPASS_ENDPOINTS.map((u) => restUntil.get(u) ?? 0)) - Date.now());
}
let busyAt = 0, saidBusyAt = 0;
/** Did a question fail since then because the servers were busy, resting or didn't answer (not for want of reception)? */
export const roadsBusySince = (t: number) => busyAt >= t;
/** Was it the servers that said no since then, and not want of reception? For what a page says. */
export const roadsBusy = async (t: number) => saidBusyAt >= t || (await roadsRest()) > 0;
/** In few words, instead of blaming reception. */
export const ROADS_BUSY = 'The road map is busy right now. Try again in a few minutes.';
/** The road servers are there but slow or too busy, as opposed to a phone with no reception. */
export class RoadsBusy extends Error {}
/** How the last few questions went, on this phone only: for a walkthrough to say why there was no route. */
export const roadAnswers: { ms: number; said: string }[] = [];

/**
 * `totalMs`: give up after this long in all, however many servers are left to ask (someone is waiting).
 * `more` (directions): asked before each new try; false once nobody is waiting. What has been asked already is still
 * let finish, and a server that said it was too busy is waited for. Everybody else is told at once that it is busy. Nobody asks it sooner.
 * `hold`: told how long an answer is before any of it is read, and may put that off.
 */
async function overpass(query: string, timeoutMs = 50_000, totalMs = Infinity, more?: () => boolean, hold?: (length: number) => Promise<void>): Promise<any> {
  const until = Date.now() + totalMs;
  await readRests();
  let lastErr: unknown, busy = false;
  const attempts = OVERPASS_ENDPOINTS.length * 2;
  for (let attempt = 0; attempt < attempts && (more?.() ?? true); attempt++) {
    // the next server that isn't resting; with both resting, wait for the first of them
    const rest = (i: number) => (restUntil.get(OVERPASS_ENDPOINTS[i % OVERPASS_ENDPOINTS.length]) ?? 0) - Date.now();
    if (rest(endpointIdx) > 0) {
      let best = endpointIdx;
      for (let i = 1; i < OVERPASS_ENDPOINTS.length; i++) if (rest(endpointIdx + i) < rest(best)) best = endpointIdx + i;
      endpointIdx = best;
      const wait = rest(best);
      if (wait > 0) {
        busy = true;
        if (!more || wait > 60_000 || Date.now() + wait > until - 1000) break; // never sooner than it asked, and nobody waits for longer than that here
        for (const end = Date.now() + wait; Date.now() < end && more();) await sleep(Math.min(1000, Math.max(1, end - Date.now())));
        if (!more()) break;
      }
    }
    const url = OVERPASS_ENDPOINTS[endpointIdx % OVERPASS_ENDPOINTS.length], began = Date.now();
    const note = (said: string, ms = Date.now() - began) => { roadAnswers.push({ ms, said }); if (roadAnswers.length > 12) roadAnswers.shift(); };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(timeoutMs, Math.max(0, until - Date.now())));
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
        body: 'data=' + encodeURIComponent(query),
        signal: ctrl.signal,
      });
      if (res.status === 429 || res.status === 406 || res.status >= 500) {
        const said = res.headers?.get?.('retry-after') ?? '', asks = Number(said) * 1000 || Date.parse(said) - Date.now(); // seconds, or a time of day
        restFor(url, Math.min(REST_MAX, Math.max(REST_MS, asks || 0)));
        throw new RoadsBusy(`Overpass busy (${res.status})`);
      }
      if (!res.ok) throw new Error(`Overpass error ${res.status}`);
      const heads = Date.now(), up = heldWhile();
      let text: string | null, held = 0;
      try { text = typeof res.text === 'function' ? await res.text() : null; } finally { held = up(); }
      const took = Date.now() - began;
      clearTimeout(timer);
      // the answer comes down and is handed to the app in one go: `held` is the longest the app couldn't answer meanwhile
      if (text != null) trace('roads-answer', { kb: Math.round(text.length / 1024), asked: heads - began, came: took - (heads - began), held });
      if (text != null) await hold?.(text.length);
      const p = pieces(breather()), json = text != null ? await readAnswer(text, p.rest) : await res.json();
      if (text != null) trace('roads-read', p.said(true));
      if (json?.remark && /runtime error|timed out|out of memory/i.test(json.remark)) throw new RoadsBusy(json.remark);
      note('ok', took);
      return json;
    } catch (e) {
      lastErr = e;
      if (e instanceof RoadsBusy || ctrl.signal.aborted) busy = true;
      note(ctrl.signal.aborted ? 'no answer' : e instanceof RoadsBusy ? e.message : 'not reached');
      endpointIdx++; // next attempt goes to another server
      if (until - Date.now() < 5000 || (!more && OVERPASS_ENDPOINTS.every((_, i) => rest(i) > 0))) break;
      if (attempt < attempts - 1 && (more?.() ?? true)) await sleep(STORE ? 3000 : Math.min(3000, 400 * (attempt + 1))); // with one server, the next try is the same one
    } finally {
      clearTimeout(timer);
    }
  }
  if (busy) busyAt = Date.now();
  if (busy && !(lastErr instanceof RoadsBusy)) throw new RoadsBusy('Overpass busy');
  throw lastErr instanceof Error ? lastErr : new Error('Road data unavailable');
}

export { overpass as overpassRequest, yieldToUI };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** The same roads as `parseOverpass`, with room for a press on the way. */
export async function roadsOf(json: any): Promise<Way[]> {
  const out: Way[] = [], all: any[] = json?.elements ?? [], p = pieces(breather());
  for (let i = 0; i < all.length; i += 100) { for (const w of parseOverpass({ elements: all.slice(i, i + 100) })) out.push(w); await p.rest(); }
  trace('roads-made', { roads: out.length, ...p.said() });
  return out;
}
/** The roads of one saved square, from its text. */
export const waysIn = (data: string): Promise<Way[]> => readList<Way>(data, breather());

// ───────────────────────────────────────────── in-memory caches

/** Tiles known to be in the SQLite cache (so panning doesn't query the database). */
const known = new Set<string>();
/** Recently used parsed tiles (avoids re-parsing JSON). Map keeps insertion order → LRU. */
const parsed = new Map<string, Way[]>();
const PARSED_MAX = 160;

function remember(key: string, ways: Way[]) {
  parsed.delete(key);
  parsed.set(key, ways);
  while (parsed.size > PARSED_MAX) parsed.delete(parsed.keys().next().value as string);
}

/** For tests: forget the in-memory caches (as after an app restart). */
export function resetRoadMemory() {
  known.clear();
  parsed.clear();
  shared = null;
}

// ───────────────────────────────────────────── download

/** Fetch roads for a bbox and store them split into tiles. */
async function fetchBlock(b: BBox, tileKeys: string[], job: Job): Promise<void> {
  if (squaresOn()) {
    tileKeys = await fromSquares(tileKeys);
    if (!tileKeys.length) return;
    b = tileKeys.map(tileBBox).reduce((a, c) => ({ minLon: Math.min(a.minLon, c.minLon), minLat: Math.min(a.minLat, c.minLat), maxLon: Math.max(a.maxLon, c.maxLon), maxLat: Math.max(a.maxLat, c.maxLat) }));
  }
  const json = await overpass(overpassQuery(b, tileKeys.length > 1 ? 90 : 40), tileKeys.length > 1 ? 100_000 : 50_000, Infinity, undefined, (n) => afterTrip(job, n));
  await yieldToUI();
  const ways = await roadsOf(json);
  await yieldToUI();
  await saveTiles(ways, tileKeys);
}

/** Those of these that our own ready-made squares have are saved; the rest are given back, for the road servers. */
async function fromSquares(keys: string[]): Promise<string[]> {
  try {
    const db = await getDb(), date = await squaresDate(), left = new Set(keys);
    if (date == null) return keys;
    // roads saved from a road server after the squares were made are newer: they aren't replaced by older ones
    const newer = new Set((await db.getAllAsync<{ key: string }>(`SELECT key FROM road_tiles WHERE fetched_at > ? AND key IN (${keys.map(() => '?').join(',')})`, date, ...keys)).map((r) => r.key));
    await getSquares(keys.filter((k) => !newer.has(k)).map((key) => ({ kind: 'full' as const, key })), async (_, k, s) => { await saveTiles(s.ways, [k]); left.delete(k); });
    return keys.filter((k) => left.has(k));
  } catch { return keys; }
}

/** Keep these roads as whole squares. Only for an answer that holds every road of each of them. */
export async function saveTiles(ways: Way[], tileKeys: string[]): Promise<void> {
  const perTile = new Map<string, Way[]>(tileKeys.map((k) => [k, []])), text = pieces(breather()), rest = text.rest, hand = pieces(rest), t0 = Date.now();
  let kb = 0;
  const tiles = tileKeys.map((k) => ({ k, bb: tileBBox(k) }));
  for (let i = 0; i < ways.length; i++) {
    const w = ways[i], wb = bboxOf(w.c);
    for (const t of tiles) if (bboxIntersects(wb, t.bb)) perTile.get(t.k)!.push(w);
    if (i % 100 === 99) await rest();
  }
  const db = await getDb(), now = Date.now();
  // made ready before the database is taken, so a trip's own positions never wait for that; a few squares at a time
  let ready: [string, string][] = [], size = 0;
  const put = async () => {
    const some = ready; ready = []; size = 0;
    if (some.length) {
      await yieldToUI(); // joining the last of it took a moment, and handing it over takes another
      await inTransaction(async () => { for (const [k, data] of some) await hand.run(() => busy('storing roads', () => db.runAsync('INSERT OR REPLACE INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', k, now, data))); });
    }
    for (const [k] of some) { known.add(k); remember(k, perTile.get(k)!); }
  };
  for (const [k, list] of perTile) {
    const data = await writeList(list, rest, (join) => text.run(() => busy('storing roads', join)));
    ready.push([k, data]); size += data.length; kb += data.length / 1024;
    if (size > 500_000) await put();
  }
  await put();
  // `text`: making it; `hand`: giving it to the database, which then writes on its own; `ms`: all of it, waiting for its turn included
  if (TRACING) trace('roads-stored', { squares: tileKeys.length, kb: Math.round(kb), text: text.said().one, hand: hand.said().one, ms: Date.now() - t0 });
}

interface Job {
  keys: string[];
  prio: number;
  center: LonLat;
  done: Promise<string[]>; // resolves to the keys that failed
  resolve: (failed: string[]) => void;
  /** its answer is here but not read yet (afterTrip): read it now */
  go?: () => void;
}
/** Somebody needs it sooner now. */
function raise(j: Job, prio: number) { if (j.prio < prio) { j.prio = prio; j.go?.(); } }

const queue: Job[] = [];
const inflight = new Map<string, Job>();
let active = 0;
const MAX_ACTIVE = 2;
let focus: LonLat | null = null;

/** Where the user is looking/going: queued downloads nearest to this go first. */
export function setRoadFocus(p: LonLat) {
  focus = p;
}

function centerOf(keys: string[]): LonLat {
  let x = 0, y = 0;
  for (const k of keys) {
    const b = tileBBox(k);
    x += (b.minLon + b.maxLon) / 2;
    y += (b.minLat + b.maxLat) / 2;
  }
  return [x / keys.length, y / keys.length];
}

function takeNext(): Job | undefined {
  if (!queue.length) return undefined;
  let best = 0;
  const d = (j: Job) => (focus ? (j.center[0] - focus[0]) ** 2 + (j.center[1] - focus[1]) ** 2 : 0);
  for (let i = 1; i < queue.length; i++) {
    const a = queue[i], b = queue[best];
    if (a.prio > b.prio || (a.prio === b.prio && d(a) < d(b))) best = i;
  }
  if (waiting && queue[best].prio === PRIORITY.background) return undefined;
  return queue.splice(best, 1)[0];
}

function pump() {
  while (active < MAX_ACTIVE) {
    const job = takeNext();
    if (!job) return;
    active++;
    runJob(job)
      .then(job.resolve, () => job.resolve(job.keys))
      .finally(() => {
        for (const k of job.keys) if (inflight.get(k) === job) inflight.delete(k);
        active--;
        pump();
      });
  }
}

/** An answer this long, fetched only in case, isn't read during a trip; no more than this much is kept waiting. In characters. */
const LONG = 1_000_000, MOST_HELD = 16_000_000, SETTLE_MS = 5000;
let held = 0;
/**
 * Reading a town's roads is seconds of work for the phone, and during a trip nobody is waiting for roads fetched in case.
 * So that waits until the trip is over and has been saved, or until somebody asks for those roads. Others may download
 * meanwhile. If the app is closed first, nothing is lost: they are asked for again when they are next wanted.
 */
async function afterTrip(job: Job, length: number): Promise<void> {
  if (length < LONG || job.prio > PRIORITY.background || !store.get().recording || held + length > MOST_HELD) return;
  held += length; active--; pump();
  await new Promise<void>((go) => {
    const off = store.subscribe(() => { if (!store.get().recording) { off(); setTimeout(go, SETTLE_MS); } });
    job.go = () => { off(); go(); };
  });
  job.go = undefined; held -= length; active++;
}

async function runJob(job: Job): Promise<string[]> {
  const b = job.keys.map(tileBBox).reduce((a, c) => ({
    minLon: Math.min(a.minLon, c.minLon), minLat: Math.min(a.minLat, c.minLat),
    maxLon: Math.max(a.maxLon, c.maxLon), maxLat: Math.max(a.maxLat, c.maxLat),
  }));
  try {
    await fetchBlock(b, job.keys, job);
    return [];
  } catch {
    if (job.keys.length === 1) return job.keys;
    // dense areas can be too big for one request: fall back to single tiles
    const failed: string[] = [];
    for (const k of job.keys) {
      try {
        await fetchBlock(tileBBox(k), [k], job);
      } catch {
        failed.push(k);
      }
    }
    return failed;
  }
}

function enqueue(keys: string[], prio: number): Job {
  let resolve!: (f: string[]) => void;
  const done = new Promise<string[]>((r) => (resolve = r));
  const job: Job = { keys, prio, center: centerOf(keys), done, resolve };
  for (const k of keys) inflight.set(k, job);
  queue.push(job);
  pump();
  return job;
}

/** While someone waits for a route, squares nobody is waiting for aren't started. Call what it gives back when done. */
let waiting = 0;
export function holdBackground(): () => void {
  waiting++;
  let on = true;
  return () => { if (on) { on = false; waiting--; pump(); } };
}

/**
 * For one larger question that brings whole squares too (services/phoneRoutes.ts), so no square is asked for twice:
 * those already on their way are left out and waited for, those only queued in the background are taken over,
 * and anybody else who wants one of these waits for this. `done` with the ones that didn't come.
 */
export function claimTiles(keys: string[]): { ask: string[]; coming: Promise<unknown>; done: (failed: string[]) => void } {
  const ask: string[] = [], coming: Promise<unknown>[] = [], over: Job[] = [];
  for (const k of keys) {
    const j = inflight.get(k), at = j ? queue.indexOf(j) : -1;
    if (!j) { ask.push(k); continue; }
    if (at >= 0 && j.prio === PRIORITY.background && j.keys.length === 1) { queue.splice(at, 1); over.push(j); ask.push(k); continue; }
    raise(j, PRIORITY.now);
    coming.push(j.done);
  }
  let resolve!: (f: string[]) => void;
  const done = new Promise<string[]>((r) => (resolve = r)), job: Job = { keys: ask, prio: PRIORITY.now, center: [0, 0], done, resolve };
  for (const k of ask) inflight.set(k, job);
  return {
    ask, coming: Promise.all(coming),
    done: (failed) => {
      for (const k of ask) if (inflight.get(k) === job) inflight.delete(k);
      resolve(failed); for (const j of over) j.resolve(failed.filter((k) => j.keys.includes(k)));
      pump();
    },
  };
}

/** Drop queued (not yet started) background downloads, e.g. after the map has moved on. */
export function cancelBackgroundDownloads() {
  for (let i = queue.length - 1; i >= 0; i--) {
    const j = queue[i];
    if (j.prio !== PRIORITY.background) continue;
    queue.splice(i, 1);
    for (const k of j.keys) if (inflight.get(k) === j) inflight.delete(k);
    j.resolve(j.keys);
  }
}

export function roadDownloadsPending(): number {
  return queue.length + active;
}

/** Which of these tiles are not cached yet. Uses memory first, the database only for unknowns. */
export async function missingTiles(keys: string[]): Promise<string[]> {
  const unknown = keys.filter((k) => !known.has(k));
  if (!unknown.length) return [];
  const have = await cachedTileKeys(unknown);
  return unknown.filter((k) => !have.has(k));
}

export async function cachedTileKeys(keys: string[]): Promise<Set<string>> {
  const db = await getDb();
  const have = new Set<string>();
  for (const k of keys) if (known.has(k)) have.add(k);
  const rest = keys.filter((k) => !have.has(k));
  for (let i = 0; i < rest.length; i += 400) {
    const chunk = rest.slice(i, i + 400);
    const rows = await db.getAllAsync<{ key: string }>(
      `SELECT key FROM road_tiles WHERE key IN (${chunk.map(() => '?').join(',')})`,
      ...chunk,
    );
    for (const r of rows) {
      have.add(r.key);
      known.add(r.key);
    }
  }
  return have;
}

/**
 * Make sure the given tiles are cached. Missing tiles are downloaded (in blocks of
 * `blockTiles`×`blockTiles` tiles, best for big rural areas; 1 = single tiles, fastest first
 * result) through the shared queue. Returns the keys that could not be fetched (offline /
 * service down). Tiles already being downloaded are waited for, not requested again.
 */
export async function ensureTiles(
  keys: string[],
  onProgress?: (done: number, total: number) => void,
  blockTiles = 1,
  force = false,
  prio: Priority = PRIORITY.now,
): Promise<string[]> {
  const missing = force ? keys.slice() : await missingTiles(keys);
  if (!missing.length) return [];
  const waits: { job: Job; keys: string[] }[] = [];
  const fresh: string[] = [];
  for (const k of missing) {
    const j = inflight.get(k);
    if (j && !force) {
      raise(j, prio);
      const w = waits.find((x) => x.job === j);
      if (w) w.keys.push(k);
      else waits.push({ job: j, keys: [k] });
    } else fresh.push(k);
  }
  // group fresh tiles into blocks, keeping the caller's order (nearest first) within each
  const blocks = new Map<string, string[]>();
  for (const k of fresh) {
    const [x, y] = k.split('_').map(Number);
    const bk = `${Math.floor(x / blockTiles)}_${Math.floor(y / blockTiles)}`;
    let l = blocks.get(bk);
    if (!l) blocks.set(bk, (l = []));
    l.push(k);
  }
  for (const group of blocks.values()) waits.push({ job: enqueue(group, prio), keys: group });
  pump();

  let done = 0;
  const failed: string[] = [];
  await Promise.all(
    waits.map(async (w) => {
      const f = await w.job.done;
      for (const k of w.keys) if (f.includes(k)) failed.push(k);
      done += w.keys.length;
      onProgress?.(done, missing.length);
    }),
  );
  return failed;
}

// ───────────────────────────────────────────── networks

const sizes = new Map<string, number>();
/** How much there is to read of a saved square, 0 when it isn't on the phone. */
export async function roadSize(key: string): Promise<number> {
  if (!sizes.get(key)) sizes.set(key, (await (await getDb()).getFirstAsync<{ n: number }>('SELECT LENGTH(data) AS n FROM road_tiles WHERE key = ?', key))?.n ?? 0);
  return sizes.get(key)!;
}

/** The saved roads of these squares, without building anything from them. Squares not on the phone are left out. */
export const savedWays = (keys: string[], stopped?: () => boolean): Promise<Map<string, Way[]>> => tileWays(keys, stopped);

async function tileWays(keys: string[], stopped?: () => boolean): Promise<Map<string, Way[]>> {
  const out = new Map<string, Way[]>();
  const need: string[] = [];
  for (const k of keys) {
    const w = parsed.get(k);
    if (w) {
      remember(k, w);
      out.set(k, w);
    } else need.push(k);
  }
  if (!need.length) return out;
  const db = await getDb();
  // one at a time: a town's square is a megabyte or more, and a long drive has dozens
  for (const key of need) {
    if (stopped?.()) break;
    const r = await db.getFirstAsync<{ data: string }>('SELECT data FROM road_tiles WHERE key = ?', key);
    if (!r) continue;
    const ways = await waysIn(r.data);
    remember(key, ways);
    out.set(key, ways);
    known.add(key);
    await yieldToUI();
  }
  return out;
}

/** Which of these saved tiles were made before the app looked at who a road is for (Way.cr): fetch them again before suggesting a street. */
export async function tilesWithoutCare(keys: string[]): Promise<string[]> {
  const ways = await tileWays(keys);
  return keys.filter((k) => ways.get(k)?.some((w) => w.cr == null));
}

/** A town's square is tens of thousands of pieces of road: a part at a time, so taps are answered in between. */
async function addSlowly(net: RoadNetwork, ways: Way[], stopped?: () => boolean) {
  const rest = breather();
  for (let i = 0; i < ways.length && !stopped?.(); i += 20) { busy('building the road map', () => net.addWays(ways.slice(i, i + 20))); await rest(); }
  await yieldToUI();
}

/** A fresh road network for exactly these tiles (built a tile at a time, yielding to the UI). */
export async function loadNetwork(keys: string[], /** nobody wants it any more: it stops at the next pause, and what comes back is only a part */ stopped?: () => boolean): Promise<RoadNetwork> {
  const net = new RoadNetwork();
  const ways = await tileWays(keys, stopped);
  for (const k of keys) {
    if (stopped?.()) break;
    const w = ways.get(k);
    if (!w) continue;
    await addSlowly(net, w, stopped);
  }
  return net;
}

/**
 * A network that grows as you explore the map (Surprise Me, exploration routes): tiles
 * already added are never rebuilt. Restarted when it gets large, to bound memory.
 */
let shared: { net: RoadNetwork; tiles: Set<string> } | null = null;
const SHARED_MAX_TILES = 200;

export async function areaNetwork(keys: string[]): Promise<RoadNetwork> {
  const add = (s: typeof shared) => keys.filter((k) => !s!.tiles.has(k));
  if (!shared || shared.tiles.size + add(shared).length > SHARED_MAX_TILES) shared = { net: new RoadNetwork(), tiles: new Set() };
  const s = shared;
  const todo = add(s);
  if (!todo.length) return s.net;
  const ways = await tileWays(todo);
  for (const k of todo) {
    const w = ways.get(k);
    if (!w) continue; // not downloaded (offline): try again next time
    await addSlowly(s.net, w);
    s.tiles.add(k);
  }
  return s.net;
}

/** Forget the shared network (after road data was refreshed). */
export function resetAreaNetwork() {
  shared = null;
}

// ───────────────────────────────────────────── tile sets

/** Tiles touched by a track (each fix plus a buffer), much fewer than the track's bbox. */
export function tilesAlongTrack(points: LonLat[], bufferM = 80): string[] {
  const keys = new Set<string>();
  const dLat = bufferM / 111320;
  for (const [lon, lat] of points) {
    const dLon = bufferM / (111320 * Math.cos((lat * Math.PI) / 180));
    keys.add(tileKeyFor(lon - dLon, lat - dLat));
    keys.add(tileKeyFor(lon + dLon, lat - dLat));
    keys.add(tileKeyFor(lon - dLon, lat + dLat));
    keys.add(tileKeyFor(lon + dLon, lat + dLat));
  }
  return [...keys];
}

/**
 * About a kilometre: which squares are asked for, and nearest first, shows where someone is more closely
 * than one square does. So squares around a person are chosen around this, not their exact place.
 */
export const aboutHere = (p: LonLat): LonLat => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];

/** Sort tile keys nearest-first from a point. */
export function byDistance(keys: string[], p: LonLat): string[] {
  const d = (k: string) => {
    const b = tileBBox(k);
    return ((b.minLon + b.maxLon) / 2 - p[0]) ** 2 + ((b.minLat + b.maxLat) / 2 - p[1]) ** 2;
  };
  return keys.map((k) => [k, d(k)] as const).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
}

/** Tiles within `radiusM` of a point, nearest first. */
export function tilesAround(p: LonLat, radiusM: number): string[] {
  return byDistance(tilesForBBox(expandBBox({ minLon: p[0], minLat: p[1], maxLon: p[0], maxLat: p[1] }, radiusM)), p);
}

/** Tiles in a corridor between two points (for exploration routes). */
export function tilesForCorridor(a: LonLat, b: LonLat, marginM: number): string[] {
  return byDistance(tilesForBBox(expandBBox(bboxOf([a, b]), marginM)), a);
}

export async function refreshStaleTiles(keys: string[]): Promise<void> {
  const db = await getDb();
  const cutoff = Date.now() - STALE_MS;
  const stale: string[] = [];
  for (let i = 0; i < keys.length; i += 400) {
    const chunk = keys.slice(i, i + 400);
    const rows = await db.getAllAsync<{ key: string }>(
      `SELECT key FROM road_tiles WHERE fetched_at < ? AND key IN (${chunk.map(() => '?').join(',')})`,
      cutoff, ...chunk,
    );
    stale.push(...rows.map((r) => r.key));
  }
  // Cached data is only replaced once fresh data has arrived, so being offline never loses it.
  if (stale.length) {
    await ensureTiles(stale, undefined, 2, true, PRIORITY.background);
    resetAreaNetwork();
  }
}

export async function roadCacheSize(): Promise<{ tiles: number; bytes: number }> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ n: number; b: number }>('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)),0) AS b FROM road_tiles');
  return { tiles: r?.n ?? 0, bytes: r?.b ?? 0 };
}

export { TILE_DEG };
