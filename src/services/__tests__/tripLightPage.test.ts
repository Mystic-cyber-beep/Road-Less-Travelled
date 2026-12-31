/**
 * What a trip's light-up page is given to draw. The lamps begin as soon as it has a finished trip, so everything has to be there by
 * then: on a practice phone the streets round about were still being worked out, twice over, just as the lights began, and the app stood still for 1.3 seconds.
 */
import { AppState } from 'react-native';
import { encodePolyline, LonLat } from '../../core/geo';
import { getDb } from '../../data/db';
import { store } from '../../state/store';
import * as roads from '../roadData';
import { squareWays } from '../../data/keenWeek';
import { TripLight, watchTripLight } from '../tripLight';

(globalThis as any).fetch = jest.fn(async () => { throw new Error('nothing is asked for'); });
const at: LonLat = [138.602, -34.902], way = [...Array(40)].map((_, i) => [at[0] + i * 0.0001, at[1]] as LonLat);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const status = async (s: string) => (await getDb()).runAsync("UPDATE journeys SET status = ? WHERE id = 'w'", s);
let loads: jest.SpyInstance;
beforeEach(async () => {
  (AppState as any).currentState = 'active';
  const db = await getDb(); for (const t of ['journeys', 'road_tiles', 'explored']) await db.runAsync(`DELETE FROM ${t}`);
  roads.resetRoadMemory();
  for (const k of roads.tilesAround(at, 1500)) { const [x, y] = k.split('_').map(Number); await db.runAsync('INSERT INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', k, Date.now(), JSON.stringify(squareWays(x, y, 'Lantern Street'))); }
  await db.runAsync("INSERT INTO journeys (id, user_id, title, started_at, ended_at, status, role, activity, distance_m, route, updated_at) VALUES ('w', ?, 'A walk', 1000, 900000, 'processing', 'passenger', 'walk', 370, ?, 1)", store.get().me.id, JSON.stringify([encodePolyline(way)]));
  loads = jest.spyOn(roads, 'loadNetwork');
});
afterEach(() => jest.restoreAllMocks());

test('waiting is shown at once; the finished trip comes once, with its streets, and nothing is worked out after it', async () => {
  const got: (TripLight | null)[] = [], w = watchTripLight('w', false, (t) => got.push(t));
  await w.look();
  expect(got).toHaveLength(1); expect(got[0]).toMatchObject({ wait: 'saving' }); expect(got[0]!.scene.dim).toEqual([]); expect(loads).not.toHaveBeenCalled();
  await status('complete');
  await Promise.all([w.look(), w.look()]); // saving a trip says so more than once
  await w.look();
  expect(got).toHaveLength(2); expect(got[1]).toMatchObject({ wait: null, streets: 'there' }); expect(got[0]!.streets).toBeUndefined(); expect(got[1]!.scene.dim.length).toBeGreaterThan(3); expect(loads).toHaveBeenCalledTimes(1);
});
test('streets that take too long are left out, and no longer worked on once the lamps have begun', async () => {
  await status('complete');
  let left = 0;
  loads.mockImplementation(async () => { await wait(200); return { get pieces() { left++; return []; } }; });
  const got: (TripLight | null)[] = [], w = watchTripLight('w', false, (t) => got.push(t), 40);
  await w.look(); expect(got).toHaveLength(1); expect(got[0]!.streets).toBe('given up'); expect(loads.mock.calls[0][1]()).toBe(true); expect(got[0]!.scene.dim).toEqual([]);
  await wait(300); expect(got).toHaveLength(1); expect(left).toBe(0);
});
test('gone, or closed: nothing more is said', async () => {
  const got: (TripLight | null)[] = [], w = watchTripLight('gone', false, (t) => got.push(t));
  await w.look(); expect(got).toEqual([null]);
  await status('complete'); const x = watchTripLight('w', false, (t) => got.push(t)), l = x.look(); x.stop(); await l; expect(got).toHaveLength(1);
});
test('a road map nobody wants any more is stopped part way', async () => {
  const keys = roads.tilesAround(at, 1500), all = (await roads.loadNetwork(keys)).pieces.length; let n = 0;
  roads.resetRoadMemory(); expect((await roads.loadNetwork(keys, () => ++n > 3)).pieces.length).toBeLessThan(all / 2);
});
