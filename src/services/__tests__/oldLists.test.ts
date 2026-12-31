/** A page that answers while its list is still an old one: what is pressed is worked out from what is saved now, and nothing of a long trip outlives it. Made-up roads. */
import { straight } from '../../core/bySteps';
import { encodePolyline } from '../../core/geo';
import { roadsSteps, roadsTop } from '../../core/journeyDays';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
const load = () => ({
  trips: require('../tripStories') as typeof import('../tripStories'), pins: require('../pins') as typeof import('../pins'), long: require('../longTrip') as typeof import('../longTrip'), pauses: require('../pauses') as typeof import('../pauses'),
  exp: require('../dataExport') as typeof import('../dataExport'), db: require('../../data/db') as typeof import('../../data/db'), store: (require('../../state/store') as typeof import('../../state/store')).store,
});
const ADL = 'Australia/Adelaide', T = Date.UTC(2027, 5, 4), MIN = 60_000;
let m: ReturnType<typeof load>;
beforeEach(() => { jest.resetModules(); jest.restoreAllMocks(); require('expo-sqlite').__resetAll(); m = load(); });

describe('stops of a trip', () => {
  const found = { id: `found:j1:${T}`, ord: 0, start: T, end: T + 30 * MIN, tz: ADL, lonlat: [138.6, -34.9] as [number, number], name: null, source: 'found' as const, journeyId: 'j1', media: [], kept: false };
  const board = async () => { const b = await m.pins.createBoard({ name: 'By the sea' }); await m.trips.makeTrip(b.id, ADL); return b.id; };
  const rows = async () => (await m.db.getDb()).getAllAsync<any>("SELECT * FROM trip_events WHERE type = 'stop' ORDER BY starts_at");
  const photo = async (b: string, stop: string) => { await (await m.db.getDb()).runAsync("INSERT INTO trip_media (id, board_id, event_id, kind, file, owned, imported_at, ord) VALUES ('p1', ?, ?, 'photo', 'p1.jpg', 0, 1, 1)", b, stop); };

  test('one found in the recording, pressed twice before the page has read it again: one stop, not two', async () => {
    const b = await board(), [x, y] = await Promise.all([m.trips.saveStop(b, found, { name: 'Lunch' }), m.trips.saveStop(b, found, {})]);
    expect(y).toBe(x);
    expect(await rows()).toMatchObject([{ id: x, title: 'Lunch', starts_at: T }]); // and what was written first isn't undone by the second
    await m.trips.saveStop(b, { ...found, id: x, kept: true }, { hidden: true }); // nor by a page that still has the old name
    expect(await rows()).toMatchObject([{ title: 'Lunch', hidden: 1 }]);
    await m.trips.removeEvent(x); // taken away, it is found again as new
    expect(await m.trips.saveStop(b, found, {})).not.toBe(x);
  });
  test('split, and joined, from an old list: the photos put there meanwhile stay', async () => {
    const b = await board(), later = { ...found, id: `found:j1:${T + 60 * MIN}`, start: T + 60 * MIN, end: T + 90 * MIN };
    const second = await m.trips.saveStop(b, later, { name: 'Swim' }); await photo(b, second);
    const one = await m.trips.mergeStops(b, found, later);
    expect(await rows()).toMatchObject([{ id: one, title: 'Swim', starts_at: T, ends_at: T + 90 * MIN }]);
    expect(await (await m.db.getDb()).getFirstAsync('SELECT event_id FROM trip_media')).toEqual({ event_id: one });
    const two = await m.trips.splitStop(b, found, T + 45 * MIN);
    expect(two).not.toBe(one); expect((await rows()).map((r) => [r.starts_at, r.ends_at])).toEqual([[T, T + 45 * MIN], [T + 45 * MIN, T + 90 * MIN]]);
  });
  test('one kept and then given other times: the one found again in its place is a stop of its own', async () => {
    const d = await m.db.getDb(), b = await board(), P: number[][] = []; let t = T, x = 0;
    for (let k = 0; k < 3; k++) { for (let i = 0; i < 180; i++) { t += 10_000; x += 180; P.push([t, x, 18]); } for (let i = 0; i < 180; i++) { t += 10_000; P.push([t, x + Math.sin(i) * 3, 0]); } }
    await d.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, updated_at) VALUES ('w', ?, ?, ?, 'complete', 'driver', 'drive', 90000, 1)", m.store.get().me.id, T, t);
    for (const [at, far, v] of P) await d.runAsync("INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES ('w', 0, ?, -34, ?, 5, ?)", at, 138 + far / 92_000, v);
    await m.trips.addJourneys(b, ['w']);
    const stops = async () => (await m.trips.loadStory(b))!.stops, list = (await stops()).filter((s) => !s.kept);
    expect(list.length).toBeGreaterThan(1);
    for (const f of [list[0], list[list.length - 1]]) {
      const times = { start: f.start! - 25 * MIN, end: f.start! - 20 * MIN }, moved = await m.trips.saveStop(b, f, { name: 'Fuel', ...times });
      const back = (await stops()).find((s) => s.id === f.id)!; expect(back).toMatchObject({ kept: false, start: f.start });
      const left = await m.trips.saveStop(b, back, { hidden: true }); expect(left).not.toBe(moved);
      expect(await m.trips.saveStop(b, back, {})).toBe(left); // and pressed again, that one is the same one
      const now = await stops();
      expect(now.find((s) => s.id === moved)).toMatchObject({ name: 'Fuel', hidden: false, ...times });
      expect(now.find((s) => s.id === left)).toMatchObject({ name: null, hidden: true, start: f.start });
    }
  });
  test('two settings of a trip changed at once: both stay', async () => {
    const b = await board();
    await Promise.all([m.trips.setTrip(b, { stopMin: 20 }), m.trips.setTrip(b, { startedAt: T }), m.trips.setTrip(b, { tz: 'Asia/Makassar' })]);
    expect((await m.trips.loadStory(b))!.info).toMatchObject({ stopMin: 20, startedAt: T, tz: 'Asia/Makassar' });
  });
});

describe('the line kept for a long trip', () => {
  const lines = [Array.from({ length: 900 }, (_, i): [number, number] => [138 + i / 1000, -34 + Math.sin(i / 9) / 300])], trip = { id: 'far', walk: false, route: 'r', lines };
  test('is made once, and never kept when it failed', async () => {
    const steps = jest.spyOn(m.pauses, 'inSteps').mockRejectedValueOnce(new Error('no room'));
    await expect(Promise.all([m.long.leanTrip(trip), m.long.leanTrip(trip)])).rejects.toThrow('no room');
    expect((await m.long.leanTrip(trip))[0].line.length).toBeGreaterThan(2);
    await m.long.leanTrip(trip);
    expect(steps).toHaveBeenCalledTimes(2);
  });
  test('is forgotten when everything is deleted and when the account changes, also one still being made', async () => {
    const steps = jest.spyOn(m.pauses, 'inSteps'), made = () => steps.mock.calls.filter(([what]) => what === 'measuring a trip').length;
    await m.long.leanTrip(trip); expect(made()).toBe(1);
    m.store.set({ me: { ...m.store.get().me, name: 'Robin' } }); await m.long.leanTrip(trip); expect(made()).toBe(1); // only a new name
    m.store.set({ me: { ...m.store.get().me, id: 'somebody else' } }); await m.long.leanTrip(trip); expect(made()).toBe(2);
    const half = m.long.leanTrip({ ...trip, id: 'half' }); expect(made()).toBe(3);
    await m.exp.deleteEverything(); await half;
    await m.long.leanTrip(trip); expect(made()).toBe(4);
    await m.long.leanTrip({ ...trip, id: 'half' }); expect(made()).toBe(5);
    await m.exp.deleteAllJourneys(); await m.long.leanTrip(trip); expect(made()).toBe(6);
  });
});

describe('getting ready', () => {
  test('when it goes wrong, at once or half way, the page is told', async () => {
    const told = (make: () => any) => new Promise((done) => m.long.runSteps(make, (is, failed) => done({ is, failed })));
    expect(await told(() => (function* () { yield; return 7; })())).toEqual({ is: 7, failed: false });
    expect(await told(() => null)).toEqual({ is: null, failed: false });
    expect(await told(() => { throw new Error('at once'); })).toEqual({ is: null, failed: true });
    expect(await told(() => (function* () { yield; throw new Error('half way'); })())).toEqual({ is: null, failed: true });
  });
  test('let go, it says nothing', async () => {
    const say = jest.fn(), stop = m.long.runSteps(() => (function* () { yield; return 1; })(), say); stop();
    await new Promise((r) => setTimeout(r, 40)); expect(say).not.toHaveBeenCalled();
  });
});

describe('the picture at the top of Journeys', () => {
  const row = (route: string | null, status = 'complete') => ({ route, status }), good = encodePolyline([[138, -34], [138.1, -34.05], [138.2, -34]]);
  test('has its place from the start, and keeps it when the roads never come', () => {
    expect(roadsTop(false, [], null)).toBeNull(); // nothing read yet
    expect(roadsTop(true, [row(good)], null)).toBeNull(); // read, still being drawn, or it failed
    expect(roadsTop(true, [row(good)], [])).toBeNull();
    expect(roadsTop(true, [row(good)], [[[1, 2], [3, 4]]])).toHaveLength(1);
    expect(roadsTop(true, [], null)).toEqual([]); // no road yet: the one that is waiting
    expect(roadsTop(true, [row(null, 'processing')], [])).toEqual([]);
  });
  test('one trip that can’t be read doesn’t take the others with it', () => {
    expect(straight(roadsSteps([row('{broken'), row(JSON.stringify([good])), row('[5]')]))).toHaveLength(1);
  });
});
