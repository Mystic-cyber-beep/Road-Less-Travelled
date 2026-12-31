/** After Finish: the trip's own light-up, from what is on the phone; and the lamps on the map while recording. */
import { AppState } from 'react-native';
import { encodePolyline, LonLat, haversine } from '../../core/geo';
import { fmtKm } from '../../core/units';
import { getDb } from '../../data/db';
import { store } from '../../state/store';
import { watchLamps } from '../liveLamps';
import { canLight, hasPostcard, lightDue, lightNow, lightSeen, tripLight } from '../tripLight';
import { kvGet } from '../../data/db';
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

test('it waits for its roads, then says the one number its page and postcard say; no new road is still a good day', async () => {
  const db = await getDb(), now = Date.now(); await db.runAsync("DELETE FROM kv WHERE k IN ('tripLight', 'postcard:asked')");
  await save('n', false, [block], now - 60_000); expect(await tripLight('n')).toMatchObject({ wait: 'saving', says: '' }); expect(await lightDue(now)).toBeNull();
  await db.runAsync("UPDATE journeys SET error = 'Waiting for reception to download road data' WHERE id = 'n'"); expect((await tripLight('n'))!.wait).toBe('reception');
  await db.runAsync("UPDATE journeys SET status = 'complete', distance_m = 7300, new_m = 7900, error = NULL WHERE id = 'n'");
  expect(await tripLight('n')).toMatchObject({ wait: null, says: `${fmtKm(7300)} of new road.`, card: 'n' });
  expect(await hasPostcard((await tripLight('n'))!)).toBe(false); // all of it is close to where it began: its map stays theirs
  const far = [...Array(200)].map((_, i) => m(i * 40, 0)); await db.runAsync("UPDATE journeys SET route = ? WHERE id = 'n'", JSON.stringify([encodePolyline(far)])); expect(await hasPostcard((await tripLight('n'))!)).toBe(true);
  await db.runAsync("UPDATE journeys SET new_m = 0 WHERE id = 'n'"); expect(await tripLight('n')).toMatchObject({ says: `${fmtKm(7300)}. Good to be out there.`, card: null });
});
test('owed once: the last trip only, watched or two days old it isn’t, never a work trip or during another; the postcard isn’t asked about again', async () => {
  const db = await getDb(), now = Date.now(); await db.runAsync("DELETE FROM kv WHERE k IN ('tripLight', 'postcard:asked')");
  await save('o', false, [block], now - 3600_000); await db.runAsync("UPDATE journeys SET status = 'complete'");
  expect(await lightDue(now)).toBe('o'); expect(await lightDue(now + 3 * 86_400_000)).toBeNull();
  store.set({ recording: { journeyId: 'x', state: 'recording' } as any }); expect(await lightDue(now)).toBeNull(); store.set({ recording: null });
  await db.runAsync("UPDATE journeys SET purpose = 'work'"); expect(await lightDue(now)).toBeNull(); await db.runAsync('UPDATE journeys SET purpose = NULL'); expect(await lightDue(now)).toBe('o');
  await lightSeen((await tripLight('o'))!); expect(await lightDue(now)).toBeNull(); expect(await kvGet('postcard:asked', 0)).toBe(now - 3600_000);
  await save('p', false, [block], now - 60_000); expect(await lightDue(now)).toBeNull(); // the newer one isn't ready, and the older one is not brought up again
});

test('there, a walk and home again plays once, when it is over; one part finished by hand means the rest is there to open, not played', async () => {
  const db = await getDb(), now = Date.now(), min = 60_000; await db.runAsync("DELETE FROM kv WHERE k IN ('tripLight', 'postcard:asked')");
  const leg = async (id: string, walk: boolean, line: LonLat[], from: number, to: number, status = 'complete') => { await save(id, walk, [line], now - to * min); await db.runAsync('UPDATE journeys SET started_at = ?, status = ?, distance_m = ? WHERE id = ?', now - from * min, status, walk ? 1200 : 5000, id); };
  const out = [...Array(100)].map((_, i) => m(i * 50, 0)), back = [...out].reverse(), stroll = block.map((p) => [p[0] + 0.05, p[1]] as LonLat);
  await leg('there', false, out, 120, 100); expect(await lightDue(now - 95 * min)).toBeNull(); // perhaps not over yet
  expect(await lightDue(now)).toBe('there');
  await leg('walk', true, stroll, 90, 45); expect(await lightDue(now - 40 * min)).toBeNull();
  await leg('home', false, back, 40, 2, 'processing'); expect(await lightDue(now)).toBeNull();
  await db.runAsync("UPDATE journeys SET status = 'complete'"); expect(await lightDue(now)).toBe('home'); // back where it began: over at once
  const t = (await tripLight('home', true))!;
  expect(t).toMatchObject({ ids: ['there', 'walk', 'home'], name: 'One outing', says: `${fmtKm(10_000)} driven, ${fmtKm(1200)} walked.`, more: false }); expect(t.scene.foot).toEqual([false, true, false]); expect(t.scene.runs!.flat().length).toBeLessThanOrEqual(80);
  expect(await tripLight('walk')).toMatchObject({ ids: ['walk'], more: true });
  await lightSeen((await tripLight('there'))!); expect(await lightDue(now)).toBeNull(); // that part was watched by hand
  await db.runAsync("DELETE FROM kv WHERE k = 'tripLight'"); await lightSeen(t); expect(await lightDue(now)).toBeNull(); expect(await lightDue(now + 60 * min)).toBeNull();
  // a work trip in the middle is never drawn in
  await db.runAsync("UPDATE journeys SET purpose = 'work' WHERE id = 'walk'"); expect((await tripLight('home', true))!.ids).toEqual(['there', 'home']);
});
