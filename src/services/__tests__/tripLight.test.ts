/** After Finish: the trip's own light-up, from what is on the phone; and the lamps on the map while recording. */
import { AppState } from 'react-native';
import { encodePolyline, LonLat, haversine } from '../../core/geo';
import { getDb } from '../../data/db';
import { store } from '../../state/store';
import { watchLamps } from '../liveLamps';
import { canLight, lightNow, tripLight } from '../tripLight';
import { m } from '../../core/__tests__/helpers';

(globalThis as any).fetch = jest.fn(async () => { throw new Error('nothing is asked for'); });
const live = { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] as LonLat[] };
const front = (s: string) => { (AppState as any).currentState = s; };
beforeEach(async () => { front('active'); await (await getDb()).runAsync('DELETE FROM journeys'); store.set({ recording: null, live }); });
const block = [...Array(60)].map((_, i) => m(Math.min(i, 30) * 12, Math.max(0, i - 30) * 12));
const save = async (id: string, walk: boolean, route: LonLat[][] | null, ended: number | null = 900_000) => (await getDb()).runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, route, activity, title, updated_at) VALUES (?, ?, 1, ?, 'pending', 'driver', 700, ?, ?, NULL, 1)", id, store.get().me.id, ended, route && JSON.stringify(route.map((l) => encodePolyline(l))), walk ? 'walk' : 'drive');

test('it opens only for somebody looking, never with the car still moving, and not for a few steps', () => {
  expect(lightNow('a', block, true)).toBe(true);
  expect(lightNow('a', block.slice(0, 6), true)).toBe(false); expect(lightNow('a', [], false)).toBe(false);
  front('background'); expect(lightNow('a', block, true)).toBe(false); front('active');
  store.set({ live: { ...live, fastAt: Date.now(), lastFixAt: Date.now() } }); expect(lightNow('a', block, false)).toBe(false); expect(lightNow('a', block, true)).toBe(true);
});
test('from the saved route, or from what the map showed when it hasn’t been worked through yet; a recording that isn’t over has none', async () => {
  await save('a', true, [block]); const a = (await tripLight('a'))!;
  expect(a.scene.mode).toBe('walk'); expect(a.scene.runs!.flat().length).toBeLessThanOrEqual(80); expect(a.scene.dim).toEqual([]);
  await save('b', false, null); expect(await tripLight('b')).toBeNull(); expect(lightNow('b', block, false)).toBe(true); expect((await tripLight('b'))!.scene.mode).toBe('drive');
  await save('c', true, [block], null); expect(await tripLight('c')).toBeNull(); expect(await tripLight('gone')).toBeNull();
});
test('no line is drawn over a hole, and a huge trip stays a small drawing', async () => {
  await save('h', false, null); const far = block.map((p) => [p[0] + 0.1, p[1]] as LonLat);
  lightNow('h', [...block, ...far], false); expect((await tripLight('h'))!.scene.runs).toHaveLength(2);
  const big = [...Array(9000)].map((_, i) => m(i * 40, Math.sin(i / 7) * 900)); await save('big', false, [big]); expect((await tripLight('big'))!.scene.runs!.flat().length).toBeLessThanOrEqual(80); expect(canLight(big, false)).toBe(true);
});
test('in a pocket no lamp is worked out; back in front they are lit along the way gone; not on the map, nothing', async () => {
  let n = 0, lamps: any[] = []; const at = (k: number) => store.set({ live: { ...live, speed: 1.3, track: [...Array(k)].map((_, i) => m(i * 4, 0)) } });
  store.set({ recording: { journeyId: 'w', state: 'recording', seg: 0, startedAt: 1, role: 'passenger', activity: 'walk', stop: {} } as any });
  const stop = watchLamps((r) => { n++; lamps = r.lamps; });
  front('background'); for (let k = 2; k < 200; k++) at(k); expect(n).toBe(0);
  front('active'); at(200); expect(n).toBe(1); expect(lamps.length).toBeGreaterThan(5); expect(lamps.every((l) => l.lit)).toBe(true);
  for (let i = 1; i < lamps.length; i++) expect(haversine(lamps[i - 1].p, lamps[i].p)).toBeGreaterThan(60);
  for (let k = 201; k < 240; k++) at(k); expect(n).toBeLessThanOrEqual(4);
  stop(); const was = n; for (let k = 240; k < 400; k++) at(k); expect(n).toBe(was);
});
