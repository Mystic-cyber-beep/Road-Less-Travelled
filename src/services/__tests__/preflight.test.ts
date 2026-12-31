/** The one readiness check and the shareable report, with a phone that refuses, lies low or doesn't answer. */
const never = () => new Promise<any>(() => {});
const bat = { opt: false, saver: false };
jest.mock('expo-battery', () => ({ isBatteryOptimizationEnabledAsync: async () => bat.opt, isLowPowerModeEnabledAsync: async () => bat.saver }), { virtual: true });
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.116', extra: { buildNumber: 116, commit: 'abcdef0' } } } }), { virtual: true });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.setTimeout(30_000);

const FS = require('expo-file-system/legacy');
const L = require('expo-location');
const P = require('../preflight') as typeof import('../preflight');
const I = require('../incidents') as typeof import('../incidents');
const db = require('../../data/db') as typeof import('../../data/db');
const g = globalThis as any;
const real = { ...L };
const get = async (k: string) => (await P.preflight()).find((c) => c.key === k);

beforeEach(() => {
  bat.opt = false; bat.saver = false;
  g.__loc.foreground = true;
  Object.assign(L, real);
  FS.getFreeDiskStorageAsync = async () => 20e9;
});

test('a phone that is set up is ready', async () => {
  const c = await P.preflight();
  expect(c.filter((x) => x.state === 'fix')).toEqual([]);
  expect(c.find((x) => x.key === 'saving')!.state).toBe('ok');
  expect(P.verdict(c).state).not.toBe('not-ready');
});
test('storage: plenty, low, nearly full, unknown', async () => {
  expect(P.spaceCheck(20e9)).toMatchObject({ state: 'ok', text: '20 GB free' });
  expect(P.spaceCheck(300e6).state).toBe('warn');
  expect(P.spaceCheck(40e6)).toMatchObject({ state: 'fix', fix: 'storage' });
  expect(P.spaceCheck(undefined).state).toBe('unknown');
  FS.getFreeDiskStorageAsync = async () => 40e6;
  expect(P.verdict(await P.preflight()).state).toBe('not-ready');
});
test('battery restrictions are read from the phone, as a risk', async () => {
  expect((await get('battery'))!.state).toBe('ok');
  bat.opt = true;
  expect(await get('battery')).toMatchObject({ state: 'warn', fix: 'battery' });
});
test('no permission: not ready, with something to press', async () => {
  L.getForegroundPermissionsAsync = async () => ({ granted: false, status: 'denied' });
  expect(await get('location')).toMatchObject({ state: 'fix', fix: 'permissions' });
});
test('services that never answer are "unknown", not fine, and the check still finishes', async () => {
  L.getForegroundPermissionsAsync = never; L.hasServicesEnabledAsync = never; FS.getFreeDiskStorageAsync = never;
  const t = Date.now();
  const c = await P.preflight();
  expect(Date.now() - t).toBeLessThan(9000);
  for (const k of ['services', 'location', 'precise', 'space']) expect(c.find((x) => x.key === k)!.state).toBe('unknown');
  expect(P.verdict(c).state).toBe('risk');
});

test('a test save that is only slow is "unknown", not a fault; one that is refused is a fault', async () => {
  const d: any = await db.getDb();
  const run = d.runAsync;
  try {
    d.runAsync = never;
    const slow = await P.preflight();
    expect(slow.find((x) => x.key === 'saving')!.state).toBe('unknown');
    expect(P.verdict(slow).state).toBe('risk');
    d.runAsync = async () => { throw new Error('database or disk is full'); };
    expect(await get('saving')).toMatchObject({ state: 'fix', fix: 'storage' });
  } finally { d.runAsync = run; }
  expect((await get('saving'))!.state).toBe('ok');
});

test('the report holds events, times and fixed categories: never places, links, ids or raw errors', async () => {
  const secret = 'near -34.92861,138.59994 https://x.example/a?token=1 kara@example.com 3f2b1c9e-1111-4222-8333-444455556666 /data/user/0/app/file';
  I.note('finish-failed', { ms: 1234, d: I.faultKind(new Error(`SQLITE_FULL: ${secret}`)) });
  I.note('start-failed', { d: I.faultKind(new Error(secret)) });
  I.note('postcard-failed', { d: I.faultKind(new Error(secret)) });
  await require('../autoTrack').logAuto('blocked', secret);
  const r = await P.problemReport();
  expect(r).toContain('Trip couldn’t be saved (it kept recording) (phone storage full) · 1.2 s');
  expect(r).toContain('Couldn’t tell whether a trip has a postcard (');
  expect(r).toContain('1.0.116');
  for (const bad of ['34.92', '138.59', 'x.example', 'kara', '3f2b1c9e', '/data/']) expect(r).not.toContain(bad);
  expect(I.redact(secret)).toBe('near [number],[number] [link] [email] [id] [file]');
});
test('roads left behind by trips deleted in earlier versions are counted, and only counted', async () => {
  const d = await db.getDb(), line = async () => /Road records left from deleted trips: (\d+)/.exec(await P.problemReport([]))?.[1];
  await d.execAsync("INSERT INTO journeys (id, user_id, started_at, status, updated_at) VALUES ('here', 'local', 1, 'complete', 1); INSERT INTO journey_pieces (journey_id, piece_id) VALUES ('here', 'a')");
  expect(await line()).toBe('0');
  await d.execAsync("INSERT INTO journey_pieces (journey_id, piece_id) VALUES ('was', 'a'), ('was', 'b'), ('too', 'a')");
  expect(await line()).toBe('3');
  expect(await d.getFirstAsync('SELECT COUNT(*) AS n FROM journey_pieces')).toEqual({ n: 4 });
});
test('the log is bounded, and survives storage failing for a while', async () => {
  for (let i = 0; i < 200; i++) I.note('opened');
  expect((await I.incidents()).length).toBeLessThanOrEqual(80);
  const d: any = await db.getDb();
  const run = d.runAsync;
  d.runAsync = async () => { throw new Error('database or disk is full'); };
  I.note('storage-low');
  expect((await I.incidents()).at(-1)!.e).toBe('storage-low');
  d.runAsync = run;
  I.note('opened');
  expect((await I.incidents()).slice(-2).map((x) => x.e)).toEqual(['storage-low', 'opened']);
});

test('just switched on: "not watching yet" is looked at again, and is fine once the phone has begun', async () => {
  const { store } = require('../../state/store') as typeof import('../../state/store');
  const was = store.get().autoTrack, started = L.hasStartedLocationUpdatesAsync;
  try {
    store.set({ autoTrack: { ...was, enabled: true } });
    L.hasStartedLocationUpdatesAsync = async () => false;
    const at = await P.preflight();
    expect(P.verdict(at).state).toBe('not-ready');
    expect(P.settling(at)).toEqual({ saving: false, watching: true });
    L.hasStartedLocationUpdatesAsync = async () => true;
    const then = await P.preflight();
    expect(P.settling(then)).toEqual({ saving: false, watching: false });
    expect(P.verdict(then).state).not.toBe('not-ready');
  } finally { store.set({ autoTrack: was }); L.hasStartedLocationUpdatesAsync = started; }
});
