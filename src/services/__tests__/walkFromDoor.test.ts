/**
 * Android: leaving on foot by the front door, through the real recording service. The phone's step counter is what
 * notices it, the steps from before the first located place are counted, and the distance is only what was located.
 */
import { gauss, m as metres, rng } from '../../core/__tests__/helpers';

const mockPhone = { ring: [] as { t: number; n: number }[], listening: null as boolean | null, now: null as any, gps: 0, acc: 25, calmed: null as null | (() => void), cb: null as null | ((r: any) => void), first: null as number | null };
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => true, motionOn: () => true, startMotion: async () => 'ok', stopMotion: async () => {},
  motionEventsRaw: () => '[]', appExitsRaw: () => '[]', endNotice: () => true, quickLooks: () => 'ok', quickNow: () => mockPhone.now, calm: () => { if (mockPhone.calmed) mockPhone.calmed(); mockPhone.now = null; },
  closerOnFoot: () => { mockPhone.gps++; }, stepReadings: async () => (mockPhone.listening ? [...mockPhone.ring] : []),
  stepWatch: (on: boolean) => { mockPhone.listening = on; if (!on) mockPhone.ring = []; return 'ok'; },
}));
jest.mock('expo-sensors', () => ({
  Pedometer: {
    isAvailableAsync: async () => true, requestPermissionsAsync: async () => ({ granted: true }), getPermissionsAsync: async () => ({ granted: true }),
    watchStepCount: (cb: any) => { mockPhone.cb = cb; mockPhone.first = null; return { remove: () => { mockPhone.cb = null; } }; },
  },
}), { virtual: true });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
let m: { auto: typeof import('../autoTrack'); store: typeof import('../../state/store').store; db: typeof import('../../data/db'); tracking: typeof import('../tracking') };
let clock: jest.SpyInstance;
const T0 = 1_780_000_000_000, one = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);

beforeEach(async () => {
  require('expo-sqlite').__resetAll(); require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false });
  Object.assign(mockPhone, { ring: [], listening: null, now: null, gps: 0, acc: 25, calmed: null, cb: null, first: null });
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  m = { auto: require('../autoTrack'), store: require('../../state/store').store, db: require('../../data/db'), tracking: require('../tracking') };
  clock = jest.spyOn(Date, 'now').mockImplementation(() => T0);
});
afterEach(async () => { clock.mockRestore(); await new Promise((r) => setTimeout(r, 30)); });
afterAll(() => new Promise((r) => setTimeout(r, 12_500)));

async function ready(o: { walks?: boolean; count?: boolean } = {}) {
  await m.db.kvSet('walk:steps', o.count ?? true);
  await m.db.kvSet('autoTrack', { enabled: true, walks: o.walks ?? true, pausedUntil: null });
  await m.auto.loadAutoTrack();
  await m.auto.ensureWatcher();
  const [lon, lat] = metres(0, 0);
  await m.db.kvSet('auto:anchor', { lat, lon, at: T0 - 600_000 });
  mockPhone.ring = [{ t: T0 - 500_000, n: 7000 }];
}
/** Time goes by: `where` metres along the street, `spm` steps a minute. Looks each 10 s while waiting, GPS each 3 s while recording. */
let total = 7000;
async function live(from: number, secs: number, where: (s: number) => number, spm: number, speed: number | null = null) {
  const r = rng(4);
  for (let s = 1; s <= secs; s++) {
    const t = from + s * 1000; clock.mockImplementation(() => t);
    total += spm / 60;
    if (spm && s % 5 === 0) {
      const n = Math.round(total); if (mockPhone.listening) mockPhone.ring.push({ t, n });
      if (mockPhone.cb) { mockPhone.first ??= n - 1; mockPhone.cb({ steps: n - mockPhone.first, t, total: n }); }
    }
    const rec = m.store.get().recording;
    if (s % (rec ? 3 : 10)) continue;
    const [longitude, latitude] = metres(where(s) + gauss(r) * 2, gauss(r) * 2);
    await g.__tasks.get('rlt-location-recording')({ data: { locations: [{ timestamp: t, coords: { latitude, longitude, accuracy: rec ? 8 : mockPhone.acc, speed: rec ? speed : null, heading: null } }] }, error: null });
  }
  return from + secs * 1000;
}
beforeEach(() => { total = 7000; });

test('a walk is recorded from the door, with every step, and only the distance that was located', async () => {
  await ready();
  expect(mockPhone.listening).toBe(true);
  const back = await live(T0, 480, (s) => (240 - Math.abs(s - 240)) * 1.35, 108); // out and home again
  expect(m.store.get().recording?.activity).toBe('walk');
  const id = m.store.get().recording!.journeyId, first = await one('SELECT * FROM points WHERE journey_id = ? ORDER BY t LIMIT 1', id);
  expect(first.t - T0).toBeLessThanOrEqual(40_000); // before: about 300 m and four minutes on
  await live(back, 700, () => 0, 0);
  expect(m.store.get().recording).toBeNull();
  const j = await one('SELECT * FROM journeys WHERE id = ?', id);
  expect(j.activity).toBe('walk');
  expect(j.started_at).toBe(first.t); // the time is that of the first located place
  expect(Math.abs(j.steps - 864)).toBeLessThanOrEqual(12); // 480 s at 108 a minute, all of it
  expect(await m.db.kvGet(`${m.auto.START_GAP}${id}`, null)).toBeNull(); // under 60 m: nothing worth saying
});

test('the phone in the hand, the app opened on the way: the same walk, from the door', async () => {
  await ready();
  const open = () => Promise.all([m.auto.ensureAutoTrack(), m.auto.checkAutoIdle()]);
  let t = await live(T0, 20, (s) => s * 1.35, 108); await open();
  t = await live(t, 25, (s) => 27 + s * 1.35, 108); await open();
  t = await live(t, 60, (s) => 61 + s * 1.35, 108); await open();
  await live(t, 300, (s) => 142 + s * 1.35, 108);
  const rec = m.store.get().recording!;
  expect(rec.activity).toBe('walk');
  expect((await one('SELECT MIN(t) t FROM points WHERE journey_id = ?', rec.journeyId)).t - T0).toBeLessThanOrEqual(45_000);
  expect((await one('SELECT COUNT(*) n FROM journeys')).n).toBe(1);
  await m.tracking.finishJourney();
  expect(Math.abs((await one('SELECT steps FROM journeys')).steps - 729)).toBeLessThanOrEqual(12);
});

test('step counting turned off: the walk still begins at the door, and no steps are kept', async () => {
  await ready({ count: false });
  const back = await live(T0, 400, (s) => s * 1.35, 108), id = m.store.get().recording!.journeyId;
  await live(back, 700, () => 540, 0);
  expect(await one('SELECT activity, steps FROM journeys WHERE id = ?', id)).toEqual({ activity: 'walk', steps: null });
});

test('walks not wanted, paused, or driving: the step counter isn’t listened to', async () => {
  await ready({ walks: false });
  expect(mockPhone.listening).toBe(false);
  await live(T0, 120, (s) => s * 1.35, 108);
  expect(m.store.get().recording).toBeNull();
  await m.auto.enableAutoTrack('walks');
  expect(mockPhone.listening).toBe(true);
  await m.auto.pauseAutoTrack('hour');
  expect(mockPhone.listening).toBe(false);
  await m.auto.resumeAutoTrack();
  expect(mockPhone.listening).toBe(true);
  await m.tracking.startJourney('driver'); await m.tracking.syncUpdates();
  expect(mockPhone.listening).toBe(false);
  await m.tracking.discardJourney();
});

test('walked to the car, then drove: the drive begins at the car, and nothing is deleted', async () => {
  await ready();
  const car = await live(T0, 115, (s) => s * 1.3, 105), sat = await live(car, 40, () => 150, 0), id = m.store.get().recording!.journeyId;
  await live(sat, 120, (s) => 150 + s * 14, 0, 14);
  const rec = m.store.get().recording!;
  expect(rec).toMatchObject({ journeyId: id, auto: { phase: 'driving' } });
  const j = await one('SELECT * FROM journeys WHERE id = ?', id);
  expect(Math.abs(j.own_from - sat)).toBeLessThanOrEqual(6000);
  expect(j.started_at).toBe(j.own_from); expect(rec.startedAt).toBe(j.own_from);
  expect((await one('SELECT MIN(t) t FROM points WHERE journey_id = ?', id)).t).toBeLessThan(car);
  // the first look was an old place, a kilometre off: leaving that out must not bring the walk back into the drive
  const db = await m.db.getDb(), own = () => one('SELECT own_from, started_at FROM journeys WHERE id = ?', id);
  await db.runAsync('UPDATE points SET lat = lat + 0.01 WHERE journey_id = ? AND t = (SELECT MIN(t) FROM points WHERE journey_id = ?)', id, id);
  await m.tracking.finishJourney();
  expect(await own()).toEqual({ own_from: j.own_from, started_at: j.own_from });
  // the same for a trip put right after the app was closed in the middle of it
  await db.runAsync("UPDATE journeys SET status = 'recording', ended_at = NULL, own_from = ?, started_at = ? WHERE id = ?", j.own_from, j.own_from, id);
  expect((await m.tracking.repairStrandedJourneys()).saved).toBe(1);
  expect(await own()).toEqual({ own_from: j.own_from, started_at: j.own_from });
});

test('only drives wanted: crawling out of a car park has no steps, so all of it stays in the drive', async () => {
  await ready({ walks: false });
  const out = await live(T0, 330, (s) => s * 1.35, 0);
  await live(out, 120, (s) => 445 + s * 12, 0, null);
  const id = m.store.get().recording!.journeyId;
  expect((await one('SELECT own_from FROM journeys WHERE id = ?', id)).own_from).toBeNull();
  await m.tracking.discardJourney();
});

for (const press of ['Finish', 'Discard', null] as const) test(press ? `${press} pressed while the phone is asked for its steps: the trip is left as it was` : 'the same walk and ride with nothing pressed: the start is moved to the ride', async () => {
  await ready({ walks: false });
  const stop = T0 + 330_000, bus = stop + 40_000, steps = require('../steps') as typeof import('../steps');
  const readings = Array.from({ length: 80 }, (_, i) => ({ t: T0 - 60_000 + i * 5000, n: 7000 + Math.round((Math.max(0, Math.min(330, i * 5 - 60)) * 105) / 60) }));
  let pressed: any, asked = 0;
  const look = () => one('SELECT started_at, own_from, ended_at, status FROM journeys');
  const spy = jest.spyOn(steps, 'driveSteps').mockImplementation(async () => {
    if (!asked++ && press) { await (press === 'Finish' ? m.tracking.finishJourney() : m.tracking.discardJourney()); pressed = await look(); }
    return readings;
  });
  await live(T0, 330, (s) => s * 1.35, 105); await live(stop, 40, () => 445, 0);
  const was = await look();
  for (let s = 3; s <= 90 && !asked; s += 3) await live(bus + s * 1000 - 3000, 3, () => 445 + s * 12, 0, 12);
  const now = await look(); spy.mockRestore();
  expect(asked).toBeGreaterThan(0);
  if (!press) { expect(Math.abs(now.own_from - bus)).toBeLessThanOrEqual(6000); expect(m.store.get().recording!.startedAt).toBe(now.own_from); await m.tracking.discardJourney(); return; }
  expect(m.store.get().recording).toBeNull();
  if (press === 'Discard') { expect(now ?? null).toBeNull(); return; }
  expect(pressed).toMatchObject({ started_at: was.started_at, status: 'processing' });
  expect(now).toEqual(pressed);
});

test('on their feet deep in a building away from the car: GPS that can’t answer is given its full time', async () => {
  await ready();
  const spells: number[] = []; let t = T0;
  mockPhone.acc = 900; // no idea where, all day
  const end = () => { if (mockPhone.now) spells.push(Math.round((Date.now() - mockPhone.now.since) / 1000)); mockPhone.now = null; };
  mockPhone.calmed = end;
  for (let k = 0; k < 150; k++) {
    const had = mockPhone.gps;
    t = await live(t, 10, () => 50, 70);
    if (mockPhone.gps > had) mockPhone.now = { since: t, vehicle: false, gps: true };
    else if (mockPhone.now && t - mockPhone.now.since >= 120_000) end();
  }
  expect(mockPhone.gps).toBe(5); // 25 minutes: every five, as before
  expect(spells).toEqual([120, 120, 120, 120, 120]); // cut short, a GPS slow to wake never saw the walk that followed
  expect(m.store.get().recording).toBeNull();
  mockPhone.acc = 25;
});

test('steps about the house: nothing begins', async () => {
  await ready();
  await live(T0, 1200, (s) => 8 * Math.sin(s / 9), 70);
  expect(m.store.get().recording).toBeNull();
  expect((await one('SELECT COUNT(*) n FROM journeys')).n).toBe(0);
});

test('the stopping-place zone notices first: still a walk, with its steps, and the part not seen is said, not drawn', async () => {
  await ready();
  // no looks at all on the way: only the steps know
  for (let s = 5; s <= 200; s += 5) mockPhone.ring.push({ t: T0 + s * 1000, n: 7000 + Math.round(s * 1.8) });
  total = 7360; clock.mockImplementation(() => T0 + 200_000);
  await g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null });
  expect(m.store.get().recording?.auto?.foot).toBeTruthy();
  await live(T0 + 200_000, 240, (s) => 270 + s * 1.35, 108);
  const rec = m.store.get().recording!;
  expect(rec.activity).toBe('walk');
  const gap = await m.db.kvGet<number>(`${m.auto.START_GAP}${rec.journeyId}`, 0);
  expect(gap).toBeGreaterThan(250); expect(gap).toBeLessThan(290);
  expect(await m.db.kvGet<number>(`${m.auto.START_STEPS}${rec.journeyId}`, 0)).toBeGreaterThan(330);
  await m.tracking.finishJourney();
  const j = await one('SELECT * FROM journeys WHERE id = ?', rec.journeyId);
  expect(Math.abs(j.steps - 792)).toBeLessThanOrEqual(15);
  expect((await one('SELECT MIN(t) t FROM points WHERE journey_id = ?', rec.journeyId)).t).toBeGreaterThan(T0 + 200_000); // no place was made up
});
