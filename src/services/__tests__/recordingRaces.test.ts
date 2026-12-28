/**
 * Samsung, 25 Dec: two journeys started at 12:41 exactly (one "15 km in 0 min"), and two
 * "Recording couldn't start by itself · unknown" entries at the minute a drive was saved.
 * Cause: location batches and start/finish ran side by side. These cases replay that.
 */
import { m as metres } from '../../core/__tests__/helpers';

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));

function fixes(n: number, speed: number, x0: number, t0: number, dt = 3, acc = 6) {
  return Array.from({ length: n }, (_, i) => {
    const [lon, lat] = metres(x0 + i * dt * speed, 0);
    return { timestamp: t0 + i * dt * 1000, coords: { latitude: lat, longitude: lon, accuracy: acc, speed, heading: null } };
  });
}
const task = () => g.__tasks.get('rlt-location-recording');
const batch = (locs: any[]) => task()({ data: { locations: locs }, error: null });

function load() {
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  return {
    tracking: require('../tracking') as typeof import('../tracking'),
    auto: require('../autoTrack') as typeof import('../autoTrack'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
  };
}

describe('recording never starts twice, and a journey covers its own fixes', () => {
  let m: ReturnType<typeof load>;
  const q = async (sql: string, ...a: any[]) => (await m.db.getDb()).getAllAsync<any>(sql, ...a);
  const prompts = () => g.__notifications.filter((n: any) => n.identifier === 'rlt-drive-prompt').length;
  beforeAll(async () => {
    require('expo-sqlite').__resetAll();
    m = load();
    g.__loc.started = false; g.__loc.options = null; g.__loc.geofence = null; g.__loc.foreground = true;
    require('expo-notifications');
    g.__notifications.length = 0;
    await m.auto.loadAutoTrack();
    expect((await m.auto.enableAutoTrack()).ok).toBe(true);
    g.__loc.foreground = false;
  });
  afterAll(async () => { g.__loc.foreground = true; await new Promise((r) => setTimeout(r, 1500)); });

  test('three batches arriving at once start ONE journey, with no false "couldn\'t start"', async () => {
    const t0 = Date.now();
    await batch(fixes(2, 0, 0, t0 - 60_000, 20, 30)); // parked: sets where it is watching from
    await Promise.all([batch(fixes(3, 12, 500, t0, 3, 30)), batch(fixes(3, 12, 620, t0 + 9000, 3, 30)), batch(fixes(3, 12, 740, t0 + 18000, 3, 30))]);
    const open = await q("SELECT id FROM journeys WHERE status = 'recording'");
    expect(open).toHaveLength(1);
    expect(m.store.store.get().recording?.journeyId).toBe(open[0].id);
    const log = (await m.auto.autoLog()).map((x) => x.e);
    expect(log.filter((e) => e === 'checking')).toHaveLength(1);
    expect(log).not.toContain('blocked');
    expect(prompts()).toBe(0);
    // the departure's own measured fixes were kept as the start of the journey (once each)
    const pts = await q('SELECT t FROM points WHERE journey_id = ? ORDER BY t', open[0].id);
    expect(pts.length).toBeGreaterThanOrEqual(3);
    expect(new Set(pts.map((p: any) => p.t)).size).toBe(pts.length);
    const j = (await q('SELECT started_at FROM journeys WHERE id = ?', open[0].id))[0];
    expect(j.started_at).toBe(t0);
  });

  test('pressing Record while a check is pending keeps the same journey (no second row)', async () => {
    const before = m.store.store.get().recording!.journeyId;
    const [a, b] = await Promise.all([m.tracking.startJourney('passenger'), m.tracking.startJourney('passenger')]);
    expect(a.ok && b.ok).toBe(true);
    expect(m.store.store.get().recording?.journeyId).toBe(before);
    expect(m.store.store.get().recording?.auto).toBeUndefined();
    expect(await q("SELECT id FROM journeys WHERE status = 'recording'")).toHaveLength(1);
    expect((await m.auto.autoLog()).map((x) => x.e)).toContain('manual-promoted');
  });

  test('a delayed batch timed before the journey began is kept, and the journey covers it (never 0 min)', async () => {
    const rec = m.store.store.get().recording!;
    const late = fixes(20, 15, -15_000, rec.startedAt - 20 * 60_000, 50); // 15 km, delivered late
    await batch(late);
    await batch(fixes(5, 15, 2000, Date.now(), 3));
    const id = await m.tracking.finishJourney();
    const j = (await q('SELECT started_at, ended_at FROM journeys WHERE id = ?', id))[0];
    expect(j.started_at).toBe(late[0].timestamp);
    expect(j.ended_at - j.started_at).toBeGreaterThan(15 * 60_000);
  });

  test('finishing while fixes keep arriving: saved once, and stale fixes don\'t start a phantom journey', async () => {
    const t0 = Date.now();
    await m.tracking.startJourney('driver');
    await batch(fixes(10, 15, 0, t0, 3));
    const late = fixes(5, 15, 450, t0 + 30_000, 3); // still in flight when it is finished
    await Promise.all([m.tracking.finishJourney(), m.tracking.finishJourney(), batch(late)]);
    expect(m.store.store.get().recording).toBeNull();
    expect(await q("SELECT id FROM journeys WHERE status = 'recording'")).toHaveLength(0);
    // the watcher re-arms from "now"; a batch from the drive that just ended is not a departure
    await new Promise((r) => setTimeout(r, 50));
    await batch(fixes(3, 15, 9000, Date.now() - 8000, 3, 30)); // measured before it re-armed, delivered after
    expect(m.store.store.get().recording).toBeNull();
    expect((await m.auto.autoLog()).filter((x) => x.e === 'blocked')).toHaveLength(0);
  });

  test.each([
    ['driver', 'the drive is noticed first', true], ['driver', 'the choice is pressed first', false],
    ['walk', 'the drive is noticed first', true], ['walk', 'the choice is pressed first', false],
  ] as const)('Start (%s) at the same instant as an automatic drive, no signal: one trip, the chosen kind (%s)', async (choice, _name, driveFirst) => {
    const { openStart, chooseStart, startState } = require('../startTrip') as typeof import('../startTrip');
    const rows = async () => q("SELECT id, activity, role FROM journeys WHERE status = 'recording'");
    expect(await rows()).toHaveLength(0);
    const far = 40_000 + Math.round(Math.random() * 1000), t = Date.now();
    await batch(fixes(2, 0, far, t - 60_000, 20, 30)); // parked somewhere, being watched
    openStart();
    const drive = () => batch(fixes(3, 12, far + 500, t + 500, 3, 30)), press = () => chooseStart(choice);
    const said = driveFirst ? (await Promise.all([drive(), press()]))[1] : (await Promise.all([press(), drive()]))[0];
    expect(said).toBe(true);
    expect(startState()).toMatchObject({ open: false, choice: null, problem: null });
    const open = await rows();
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ activity: choice === 'walk' ? 'walk' : 'drive', role: choice === 'walk' ? 'passenger' : 'driver' });
    const rec = m.store.store.get().recording!;
    expect(rec.journeyId).toBe(open[0].id);
    expect(rec.auto).toBeUndefined(); // theirs now: it won't be dropped as "not a drive"
    expect(prompts()).toBe(0);
    await m.tracking.finishJourney();
    expect(await rows()).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 50));
  });

  test('a real Android refusal is still reported (once), not hidden as "busy"', async () => {
    g.__loc.started = false; // the watcher was killed: Android refuses to start from the background
    const r = await m.tracking.startAutoCheck(require('../../core/driveDetect').newDetectState(Date.now()), 'driver');
    expect(r).toBe('failed');
    expect(m.tracking.lastStartError).toMatch(/Android blocked/);
    expect(await q("SELECT id FROM journeys WHERE status = 'recording'")).toHaveLength(0);
    g.__loc.foreground = true;
    await m.auto.ensureAutoTrack();
    g.__loc.foreground = false;
  });

  test('existing 0-minute journeys are widened to their own fixes, reversibly; overlaps are only counted', async () => {
    const d = await m.db.getDb();
    const me = m.store.store.get().me.id;
    const t = Date.now() - 3 * 3600_000;
    await d.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, updated_at) VALUES ('zero', ?, ?, ?, 'done', 0)", me, t, t);
    for (let i = 0; i < 10; i++) await d.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 0, ?, ?, ?)', 'zero', t - (10 - i) * 120_000, -35, 138.5 + i * 0.01);
    await d.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, updated_at) VALUES ('twin', ?, ?, ?, 'done', 0)", me, t - 1000_000, t + 600_000);
    const r = await m.tracking.repairJourneyTimes();
    expect(r.fixed).toBe(1);
    expect(r.overlapping).toBeGreaterThanOrEqual(1);
    const z = (await q("SELECT started_at, ended_at FROM journeys WHERE id = 'zero'"))[0];
    expect(z.ended_at - z.started_at).toBe(20 * 60_000); // first fix 20 min before the recorded start
    expect(await q("SELECT id FROM journeys WHERE id = 'twin'")).toHaveLength(1); // never merged or deleted
    expect((await q("SELECT COUNT(*) n FROM points WHERE journey_id = 'zero'"))[0].n).toBe(10);
    expect(await m.tracking.undoJourneyTimeRepair()).toBe(1);
    expect((await q("SELECT started_at, ended_at FROM journeys WHERE id = 'zero'"))[0]).toEqual({ started_at: t, ended_at: t });
  });
});
