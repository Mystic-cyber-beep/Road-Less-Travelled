/** After Finish: the trip's own light-up, from what is on the phone; and the lamps on the map while recording. */
import { AppState } from 'react-native';
import { encodePolyline, LonLat, haversine } from '../../core/geo';
import { whenName } from '../../core/oneOuting';
import { fmtKm } from '../../core/units';
import { getDb } from '../../data/db';
import { holdNews, news, store, toast } from '../../state/store';
import { watchLamps } from '../liveLamps';
import { canLight, hasPostcard, heardAt, lightDue, lightHere, lightNow, lightSeen, tripLight } from '../tripLight';
import { kvGet } from '../../data/db';
import { stillAt, watchGoing } from '../whereNow';
import { m } from '../../core/__tests__/helpers';

(globalThis as any).fetch = jest.fn(async () => { throw new Error('nothing is asked for'); });
const live = { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] as LonLat[] };
const front = (s: string) => { (AppState as any).currentState = s; };
beforeEach(async () => { front('active'); await (await getDb()).runAsync('DELETE FROM journeys'); store.set({ recording: null, live }); });
const block = [...Array(60)].map((_, i) => m(Math.min(i, 30) * 12, Math.max(0, i - 30) * 12));
const save = async (id: string, walk: boolean, route: LonLat[][] | null, ended: number | null = 900_000) => (await getDb()).runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, route, activity, title, updated_at) VALUES (?, ?, 1, ?, 'pending', 'driver', 700, ?, ?, NULL, 1)", id, store.get().me.id, ended, route && JSON.stringify(route.map((l) => encodePolyline(l))), walk ? 'walk' : 'drive');

/** What the recording heard, up to `ago` seconds back: going at `v` until it stopped `still` seconds before that. */
const parked = (still = 70, v = 0, speed: number | null = 0, ago = 0, acc = 5) => { heardAt({ t: 1, lon: 0, lat: 0, speed: 0, acc: 5 }); for (let s = 88; s >= 0; s -= 2) heardAt({ t: Date.now() - (s + ago) * 1000, lon: m(-Math.max(0, s - still) * v, 0)[0], lat: m(0, 0)[1], speed: s > still ? speed : speed && 0, acc }); };
beforeEach(() => parked());
test('Finish: it opens only for somebody looking, known to be standing still, and not for a few steps', () => {
  expect(lightNow('a', block, true)).toBe(true); expect(lightNow('a', block, false)).toBe(true);
  expect(lightNow('a', block.slice(0, 6), true)).toBe(false); expect(lightNow('a', [], false)).toBe(false);
  front('background'); expect(lightNow('a', block, true)).toBe(false); front('active');
  // fast a moment ago, also when it was a walk: it may have been left on in the car
  store.set({ live: { ...live, fastAt: Date.now(), lastFixAt: Date.now() } }); expect(lightNow('a', block, false)).toBe(false); expect(lightNow('a', block, true)).toBe(false); store.set({ live });
  // a red light: five seconds, half a minute. A minute and a half is long enough, and the page then gives way as soon as they go
  for (const speed of [12, null, 0]) for (const [still, opens] of [[5, false], [30, false], [55, false], [80, true]] as const) { parked(still, 12, speed); expect([still, lightNow('a', block, false), lightNow('a', block, true)]).toEqual([still, opens, opens]); }
  // a crawl, or a walk left on in the car: with a speed or none, however good the signal
  for (const v of [1.4, 2.5, 5]) for (const speed of [v, null, 0]) for (const acc of [5, 20, 30, 60]) { parked(0, v, speed, 0, acc); expect([v, speed, acc, lightNow('a', block, false), lightNow('a', block, true)]).toEqual([v, speed, acc, false, false]); }
  // not known: nothing lately, a weak signal, no position at all
  parked(70, 0, 0, 25); expect(lightNow('a', block, false)).toBe(false); parked(70, 0, 0, 0, 40); expect(lightNow('a', block, false)).toBe(false); heardAt({ t: 1, lon: 0, lat: 0, speed: 0, acc: 5 }); expect(lightNow('a', block, false)).toBe(false);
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

test('it waits for its roads, then says how far it was, new road or not', async () => {
  const db = await getDb(), now = Date.now(); await db.runAsync("DELETE FROM kv WHERE k IN ('tripLight', 'postcard:asked')");
  await save('n', false, [block], now - 60_000); expect(await tripLight('n')).toMatchObject({ wait: 'saving', says: '' }); expect(await lightDue(now)).toBeNull();
  await db.runAsync("UPDATE journeys SET error = 'Waiting for reception to download road data' WHERE id = 'n'"); expect((await tripLight('n'))!.wait).toBe('reception');
  await db.runAsync("UPDATE journeys SET status = 'complete', distance_m = 7300, new_m = 7900, error = NULL WHERE id = 'n'");
  expect(await tripLight('n')).toMatchObject({ wait: null, says: `${fmtKm(7300)} driven`, card: 'n' });
  expect(await hasPostcard((await tripLight('n'))!)).toBe(false); // all of it is close to where it began: its map stays theirs
  const far = [...Array(400)].map((_, i) => m(i * 40, 0)); await db.runAsync("UPDATE journeys SET started_at = ended_at - 800000, route = ? WHERE id = 'n'", JSON.stringify([encodePolyline(far)])); expect(await hasPostcard((await tripLight('n'))!)).toBe(true);
  await db.runAsync("UPDATE journeys SET new_m = 0 WHERE id = 'n'"); expect(await tripLight('n')).toMatchObject({ says: `${fmtKm(7300)} driven`, card: null });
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
  expect(t).toMatchObject({ ids: ['there', 'walk', 'home'], name: whenName(now - 120 * min), says: `${fmtKm(10_000)} driven, ${fmtKm(1200)} walked`, more: false }); expect(t.scene.foot).toEqual([false, true, false]); expect(t.scene.runs!.flat().length).toBeLessThanOrEqual(80);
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
describe('by itself on Home, and once it is open', () => {
  const L = require('expo-location'), real = { ...L }, removed = jest.fn(), min = 60_000; let tell: (l: any) => void, t0 = 0;
  type P = [secs: number, metres: number, speed: number | null, acc?: number, north?: number];
  const give = async (...p: P[]) => { for (const [secs, x, speed, accuracy = 5, y = 0] of p) { const wait = t0 + secs * 1000 - Date.now(); if (wait > 0) await jest.advanceTimersByTimeAsync(wait); tell({ timestamp: t0 + secs * 1000, coords: { longitude: m(x, y)[0], latitude: m(x, y)[1], accuracy, speed } }); } };
  /** Every two seconds from `a` to `b`, `at` metres along, with this speed and accuracy. */
  const run = (a: number, b: number, at: (s: number) => number, speed: number | null = null, acc = 5): P[] => Array.from({ length: Math.floor((b - a) / 2) + 1 }, (_, i) => [a + i * 2, at(a + i * 2), speed, acc]);
  beforeEach(() => { jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask', 'performance'] }); t0 = Date.now(); removed.mockClear(); L.getForegroundPermissionsAsync = jest.fn(async () => ({ granted: true })); L.watchPositionAsync = jest.fn(async (_o: any, cb: any) => { tell = cb; return { remove: removed }; }); });
  afterEach(() => { jest.useRealTimers(); Object.assign(L, real); });
  const ask = async (...p: P[]) => { let said: unknown; stillAt().at.then((x) => { said = !!x; }); await jest.advanceTimersByTimeAsync(0); await give(...p); await jest.advanceTimersByTimeAsync(45_000); expect(removed).toHaveBeenCalledTimes(1); removed.mockClear(); t0 = Date.now(); return said; };

  test('parked is known in a quarter of a minute, with or without a speed; a red light of five seconds is not', async () => {
    for (const speed of [0, null, -1]) { expect(await ask(...run(0, 14, (s) => s % 3, speed))).toBe(true); expect(await ask(...run(0, 4, () => 0, speed))).toBe(false); }
    expect(await ask(...run(0, 6, () => 0, 0), [8, 12, 6], [10, 30, 9])).toBe(false);
  });
  test('kept positions, none, only one, too far apart in time', async () => {
    expect(await ask(...run(-60, -30, () => 0, 0))).toBe(false); expect(await ask([0, 0, 0], [0, 0, 0], [0, 0, 0])).toBe(false); expect(await ask()).toBe(false); expect(await ask([1, 0, 0])).toBe(false); expect(await ask([0, 0, 0], [14, 0, 0], [28, 0, 0])).toBe(false);
  });
  test('5 to 18 km/h, no speed or a wrong one, every signal, each reading as wrong as it says: never still', async () => {
    for (const kmh of [5, 8, 12, 18]) for (const speed of [null, 0]) for (const acc of [5, 10, 16, 25, 60]) for (const wrong of [0, 1, -1]) // the readings lag further behind all the time, or jump about
      expect([kmh, speed, acc, wrong, await ask(...run(0, 38, (s) => (s * kmh) / 3.6 + (wrong > 0 ? acc - (2 * acc * s) / 38 : wrong < 0 ? (s % 4 ? acc : -acc) : 0), speed, acc))]).toEqual([kmh, speed, acc, wrong, false]);
  });
  test('stop and go', async () => { for (const speed of [null, 0]) expect(await ask(...run(0, 38, (s) => Math.floor(s / 8) * 12 + Math.max(0, (s % 8) - 6) * 6, speed))).toBe(false); });
  test('not allowed to know, or it can’t be asked: no, and nothing is asked for', async () => {
    L.getForegroundPermissionsAsync = jest.fn(async () => ({ granted: false })); expect(await stillAt().at).toBeNull(); expect(L.watchPositionAsync).not.toHaveBeenCalled();
    L.getForegroundPermissionsAsync = jest.fn(async () => ({ granted: true })); L.watchPositionAsync = jest.fn(async () => { throw new Error('off'); }); expect(await stillAt().at).toBeNull();
  });

  const loop = [...block, ...[...block].reverse()];
  const home = async (ended: number, ...p: P[]) => { // the trip ends where it began, at 0
    await (await getDb()).runAsync("DELETE FROM kv WHERE k = 'tripLight'"); await (await getDb()).runAsync('DELETE FROM journeys'); await save('r', false, [loop], Date.now() - ended); await (await getDb()).runAsync("UPDATE journeys SET status = 'complete'");
    t0 = Date.now(); L.watchPositionAsync.mockClear(); let said: string | null | undefined; lightHere().id.then((x) => { said = x; });
    for (let i = 0; i < 40 && !L.watchPositionAsync.mock.calls.length && said === undefined; i++) await new Promise((r) => setImmediate(r));
    if (L.watchPositionAsync.mock.calls.length) await give(...p); await jest.advanceTimersByTimeAsync(45_000); return said;
  };
  test('parked where the trip ended, two minutes after: it opens', async () => { expect(await home(2 * min, ...run(0, 16, () => 0))).toBe('r'); expect(await home(20 * min, ...run(0, 16, () => 50, 0))).toBe('r'); expect(await home(5 * min, ...run(0, 30, () => 70, null, 12))).toBe('r'); });
  test('a red light, 5, 30 or 90 seconds after Save, right there: not yet, and the phone isn’t even asked', async () => { for (const s of [5, 30, 90, 119]) { expect(await home(s * 1000, ...run(0, 30, () => 0, 0))).toBeNull(); expect(L.watchPositionAsync).not.toHaveBeenCalled(); } });
  test('a red light further on, however long they stand there', async () => { for (const far of [80, 300, 3000]) expect(await home(10 * min, ...run(0, 38, () => far, 0))).toBeNull(); });
  test('nobody waits for the answer: it stops listening', async () => { const a = stillAt(); await jest.advanceTimersByTimeAsync(0); a.stop(); expect(await a.at).toBeNull(); expect(removed).toHaveBeenCalledTimes(1); await jest.advanceTimersByTimeAsync(60_000); });

  const open = async (...p: P[]) => { const said: boolean[] = [], stop = watchGoing((x) => said.push(x)); await jest.advanceTimersByTimeAsync(0); await give(...p); stop(); expect(removed).toHaveBeenCalledTimes(1); removed.mockClear(); await give([200, 9999, 30]); t0 = Date.now(); return said; };
  test('once open, it gives way when they drive off, and is back after twenty seconds with no new sign of it', async () => {
    expect(await open(...run(0, 90, (s) => s % 5, 0))).toEqual([]); expect(await open(...run(0, 60, (s) => s * 1.2, 1.2))).toEqual([]);
    expect(await open(...run(0, 90, () => 0, 0), [92, 6, 3])).toEqual([true]);
    for (const speed of [null, 0]) expect(await open(...run(0, 30, () => 0, speed), ...run(32, 90, (s) => (s - 30) * 5, speed))).toEqual([true]); // and stays away all the way
    expect(await open([0, 0, 8], [2, 16, 8], ...run(4, 20, () => 20, 0))).toEqual([true]); expect(await open([0, 0, 8], [2, 16, 8], ...run(4, 60, () => 20, 0))).toEqual([true, false]);
    expect(await open(...run(0, 40, (s) => s * 10), ...run(42, 100, () => 400))).toEqual([true, false]); // no speed: the way they came is not taken for a new sign
  });
  test('the phone goes quiet: that isn’t stopping, but it doesn’t hide the page for ever', async () => {
    const said: boolean[] = [], stop = watchGoing((x) => said.push(x)); await jest.advanceTimersByTimeAsync(0); await give([0, 0, 8], [2, 16, 8]);
    await jest.advanceTimersByTimeAsync(50_000); expect(said).toEqual([true]); await jest.advanceTimersByTimeAsync(12_000); expect(said).toEqual([true, false]);
    stop(); expect(jest.getTimerCount()).toBe(0);
  });
  test('stopped before the phone had begun: nothing is left listening', async () => { const stop = watchGoing(() => {}); stop(); await jest.advanceTimersByTimeAsync(0); expect(L.watchPositionAsync.mock.calls.length).toBe(removed.mock.calls.length); });
  test('the light-up gives way, and only listens while it is open; a postcard being written is never hidden', () => {
    const read = (f: string) => require('fs').readFileSync(require('path').join(__dirname, '../../', f), 'utf8') as string;
    expect(read('app/lit/[id].tsx')).toContain('locked = driving || going'); expect(read('app/postcard.tsx')).not.toContain('useGoing'); expect(read('hooks/useGoing.ts')).toContain('if (!front || !awake) return; setGoing(false); return watchGoing(setGoing);');
  });
});
test('the drive the walkthrough makes (tools/live-test/flows/27-light-up.yaml) is due as soon as it is saved, and has a postcard', async () => {
  const db = await getDb(), now = Date.now(), c: LonLat[] = [[0, 0], [0, 0.03], [0.012, 0.03], [0.012, 0], [-0.001, 0]]; await db.runAsync("DELETE FROM kv WHERE k = 'tripLight'");
  const line = c.slice(1).flatMap((b, i) => [...Array(60)].map((_, k): LonLat => [10.02 + c[i][0] + ((b[0] - c[i][0]) * k) / 60, -29.98 + c[i][1] + ((b[1] - c[i][1]) * k) / 60]));
  await save('loop', false, [line], now - 1000); await db.runAsync("UPDATE journeys SET started_at = ended_at - 800000, status = 'complete', distance_m = 9000, new_m = 9000");
  expect(await lightDue(now)).toBe('loop');
  // whichever number the phone has to hide home with (services/hideSecret.ts)
  for (let i = 0; i < 60; i++) { await db.runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('hide:number', ?)", JSON.stringify((i * 7919 + 1).toString(16).padStart(8, '0').repeat(4))); expect(await hasPostcard((await tripLight('loop', true))!)).toBe(true); }
});
