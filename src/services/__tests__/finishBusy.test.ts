/**
 * Finish and Save, on a phone like a keen person's after a week (data/keenWeek.ts): the whole of what the app does behind a
 * drive recorded by hand with the app open, home-screen widgets included, which other tests leave out. What is counted is
 * this thread's own time spent on each unbroken piece of work (no press can be answered during one), so other programs, and
 * the helpers that tidy memory and prepare code beside it, change nothing. A phone runs this many times slower; nobody has
 * measured Kara's, so PHONE is a careful guess. At that rate a hiccup of 50 ms here reads as a second, so a drive that is
 * late is driven once more, and it fails if that one is late too: a real hold-up comes back every time.
 */
import * as fs from 'fs';
import { WEEK, seedKeenWeek } from '../../data/keenWeek';

jest.setTimeout(110_000);
const PHONE = 20, ANSWER = 1000, SAVED = 2000;
const g = globalThis as any;
jest.mock('../../widgets', () => ({ updateRoadWidgets: () => { (globalThis as any).__widgets = ((globalThis as any).__widgets ?? 0) + 1; }, widgetsDirectory: null }));
jest.mock('expo-constants', () => ({ __esModule: true, default: {} }), { virtual: true });
jest.mock('expo-sensors', () => ({ Pedometer: { isAvailableAsync: async () => false } }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { fetch: async () => ({ isConnected: (globalThis as any).__signal, isInternetReachable: (globalThis as any).__signal }), addEventListener: () => () => {} } }), { virtual: true });

jest.mock('expo-router', () => ({ router: { push: () => {} } }));
const real = Date.now.bind(Date), tick = performance.now.bind(performance), realTimeout = globalThis.setTimeout, began = real();
let stop = false; // between tests: what the last one left going is dropped
const worker = process.env.JEST_WORKER_ID;
beforeAll(() => {
  // a computer PHONE times quicker than the phone: so its clock runs PHONE times quicker too, and work takes as much of the drive as it would there
  Date.now = () => began + (real() - began) * PHONE;
  performance.now = () => tick() * PHONE; // directions tell the time by this one
  g.setTimeout = (f: () => void, ms = 0, ...a: any[]) => (stop ? realTimeout(() => {}, 0) : realTimeout(f, ms / PHONE, ...a));
  delete process.env.JEST_WORKER_ID; // with it, the widgets are never drawn: how this was missed
});
afterAll(() => { process.env.JEST_WORKER_ID = worker; Date.now = real; performance.now = tick; g.setTimeout = realTimeout; });

/** This thread's own work so far, in ms. (process.cpuUsage counts the helpers' too.) */
const own = (): number => { const c = ((process as any).threadCpuUsage ?? process.cpuUsage).call(process); return (c.user + c.system) / 1000; };
/**
 * The longest unbroken piece of work, and all of it, in the computer's own milliseconds.
 * This thread's time moves in steps of a few ms: right for a long pause, but it makes this watching itself look like work, so all of it is added up by the finer one.
 */
function watch() {
  let last = own(), cpu = process.cpuUsage(), longest = 0, all = 0, on = true;
  const look = () => { const c = own(), ms = c - last; last = c; longest = Math.max(longest, ms); const u = process.cpuUsage(cpu), any = (u.user + u.system) / 1000; cpu = process.cpuUsage(); if (any > 1) all += any; if (on) setImmediate(look); };
  setImmediate(look);
  return () => { on = false; return { longest: Math.round(longest), all: Math.round(all) }; };
}
const wait = (ms: number) => new Promise((r) => realTimeout(r, ms));
const huge = () => ({ elements: Array.from({ length: 30_000 }, (_, i) => ({ type: 'way', id: i + 1, nodes: Array.from({ length: 8 }, (_, k) => i * 8 + k + 1), tags: { highway: 'residential', name: `Sample ${i}` }, geometry: Array.from({ length: 8 }, (_, k) => ({ lat: -34.8 + Math.floor(i / 200) * 0.00033, lon: 138.75 + (i % 200) * 0.0005 + k * 0.00005 })) })) });

/** `directions`: a way is asked for just after setting off, followed, left, and found again. `wanted`: the huge answer comes in the middle, and is needed there and then. `huge`: it was only fetched in case. */
async function driveThenFinish(roads: 'quick' | 'slow' | 'huge' | 'wanted' | 'none', from: number, secs: number, drawn = false, directions = false) {
  jest.resetModules(); require('expo-sqlite').__resetAll(); g.__widgets = 0; g.__signal = roads !== 'none';
  let asked = 0, sent = false;
  const isHuge = roads === 'huge' || roads === 'wanted', text = isHuge ? JSON.stringify(huge()) : '';
  g.fetch = jest.fn(async (url: string, init?: any) => {
    if (!/interpreter/.test(url)) return { ok: true, status: 200, json: async () => ({ address: {} }) };
    asked++;
    if (roads === 'none') throw new Error('Network request failed');
    if (roads === 'slow') await new Promise(() => {});
    const big = isHuge && !sent && /"highway"~"\^\(motorway/.test(decodeURIComponent(String(init?.body))), // the roads, not the places near
       said = big ? text : '{"elements":[]}'; if (big) sent = true;
    return { ok: true, status: 200, text: async () => said, json: async () => JSON.parse(said) };
  });
  const { store } = require('../../state/store') as typeof import('../../state/store'), tracking = require('../tracking') as typeof import('../tracking'), db = await (require('../../data/db') as typeof import('../../data/db')).getDb();
  const { onDriveProgress } = require('../roadPrefetch') as typeof import('../roadPrefetch'), places = require('../places') as typeof import('../places');
  await seedKeenWeek(db as any, store.get().me.id);
  // the widgets have pictures from before (made up), last drawn a little while ago
  if (drawn) for (const [k, v] of [['widgetMaps', { light: 'a', dark: 'b', lightSquare: 'c', darkSquare: 'd' }], ['widgetMapAt', Date.now() - 200_000]]) await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k as string, JSON.stringify(v));
  expect((await tracking.startJourney('driver')).ok).toBe(true);
  const gathers = require('../../core/mapPins').gatherer((v: import('../../core/mapPins').MapView) => { places.cachedPlaces(v.bounds); places.loadInView(v.bounds, v.zoom, gathers.again); }) as import('../../core/mapPins').Gatherer<import('../../core/mapPins').MapView>;
  const off = tracking.onLiveFixes((f) => { // what the open map does with each position (hooks/useLiveTracking.ts, app/(tabs)/index.tsx)
    const p: [number, number] = [f[0].coords.longitude, f[0].coords.latitude], s = store.get().live;
    store.set({ live: { ...s, track: [...s.track, p], fixes: s.fixes + 1, lastFixAt: f[0].timestamp } });
    onDriveProgress(p);
    const box: [number, number, number, number] = [p[0] - 0.02, p[1] - 0.03, p[0] + 0.02, p[1] + 0.03];
    for (let i = 0; i < 120; i++) gathers.settled({ bounds: box, zoom: 14 }, true); // the map comes to rest for every picture it draws, about 60 a second
  });
  // and the street lamps beside the road, as the map is given them (components/MapLamps.tsx): only when one of them changes
  let lamps = 0, most = 0;
  const { watchLamps } = require('../liveLamps') as typeof import('../liveLamps'), lampsOff = watchLamps((x) => { lamps++; most = Math.max(most, x.lamps.filter((l) => l.lit).length); JSON.stringify(x.lamps); });
  // opening the app has already loaded all of this; loading it isn't part of the drive
  for (const m of ['../widgets', '../autoTrack', '../live', '../challenges', '../placeReports', '../recommend', '../closures', '../steps', '../motion', '../placeGallery', '../../core/quality', '../diagnostics', '../incidents']) require(m);
  places.cachedPlaces([138.7, -35, 138.9, -34.8]); await wait(300);
  const roadsKept = async () => (await db.getFirstAsync<{ n: number }>('SELECT MAX(LENGTH(data)) AS n FROM road_tiles'))!.n, before = await roadsKept();
  const R = require('../roadData') as typeof import('../roadData'); let want: Promise<string[]> | null = null, midway = 0, hear: ((x: unknown) => void) | null = null;
  const nav = require('../guidance') as typeof import('../guidance'), P = require('../phoneRoutes') as typeof import('../phoneRoutes'), to: [number, number] = [WEEK.from[0] + 0.03, from + 0.03], seen = { ways: 0, off: 0, said: 0 };
  require('expo-location').watchPositionAsync = async (_: unknown, f: (x: unknown) => void) => { hear = f; return { remove: () => { hear = null; } }; };
  nav.subscribeGuidance(() => { const x = nav.guidance(); if (x) { seen.said = x.lines; if (x.view.phase === 'off') seen.off++; if (x.again === 'new') seen.ways = Math.max(seen.ways, 2); } });
  const done = watch();
  for (let s = 0; s < secs; s += 2) {
    const here = { timestamp: Date.now(), coords: { latitude: from + s * (25 / 110_900), longitude: WEEK.from[0], accuracy: 6, speed: 25, heading: 0 } };
    await g.__tasks.get('rlt-location-recording')({ data: { locations: [here] }, error: null }); (hear as any)?.(here); // directions' own ear, beside the recording's
    await wait(2000 / PHONE);
    if (directions && s === 10) P.phoneProvider.route({ from: [WEEK.from[0], from + s * (25 / 110_900)], to }).then((r) => { seen.ways = 1; nav.startGuidance({ name: 'There', to }, r, { by: P.phoneProvider }); P.streetsBeside(r.line).catch(() => {}); }, () => {});
    if (roads === 'wanted' && sent && !want) want = R.ensureTiles([...R.tilesAround([WEEK.from[0], from + s * (25 / 110_900)], 1200)], undefined, 1, false, R.PRIORITY.now);
  }
  if (isHuge) { await want; midway = await roadsKept(); }
  // Finish is pressed while whatever is still going is going
  if (directions) expect(seen).toEqual({ ways: 2, off: expect.any(Number), said: expect.any(Number) });
  const t0 = process.cpuUsage(), id = await tracking.finishJourney(), c = process.cpuUsage(t0), saved = Math.round((c.user + c.system) / 1000);
  // and its light-up page opens at once (app/lit/[id].tsx): it draws the way from what the map had, and waits for the roads
  const light = require('../tripLight') as typeof import('../tripLight'), line = store.get().live.track;
  expect(light.canLight(line, false)).toBe(true); light.lightNow(id!, line, false); expect(await light.tripLight(id!)).toMatchObject({ wait: 'saving', says: '' }); await light.lightDue();
  // fetched in case: read once the trip is over, and just as gently
  if (roads === 'huge') for (let i = 0; i < 400 && (await roadsKept()) === before; i++) await wait(25);
  const r = { ...done(), saved, asked, widgets: g.__widgets, lamps, litLamps: most };
  if (isHuge) { expect(sent).toBe(true); expect(midway > before).toBe(roads === 'wanted'); expect(await roadsKept()).toBeGreaterThan(before * 3); }
  // they were there all along, and drawn far less often than positions came
  expect(most).toBeGreaterThan(5); expect(lamps).toBeLessThan(secs / 4);
  nav.endGuidance(); lampsOff(); off(); gathers.stop(); stop = true; await wait(300); stop = false;
  expect(id).toBeTruthy();
  expect(await db.getFirstAsync<any>('SELECT status FROM journeys WHERE id = ?', id)).toMatchObject({ status: 'processing' });
  if (process.env.FINISH_BUSY_OUT) fs.appendFileSync(process.env.FINISH_BUSY_OUT, JSON.stringify({ roads, secs, drawn, directions, ...r }) + '\n');
  return r;
}

type Case = [string, Parameters<typeof driveThenFinish>[0], number, number, boolean, boolean?];
const CASES: Case[] = [
  ['a first drive, no widget pictures yet', 'quick', -34.872, 360, false], ['widget pictures due again during it', 'quick', -34.872, 360, true],
  ['directions beside it, a wrong turn included', 'quick', -34.872, 360, false, true],
  ['a slow road server', 'slow', -34.83, 180, true], ['no reception', 'none', -34.83, 180, true],
  ['one huge answer from it, fetched in case', 'huge', -34.83, 180, true], ['one huge answer from it, wanted at once', 'wanted', -34.83, 180, true],
];
/** At most this much of the drive, in hundredths. Reading 30,000 roads is a lot of work whatever is done, so there it may be more. */
const BUSY = { quick: 25, slow: 25, none: 25, huge: 100, wanted: 100 };
const late = async (roads: Case[1], from: number, secs: number, drawn: boolean, directions?: boolean) => {
  const r = await driveThenFinish(roads, from, secs, drawn, directions);
  expect(r.asked).toBeGreaterThan(0); // it really did ask for roads on the way
  // as it would be on the phone: the longest without answering, how much of the drive it was busy, and saving
  const on = { longest: Math.round(r.longest * PHONE), busy: Math.round((r.all * PHONE) / secs / 10), saved: r.saved * PHONE };
  return [on.longest > ANSWER && `no answer for ${on.longest} ms`, on.busy > BUSY[roads] && `busy for ${on.busy}% of the drive`, on.saved > SAVED && `${on.saved} ms to save`].filter(Boolean);
};
test.each(CASES)('Finish answers and saves in time: %s', async (...c) => {
  const [, roads, from, secs, drawn, directions] = c as Case;
  const first = await late(roads, from, secs, drawn, directions);
  if (first.length) expect({ first, again: await late(roads, from, secs, drawn, directions) }).toEqual({ first, again: [] });
});

/**
 * As Kara's phone was: a drive by hand, seven minutes of it with the app behind another, hundreds of places near, and a long
 * quick drive from before still to be matched to its roads. The app is opened, and Finish is pressed: at once, or a minute
 * later. It must answer, save, and go on answering while both trips are worked through. Behind another app no timer runs.
 */
async function awayThenFinish(waited: number) {
  jest.resetModules(); require('expo-sqlite').__resetAll(); g.__signal = true;
  const { AppState } = require('react-native') as any, heard = new Set<(s: string) => void>(), wasAdd = AppState.addEventListener, before = g.setTimeout;
  let front = true, held: [() => void, number][] = [];
  AppState.addEventListener = (_: string, f: (s: string) => void) => { heard.add(f); return { remove: () => heard.delete(f) }; };
  g.setTimeout = (f: () => void, ms = 0, ...a: any[]) => { if (!front) { held.push([() => (f as any)(...a), ms]); return { unref() {} }; } return before(() => (front ? (f as any)(...a) : held.push([() => (f as any)(...a), 0])), ms); };
  const turn = (to: 'active' | 'background') => { AppState.currentState = to; front = to === 'active'; for (const f of [...heard]) f(to); if (front) { const h = held; held = []; for (const [f, ms] of h) g.setTimeout(f, ms); } };
  g.fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => '{"elements":[]}', json: async () => ({ elements: [], address: { town: 'Sample' } }) }));
  try {
    const { store } = require('../../state/store') as typeof import('../../state/store'), T = require('../tracking') as typeof import('../tracking'), P = require('../processing') as typeof import('../processing'), db: any = await (require('../../data/db') as typeof import('../../data/db')).getDb();
    const places = require('../places') as typeof import('../places'), { onDriveProgress } = require('../roadPrefetch') as typeof import('../roadPrefetch'), me = store.get().me.id;
    require('../../services/geocode').pace.ms = 20;
    await seedKeenWeek(db, me);
    const { seedWaitingDrive, seedManyPlaces } = require('../../data/keenWeek') as typeof import('../../data/keenWeek'), drive = (id: string, n: number, at: number) => seedWaitingDrive(db, me, id, n, at);
    await seedManyPlaces(db);
    await drive('small', 30, Date.now() - 9 * 3600_000); await P.processJourney('small', { quiet: true }); // everything is loaded, as on a phone that has been open
    for (const m of ['../widgets', '../autoTrack', '../live', '../challenges', '../placeReports', '../recommend', '../closures', '../steps', '../motion', '../placeGallery', '../../core/quality', '../diagnostics', '../incidents']) require(m);
    await drive('before', 1600, Date.now() - 6 * 3600_000);
    // the database works beside the app on a phone, not in its way as here: its time is taken off
    const D = Object.getPrototypeOf(db); let inDb = 0; const was: Record<string, any> = {};
    for (const k of ['runAsync', 'getAllAsync', 'getFirstAsync', 'execAsync']) { const f = was[k] = D[k]; D[k] = function (this: any, ...a: any[]) { const t = own(); try { return f.apply(this, a); } finally { inDb += own() - t; } }; }
    try {
      expect((await T.startJourney('driver')).ok).toBe(true);
      const gathers = require('../../core/mapPins').gatherer((v: import('../../core/mapPins').MapView) => { places.cachedPlaces(v.bounds); places.loadInView(v.bounds, v.zoom, gathers.again); }) as import('../../core/mapPins').Gatherer<import('../../core/mapPins').MapView>;
      T.onLiveFixes((f) => { if (!front) return; const p: [number, number] = [f[0].coords.longitude, f[0].coords.latitude], s = store.get().live; store.set({ live: { ...s, track: [...s.track, p], fixes: s.fixes + 1, lastFixAt: f[0].timestamp } }); onDriveProgress(p); for (let i = 0; i < 120; i++) gathers.settled({ bounds: [p[0] - 0.05, p[1] - 0.08, p[0] + 0.05, p[1] + 0.08], zoom: 12.5 }, true); }); // as above, and seen from further out
      let n = 0, going = true;
      const gps = (async () => { while (going) { await g.__tasks.get('rlt-location-recording')({ data: { locations: [{ timestamp: Date.now(), coords: { latitude: -34.872 + (n++ * 28) / 110_900, longitude: WEEK.from[0], accuracy: 6, speed: 14, heading: 0 } }] }, error: null }); await wait(2000 / PHONE); } })();
      turn('background'); await wait((7 * 60_000) / PHONE); expect(n).toBeGreaterThan(150);
      let last = own() - inDb, longest = 0, on = true;
      const look = () => { const c = own() - inDb; longest = Math.max(longest, c - last); last = c; if (on) setImmediate(look); };
      setImmediate(look); turn('active');
      T.refreshLive().catch(() => {}); T.finishIfStopped().catch(() => {}); P.processPending().catch(() => {}); // services/bootstrap.ts, on opening
      await wait((waited * 1000) / PHONE);
      const t0 = Date.now(), id = await T.finishJourney(), saved = Date.now() - t0; going = false;
      expect(id).toBeTruthy();
      expect(await P.processJourney(id!, { quiet: true })).toBe('complete');
      const waiting = async () => (await db.getFirstAsync("SELECT COUNT(*) AS n FROM journeys WHERE status <> 'complete'")).n as number;
      for (const end = real() + 25_000; (await waiting()) && real() < end;) await wait(50);
      expect(await waiting()).toBe(0); // the drive from before as well
      on = false; gathers.stop(); await gps;
      expect((await db.getFirstAsync('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBeGreaterThanOrEqual(n - 1);
      return { longest: Math.round(longest * PHONE), saved };
    } finally { Object.assign(D, was); }
  } finally { turn('active'); AppState.addEventListener = wasAdd; g.setTimeout = before; stop = true; await wait(300); stop = false; }
}
test.each([['at once', 0], ['a minute later', 60]])('minutes with the app away, a long drive still waiting, opened, and Finish pressed %s', async (_, waited) => {
  const slow = async () => { const r = await awayThenFinish(waited); if (process.env.FINISH_BUSY_OUT) fs.appendFileSync(process.env.FINISH_BUSY_OUT, JSON.stringify({ away: waited, ...r }) + '\n'); return [r.longest > ANSWER && `no answer for ${r.longest} ms`, r.saved > SAVED && `${r.saved} ms to save`].filter(Boolean); };
  const first = await slow();
  if (first.length) expect({ first, again: await slow() }).toEqual({ first, again: [] });
});
