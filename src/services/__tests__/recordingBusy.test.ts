/**
 * The trip being recorded while the rest of the app is in use: other saving going on (and failing), pins saved from
 * the Feed, a trip video being made, big answers for the map. Made-up tracks, the app's own recording and database code.
 */
import { m as metres } from '../../core/__tests__/helpers';

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async (url: string) => ({ ok: true, status: 200, json: async () => (/interpreter/.test(url) ? { elements: [] } : { address: { suburb: 'Testville', state: 'SA' } }) }));
const film = { make: jest.fn(), cancel: jest.fn(), progress: () => 0.5 };
jest.mock('../../../modules/rlt-film', () => ({ get filmModule() { return film; } }));
const mapPicture = jest.fn();
jest.mock('@maplibre/maplibre-react-native', () => ({ StaticMapImageManager: { createImage: (...a: any[]) => mapPicture(...a) } }), { virtual: true });
jest.mock('expo-sensors', () => ({ Pedometer: { isAvailableAsync: async () => false } }), { virtual: true });

function load() {
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  require('react-native').Image ??= { resolveAssetSource: () => null };
  return {
    tracking: require('../tracking') as typeof import('../tracking'), processing: require('../processing') as typeof import('../processing'),
    pins: require('../pins') as typeof import('../pins'), film: require('../tripFilm') as typeof import('../tripFilm'),
    store: (require('../../state/store') as typeof import('../../state/store')).store, db: require('../../data/db') as typeof import('../../data/db'),
  };
}
let m: ReturnType<typeof load>;
const one = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);
const send = (locs: any[]) => g.__tasks.get('rlt-location-recording')({ data: { locations: locs }, error: null });
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now() - 3600_000;
const drive = (n: number, from = 0, t0 = Date.now()) => Array.from({ length: n }, (_, i) => { const [lon, lat] = metres((from + i) * 42, 0); return { timestamp: t0 + (from + i) * 3000, coords: { latitude: lat, longitude: lon, accuracy: 5, speed: 14, heading: 90 } }; });
/** Another part of the app in the middle of saving something, until told how it ends. */
function otherSaving() {
  let end!: (how: 'ok' | 'fails') => void, begun!: () => void;
  const open = new Promise<void>((r) => { begun = r; });
  const until = new Promise<string>((r) => { end = r; });
  const done = m.db.inTransaction(async () => { await (await m.db.getDb()).runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('other', '1')"); begun(); if ((await until) === 'fails') throw new Error('No space left on device'); }).catch(() => {});
  return { open, end: async (how: 'ok' | 'fails') => { end(how); await done; await settle(150); } };
}
/** The app closed and opened again: only what is on the phone counts. */
const reopen = () => { m = load(); };

beforeEach(() => {
  require('expo-sqlite').__resetAll(); require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false });
  film.make.mockReset(); film.cancel.mockReset(); mapPicture.mockReset();
  m = load();
});
afterAll(() => settle(500));

describe('something else is saving, and fails, as the trip', () => {
  test('starts: the trip and every point are kept', async () => {
    await m.db.getDb();
    const other = otherSaving(); await other.open;
    expect((await m.tracking.startJourney('driver')).ok).toBe(true);
    const id = m.store.get().recording!.journeyId, fixes = drive(100);
    const first = send(fixes.slice(0, 40));
    await other.end('fails'); await first;
    await send(fixes.slice(40));
    expect((await one('SELECT status FROM journeys WHERE id = ?', id))?.status).toBe('recording');
    expect(await one("SELECT v FROM kv WHERE k = 'other'")).toBeNull(); // what failed stays undone
    reopen();
    expect((await m.tracking.currentRec())?.journeyId).toBe(id);
    expect(await m.tracking.finishJourney({ endedAt: fixes[99].timestamp })).toBe(id);
    expect(await one('SELECT status, (SELECT COUNT(*) FROM points WHERE journey_id = ?) AS n FROM journeys WHERE id = ?', id, id)).toEqual({ status: 'processing', n: 100 });
  });

  test('is finished: it stays finished', async () => {
    await m.tracking.startJourney('driver');
    await send(drive(100));
    const other = otherSaving(); await other.open;
    const id = await m.tracking.finishJourney(); // doesn't wait for the other one
    await other.end('fails');
    expect((await one('SELECT status FROM journeys WHERE id = ?', id))?.status).toBe('processing');
    reopen();
    expect(await m.tracking.currentRec()).toBeNull();
  });

  test('is paused, and carried on: neither is undone', async () => {
    await m.tracking.startJourney('driver');
    await send(drive(20));
    let other = otherSaving(); await other.open;
    await m.tracking.pauseJourney();
    await other.end('fails');
    reopen();
    expect((await m.tracking.currentRec())?.state).toBe('paused');
    expect((await one('SELECT status FROM journeys'))?.status).toBe('paused');
    other = otherSaving(); await other.open;
    await m.tracking.resumeJourney();
    await other.end('fails');
    reopen();
    expect(await m.tracking.currentRec()).toMatchObject({ state: 'recording', seg: 1 });
    expect((await one('SELECT status FROM journeys'))?.status).toBe('recording');
  });

  test('is discarded, or finished and another begun: nothing old comes back', async () => {
    await m.tracking.startJourney('driver');
    const old = m.store.get().recording!.journeyId;
    const other = otherSaving(); await other.open;
    await m.tracking.discardJourney();
    await m.tracking.startJourney('passenger');
    const now = m.store.get().recording!.journeyId;
    await other.end('fails');
    expect(await one('SELECT status FROM journeys WHERE id = ?', old)).toBeNull();
    expect((await one('SELECT status FROM journeys WHERE id = ?', now))?.status).toBe('recording');
    reopen();
    expect((await m.tracking.currentRec())?.journeyId).toBe(now);
  });
});

test('a pin saved from the Feed just as the phone can’t store the latest points: the pin and the points are both kept', async () => {
  await m.tracking.startJourney('passenger');
  const db: any = await m.db.getDb(), run = db.runAsync.bind(db), fixes = drive(30);
  let fail = true;
  const board = await m.pins.createBoard({ name: 'Weekend' });
  let pinned: Promise<any> | null = null;
  db.runAsync = async (sql: string, ...a: any[]) => {
    if (/INSERT INTO points/.test(sql) && fail && a[2] === fixes[5].timestamp) {
      fail = false;
      pinned = m.pins.pinTo([board.id], { kind: 'place', place: { id: 'osm:n1', name: 'Test Lookout', kind: 'lookout', lonlat: [138.7, -35] } } as any);
      await settle();
      throw new Error('database is locked');
    }
    return run(sql, ...a);
  };
  await send(fixes.slice(0, 10)); await send(fixes.slice(10));
  await pinned; await settle();
  db.runAsync = run;
  expect((await one('SELECT COUNT(*) AS n FROM points')).n).toBe(30);
  expect((await one('SELECT COUNT(*) AS n FROM board_pins')).n).toBe(1);
  expect((await one('SELECT COUNT(*) AS n FROM pins')).n).toBe(1);
});

test('an hour as a passenger with everything else going on: every point once, in order, and the right distance', async () => {
  expect((await m.tracking.startJourney('passenger')).ok).toBe(true);
  const id = m.store.get().recording!.journeyId, all = drive(1200, 0, T0);
  // a trip video being made all the while, its map pictures slow to come
  mapPicture.mockImplementation(async () => { await settle(5); return '/tmp/map.png'; });
  film.make.mockImplementation(async () => { await settle(60); return 'file:///film.mp4'; });
  const plan: any = { maps: Array.from({ length: 6 }, () => ({ center: [138.7, -35], zoom: 11 })), scenes: [], note: '', ms: 1000, hidden: {}, leftOut: {} };
  let on = true, films = 0;
  const filming = (async () => { while (on) if ((await m.film.makeFilm(plan, () => {})).ok) films++; })();
  // the Feed: boards and pins made and changed while scrolling
  const board = await m.pins.createBoard({ name: 'Weekend' });
  let pins = 0;
  const feed = (async () => { while (on) { await m.pins.pinTo([board.id], { kind: 'place', place: { id: `osm:n${pins}`, name: `Test place ${pins}`, kind: 'lookout', lonlat: [138.7 + pins * 0.01, -35] } } as any); pins++; await m.pins.refreshPins(); await settle(4); } })();
  // the map: big pieces of work that hold everything else up, and big things saved at once
  const map = (async () => { while (on) { const t = Date.now(); while (Date.now() - t < 30); await m.db.inTransaction(async () => { const d = await m.db.getDb(); for (let i = 0; i < 40; i++) await d.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', `map:${i}`, 'x'.repeat(500)); }); await settle(3); } })();
  // positions keep coming, not waiting for the one before
  const sent: Promise<any>[] = [];
  for (let i = 0; i < all.length; i += 6) { sent.push(send(all.slice(i, i + 6))); if (i % 60 === 0) await settle(2); }
  await Promise.all(sent);
  const done = m.tracking.finishJourney({ endedAt: all[1199].timestamp });
  expect(await done).toBe(id);
  await settle(80);
  on = false; await Promise.all([filming, feed, map]);
  await m.processing.processJourney(id);
  const rows = await (await m.db.getDb()).getAllAsync<any>('SELECT t, journey_id AS j FROM points ORDER BY rowid');
  expect(rows.map((r) => r.t)).toEqual(all.map((f) => f.timestamp));
  expect(new Set(rows.map((r) => r.j)).size).toBe(1);
  const j = await one('SELECT status, distance_m, role FROM journeys');
  expect(j.role).toBe('passenger');
  expect(Math.abs(j.distance_m / (1199 * 42) - 1)).toBeLessThan(0.02);
  expect(films).toBeGreaterThan(0);
  expect((await one('SELECT COUNT(*) AS n FROM board_pins')).n).toBe(pins);
});

test('a drive just finished shows its kilometres and its line while the roads are still being downloaded', async () => {
  await m.tracking.startJourney('driver');
  await send(drive(100));
  const id = (await m.tracking.finishJourney())!, before = g.fetch.getMockImplementation();
  const waiting: ((v: any) => void)[] = [];
  g.fetch.mockImplementation((url: string) => (/interpreter/.test(url) ? new Promise((r) => { waiting.push(r); }) : before(url))); // slow reception
  try {
    const work = m.processing.processJourney(id);
    for (let i = 0; i < 300 && !waiting.length; i++) await settle(10);
    expect(waiting.length).toBeGreaterThan(0);
    const now = await one('SELECT status, distance_m, route FROM journeys WHERE id = ?', id);
    expect(now.status).toBe('processing');
    expect(Math.abs(now.distance_m / (99 * 42) - 1)).toBeLessThan(0.02);
    expect(JSON.parse(now.route)).toHaveLength(1);
    g.fetch.mockImplementation(before);
    for (const r of waiting) r({ ok: true, status: 200, json: async () => ({ elements: [] }) });
    await work;
    expect((await one('SELECT distance_m FROM journeys WHERE id = ?', id)).distance_m).toBeCloseTo(now.distance_m, 0);
  } finally { g.fetch.mockImplementation(before); }
});
