import { DEFAULT_PREFS, OutingCandidate, buildOutings } from '../../core/outings';

const home: [number, number] = [138.60, -34.92];
const P = (id: string, kind: any, name: string, lonlat: [number, number], extra: any = {}): OutingCandidate =>
  ({ id, kind, name, lonlat, source: 'osm', info: {}, exploredKmNear: 0, ...extra });

test('save an outing, adjust it, and a trip that ends at the destination completes it', async () => {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  const o = require('../outings') as typeof import('../outings');
  const { getDb } = require('../../data/db') as typeof import('../../data/db');
  const { store } = require('../../state/store') as typeof import('../../state/store');
  const plan = buildOutings(home, [
    P('falls', 'waterfall', 'Morialta Falls', [138.715, -34.897], { wikipedia: 'en:Morialta Conservation Park' }),
    P('pic', 'picnic', 'Black Hill picnic ground', [138.67, -34.905], { info: { description: 'Shady tables by the creek.' } }),
  ], { ...DEFAULT_PREFS, interests: ['water'] }, 1, 5).outings[0];
  expect(plan.stops.map((s) => s.place.id)).toEqual(['pic', 'falls']);

  const s = await o.saveOuting(home, plan);
  expect((await o.saveOuting(home, plan)).id).toBe(s.id); // saving twice doesn't duplicate

  await o.moveStop(s.id, 'falls', -1);
  let cur = (await o.savedOutings())[0];
  expect(cur.outing.stops.map((x) => x.place.id)).toEqual(['falls', 'pic']);
  expect(cur.outing.totalMin).toBe(cur.outing.driveMin + cur.outing.visitMin + cur.outing.allowanceMin!);

  await o.skipStop(s.id, 'falls'); // the destination can't be skipped
  await o.skipStop(s.id, 'pic');
  cur = (await o.savedOutings())[0];
  expect(cur.outing.stops.map((x) => x.place.id)).toEqual(['falls']);
  expect(cur.outing.totalMin).toBeLessThan(plan.totalMin);

  // a recorded drive ends 120 m from the falls, after the outing was saved
  const db = await getDb();
  await db.runAsync('INSERT INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    store.get().me.id, 'osm:other-id', 'waterfall', 'Morialta Falls', Date.now() + 1000, 'j1', -34.8975, 138.7155);
  expect(await o.checkOutings(false)).toEqual(['Morialta Falls']);
  cur = (await o.savedOutings())[0];
  expect(cur.completedAt).toBeTruthy();
  expect(cur.visited.falls).toBeTruthy();
  expect(await o.checkOutings(false)).toEqual([]); // announced once
  expect(cur.trips).toEqual(['j1']);
  // the falls are now in Discoveries as Been there, privately
  const { listDiscoveries } = require('../discoveries') as typeof import('../discoveries');
  const d = (await listDiscoveries()).filter((x) => x.mine);
  expect(d.map((x) => [x.title, !!x.wish, x.shared])).toEqual([['Morialta Falls', false, false]]);

  await o.deleteOuting(s.id);
  expect(await o.savedOutings()).toEqual([]);
});

test('a stop visited before the outing was planned does not count', async () => {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  const o = require('../outings') as typeof import('../outings');
  const { getDb } = require('../../data/db') as typeof import('../../data/db');
  const { store } = require('../../state/store') as typeof import('../../state/store');
  const plan = buildOutings(home, [P('falls', 'waterfall', 'Morialta Falls', [138.715, -34.897], { wikipedia: 'en:X' })], { ...DEFAULT_PREFS }, 1, 5).outings[0];
  const db = await getDb();
  await db.runAsync('INSERT INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    store.get().me.id, 'falls', 'waterfall', 'Morialta Falls', Date.now() - 86_400_000, 'old', -34.897, 138.715);
  await o.saveOuting(home, plan);
  expect(await o.checkOutings(false)).toEqual([]);
});

test('ticking the destination by hand completes it; a wishlist place moves to Been there', async () => {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  const o = require('../outings') as typeof import('../outings');
  const disc = require('../discoveries') as typeof import('../discoveries');
  const plan = buildOutings(home, [
    P('falls', 'waterfall', 'Morialta Falls', [138.715, -34.897], { wikipedia: 'en:X' }),
    P('pic', 'picnic', 'Black Hill picnic ground', [138.67, -34.905], { info: { description: 'Tables.' } }),
  ], { ...DEFAULT_PREFS }, 1, 5).outings[0];
  const wishId = await disc.saveDiscovery({ title: 'The falls', note: 'want to see these', category: 'waterfall', lat: -34.8971, lon: 138.7151, visited_at: 0, photos: [], shared: false, wish: true });
  const s = await o.saveOuting(home, plan);
  await o.markVisited(s.id, 'pic', true);
  expect((await o.savedOutings())[0].completedAt).toBeFalsy();
  await o.markVisited(s.id, 'falls', true);
  expect((await o.savedOutings())[0].completedAt).toBeTruthy();
  const d = (await disc.listDiscoveries()).filter((x) => x.mine);
  expect(d).toHaveLength(2);
  const falls = d.find((x) => x.id === wishId)!;
  expect(falls.wish).toBeFalsy();
  expect(falls.title).toBe('The falls'); // your own name and note are kept
  expect(falls.note).toBe('want to see these');
});

test('an outing saved before the time scale keeps working: adjust it, and nothing is lost', async () => {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  const o = require('../outings') as typeof import('../outings');
  const { kvSet, kvGet } = require('../../data/db') as typeof import('../../data/db');
  const fresh = buildOutings(home, [
    P('falls', 'waterfall', 'Morialta Falls', [138.715, -34.897], { wikipedia: 'en:Morialta Conservation Park' }),
    P('pic', 'picnic', 'Black Hill picnic ground', [138.67, -34.905], { info: { description: 'Shady tables by the creek.' } }),
  ], { ...DEFAULT_PREFS, time: 'half' }, 1, 5).outings[0];
  // the shape an older build saved: no allowance, no budget, total = driving + visits
  const { allowanceMin, budgetMin, ...rest } = fresh;
  const old = { ...rest, totalMin: fresh.driveMin + fresh.visitMin };
  await kvSet('outings:saved', [{ id: 'old@1', savedAt: 1, from: home, outing: old, visited: { pic: 5 } }]);
  // and the old planner choice
  await kvSet('outings:prefs', { time: 'day', interests: ['water'], effort: 'easy', stepFree: false, sealedOnly: false, newRoads: true });

  let cur = (await o.savedOutings())[0];
  expect(cur.outing.stops.map((x) => x.place.id)).toEqual(['pic', 'falls']);
  await o.skipStop('old@1', 'pic');
  cur = (await o.savedOutings())[0];
  expect(cur.outing.stops.map((x) => x.place.id)).toEqual(['falls']);
  expect(cur.outing.totalMin).toBe(cur.outing.driveMin + cur.outing.visitMin + cur.outing.allowanceMin!);
  expect(cur.visited).toEqual({ pic: 5 }); // what you ticked off stays
  expect(cur.outing.budgetMin).toBeUndefined();

  const { normalizePrefs } = require('../../core/outings') as typeof import('../../core/outings');
  const prefs = normalizePrefs(await kvGet<any>('outings:prefs', null));
  expect(prefs).toMatchObject({ minutes: 480, time: 'day', interests: ['water'], effort: 'easy' });
});
