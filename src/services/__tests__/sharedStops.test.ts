/** Where somebody stopped on a drive they share: always left out until they say otherwise, and some of it always. Made-up trips, doors and places. */
import { LonLat, encodePolyline, haversine, projectToSegment } from '../../core/geo';
import { leftWords } from '../../core/sharedDriveWords';
import { setUnits } from '../../core/units';

jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
jest.setTimeout(120_000);
const T = 1_710_000_000_000, MIN = 60_000, M = 111_320, kx = M * Math.cos((33.3 * Math.PI) / 180), at = (x: number, y: number): LonLat => [139.5 + x / kx, -33.3 + y / M];
const near = (ls: LonLat[][], p: LonLat) => Math.min(Infinity, ...ls.flatMap((l) => l.slice(1).map((b, i) => projectToSegment(p, l[i], b).dist)));
const realFetch = global.fetch; beforeAll(() => { global.fetch = (async () => { throw new TypeError('Network request failed'); }) as any; }); afterAll(() => { global.fetch = realFetch; });
let db: any, drives: typeof import('../sharedDrives'), kv: typeof import('../../data/db');
beforeEach(async () => {
  require('expo-sqlite').__resetAll(); jest.resetModules(); drives = require('../sharedDrives'); kv = require('../../data/db'); S = 5;
  const { store } = require('../../state/store'); store.set({ me: { ...store.get().me, id: 'u1', name: 'T' } }); db = await kv.getDb();
});
let S = 5; const R = () => { S = (S * 16807) % 2147483647; return S / 2147483647; }, door = at(0, 700), main = (x: number): [number, number] => [x, 600 * Math.sin(x / 1800)];
type P = { t: number; p: LonLat; acc: number; seg?: number };
/** 25 km along a road, 700 m up a side street to a door, `stay` there, back out, and 25 km on. */
function build(stay: (push: (x: number, y: number, ms: number, acc?: number) => void) => void, o: { deep?: number; side?: number } = {}): P[] {
  const l: P[] = [], deep = o.deep ?? 700, side = o.side ?? 25_000; let t = T; const push = (x: number, y: number, ms: number, acc = 5) => { t += ms; l.push({ t, p: at(x + (R() - 0.5) * 6, y + (R() - 0.5) * 6), acc }); };
  for (let x = -side; x <= 0; x += 32) push(...main(x), 2000);
  for (let y = 16; y <= deep; y += 16) push(0, y, 2000);
  stay(push);
  for (let y = deep; y >= 16; y -= 16) push(0, y, 2000);
  for (let x = 0; x <= side; x += 32) push(...main(x), 2000);
  return l;
}
const still = (mins: number) => (push: (x: number, y: number, ms: number, acc?: number) => void) => { for (let i = 0; i < mins * 30; i++) push(0, 700, 2000, 8); };
const asleep = (mins: number) => (push: (x: number, y: number, ms: number) => void) => { push(0, 700, mins * MIN); }; // the phone said nothing meanwhile
async function put(l: P[], o: { points?: boolean; places?: string[] } = {}) {
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, activity, route, places, photos, title, updated_at) VALUES ('j', 'u1', ?, ?, 'complete', 'driver', ?, 0, 'drive', ?, ?, '[]', 't', 1)", l[0].t, l[l.length - 1].t, l.slice(1).reduce((n, x, i) => n + haversine(l[i].p, x.p), 0), JSON.stringify([encodePolyline(l.map((x) => x.p))]), JSON.stringify(o.places ?? []));
  if (o.points !== false) await db.execAsync(`BEGIN;${l.map((x) => `INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES ('j', ${x.seg ?? 0}, ${x.t}, ${x.p[1]}, ${x.p[0]}, ${x.acc}, 10);`).join('')}COMMIT;`);
}
const earlier = (id: string, pts: LonLat[]) => db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, activity, route, places, photos, title, updated_at) VALUES (?, 'u1', ?, ?, 'complete', 'driver', 9000, 0, 'drive', ?, '[]', '[]', 't', 1)", id, T - 9e7, T - 8.9e7, JSON.stringify([encodePolyline(pts)]));
const made = async (show: string[] = []) => { const r = await drives.driveFromTrip('j', undefined, show); if (!r || 'why' in r) throw new Error(r ? r.why : 'nothing'); return r; };

test.each([['25 min', still(25)], ['8 min', still(8)], ['5 min', still(5)], ['20 min with the phone asleep', asleep(20)], ['5 min with the phone asleep', asleep(5)]])('at a door nobody has told us about, %s: left out, listed, and no name given to it', async (_n, stay) => {
  await put(build(stay)); const r = await made();
  expect(near(r.drive.parts, door)).toBeGreaterThan(1000); expect(r.drive.parts).toHaveLength(2);
  const s = r.stops.filter((x) => haversine(x.at, door) < 200); expect(s).toHaveLength(1); expect(s[0]).toMatchObject({ canShow: true, shown: false, name: null });
});
test('pressed to be shown, that stop and no other', async () => {
  await put(build(still(12))); const r = await made(), s = r.stops.find((x) => haversine(x.at, door) < 200)!;
  const open = await made([s.id]); expect(near(open.drive.parts, door)).toBeLessThan(30); expect(open.stops.find((x) => x.id === s.id)!.shown).toBe(true);
  expect(near(open.drive.parts, at(...main(-25_000)))).toBeGreaterThan(1000); // the start stays left out
});
test('a dead-end detour counts as a stop without any pause; a bend, a hairpin and a straight road don’t', async () => {
  await put(build(() => {})); const r = await made();
  expect(near(r.drive.parts, door)).toBeGreaterThan(1000); expect(r.stops).toHaveLength(1);
  const { detours } = require('../../core/shareStops');
  const line = (...pts: [number, number][]) => pts.slice(1).flatMap(([x, y], i) => { const [a, b] = pts[i], n = Math.max(1, Math.round(Math.hypot(x - a, y - b) / 15)); return Array.from({ length: n }, (_, k) => at(a + ((x - a) * (k + 1)) / n, b + ((y - b) * (k + 1)) / n)); });
  const bend = Array.from({ length: 20 }, (_, i) => [1000 + 18 * Math.sin((i * Math.PI) / 19), 18 - 18 * Math.cos((i * Math.PI) / 19)] as [number, number]);
  expect(detours(line([0, 0], [1000, 0], [1000, 1000]))).toEqual([]); expect(detours(line([0, 0], [3000, 0]))).toEqual([]); expect(detours(line([0, 0], ...bend, [0, 200]))).toEqual([]);
  expect(detours(line([0, 0], [1000, 0], [1000, 150], [1000, 0], [2000, 0]))).toHaveLength(1);
});
test('near where any earlier trip began or ended, however short the stop: always left out', async () => {
  await earlier('o1', [at(5000, 4000), at(300, 900), door]); await put(build((push) => { for (let i = 0; i < 6; i++) push(0, 700, 2000); }, { deep: 700 })); // twelve seconds
  const r = await made(), s = r.stops.find((x) => haversine(x.at, door) < 300)!; expect(s.canShow).toBe(false); expect(near(r.drive.parts, door)).toBeGreaterThan(1000);
  expect(near((await made([s.id])).drive.parts, door)).toBeGreaterThan(1000); // asked for all the same
});
test('on a road with no detour, a dozen seconds where an earlier trip ended is left out too', async () => {
  const spot = at(...main(9600)); await earlier('o1', [at(5000, 9000), spot]); const l = build(() => {}, { deep: 0 }), i = l.findIndex((x) => haversine(x.p, spot) < 30);
  await put(l.flatMap((x, k) => (k < i ? [x] : k === i ? Array.from({ length: 7 }, (_, n) => ({ ...x, t: x.t + n * 2000 })) : [{ ...x, t: x.t + 12_000 }])));
  expect(near((await made()).drive.parts, spot)).toBeGreaterThan(1000);
});
test('home, work, and half an hour or more: can’t be shown, whoever asks', async () => {
  await put(build(still(12))); await kv.kvSet('own:places', { home: { lonlat: door, at: 1 } });
  let r = await made(); expect(r.stops.every((s) => !s.canShow)).toBe(true); expect(near((await made(r.stops.map((s) => s.id))).drive.parts, door)).toBeGreaterThan(1000);
  await db.execAsync('DELETE FROM journeys; DELETE FROM points'); await kv.kvSet('own:places', {}); await put(build(still(31)));
  r = await made(); expect(near((await made(r.stops.map((s) => s.id))).drive.parts, door)).toBeGreaterThan(1000);
});
test('a trip whose positions aren’t on this phone isn’t shared, and is told why', async () => {
  await put(build(still(45), { side: 100_000 }), { points: false });
  expect(await drives.driveFromTrip('j')).toEqual({ why: expect.stringMatching(/isn’t on this phone/) });
});
test('the name comes from a road the line that is sent goes along, never from the towns', async () => {
  await put(build(still(12)), { places: ['City', 'Hiddenville', 'Port'] });
  const piece = (id: string, a: LonLat, b: LonLat, name: string) => db.runAsync("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, first_at, last_at) VALUES ('u1', ?, 1, 0, ?, ?, ?, ?, ?, ?, 1, 1)", id, ...a, ...b, haversine(a, b), name).then(() => db.runAsync("INSERT INTO journey_pieces VALUES ('j', ?)", id));
  for (let x = -20_000, k = 0; x < 20_000; x += 100) await piece(`m${k++}`, at(...main(x)), at(...main(x + 100)), 'Long Road'); await piece('side', at(0, 0), door, 'Secret Lane');
  const r = await made(); expect(r.drive.name).toBe('Long Road drive'); expect(JSON.stringify(r.drive)).not.toMatch(/Hiddenville|Secret Lane|City|Port/);
});
/** along a winding road at 15 m/s, with what happens at x = 0 put in by `mid`; `bits` of it on the map when `known` */
async function onTheWay(mid: (push: (x: number, y: number) => void) => void, known = false) {
  S = 5; const l: P[] = [], y = (x: number) => 300 * Math.sin(x / 900); let t = T; const push = (x: number, v: number) => { l.push({ t: (t += 2000), p: at(x + (R() - 0.5) * 5, v + (R() - 0.5) * 5), acc: 5 }); };
  for (let x = -25_000; x < 0; x += 30) push(x, y(x)); mid(push); for (let x = 30; x < 25_000; x += 30) push(x, y(x));
  await db.execAsync('DELETE FROM journeys; DELETE FROM points; DELETE FROM explored; DELETE FROM journey_pieces'); await put(l);
  if (known) await db.execAsync(`BEGIN;${Array.from({ length: 1000 }, (_, k) => { const x = -25_000 + k * 50, a = at(x, y(x)), b = at(x + 50, y(x + 50)); return `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, first_at, last_at) VALUES ('u1', 'k${k}', 1, ${k}, ${a[0]}, ${a[1]}, ${b[0]}, ${b[1]}, 50, 'Long Road', 1, 1); INSERT INTO journey_pieces VALUES ('j', 'k${k}');`; }).join('')}COMMIT;`);
}
const stand = (x: number, y: number, mins: number) => (push: (x: number, y: number) => void) => { for (let i = 0; i < mins * 30; i++) push(x, y); };
const about = (parts: LonLat[][], p: LonLat, m = 120) => parts.flat().filter((q) => haversine(q, p) < m).length;
const cafe = (x: number, y: number) => jest.spyOn(require('../places'), 'cachedPlaces').mockReturnValue([{ id: 'osm:n1', kind: 'cafe', name: 'Made-up Cafe', lonlat: at(x, y) }] as never);

test.each([100, 150, 250, 350, 500, 800])('a café, then a friend’s door %s m on: two stops, and showing the café never shows the door', async (gap) => {
  cafe(0, 0); await onTheWay((push) => { stand(0, 0, 15)(push); for (let x = 12; x < gap; x += 12) push(x, 0); for (let v = 8; v <= 40; v += 8) push(gap, v); stand(gap, 40, 10)(push); for (let v = 40; v > 0; v -= 8) push(gap, v); for (let x = gap; x > 0; x -= 20) push(x, -3); });
  const friend = at(gap, 40), r = await made(), a = r.stops.find((s) => s.name === 'Made-up Cafe')!, b = r.stops.find((s) => haversine(s.at, friend) < 30)!;
  expect(a).toBeTruthy(); expect(b).toBeTruthy(); expect(a.id).not.toBe(b.id); expect(b.name).toBeNull(); expect([a.minutes, b.minutes]).toEqual([expect.any(Number), expect.any(Number)]); expect(Math.abs(a.minutes - 15)).toBeLessThan(3); expect(Math.abs(b.minutes - 10)).toBeLessThan(3);
  const open = await made([a.id]); expect(near(open.drive.parts, friend)).toBeGreaterThan(1000); expect(open.stops.find((s) => s.id === a.id)).toMatchObject({ shown: true, still: true }); expect(open.stops.find((s) => s.id === b.id)).toMatchObject({ shown: false });
});
test('two places too near each other to tell apart: neither can be shown', async () => {
  cafe(0, 0); await onTheWay((push) => { stand(0, 0, 10)(push); stand(40, 0, 10)(push); });
  const r = await made(); expect(r.stops.length).toBeGreaterThan(0); expect(r.stops.every((s) => !s.canShow && s.name === null)).toBe(true); expect(near((await made(r.stops.map((s) => s.id))).drive.parts, at(0, 0))).toBeGreaterThan(1000);
});
test('the phone asleep between a café and a door further on: nobody can tell which, so it can’t be shown', async () => {
  cafe(0, 0); await onTheWay((push) => push(0, 0)); await db.runAsync('UPDATE points SET t = t + 1200000 WHERE lon > ?', at(20, 0)[0]); await db.runAsync('DELETE FROM points WHERE lon > ? AND lon < ?', at(20, 0)[0], at(140, 0)[0]); await db.runAsync('UPDATE journeys SET ended_at = ended_at + 1200000');
  const r = await made(); expect(r.stops.length).toBeGreaterThan(0); expect(r.stops.every((s) => !s.canShow)).toBe(true);
});
test.each([[0, 'Made-up Cafe', null], [15, 'Made-up Cafe', null], [60, null, 'Made-up Cafe'], [190, null, 'Made-up Cafe'], [300, null, null]])('a café %s m from where they stood: name %s, near %s', async (d, name, beside) => {
  cafe(d, 700); await put(build(still(12))); expect((await made()).stops[0]).toMatchObject({ name, near: beside });
});
test('something nearer than the café, whatever it is: only “near”', async () => {
  jest.spyOn(require('../places'), 'cachedPlaces').mockReturnValue([{ id: 'osm:n1', kind: 'cafe', name: 'Made-up Cafe', lonlat: at(18, 700) }, { id: 'own:1', kind: 'other', name: 'A friend', lonlat: at(3, 700) }] as never);
  await put(build(still(12))); expect((await made()).stops[0]).toMatchObject({ name: null, near: 'Made-up Cafe' });
});
test.each([['a minute', 1, 0], ['three minutes', 3, 0], ['a minute up a 15 m driveway', 1, 15], ['a minute up a 30 m one', 1, 30]])('%s at a home on the road is the same as driving past: to the letter on a road the map has', async (_n, mins, deep) => {
  const visit = (push: (x: number, y: number) => void) => { for (let v = 5; v <= deep; v += 5) push(0, v); stand(0, deep, mins)(push); for (let v = deep; v >= 5; v -= 5) push(0, v); };
  const code = async (mid: typeof visit | (() => void), known: boolean) => { await onTheWay(mid, known); return made(); };
  const past = await code(() => {}, true), stood = await code(visit, true); expect(stood.stops).toEqual([]); expect(stood.code).toBe(past.code);
  const own = await code(visit, false); expect(about(own.drive.parts, at(0, deep))).toBeLessThanOrEqual(3); expect(near(own.drive.parts, at(0, deep))).toBeGreaterThan(deep - 8);
});
test.each([0, 1, 7, 12, 29])('a stop that is shown doesn’t say how long it was, however its positions jump (%s)', async (k) => {
  const n: number[] = []; for (let i = 0; i < k * 7; i++) R(); for (const m of [6, 12, 25]) { await db.execAsync('DELETE FROM journeys; DELETE FROM points'); await put(build((push) => { for (let i = 0; i < m * 30; i++) push((R() + R() + R() - 1.5) * 40, 700 + (R() + R() + R() - 1.5) * 40, 2000, 30); })); const r = await made(); n.push(about((await made(r.stops.map((s) => s.id))).drive.parts, door, 60)); }
  expect(Math.max(...n)).toBeLessThanOrEqual(4);
});
test('a stop at a public place says its name, to them only', async () => {
  const places = require('../places'); jest.spyOn(places, 'cachedPlaces').mockReturnValue([{ id: 'osm:n1', kind: 'lookout', name: 'Made-up Lookout', lonlat: door }, { id: 'own:1', kind: 'cafe', name: 'My secret', lonlat: door }] as never);
  await put(build(still(12))); const r = await made(); expect(r.stops[0].name).toBe('Made-up Lookout'); expect(JSON.stringify(r.drive)).not.toMatch(/stops|Lookout/); expect(drives.messageFor(r)).not.toMatch(/Lookout/);
});

/** A straight road, driven along these corners: metres, seconds stood there and metres a second going to it. `roads`: what the map has. */
const MAIN: [number, number][] = [[-12_000, 0], [12_000, 0]];
async function drove(mid: [number, number, number?, number?][], roads: { name: string; way: [number, number][] }[] = [], how: 'heard' | 'paused' | 'asleep' = 'heard', on = 0 /* metres further on before anything is recorded again */) {
  const l: P[] = []; let t = T, seg = 0; let skip = 0; const push = (x: number, y: number) => { if (skip > 0) { skip--; t += 2000; return; } l.push({ seg, t, p: at(x + (R() - 0.5) * 3, y + (R() - 0.5) * 3), acc: 5 }); t += 2000; }; let was: [number, number] = [-12_000, 0];
  for (const [x, y, s = 0, v = 9] of [...mid, [12_000, 0, 0, 16]] as [number, number, number?, number?][]) { const n = Math.max(1, Math.round(Math.hypot(x - was[0], y - was[1]) / v / 2)); for (let i = 1; i <= n; i++) push(was[0] + ((x - was[0]) * i) / n, was[1] + ((y - was[1]) * i) / n); if (s && how !== 'heard') { t += s * 1000; if (how === 'paused') seg++; skip = Math.round(on / 18); } else for (let i = 0; i < s; i += 2) push(x, y); was = [x, y]; }
  await put(l); let k = 0;
  for (const [w, r] of [{ name: 'Long Road', way: MAIN }, ...roads].entries()) for (let i = 1; i < r.way.length; i++) { const [a, b] = [r.way[i - 1], r.way[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 60)), f = (q: number) => at(a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n);
    await db.execAsync(Array.from({ length: n }, (_, q) => { const [A, B] = [f(q), f(q + 1)]; k++; return `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, first_at, last_at) VALUES ('u1', 'k${k}', ${w + 1}, ${k}, ${A[0]}, ${A[1]}, ${B[0]}, ${B[1]}, ${haversine(A, B)}, '${r.name}', 1, 1); INSERT INTO journey_pieces VALUES ('j', 'k${k}');`; }).join('')); }
}
const said = (r: { drive: { name: string; turns: unknown } }) => JSON.stringify([r.drive.name, r.drive.turns]), listed = <X extends { at: LonLat }>(r: { stops: X[] }, p: LonLat) => r.stops.filter((s) => haversine(s.at, p) < 60).sort((a, b) => haversine(a.at, p) - haversine(b.at, p))[0];
test.each([10, 30, 60, 80].flatMap((s) => [100, 250, 390].flatMap((gap) => [[s, gap, 'after'], [s, gap, 'before']] as const)))('%s s up a dead end, %s m %s a café: showing the café doesn’t show it', async (s, gap, when) => {
  const x = when === 'after' ? gap : -gap, up: [number, number, number?, number?][] = [[x, 0], [x, 150, s, 6], [x, 0, 0, 6]], eat: [number, number, number?, number?][] = [[0, 8, 900, 6]];
  await drove(when === 'after' ? [...eat, ...up] : [...up, ...eat], [{ name: 'Secret Court', way: [[x, 0], [x, 150]] }]);
  const r = await made(), end = at(x, 150), ate = listed(r, at(0, 8)); expect(listed(r, end)).toMatchObject({ shown: false }); expect(ate.canShow).toBe(true);
  const open = await made([ate.id]); expect(near(open.drive.parts, end)).toBeGreaterThan(1000); expect(said(open)).not.toContain('Secret');
});
test.each([60, 150, 300])('a café at the end of its own dead end, %s m up it: one stop, and it can be shown', async (deep) => {
  await drove([[0, 0], [0, deep, 900, 6], [0, 0, 0, 6]], [{ name: 'Café Lane', way: [[0, 0], [0, deep]] }]);
  const r = await made(); expect(r.stops).toHaveLength(1); expect(r.stops[0]).toMatchObject({ canShow: true, noRoad: false }); expect(near((await made([r.stops[0].id])).drive.parts, at(0, deep))).toBeLessThan(30);
});
const crescent = (w: number, d: number, s: number): [number, number, number?, number?][] => [[0, 0], [0, d, 0, 7], [w / 2, d, s, 7], [w, d, 0, 7], [w, 0, 0, 7]];
test.each([[120, 90, 30], [120, 90, 60], [200, 150, 200], [400, 250, 60], [400, 250, 200]])('off the road round a %s by %s m crescent with %s s on it: left out, listed, and shown when pressed', async (w, d, s) => {
  for (const known of [true, false]) {
    await db.execAsync('DELETE FROM journeys; DELETE FROM points; DELETE FROM explored; DELETE FROM journey_pieces'); await drove(crescent(w, d, s), known ? [{ name: 'Secret Crescent', way: [[0, 0], [0, d], [w, d], [w, 0]] }] : []);
    const there = at(w / 2, d), r = await made(), e = listed(r, there); expect(near(r.drive.parts, there)).toBeGreaterThan(1000); expect(said(r)).not.toContain('Secret'); expect(e).toMatchObject({ canShow: true, shown: false });
    expect(near((await made([e.id])).drive.parts, there)).toBeLessThan(30);
  }
});
test('the same crescent without stopping on it is as they drove it', async () => { await drove(crescent(200, 150, 0), [{ name: 'Round Crescent', way: [[0, 0], [0, 150], [200, 150], [200, 0]] }]); const r = await made(); expect(r.stops).toEqual([]); expect(near(r.drive.parts, at(100, 150))).toBeLessThan(15); });
test.each([[6, 12], [15, 14], [30, 14]])('a short court, %s m in to a %s m turning circle, without stopping: as if they drove past', async (deep, r) => {
  const ring = Array.from({ length: 13 }, (_, i): [number, number] => [r * Math.sin((i * Math.PI) / 6), deep + r - r * Math.cos((i * Math.PI) / 6)]); await drove([[0, 0], ...ring.map(([x, y]): [number, number, number, number] => [x, y, 0, 5]), [1, 0, 0, 5]], [{ name: 'Secret Court', way: [[0, 0], ...ring] }]);
  const x = await made(); expect(said(x)).not.toContain('Secret'); expect(Math.max(0, ...x.drive.parts.flat().map((p) => near([[at(-12_000, 0), at(12_000, 0)]], p)))).toBeLessThan(14);
});
test('no road to it on the map: it is said that showing it shows the way in', async () => { await drove([[0, 0], [0, 200, 400, 6], [0, 0, 0, 6]]); expect((await made()).stops[0]).toMatchObject({ canShow: true, noRoad: true }); });

/** nothing recorded while they stood, and slow either side of it, which by itself looks like driving */
const quiet = ['paused', 'asleep'] as const;
test.each(quiet.flatMap((how) => [2, 3, 4, 5, 8].flatMap((v) => [30, 90].map((s) => [how, v, s] as const))))('%s at a door on a crescent, slowly at %s m/s, for %s s: left out, listed and not named', async (how, v, s) => {
  for (const [w, d] of [[150, 110], [350, 200]]) {
    await db.execAsync('DELETE FROM journeys; DELETE FROM points; DELETE FROM explored; DELETE FROM journey_pieces'); await drove([[0, 0], [0, d, 0, v], [w / 2, d, s, v], [w, d, 0, v], [w, 0, 0, v]], [{ name: 'Secret Crescent', way: [[0, 0], [0, d], [w, d], [w, 0]] }], how);
    const there = at(w / 2, d), r = await made(); expect(listed(r, there)).toMatchObject({ shown: false }); expect(near(r.drive.parts, there)).toBeGreaterThan(1000); expect(said(r)).not.toContain('Secret');
  }
});
test.each(quiet.flatMap((how) => [2, 3, 5].flatMap((v) => [420, 900].map((s) => [how, v, s] as const))))('a café, then %s at a friend’s kerb 200 m on, slowly at %s m/s, for %s s: a stop of its own, and showing the café doesn’t pass it', async (how, v, s) => {
  await drove([[0, 0], [0, 8, 900, 5], [0, 0, 0, 5], [200, 4, s, v], [400, 0, 0, v]], [], how); const kerb = at(200, 4), r = await made(), ate = listed(r, at(0, 8)); expect(listed(r, kerb)).toMatchObject({ shown: false }); expect(ate).toMatchObject({ shown: false });
  expect(near((await made([ate.id])).drive.parts, kerb)).toBeGreaterThan(150);
});
test('no signal for a while on the way isn’t a stop', async () => {
  const l: P[] = []; let t = T; for (let x = -24_000; x <= 24_000; x += 20) { t += 2000; if (!(Math.abs(x) < 240) && !(x > 3000 && x < 3900)) l.push({ t, p: at(x, 0), acc: 5 }); } await put(l); expect((await made()).stops).toEqual([]);
});
test.each([[0, false], [10, false], [30, true], [50, true], [58, true]])('a stop %s m up a driveway: no road there is said %s', async (deep, says) => {
  await drove([[0, 0], [0, deep, 400, 5], [0, 0, 0, 5]]); expect((await made()).stops[0]).toMatchObject({ canShow: true, noRoad: says });
});

test.each(quiet.flatMap((how) => [30, 60, 200, 600].flatMap((s) => [150, 250, 700].map((on) => [how, s, on] as const))))('%s for %s s at a door up a court, and on again only %s m further on: one stop, never shown, and nothing ends there', async (how, s, on) => {
  await drove([[0, 0], [0, 300, s, 6], [0, 0], [400, 0]], [{ name: 'Secret Court', way: [[0, 0], [0, 300]] }], how, on); const door = at(0, 300), r = await made();
  expect(r.stops).toHaveLength(1); expect(listed(r, door)).toMatchObject({ canShow: false }); expect(near(r.drive.parts, door)).toBeGreaterThan(1000); expect(said(r)).not.toContain('Secret'); expect(r.gaps).toBe(false);
});
test.each(quiet)('%s at a kerb for a minute, and on again 200 m further on: left out, as one', async (how) => { await drove([[0, 0], [100, 4, 60, 5], [400, 0]], [], how, 200); const r = await made(); expect(r.stops).toHaveLength(1); expect(near(r.drive.parts, at(100, 4))).toBeGreaterThan(1000); });
test('where the signal was lost the line never ends right at it, and it isn’t called a stop', async () => {
  const l: P[] = []; let t = T; for (let x = -24_000; x <= 24_000; x += 20) { t += 2000; if (!(x > 3000 && x < 3900)) l.push({ t, p: at(x, 0), acc: 5 }); } await put(l); const r = await made(); expect(r).toMatchObject({ stops: [], gaps: true }); expect(near(r.drive.parts, at(3000, 0))).toBeGreaterThan(1000); expect(near(r.drive.parts, at(3900, 0))).toBeGreaterThan(1000);
});
test('the few words say what is so, and no more', async () => {
  setUnits('km'); const d = { drive: { parts: [[]] } as never, leftOut: 41_200, past: false, gaps: false };
  expect(leftWords({ ...d, stops: [] })).toBe('Left out (41 km): where you started and finished.'); expect(leftWords({ ...d, stops: [{ canShow: false }] })).toBe('Left out (41 km): where you started and finished, and your stops.');
  expect(leftWords({ drive: { parts: [[], []] } as never, leftOut: 900, past: true, gaps: true, stops: [{ canShow: true }] })).toBe('Left out: where you started and finished, where nothing was recorded, and your stops unless you show them. A short stop at the roadside isn’t: the line goes past it. It’s in 2 pieces.');
  await drove([[0, 0], [0, 4, 60, 5], [1, 0]]); expect(await made()).toMatchObject({ past: true, stops: [] });
});
test.each(quiet.flatMap((how) => [45, 50, 55, 60].flatMap((d) => [d, d - 9].map((on) => [how, d, on] as const))))('%s %s m up a side street and on again %s m further on: a stop off the road, whichever side is looked at', async (how, d, on) => {
  await drove([[0, 0], [0, d, 120, 9], [0, 0], [400, 0]], [{ name: 'Secret Court', way: [[0, 0], [0, 200]] }], how, on); const there = at(0, d), r = await made();
  expect(r.stops).toHaveLength(1); expect(r.stops[0]).toMatchObject({ shown: false }); expect(near(r.drive.parts, there)).toBeGreaterThan(1000); expect(said(r)).not.toContain('Secret');
});
test('quiet between a café and somewhere beside it: it isn’t called by the café’s name, and no road to either side is said', async () => {
  await drove([[0, 0], [0, 50, 400, 9], [0, 0], [400, 0]], [], 'paused', 45); cafe(0, 25); const [s] = (await made()).stops; expect(s).toMatchObject({ name: null, noRoad: true });
});
test('the page speaks miles where the phone does', () => {
  const { setUnits } = require('../../core/units'), words = require('../../core/sharedDriveWords'), d = { name: 'x', dirt: null, turns: [], parts: [[at(0, 0), at(16_093, 0)]] }; 
  try { setUnits('mi'); expect(words.driveWords(d)).toMatch(/^10 mi, /); expect(words.leftWords({ drive: d, leftOut: 32_187, stops: [], past: false, gaps: false })).toContain('(20 mi)'); setUnits('km'); expect(words.driveWords(d)).toMatch(/^16 km, /); } finally { setUnits('auto'); }
});
