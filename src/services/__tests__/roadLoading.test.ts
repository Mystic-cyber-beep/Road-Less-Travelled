/**
 * Road-data loading: caching, shared downloads, priorities, background prefetch and
 * Surprise Me's first-result speed, using the app's real code and SQLite cache with a
 * simulated Overpass server.
 */
import { ORIGIN, m } from '../../core/__tests__/helpers';
import { tileBBox, tileKeyFor } from '../../core/roads';

jest.setTimeout(60_000);
jest.mock('@react-native-community/netinfo', () => ({
  fetch: async () => ({ isConnected: true, isInternetReachable: true }),
  addEventListener: () => () => {},
}));

const g = globalThis as any;

// A 30 × 30 km town grid around Adelaide: streets every 300 m, ways 600 m long.
const S = 300, HALF = 50;
const nodeId = (i: number, j: number) => (i + HALF + 1) * 1000 + (j + HALF + 1);
type El = { type: 'way'; id: number; nodes: number[]; tags: any; geometry: { lon: number; lat: number }[] };
const ELEMENTS: El[] = [];
let wid = 1;
for (let line = -HALF; line <= HALF; line++)
  for (let k = -HALF; k < HALF; k += 2) {
    const idx = [k, k + 1, k + 2];
    const h = idx.map((i) => ({ n: nodeId(i, line), p: m(i * S, line * S) }));
    const v = idx.map((j) => ({ n: nodeId(line, j), p: m(line * S, j * S) }));
    for (const [pts, name] of [[h, `East St ${line}`], [v, `North St ${line}`]] as const)
      ELEMENTS.push({ type: 'way', id: wid++, nodes: pts.map((x) => x.n), tags: { highway: 'residential', name }, geometry: pts.map((x) => ({ lon: x.p[0], lat: x.p[1] })) });
  }

function waysIn(query: string) {
  const mm = /\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/.exec(query)!;
  const [s, w, n, e] = mm.slice(1).map(Number);
  return ELEMENTS.filter((el) => el.geometry.some((p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n));
}

/** Requests the app made (decoded Overpass bboxes); with `gated`, each waits for release(). */
let requests: { query: string; release: () => void }[] = [];
let gated = false;
g.fetch = jest.fn(async (url: string, init: any) => {
  if (!/overpass|interpreter/.test(url)) return { ok: false, status: 404, json: async () => ({}) };
  const query = decodeURIComponent(String(init.body).slice(5));
  let release!: () => void;
  const wait = new Promise<void>((r) => (release = r));
  requests.push({ query, release });
  if (gated) await wait;
  return { ok: true, status: 200, json: async () => ({ elements: waysIn(query) }) };
});

const keyOf = (q: string) => {
  const mm = /\((-?[\d.]+),(-?[\d.]+),/.exec(q)!;
  return tileKeyFor(Number(mm[2]) + 1e-6, Number(mm[1]) + 1e-6);
};
const flush = () => new Promise((r) => setTimeout(r, 20));
/** A request starts only once the database has been opened and read, which takes as long as a busy computer needs. */
const until = async (ok: () => boolean) => { while (!ok()) await flush(); await flush(); };

function load() {
  jest.resetModules();
  return {
    roads: require('../roadData') as typeof import('../roadData'),
    prefetch: require('../roadPrefetch') as typeof import('../roadPrefetch'),
    explore: require('../exploreActions') as typeof import('../exploreActions'),
  };
}

let mod: ReturnType<typeof load>;
beforeEach(() => {
  require('expo-sqlite').__resetAll();
  mod = load();
  requests = [];
  gated = false;
});

const here = ORIGIN;
const k0 = tileKeyFor(here[0], here[1]);

test('each road tile is downloaded only once, also after the app restarts', async () => {
  expect(await mod.roads.ensureTiles([k0])).toEqual([]);
  expect(await mod.roads.ensureTiles([k0])).toEqual([]);
  expect(requests).toHaveLength(1);
  mod = load(); // app restart: memory cleared, SQLite cache kept
  await mod.roads.ensureTiles([k0]);
  expect(requests).toHaveLength(1);
  const net = await mod.roads.loadNetwork([k0]);
  expect(net.pieces.length).toBeGreaterThan(100);
});

test('asking for the same tiles twice at once shares one download per tile', async () => {
  const keys = mod.roads.tilesAround(here, 2500);
  expect(keys).toHaveLength(4);
  const [a, b] = await Promise.all([mod.roads.ensureTiles(keys), mod.roads.ensureTiles(keys)]);
  expect(a).toEqual([]);
  expect(b).toEqual([]);
  expect(requests).toHaveLength(4);
});

test('the tile you are in is fetched first, and what you ask for now jumps the background queue', async () => {
  gated = true;
  const p = m(1500, 900); // well inside a tile
  const kp = tileKeyFor(p[0], p[1]);
  const around = mod.roads.tilesAround(p, 9000); // ~36 tiles, nearest first
  expect(around[0]).toBe(kp);
  mod.roads.setRoadFocus(p);
  const bg = mod.roads.ensureTiles(around.slice(4), undefined, 1, false, mod.roads.PRIORITY.background);
  await until(() => requests.length >= 2);
  expect(requests).toHaveLength(2); // two at a time
  const queued = mod.roads.roadDownloadsPending();
  const urgent = mod.roads.ensureTiles(around.slice(0, 1));
  await until(() => mod.roads.roadDownloadsPending() > queued);
  requests[0].release();
  await until(() => requests.length >= 3);
  expect(keyOf(requests[2].query)).toBe(kp); // the urgent tile goes next
  gated = false;
  requests.forEach((r) => r.release());
  const pump = setInterval(() => requests.forEach((r) => r.release()), 5);
  await urgent;
  mod.roads.cancelBackgroundDownloads();
  await bg;
  clearInterval(pump);
});

test('background downloads for a view you have left are dropped', async () => {
  gated = true;
  const far = mod.roads.tilesAround(m(12000, 12000), 6000);
  const bg = mod.roads.ensureTiles(far, undefined, 1, false, mod.roads.PRIORITY.background);
  await until(() => requests.length >= 2);
  expect(requests).toHaveLength(2);
  mod.roads.cancelBackgroundDownloads();
  requests.forEach((r) => r.release());
  const failed = await bg;
  expect(requests).toHaveLength(2); // nothing else was requested
  expect(failed.length).toBe(far.length - 2);
});

test('map prefetch waits until the map settles, loads the visible area only, never twice', async () => {
  const bounds = (c: [number, number]): [number, number, number, number] => [c[0] - 0.03, c[1] - 0.02, c[0] + 0.03, c[1] + 0.02];
  // panning: many region changes in quick succession → one prefetch for where it stopped
  for (let i = 0; i < 6; i++) mod.prefetch.onMapIdle([here[0] + i * 0.01, here[1]], 14, bounds([here[0] + i * 0.01, here[1]]));
  await new Promise((r) => setTimeout(r, 1700));
  const first = requests.length;
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThanOrEqual(4);
  const stop = [here[0] + 0.05, here[1]] as [number, number];
  const vb = bounds(stop);
  for (const r of requests) {
    const b = tileBBox(keyOf(r.query));
    expect(b.maxLon > vb[0] && b.minLon < vb[2] && b.maxLat > vb[1] && b.minLat < vb[3]).toBe(true);
  }
  // same view again → nothing new; zoomed right out → nothing at all
  mod.prefetch.onMapIdle(stop, 14, vb);
  await new Promise((r) => setTimeout(r, 1500));
  mod.prefetch.onMapIdle(here, 8, [here[0] - 1, here[1] - 1, here[0] + 1, here[1] + 1]);
  await new Promise((r) => setTimeout(r, 1500));
  expect(requests.length).toBe(first);
});

test('Surprise Me for a new explorer needs only the few tiles around you', async () => {
  const s = await mod.explore.surpriseMe(() => {});
  expect(s).not.toBeNull();
  expect(s!.distance).toBeLessThan(2500);
  expect(requests.length).toBeLessThanOrEqual(4);
});

test('Surprise Me makes no downloads once the area was prefetched, and is cancellable', async () => {
  mod.prefetch.prefetchAround(here);
  await new Promise((r) => setTimeout(r, 300));
  const before = requests.length;
  expect(await mod.explore.surpriseMe(() => {})).not.toBeNull();
  expect(requests.length).toBe(before);
  expect(await mod.explore.surpriseMe(() => {}, false, () => true)).toBeNull();
});

test('during a trip a very long answer fetched in case is left unread, holds nobody else up, and is read when wanted', async () => {
  const usual = g.fetch, { store } = require('../../state/store') as typeof import('../../state/store');
  g.fetch = jest.fn(async (_: string, init: any) => {
    const query = decodeURIComponent(String(init.body).slice(5)), text = JSON.stringify({ elements: waysIn(query) });
    requests.push({ query, release: () => {} });
    return { ok: true, status: 200, text: async () => (query.includes('timeout:40') && requests.length <= 2 ? text + ' '.repeat(1_100_000) : text) };
  });
  try {
    store.set({ recording: { state: 'recording' } as any });
    const [a, b, c] = mod.roads.tilesAround(here, 2500), { background, now } = mod.roads.PRIORITY;
    const inCase = [a, b].map((k) => mod.roads.ensureTiles([k], undefined, 1, false, background));
    await new Promise((r) => setTimeout(r, 200));
    expect(await mod.roads.missingTiles([a, b])).toEqual([a, b]);
    expect(await mod.roads.ensureTiles([c], undefined, 1, false, now)).toEqual([]); // both places in the queue were given up
    expect(await mod.roads.ensureTiles([a], undefined, 1, false, now)).toEqual([]); // wanted now: read at once, not asked for again
    expect(await inCase[0]).toEqual([]);
    expect(await mod.roads.missingTiles([a, b])).toEqual([b]);
    store.set({ recording: null });
    expect(await inCase[1]).toEqual([]); // the trip is over: a few seconds later
    expect(requests).toHaveLength(3);
    expect((await mod.roads.loadNetwork([a])).pieces.length).toBeGreaterThan(100);
  } finally { g.fetch = usual; store.set({ recording: null }); }
});
