/**
 * Android: a hint of movement brings closer looks, and the looks on the way out become the trip's first points,
 * through the real recording service. Nothing listens while recording, paused or off, and a trip started by hand is left alone.
 */
import { m as metres } from '../../core/__tests__/helpers';

const mockQuick: { on: boolean | null; now: { since: number; vehicle: boolean } | null; calmed: number; log: object[] } = { on: null, now: null, calmed: 0, log: [] };
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => true, motionOn: () => true, startMotion: async () => 'ok', stopMotion: async () => {},
  motionEventsRaw: () => '[]', appExitsRaw: () => '[]', endNotice: () => true,
  sensorDayRaw: () => '{"n":41,"most":12}',
  sensorLogRaw: () => JSON.stringify(mockQuick.log),
  quickLooks: (on: boolean) => { mockQuick.on = on; return 'ok'; }, quickNow: () => mockQuick.now, calm: () => { mockQuick.calmed++; mockQuick.now = null; },
}));

jest.mock('../buildInfo', () => ({ appBuildLabel: () => 'test' }));
jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
const at = (x: number, t: number, speed: number | null = null, acc = 30) => { const [longitude, latitude] = metres(x, 0); return { timestamp: t, coords: { latitude, longitude, accuracy: acc, speed, heading: null } }; };
const deliver = (locs: any[]) => g.__tasks.get('rlt-location-recording')({ data: { locations: locs }, error: null });

describe('setting off on Android', () => {
  require('react-native').Platform.OS = 'android';
  const tracking = require('../tracking') as typeof import('../tracking'), auto = require('../autoTrack') as typeof import('../autoTrack');
  const { store } = require('../../state/store') as typeof import('../../state/store'), { getDb, kvGet, kvSet } = require('../../data/db') as typeof import('../../data/db');
  const points = async (id: string) => (await getDb()).getAllAsync<{ t: number; lon: number }>('SELECT t, lon FROM points WHERE journey_id = ? ORDER BY t', id);
  const parkedAt = (t: number, acc?: number) => { const [lon, lat] = metres(0, 0); return kvSet('auto:anchor', { lat, lon, at: t, ...(acc ? { acc } : {}) }); };
  const gone = async () => { await tracking.discardJourney().catch(() => {}); mockQuick.now = null; };

  beforeAll(async () => { g.__loc.started = false; g.__loc.foreground = true; await auto.loadAutoTrack(); await auto.enableAutoTrack(); });
  afterAll(async () => { await new Promise((r) => setTimeout(r, 1500)); });

  test('the phone is asked to say when it moves only while quietly watching', async () => {
    expect(mockQuick.on).toBe(true);
    await auto.pauseAutoTrack('hour');
    expect(mockQuick.on).toBe(false);
    await auto.resumeAutoTrack();
    expect(mockQuick.on).toBe(true);
  });

  test('driving off: the trip begins at the parked place, with the real looks in between, not where it was noticed', async () => {
    const t = Date.now() - 40_000;
    await parkedAt(t - 600_000, 12);
    mockQuick.now = { since: t - 1000, vehicle: false }; mockQuick.log = [{ t: t - 1000, e: 'fired' }, { t: t - 1000, e: 'looks' }];
    await deliver([at(5, t)]); await deliver([at(90, t + 10_000)]);
    expect(store.get().recording).toBeNull();
    await deliver([at(230, t + 20_000)]);
    const rec = store.get().recording!;
    expect(rec.auto?.phase).toBe('checking');
    expect((await points(rec.journeyId)).map((p) => p.t)).toEqual([t, t + 10_000, t + 20_000]);
    expect(rec.startedAt).toBe(t);
    expect(mockQuick.on).toBe(false); // recording: nothing to wait for
    await deliver(Array.from({ length: 5 }, (_, i) => at(260 + i * 42, t + 23_000 + i * 3000, 14, 6)));
    expect(store.get().recording?.auto?.phase).toBe('driving');
    expect(await kvGet(`${auto.START_GAP}${rec.journeyId}`, null)).toBeNull(); // nothing was missed
    await gone();
    expect(mockQuick.on).toBe(true); // watching again
    await new Promise((r) => setTimeout(r, 300));
    expect((await auto.startNotes()).pop()).toMatchObject({ t, by: 'closer look', hint: 'movement sensor', toLook: 1, toPoint: 1, idle: 0, vehicle: null, missed: null, under: 100, sensor: 'ok', activity: true });
    const report = await (require('../preflight') as typeof import('../preflight')).problemReport([]);
    expect(report).toMatch(/noticed by closer look; hint: movement sensor, first look 1 s after it, first point 1 s after it; the sensor felt movement 1 s before the first point; Android hadn’t said “in a vehicle”; missed at the start under 100 m, too little to tell; sensor ok; activity allowed/);
    expect(report).toMatch(/Movement sensor lately:\nIt spoke 41 times in the last 24 hours, at most 12 in one hour\n[-0-9: ]+ the sensor felt movement\n[-0-9: ]+ closer looks on/);
    expect(report).not.toMatch(/\d\.\d{3,}/);
  });

  test('noticed late: how much is missing is kept to be said, and no point is made up for it', async () => {
    const t = Date.now() - 30_000;
    await parkedAt(t - 600_000);
    await deliver([at(1300, t)]);
    const rec = store.get().recording!;
    await deliver(Array.from({ length: 5 }, (_, i) => at(1340 + i * 42, t + 3000 + i * 3000, 14, 6)));
    expect(store.get().recording?.auto?.phase).toBe('driving');
    expect(await kvGet<number>(`${auto.START_GAP}${rec.journeyId}`, 0)).toBeGreaterThan(1250);
    expect((await points(rec.journeyId))[0].t).toBe(t);
    await new Promise((r) => setTimeout(r, 300));
    const n = (await auto.startNotes()).pop()!;
    expect(n).toMatchObject({ t, by: 'slow look', hint: null, missed: null }); // this parked place came without its accuracy (an older version): nothing is claimed
    await gone();
  });

  test('pottering about at home: the closer looks stop and nothing begins', async () => {
    const t = Date.now() - 30_000;
    await parkedAt(t - 600_000);
    mockQuick.now = { since: t - 2000, vehicle: false }; mockQuick.calmed = 0;
    await deliver([at(5, t)]); await deliver([at(20, t + 10_000)]);
    expect(mockQuick.calmed).toBe(1);
    expect(store.get().recording).toBeNull();
  });

  test('a trip started by hand stays the only one, and stays as it was started', async () => {
    const t = Date.now() - 30_000;
    await parkedAt(t - 600_000);
    await tracking.startJourney('passenger');
    await tracking.syncUpdates(); // the phone is told a moment later
    const rec = store.get().recording!;
    expect(mockQuick.on).toBe(false);
    mockQuick.now = { since: t, vehicle: true };
    await deliver([at(5, t)]); await deliver([at(200, t + 10_000)]); await deliver([at(400, t + 20_000)]);
    expect(store.get().recording).toMatchObject({ journeyId: rec.journeyId, role: rec.role });
    expect(store.get().recording?.auto).toBeFalsy();
    expect((await (await getDb()).getFirstAsync<{ n: number }>("SELECT COUNT(*) n FROM journeys WHERE status = 'recording'"))!.n).toBe(1);
    await gone();
  });

  test('the phone is asked for its movement sensor again at a slow look, in case it had refused; never during closer looks', async () => {
    const t = Date.now() - 30_000;
    await parkedAt(t - 600_000);
    mockQuick.on = null;
    await deliver([at(5, t)]);
    expect(mockQuick.on).toBe(true);
    mockQuick.on = null; mockQuick.now = { since: t, vehicle: false };
    await deliver([at(5, t + 2000)]);
    expect(mockQuick.on).toBeNull();
    // Start pressed while the look was being dealt with: the sensor stays off for the recording
    mockQuick.now = null;
    const was = store.get().recording;
    const looking = deliver([at(5, t + 4000)]);
    store.set({ recording: { journeyId: 'x' } as never });
    await looking;
    expect(mockQuick.on).toBeNull();
    store.set({ recording: was });
  });

  test('turned off: nothing waits for movement', async () => {
    await auto.disableAutoTrack();
    expect(mockQuick.on).toBe(false);
  });
});
