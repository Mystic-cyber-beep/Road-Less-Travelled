/** After Finish: the trip's own light-up, from what is on the phone; and the lamps on the map while recording. */
import { AppState } from 'react-native';
import { encodePolyline, LonLat, haversine } from '../../core/geo';
import { fmtKm } from '../../core/units';
import { getDb } from '../../data/db';
import { holdNews, news, store, toast } from '../../state/store';
import { watchLamps } from '../liveLamps';
import { canLight, hasPostcard, heardAt, lightDue, lightNow, lightSeen, standingStill, tripLight } from '../tripLight';
import { kvGet } from '../../data/db';
import { m } from '../../core/__tests__/helpers';

(globalThis as any).fetch = jest.fn(async () => { throw new Error('nothing is asked for'); });
const live = { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] as LonLat[] };
const front = (s: string) => { (AppState as any).currentState = s; };
beforeEach(async () => { front('active'); await (await getDb()).runAsync('DELETE FROM journeys'); store.set({ recording: null, live }); });
const block = [...Array(60)].map((_, i) => m(Math.min(i, 30) * 12, Math.max(0, i - 30) * 12));
const save = async (id: string, walk: boolean, route: LonLat[][] | null, ended: number | null = 900_000) => (await getDb()).runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, route, activity, title, updated_at) VALUES (?, ?, 1, ?, 'pending', 'driver', 700, ?, ?, NULL, 1)", id, store.get().me.id, ended, route && JSON.stringify(route.map((l) => encodePolyline(l))), walk ? 'walk' : 'drive');

/** The phone's last positions, up to `ago` seconds back, going at `v`. */
const parked = (v = 0, speed: number | null = 0, ago = 0, acc = 5) => heardAt([10, 8, 6, 4, 2, 0].map((s) => ({ t: Date.now() - (s + ago) * 1000, lon: m(-s * v, 0)[0], lat: m(0, 0)[1], speed, acc })));
beforeEach(() => parked());
test('Finish: it opens only for somebody looking, known to be standing still, and not for a few steps', () => {
  expect(lightNow('a', block, true)).toBe(true); expect(lightNow('a', block, false)).toBe(true);
  expect(lightNow('a', block.slice(0, 6), true)).toBe(false); expect(lightNow('a', [], false)).toBe(false);
  front('background'); expect(lightNow('a', block, true)).toBe(false); front('active');
  // fast a moment ago, also when it was a walk: it may have been left on in the car
  store.set({ live: { ...live, fastAt: Date.now(), lastFixAt: Date.now() } }); expect(lightNow('a', block, false)).toBe(false); expect(lightNow('a', block, true)).toBe(false); store.set({ live });
  parked(1.4, 1.4); expect(lightNow('a', block, false)).toBe(false); expect(lightNow('a', block, true)).toBe(true); // strolling on
  for (const speed of [null, 0]) { parked(8, speed); expect(lightNow('a', block, false)).toBe(false); expect(lightNow('a', block, true)).toBe(false); }
  // not known: nothing lately, a poor signal, no position at all. The way is still kept for its page
  parked(0, 0, 25); expect(lightNow('a', block, false)).toBe(false); parked(0, 0, 0, 60); expect(lightNow('a', block, false)).toBe(false); heardAt([]); expect(lightNow('a', block, false)).toBe(false);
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

test('good news about a trip is kept for its page, dropped in as ever anywhere else, and never lost', () => {
  store.set({ toast: null, news: null });
  news('Achievement unlocked: Early bird', 'trophy'); expect(store.get().toast).toMatchObject({ text: 'Achievement unlocked: Early bird', icon: 'trophy' });
  const release = holdNews(); expect(store.get().toast).toBeNull(); expect(store.get().news).toHaveLength(1); // the one that had just dropped in moves to the page
  news('Adventure complete', 'ribbon'); expect(store.get().toast).toBeNull(); expect(store.get().news!.map((n) => n.text)).toEqual(['Achievement unlocked: Early bird', 'Adventure complete']);
  toast('That didn’t save'); expect(store.get().toast).toMatchObject({ text: 'That didn’t save' }); // anything else is said at once
  const next = holdNews(); release(true); expect(store.get().news).toHaveLength(2); // another page has them now
  next(false); expect(store.get()).toMatchObject({ news: null, toast: { text: 'Achievement unlocked: Early bird\nAdventure complete' } }); // left before it could say them
  const seen = holdNews(); store.set({ toast: null }); seen(true); expect(store.get()).toMatchObject({ news: null, toast: null });
});
describe('about to open by itself: only when it is known that they are standing still', () => {
  const L = require('expo-location'), real = { ...L };
  /** What the phone gives after it is asked: [seconds after, metres along, speed, accuracy]. */
  const ask = async (...p: [number, number, number | null, number?][]) => {
    jest.useFakeTimers(); const removed = jest.fn(), t0 = Date.now(); let tell: (l: any) => void = () => {}, said: boolean | undefined;
    L.getForegroundPermissionsAsync = jest.fn(async () => ({ granted: true })); L.watchPositionAsync = jest.fn(async (_o: any, cb: any) => { tell = cb; return { remove: removed }; });
    standingStill().then((x) => { said = x; }); await jest.advanceTimersByTimeAsync(0);
    for (const [secs, x, speed, accuracy = 5] of p) { const wait = t0 + secs * 1000 - Date.now(); if (wait > 0) await jest.advanceTimersByTimeAsync(wait); tell({ timestamp: t0 + secs * 1000, coords: { longitude: m(x, 0)[0], latitude: m(x, 0)[1], accuracy, speed } }); }
    await jest.advanceTimersByTimeAsync(20_000); expect(removed).toHaveBeenCalledTimes(1); return said;
  };
  afterEach(() => { jest.useRealTimers(); Object.assign(L, real); });
  test('parked, with or without a speed', async () => { expect(await ask([0, 0, 0], [2, 1, 0], [4, 2, 0.2], [6, 1, 0])).toBe(true); expect(await ask([1, 0, null], [3, 1, null], [5, 0, null])).toBe(true); });
  test('the phone answers with a position it had kept, once or again and again: the drive of 31 Dec', async () => { expect(await ask([-20, 0, null], [-20, 0, null])).toBe(false); expect(await ask([0, 0, 0], [0, 0, 0], [0, 0, 0])).toBe(false); expect(await ask([-30, 0, 0], [-25, 0, 0], [-20, 0, 0])).toBe(false); });
  test('nothing comes, or only one', async () => { expect(await ask()).toBe(false); expect(await ask([1, 0, 0])).toBe(false); });
  test('fast; slow in traffic; no speed, or none to speak of, while the place moves on', async () => {
    expect(await ask([0, 0, 12], [2, 24, 12], [4, 48, 12])).toBe(false); expect(await ask([0, 0, 2], [2, 4, 2], [4, 8, 2], [6, 12, 2])).toBe(false);
    for (const speed of [null, 0, 0.3]) for (const v of [3, 5, 10, 25]) expect(await ask(...[0, 2, 4, 6, 8, 10].map((s): [number, number, null | number] => [s, s * v, speed]))).toBe(false);
  });
  test('far apart on a slow phone: too few to know, or plainly moving', async () => { expect(await ask([0, 0, null], [8, 80, null])).toBe(false); expect(await ask([0, 0, 0], [8, 0, 0])).toBe(false); expect(await ask([0, 0, 0], [5, 50, 0], [10, 100, 0])).toBe(false); });
  test('a poor signal', async () => { expect(await ask([0, 0, 0, 60], [2, 0, 0, 60], [4, 0, 0, 60], [6, 0, 0, 60])).toBe(false); });
  test('it moves off while being asked, and it stops', async () => { expect(await ask([0, 0, 0], [2, 0, 0], [3, 8, 4], [5, 20, 0])).toBe(false); });
  test('not allowed to know, or it can’t be asked', async () => {
    L.watchPositionAsync = jest.fn(async () => { throw new Error('off'); }); L.getForegroundPermissionsAsync = jest.fn(async () => ({ granted: false })); expect(await standingStill()).toBe(false); expect(L.watchPositionAsync).not.toHaveBeenCalled();
    L.getForegroundPermissionsAsync = jest.fn(async () => ({ granted: true })); expect(await standingStill()).toBe(false);
  });
});
test('the drive the walkthrough makes (tools/live-test/flows/27-light-up.yaml) is due as soon as it is saved, and has a postcard', async () => {
  const db = await getDb(), now = Date.now(), c: LonLat[] = [[0, 0], [0, 0.014], [0.012, 0.014], [0.012, 0], [-0.001, 0]]; await db.runAsync("DELETE FROM kv WHERE k = 'tripLight'");
  const line = c.slice(1).flatMap((b, i) => [...Array(60)].map((_, k): LonLat => [10.02 + c[i][0] + ((b[0] - c[i][0]) * k) / 60, -29.98 + c[i][1] + ((b[1] - c[i][1]) * k) / 60]));
  await save('loop', false, [line], now - 1000); await db.runAsync("UPDATE journeys SET status = 'complete', distance_m = 5500, new_m = 5500");
  expect(await lightDue(now)).toBe('loop'); expect(await hasPostcard((await tripLight('loop', true))!)).toBe(true);
});
