/** A trip's postcard, from the database up: what leaves is trimmed, and the figure is the trip page's. Made-up trips on public roads. */
import * as fs from 'fs';
import * as path from 'path';
import { LonLat, encodePolyline, projectToSegment } from '../../core/geo';
import { IN_FROM_END, alongRoad, lieOf, onLie } from '../../core/cardRoad';
import { HIDE_M } from '../../core/tripCard';
import { fmtKm } from '../../core/units';

jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
const HOME: LonLat = [138.5, -34.85], far = (m: number): LonLat => [HOME[0], HOME[1] - m / 111_320];
const line = (from: number, to: number) => Array.from({ length: 481 }, (_, i) => far(from + ((to - from) * i) / 480));
let cards: typeof import('../tripCard'), db: any;
async function journey(id: string, l: LonLat[], o: { new_m?: number; status?: string; purpose?: string | null; photos?: string; at?: number } = {}) {
  const at = o.at ?? 1_800_000_000_000;
  await db.runAsync(`INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, purpose, activity, route, places, photos, title, updated_at) VALUES (?, 'u1', ?, ?, ?, 'driver', 24000, ?, ?, 'drive', ?, ?, ?, 'Semaphore to Noarlunga', 0)`,
    id, at, at + 3600_000, o.status ?? 'complete', o.new_m ?? 11_240, o.purpose ?? null, JSON.stringify([encodePolyline(l)]), '["Semaphore","Brighton","Noarlunga"]', o.photos ?? '[]');
  for (let i = 1; i < l.length; i++) await db.runAsync("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey) VALUES ('u1', ?, 1, ?, ?, ?, ?, ?, 50, 0, 0, ?)", `${id}-${i}`, i, ...l[i - 1], ...l[i], id);
}
const nearest = (ls: LonLat[][], p: LonLat) => Math.min(Infinity, ...ls.flatMap((l) => l.slice(1).map((b, i) => projectToSegment(p, l[i], b).dist))); // to the drawn line, not only its corners

beforeAll(async () => {
  require('expo-sqlite').__resetAll();
  cards = require('../tripCard');
  const { store } = require('../../state/store');
  store.set({ me: { ...store.get().me, id: 'u1', name: 'Test' } });
  db = await require('../../data/db').getDb();
  await journey('out', line(0, 24_000));
  await journey('pending', line(0, 24_000), { status: 'pending', new_m: 0, at: 1_700_000_000_000 });
  await journey('job', line(0, 24_000), { purpose: 'work', at: 1_690_000_000_000 });
  for (const [id, lat] of [['home', -34.85], ['osm:beach', -34.95]] as const) await db.runAsync("INSERT INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) VALUES ('u1', ?, 'beach', ?, 0, 'out', ?, 138.5)", id, id === 'home' ? 'Nan’s' : 'Brighton Beach', lat);
});

test('neither the way nor its new roads come near the start or the end', async () => {
  const c = (await cards.tripCard('out'))!;
  expect(c.way.length).toBeGreaterThan(0); expect(c.fresh.length).toBeGreaterThan(0);
  for (const ls of [c.way, c.fresh]) for (const p of [far(0), far(24_000)]) expect(nearest(ls, p)).toBeGreaterThan(HIDE_M);
  expect(JSON.stringify(c)).not.toMatch(/Semaphore|Noarlunga|Nan’s/);
  expect(c.name).toBe('Brighton Beach');
});
test('home in the middle is left out, set by them or only noticed', async () => {
  const mid = far(9000);
  expect(nearest((await cards.tripCard('out'))!.way, mid)).toBeLessThan(60);
  await require('../ownPlaces').setOwnPlace('home', { lonlat: mid, detail: '' });
  for (const ls of [(await cards.tripCard('out'))!.way, (await cards.tripCard('out'))!.fresh]) expect(nearest(ls, mid)).toBeGreaterThan(HIDE_M);
  await require('../ownPlaces').setOwnPlace('home', null);
  const other = far(15_000);
  for (let i = 0; i < 3; i++) await journey(`o${i}`, Array.from({ length: 20 }, (_, k) => [other[0] + k * 0.002, other[1]] as LonLat), { at: 1_600_000_000_000 + i });
  expect(nearest((await cards.tripCard('out'))!.way, other)).toBeGreaterThan(HIDE_M);
});
test('the figure is the one on the trip’s page, and isn’t there until the page knows it', async () => {
  expect((await cards.tripCard('out'))!.figure).toBe(fmtKm(11_240));
  expect(fs.readFileSync(path.join(__dirname, '../../app/journey/[id].tsx'), 'utf8')).toContain("{ value: newRoadWords(newMetres(j)), label: 'new road'");
  const p = (await cards.tripCard('pending'))!;
  expect(p.figure).toBeNull(); expect(p.fresh).toEqual([]);
});
test('no card for a work trip, and only the trips worth one are offered', async () => {
  expect(await cards.tripCard('job')).toBeNull();
  const ids = await cards.tripsWithCards(20);
  expect(ids).toContain('out'); expect(ids).not.toContain('job'); expect(ids).not.toContain('pending');
});
test('the drawing is given only what tripCard lets out, and making it sends and keeps nothing', () => {
  const read = (f: string) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
  for (const f of ['components/PostcardMaker.tsx', 'components/TripCardArt.tsx']) expect(read(f)).not.toMatch(/keptLine|FROM points|\.route\b(?!r)|decodePolyline|ownPlaces/);
  expect(read('services/tripCard.ts')).not.toMatch(/fetch\(|INSERT|UPDATE|kvSet|exif\??\.\w*GPS/);
});
test('on the picture itself, in its own dots, nothing stands near the start, the end or home, or near where the road stops', async () => {
  const home = far(22_000);
  await require('../ownPlaces').setOwnPlace('home', { lonlat: home, detail: '' });
  await journey('long', Array.from({ length: 881 }, (_, i) => far(i * 50)), { at: 1_600_000_100_000 });
  const c = (await cards.tripCard('long'))!;
  let stood = 0;
  for (const win of [{ w: 1428, h: 340 }, { w: 1428, h: 463 }, { w: 1428, h: 1715 }]) for (const by of ['car', 'walk'] as const) {
    const lie = lieOf(c.way.flat(), win, { top: 110, right: 110, bottom: 70, left: 110 }), at = (p: LonLat) => onLie(lie, p), door = [far(0), far(44_000), home].map(at);
    const a = at(far(12_000)), b = at(far(13_000)), dots = Math.hypot(a[0] - b[0], a[1] - b[1]); // a kilometre, on this picture
    const runs = c.way.map((l) => l.map(at)), on = alongRoad(runs, { ...win, by }), ends = runs.flatMap((r) => [r[0], r[r.length - 1]]);
    expect(runs.length).toBeGreaterThan(1);
    for (const r of [...runs, ...c.fresh.map((l) => l.map(at))]) for (let i = 1; i < r.length; i++) for (let k = 0; k <= 40; k++) for (const h of door)
      expect(Math.hypot(r[i - 1][0] + ((r[i][0] - r[i - 1][0]) * k) / 40 - h[0], r[i - 1][1] + ((r[i][1] - r[i - 1][1]) * k) / 40 - h[1])).toBeGreaterThan(dots * (HIDE_M / 1000) * 0.995);
    stood += on.lamps.length + (on.me ? 1 : 0);

    for (const x of [...on.lamps, ...(on.me ? [on.me] : []), ...on.prints]) { for (const e of ends) expect(Math.hypot(e[0] - x.x, e[1] - x.y)).toBeGreaterThanOrEqual(IN_FROM_END - 1); for (const h of door) expect(Math.hypot(h[0] - x.x, h[1] - x.y)).toBeGreaterThan(dots * 0.995); }
  }
  expect(stood).toBeGreaterThan(0);
  expect(fs.readFileSync(path.join(__dirname, '../../components/TripCardArt.tsx'), 'utf8')).not.toMatch(/keptLine|tripCard\(|services\/tripCard/);
});
test('a long straight road is a road when its positions are on this phone; a gap in them is still a gap', async () => {
  const from = (m: number): LonLat => [139.5, -33 - m / 111_320], saved = [from(0), from(20_000)];
  for (const [id, lost] of [['straight', [0, 0]], ['hole', [9000, 10_800]], ['unknown', [0, 20_000]]] as const) {
    await journey(id, saved, { at: 1_710_000_000_000 });
    for (let m = 0, t = 1_710_000_000_000; m <= 20_000; m += 50, t += 2000) if (id !== 'unknown' && !(m > lost[0] && m < lost[1])) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, ?, 5, 25)', id, t, from(m)[1], from(m)[0]);
  }
  const straight = (await cards.tripCard('straight'))!.way, hole = (await cards.tripCard('hole'))!.way;
  expect(straight).toHaveLength(1); expect(nearest(straight, from(9900))).toBeLessThan(5);
  expect(hole).toHaveLength(2); expect(nearest(hole, from(9900))).toBeGreaterThan(800);
  for (const ls of [straight, hole]) for (const p of saved) expect(nearest(ls, p)).toBeGreaterThan(HIDE_M);
  expect((await cards.tripCard('unknown'))!.way).toEqual([]); // only the saved line is here: it can't be told, so it isn't drawn
});
test('walkthrough 27, as it was on the pretend Android: 7.8 km round a square block has a map on its postcard', async () => {
  const c: LonLat[] = [[-143.13, -29.98], [-143.13, -29.95], [-143.118, -29.95], [-143.118, -29.98], [-143.127925, -29.98]];
  await journey('block', c, { at: 1_720_000_000_000 });
  let t = 1_720_000_000_000;
  for (let i = 1; i < c.length; i++) for (let k = 0; k < 80; k++, t += 2000) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, ?, 5, 20)', 'block', t, c[i - 1][1] + ((c[i][1] - c[i - 1][1]) * k) / 80, c[i - 1][0] + ((c[i][0] - c[i - 1][0]) * k) / 80);
  const way = (await cards.tripCard('block'))!.way;
  expect(way.length).toBeGreaterThan(0);
  for (const p of [c[0], c[4]]) expect(nearest(way, p)).toBeGreaterThan(HIDE_M);
});
