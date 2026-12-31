/** A trip's postcard, from the database up: what leaves is trimmed, and the figure is the trip page's. Made-up trips on public roads. */
import * as fs from 'fs';
import * as path from 'path';
import { LonLat, encodePolyline, projectToSegment } from '../../core/geo';
import { onStamp } from '../../core/postcard';
import { HIDE_M, clearView, drawnPath } from '../../core/tripCard';
import { fmtKm } from '../../core/units';

jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
const HOME: LonLat = [138.5, -34.85], far = (m: number): LonLat => [HOME[0], HOME[1] - m / 111_320];
const line = (from: number, to: number) => Array.from({ length: 61 }, (_, i) => far(from + ((to - from) * i) / 60));
let cards: typeof import('../tripCard'), db: any;
async function journey(id: string, l: LonLat[], o: { new_m?: number; status?: string; purpose?: string | null; photos?: string; at?: number } = {}) {
  const at = o.at ?? 1_800_000_000_000;
  await db.runAsync(`INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, purpose, activity, route, places, photos, title, updated_at) VALUES (?, 'u1', ?, ?, ?, 'driver', 24000, ?, ?, 'drive', ?, ?, ?, 'Semaphore to Noarlunga', 0)`,
    id, at, at + 3600_000, o.status ?? 'complete', o.new_m ?? 11_240, o.purpose ?? null, JSON.stringify([encodePolyline(l)]), '["Semaphore","Brighton","Noarlunga"]', o.photos ?? '[]');
  for (let i = 1; i < l.length; i++) await db.runAsync("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey) VALUES ('u1', ?, 1, ?, ?, ?, ?, ?, 400, 0, 0, ?)", `${id}-${i}`, i, ...l[i - 1], ...l[i], id);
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
  expect(fs.readFileSync(path.join(__dirname, '../../app/journey/[id].tsx'), 'utf8')).toContain('<BigStat value={fmtKm(Math.min(j.new_m, j.distance_m))} label="new road"');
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
test('on the picture itself, in its own dots, the ink stays clear of the start, the end and home', async () => {
  const home = far(9000);
  await require('../ownPlaces').setOwnPlace('home', { lonlat: home, detail: '' });
  const c = (await cards.tripCard('out'))!;
  for (const size of [{ w: 1428, h: 760 }, { w: 1428, h: 1960 }]) {
    const view = clearView([...c.way.flat(), ...c.fresh.flat()], size, { top: 90, right: 120, bottom: 70, left: 120 });
    const at = (p: LonLat) => onStamp(view, p, size), door = [far(0), far(24_000), home].map(at);
    const a = at(far(12_000)), b = at(far(13_000)), dots = Math.hypot(a[0] - b[0], a[1] - b[1]); // a kilometre, on this picture
    for (const d of [drawnPath(c.way, view, size), drawnPath(c.fresh, view, size)]) {
      const runs = d.split('M').filter(Boolean).map((r) => r.split('L').map((q) => q.split(' ').map(Number)));
      expect(runs.length).toBeGreaterThan(1);
      for (const r of runs) for (let i = 1; i < r.length; i++) for (let k = 0; k <= 40; k++) for (const h of door) {
        expect(Math.hypot(r[i - 1][0] + ((r[i][0] - r[i - 1][0]) * k) / 40 - h[0], r[i - 1][1] + ((r[i][1] - r[i - 1][1]) * k) / 40 - h[1])).toBeGreaterThan(dots * (HIDE_M / 1000) * 0.995);
      }
    }
  }
  expect(fs.readFileSync(path.join(__dirname, '../../components/TripCardArt.tsx'), 'utf8').match(/drawnPath\(ls, got\.view, size\)/g)).toHaveLength(1);
});
test('the words are no surer than the page: “never driven before” needs enough drives behind it; a walk says walked', async () => {
  expect(await cards.tripCard('out')).toMatchObject({ figure: fmtKm(11_240), tail: 'of new road' });
  for (let i = 0; i < 20; i++) await journey(`past${i}`, [[139.5, -34], [139.6, -34]], { at: 1_790_000_000_000 + i * 86_400_000 / 4, new_m: 0 });
  expect((await cards.tripCard('out'))!.tail).toBe('I’d never driven before');
  await db.runAsync("UPDATE journeys SET role = 'passenger' WHERE id = 'out'"); expect((await cards.tripCard('out'))!.tail).toBe('I’d never been down before');
  await journey('walk', line(0, 6000), { new_m: 0 }); await db.runAsync("UPDATE journeys SET activity = 'walk', distance_m = 6000 WHERE id = 'walk'");
  expect(await cards.tripCard('walk')).toMatchObject({ figure: fmtKm(6000), tail: 'walked', fresh: [] });
});
test('what a post keeps is cut just as well, and “near” is a town on the way, never the first or last', async () => {
  const home = far(9000); await require('../ownPlaces').setOwnPlace('home', { lonlat: home, detail: '' });
  const c = (await cards.tripCard('out'))!;
  for (const ls of [c.kept.way, c.kept.fresh, [cards.cardRoad(c)!]]) for (const p of [far(0), far(24_000), home]) expect(nearest(ls, p)).toBeGreaterThanOrEqual(HIDE_M);
  expect(c.towns).toEqual(['Brighton']);
});
