/**
 * Finish and Save, on a phone like a keen person's after a week (data/keenWeek.ts): the whole of what the app does behind a
 * drive recorded by hand with the app open, home-screen widgets included, which other tests leave out. What is counted is
 * the computer's own time spent on each unbroken piece of work (no press can be answered during one), so a busy computer
 * changes nothing. A phone runs this many times slower; nobody has measured Kara's, so PHONE is a careful guess.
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

const real = Date.now.bind(Date), realTimeout = globalThis.setTimeout, began = real();
let stop = false; // between tests: what the last one left going is dropped
const worker = process.env.JEST_WORKER_ID;
beforeAll(() => {
  // a computer PHONE times quicker than the phone: so its clock runs PHONE times quicker too, and work takes as much of the drive as it would there
  Date.now = () => began + (real() - began) * PHONE;
  g.setTimeout = (f: () => void, ms = 0, ...a: any[]) => (stop ? realTimeout(() => {}, 0) : realTimeout(f, ms / PHONE, ...a));
  delete process.env.JEST_WORKER_ID; // with it, the widgets are never drawn: how this was missed
});
afterAll(() => { process.env.JEST_WORKER_ID = worker; Date.now = real; g.setTimeout = realTimeout; });

/** The longest unbroken piece of work, and all of it, in the computer's own milliseconds. */
function watch() {
  let last = process.cpuUsage(), longest = 0, all = 0, on = true;
  const look = () => { const c = process.cpuUsage(last), ms = (c.user + c.system) / 1000; last = process.cpuUsage(); longest = Math.max(longest, ms); if (ms > 1) all += ms; if (on) setImmediate(look); };
  setImmediate(look);
  return () => { on = false; return { longest: Math.round(longest), all: Math.round(all) }; };
}
const wait = (ms: number) => new Promise((r) => realTimeout(r, ms));
const huge = () => ({ elements: Array.from({ length: 30_000 }, (_, i) => ({ type: 'way', id: i + 1, nodes: Array.from({ length: 8 }, (_, k) => i * 8 + k + 1), tags: { highway: 'residential', name: `Sample ${i}` }, geometry: Array.from({ length: 8 }, (_, k) => ({ lat: -34.8 + Math.floor(i / 200) * 0.00033, lon: 138.75 + (i % 200) * 0.0005 + k * 0.00005 })) })) });

async function driveThenFinish(roads: 'quick' | 'slow' | 'huge' | 'none', from: number, secs: number, drawn = false) {
  jest.resetModules(); require('expo-sqlite').__resetAll(); g.__widgets = 0; g.__signal = roads !== 'none';
  let asked = 0, sent = false;
  const text = roads === 'huge' ? JSON.stringify(huge()) : '';
  g.fetch = jest.fn(async (url: string) => {
    if (!/interpreter/.test(url)) return { ok: true, status: 200, json: async () => ({ address: {} }) };
    asked++;
    if (roads === 'none') throw new Error('Network request failed');
    if (roads === 'slow') await new Promise(() => {});
    const big = roads === 'huge' && !sent; sent = true;
    return { ok: true, status: 200, json: async () => (big ? JSON.parse(text) : { elements: [] }) };
  });
  const { store } = require('../../state/store') as typeof import('../../state/store'), tracking = require('../tracking') as typeof import('../tracking'), db = await (require('../../data/db') as typeof import('../../data/db')).getDb();
  const { onDriveProgress } = require('../roadPrefetch') as typeof import('../roadPrefetch'), places = require('../places') as typeof import('../places');
  await seedKeenWeek(db as any, store.get().me.id);
  // the widgets have pictures from before (made up), last drawn a little while ago
  if (drawn) for (const [k, v] of [['widgetMaps', { light: 'a', dark: 'b', lightSquare: 'c', darkSquare: 'd' }], ['widgetMapAt', Date.now() - 200_000]]) await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k as string, JSON.stringify(v));
  expect((await tracking.startJourney('driver')).ok).toBe(true);
  const off = tracking.onLiveFixes((f) => { // what the open map does with each position (hooks/useLiveTracking.ts, app/(tabs)/index.tsx)
    const p: [number, number] = [f[0].coords.longitude, f[0].coords.latitude], s = store.get().live;
    store.set({ live: { ...s, track: [...s.track, p], fixes: s.fixes + 1, lastFixAt: f[0].timestamp } });
    onDriveProgress(p);
    const box: [number, number, number, number] = [p[0] - 0.02, p[1] - 0.03, p[0] + 0.02, p[1] + 0.03];
    places.cachedPlaces(box); places.loadPlacesFor(box, 14, () => {}).catch(() => {});
  });
  // opening the app has already loaded all of this; loading it isn't part of the drive
  for (const m of ['../widgets', '../autoTrack', '../live', '../challenges', '../placeReports', '../recommend', '../closures', '../steps', '../motion', '../placeGallery', '../../core/quality', '../diagnostics', '../incidents']) require(m);
  places.cachedPlaces([138.7, -35, 138.9, -34.8]); await wait(300);
  const done = watch();
  for (let s = 0; s < secs; s += 2) {
    await g.__tasks.get('rlt-location-recording')({ data: { locations: [{ timestamp: Date.now(), coords: { latitude: from + s * (25 / 110_900), longitude: WEEK.from[0], accuracy: 6, speed: 25, heading: 0 } }] }, error: null });
    await wait(2000 / PHONE);
  }
  // Finish is pressed while whatever is still going is going
  const t0 = process.cpuUsage(), id = await tracking.finishJourney(), c = process.cpuUsage(t0), saved = Math.round((c.user + c.system) / 1000);
  const r = { ...done(), saved, asked, widgets: g.__widgets };
  off(); stop = true; await wait(300); stop = false;
  expect(id).toBeTruthy();
  expect(await db.getFirstAsync<any>('SELECT status FROM journeys WHERE id = ?', id)).toMatchObject({ status: 'processing' });
  if (process.env.FINISH_BUSY_OUT) fs.appendFileSync(process.env.FINISH_BUSY_OUT, JSON.stringify({ roads, secs, drawn, ...r }) + '\n');
  return r;
}

type Case = [string, Parameters<typeof driveThenFinish>[0], number, number, boolean];
const CASES: Case[] = [
  ['a first drive, no widget pictures yet', 'quick', -34.872, 360, false], ['widget pictures due again during it', 'quick', -34.872, 360, true],
  ['a slow road server', 'slow', -34.83, 180, true], ['no reception', 'none', -34.83, 180, true],
];
// known, and not put right: 30,000 roads in one answer are read in one go. When that is mended this says so, and it joins the others
const NOT_YET: Case[] = [['one huge answer from it', 'huge', -34.83, 180, true]];
const inTime = async (_: string, roads: Case[1], from: number, secs: number, drawn: boolean) => {
  const r = await driveThenFinish(roads, from, secs, drawn);
  expect(r.asked).toBeGreaterThan(0); // it really did ask for roads on the way
  // as it would be on the phone: the longest without answering, how much of the drive it was busy, and saving
  const on = { longest: r.longest * PHONE, busy: Math.round((r.all * PHONE) / secs / 10), saved: r.saved * PHONE };
  const late = [on.longest > ANSWER && `no answer for ${on.longest} ms`, on.busy > 25 && `busy for ${on.busy}% of the drive`, on.saved > SAVED && `${on.saved} ms to save`].filter(Boolean);
  expect(late).toEqual([]);
};
test.each(CASES)('Finish answers and saves in time: %s', inTime);
test.failing.each(NOT_YET)('Finish answers and saves in time: %s', inTime);
