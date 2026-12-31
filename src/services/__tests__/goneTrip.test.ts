/**
 * A trip deleted while it is still being worked through. Whenever that happens, nothing of it may come back: no roads, no
 * pieces, no stops, no towns, no photos, and nobody is told it was saved. Other trips keep exactly what they had.
 */
const g = globalThis as any;
jest.mock('expo-file-system/legacy', () => { const gone: string[] = []; return { __gone: gone, documentDirectory: '/docs/', getInfoAsync: async () => ({ exists: true, size: 9 }), deleteAsync: async (u: string) => { gone.push(u); }, makeDirectoryAsync: async () => {}, copyAsync: async () => {}, moveAsync: async () => {}, readAsStringAsync: async () => 'AAAA' }; });
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
const dbm = require('../../data/db') as typeof import('../../data/db'), P = require('../processing') as typeof import('../processing');
const S = require('../../state/store') as typeof import('../../state/store'), { store } = S, geocode = require('../geocode') as typeof import('../geocode');
const roads = require('../roadData') as typeof import('../roadData'), M = require('../../core/matcher') as typeof import('../../core/matcher');
const pauses = require('../pauses') as typeof import('../pauses');
const { way, m } = require('../../core/__tests__/helpers') as typeof import('../../core/__tests__/helpers');
jest.setTimeout(60_000);
let db: any, n = 0, onAsk: ((url: string) => Promise<void>) | null = null;
const LONG = 6000, WAYS = Array.from({ length: LONG / 500 }, (_, k) => way(k + 1, Array.from({ length: 11 }, (_, i) => [k * 500 + i * 50, 0] as [number, number]), { nodes: Array.from({ length: 11 }, (_, i) => 1 + k * 10 + i), nm: 'Sample Road' }));
const keep = () => roads.saveTiles(WAYS as any, roads.tilesAlongTrack(Array.from({ length: LONG / 100 + 1 }, (_, i) => m(i * 100, 0))));
beforeAll(async () => {
  db = await dbm.getDb(); geocode.pace.ms = 1;
  g.fetch = jest.fn(async (url: string) => { await onAsk?.(url); return { ok: true, status: 200, json: async () => ({ elements: [], address: { town: `Town ${/lon=([\d.]+)/.exec(url)?.[1] ?? ''}`, state: 'SA' } }), text: async () => '{"elements":[]}' }; });
});
async function trip(to = LONG, activity = 'drive', status = 'processing') {
  const id = `trip${++n}`, t0 = 1_700_000_000_000 + n * 1e7, v = activity === 'walk' ? 1.4 : 10;
  await db.runAsync('INSERT INTO journeys (id, user_id, started_at, ended_at, status, activity, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1)', id, store.get().me.id, t0, t0 + (to / v) * 1000, status, activity);
  for (let i = 0; i * v <= to; i++) { const p = m(i * v, 1); await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, 0, ?, ?, ?, 5, ?, 90)', id, t0 + i * 1000, p[1], p[0], v); }
  return id;
}
const all = async () => ({
  roads: await db.getAllAsync('SELECT piece_id, times, first_journey, last_at FROM explored ORDER BY piece_id'), pieces: await db.getAllAsync('SELECT * FROM journey_pieces ORDER BY 1, 2'),
  towns: await db.getAllAsync('SELECT place FROM place_visits ORDER BY 1'), stops: await db.getAllAsync('SELECT * FROM place_stops'), points: (await db.getFirstAsync('SELECT COUNT(*) AS n FROM points')).n, trips: await db.getAllAsync('SELECT id, status FROM journeys'),
});
const nothing = { roads: [], pieces: [], towns: [], stops: [], points: 0, trips: [] };
beforeEach(async () => { onAsk = null; jest.restoreAllMocks(); geocode.forgetAnswers(); await db.execAsync('DELETE FROM explored; DELETE FROM journey_pieces; DELETE FROM journeys; DELETE FROM points; DELETE FROM place_visits; DELETE FROM place_stops; DELETE FROM pending_deletes; DELETE FROM road_tiles; DELETE FROM kv WHERE k = \'geo:areas\''); roads.resetRoadMemory(); await keep(); store.set({ recording: null, processing: null, toast: null } as any); });
const said = () => /explored|saved|familiar/i.test(JSON.stringify((store.get() as any).toast ?? ''));
/** Works the trip through, with it deleted when `when` calls back; both are waited for. */
async function deletedWhen(id: string, when: (del: () => Promise<void>) => void | (() => void)) {
  let gone: Promise<void> | null = null;
  const off = when(() => (gone ??= P.deleteJourney(id))), r = await P.processJourney(id);
  if (off) off(); expect(gone).not.toBeNull(); await gone;
  return r;
}
const at = (message: RegExp) => (del: () => Promise<void>) => store.subscribe(() => { if (message.test(store.get().processing?.message ?? '')) del(); });

test('deleted before it is begun', async () => {
  const id = await trip(); await P.deleteJourney(id);
  expect(await P.processJourney(id)).toBe('gone'); expect(await all()).toEqual(nothing);
});
test.each([['its distance is known', /^Loading road map/], ['the matching begins', /^Matching/], ['the colouring begins', /^Colouring/], ['it is being named', /^Naming/]])('deleted as %s', async (_, message) => {
  const id = await trip();
  const r = await deletedWhen(id, at(message)), left = await all();
  // the naming can be over before the deleting is: then it was finished first, and everything goes with it as always
  if (/Naming/.test(String(message)) && r === 'complete') return expect({ ...left, towns: [] }).toEqual(nothing);
  expect(r).toBe('gone'); expect(left).toEqual(nothing); expect(said()).toBe(false); expect(store.get().processing).toBeNull();
});
test('deleted while its roads are downloading, and the download carries on or fails', async () => {
  for (const fails of [false, true]) {
    await db.runAsync('DELETE FROM road_tiles'); roads.resetRoadMemory();
    const id = await trip(); let del!: () => Promise<void>;
    const real = jest.spyOn(roads, 'ensureTiles').mockImplementation(async (keys) => { await del(); if (fails) return keys; await keep(); return []; });
    expect(await deletedWhen(id, (d) => { del = d; })).toBe('gone'); real.mockRestore();
    expect(await all()).toEqual(nothing); expect(said()).toBe(false);
  }
});
test('deleted in the middle of the matching: it stops soon after', async () => {
  const id = await trip(), real = M.matchSteps; let steps = 0, after = 0, over = false, del!: () => Promise<void>;
  jest.spyOn(M, 'matchSteps').mockImplementation(function* (...a: Parameters<typeof real>) { const it = real(...a); for (;;) { const r = it.next(); if (r.done) return r.value; if (++steps === 100) del().then(() => { over = true; }); if (over) after++; yield; } } as typeof real);
  expect(await deletedWhen(id, (d) => { del = d; })).toBe('gone');
  expect(after).toBeLessThan(5000); expect(await all()).toEqual(nothing);
});
test('deleted while a town is being asked for: none is written, and no more are asked', async () => {
  const id = await trip(); let asked = 0, del!: () => Promise<void>;
  onAsk = async (u) => { if (/lat=/.test(u) && ++asked === 1) await del(); };
  expect(await deletedWhen(id, (d) => { del = d; })).toBe('gone');
  expect(asked).toBe(1); expect(await all()).toEqual(nothing);
});
test('deleted just after: everything of it goes, as before', async () => {
  const id = await trip(); expect(await P.processJourney(id)).toBe('complete'); expect((await all()).roads.length).toBeGreaterThan(80);
  await P.deleteJourney(id); expect(await all()).toMatchObject({ ...nothing, towns: expect.anything() });
});
test('a walk deleted while its town is asked for', async () => {
  const id = await trip(600, 'walk'); let del!: () => Promise<void>;
  onAsk = async (u) => { if (/lat=/.test(u)) await del(); };
  expect(await deletedWhen(id, (d) => { del = d; })).toBe('gone'); expect(await all()).toEqual(nothing); expect(said()).toBe(false);
});
test('deleted at every pause there is: the trip beside it, on the same road, keeps just what it had', async () => {
  const other = await trip(3000); await P.processJourney(other, { quiet: true });
  await db.runAsync('DELETE FROM place_visits'); const want = await all(); expect(want.roads.length).toBeGreaterThan(40);
  const real = pauses.yieldToUI; let k = 0, count = 0, id = '', gone: Promise<void> | null = null;
  const spies = [jest.spyOn(pauses, 'yieldToUI').mockImplementation(async () => { if (count++ === k) gone = P.deleteJourney(id); await real(); })];
  let tried = 0;
  for (k = 0; k < 40; k++) {
    await db.runAsync('DELETE FROM place_visits'); id = await trip(); count = 0; gone = null; geocode.forgetAnswers(); roads.resetRoadMemory();
    const r = await P.processJourney(id, { quiet: true });
    if (gone) { tried++; await gone; expect(r).toBe('gone'); } else await P.deleteJourney(id);
    await db.runAsync('DELETE FROM place_visits');
    expect(await all()).toEqual({ ...want, roads: want.roads.map((x: any) => ({ ...x, last_at: expect.any(Number) })) });
    if (!gone) break;
  }
  spies.forEach((s) => s.mockRestore()); expect(tried).toBeGreaterThan(1);
});
test('a stop found on the way, once the trip has gone, is not written', async () => {
  const C = require('../challenges') as typeof import('../challenges'), places = require('../places') as typeof import('../places'), id = await trip();
  jest.spyOn(places, 'placesNear').mockImplementation(async () => { await P.deleteJourney(id); return [{ id: 'osm:n1', name: 'Sample Beach', kind: 'beach', lonlat: m(0, 0) }] as any; });
  await C.afterTrip(id, [m(0, 0)], false); expect((await all()).stops).toEqual([]);
});
test('a photo added to a trip that has just gone: its file goes too', async () => {
  const F = require('expo-file-system/legacy'), T = require('../tripPhotos') as typeof import('../tripPhotos'), D = require('../discoveries') as typeof import('../discoveries'), id = await trip();
  jest.spyOn(D, 'keepPhoto').mockImplementation(async () => { await P.deleteJourney(id); return { local: '/docs/photos/late.jpg' }; });
  await T.addTripPhotos(id, ['x']); expect(F.__gone).toContain('/docs/photos/late.jpg');
});
