/** The lit map of a day at the top of Journeys, with about 900 trips kept: the app is never held up while it is got ready, and it is not got ready twice. Made-up roads. */
import { LonLat, encodePolyline, simplify } from '../../core/geo';
import { JourneyRow } from '../../core/journeyDays';
import { groupByDay } from '../../core/lifeMapped';
import { getDb, inTransaction } from '../../data/db';
import { store } from '../../state/store';
import { litDay, litSteps } from '../dayLit';
import { longest, notOurs } from './ownTime';

jest.setTimeout(170_000);
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
jest.mock('@maplibre/maplibre-react-native', () => ({ StaticMapImageManager: { createImage: async () => null } }));
const D = 86_400_000, T = new Date(2026, 5, 1, 7).getTime(), HELD = 50;
/** Bends with a position every 15 m, each a few metres out, as a phone records it. */
const way = (km: number): LonLat[] => { let a = 0.6, x = 0, y = 0, seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5; return Array.from({ length: Math.round((km * 1000) / 15) }, (_, i) => { a += r() * 0.12 + Math.sin(i / 900) * 0.01; x += Math.cos(a) * 15; y += Math.sin(a) * 15; return [138.6 + (x + r() * 6) / 91_000, -34.9 + (y + r() * 6) / 111_320] as LonLat; }); };
const line = way(600);
let days: ReturnType<typeof groupByDay<JourneyRow>>, reads = 0;

beforeAll(async () => {
  const db = await getDb(), me = store.get().me.id, short = JSON.stringify([encodePolyline(simplify(line.slice(0, 800), 6))]);
  await inTransaction(async () => {
    for (let i = 0; i < 900; i++) await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, new_m, route, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', 'drive', 12000, 0, ?, 1)", `j${i}`, me, T - i * D, T - i * D + line.length * 1000, short);
    for (const [i, p] of line.entries()) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, ?, 5, 15)', 'j0', T + i * 1000, p[1], p[0]);
  });
  days = groupByDay(await db.getAllAsync<JourneyRow>('SELECT * FROM journeys ORDER BY started_at DESC'));
  const was = db.getAllAsync.bind(db); (db as any).getAllAsync = async (...a: [string]) => { reads++; const r = await was(...a); notOurs(); return r; };
});

test('this file would notice: the same day thinned in one go holds the app up far too long', async () => {
  expect((await longest(async () => { simplify(line, 4); })).most).toBeGreaterThan(HELD);
});
test('the newest day, a 600 km drive among 900 trips, is got ready in small steps, and only once', async () => {
  expect(days).toHaveLength(900);
  let lit: Awaited<ReturnType<typeof litDay>> = null;
  expect((await longest(async () => { lit = await litDay(days[0], 350, 338, true); })).most).toBeLessThan(HELD);
  expect(lit!.drives.length).toBeGreaterThan(200); expect(lit!.walks).toBe(''); expect(lit!.lamps.length).toBeGreaterThan(3); expect(lit!.lamps.length).toBeLessThanOrEqual(16);
  const n = reads; expect(n).toBeGreaterThan(0);
  // read again with nothing changed, as every time the page is opened
  expect(await litDay({ ...days[0], items: days[0].items.map((j) => ({ ...j })) }, 350, 338, true)).toBe(lit); expect(reads).toBe(n);
  // changed: done again
  await litDay({ ...days[0], items: days[0].items.map((j) => ({ ...j, distance_m: 11_000 })) }, 350, 338, true); expect(reads).toBeGreaterThan(n);
});
test('opening the trip itself reads nothing again, and it is never held up: the same way, clear of what the page lays over it', async () => {
  const j = days[0].items[0], n = reads, over = { top: 54, bottom: 28 }; let page: Awaited<ReturnType<typeof litDay>> = null;
  await litDay(days[0], 350, 338, true); const from = reads;
  expect((await longest(async () => { page = await litDay({ items: [{ ...j }] }, 390, 404, true, over); })).most).toBeLessThan(HELD);
  expect(reads).toBe(from); expect(from - n).toBeLessThanOrEqual(1);
  const ys = [...page!.drives.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]));
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(54 + 45); expect(Math.max(...ys)).toBeLessThanOrEqual(404 - 28 - 45);
  // and the ground under it is the same place: a point on the picture is where the map says it is
  const [lon, lat] = page!.frame.back([195, 202]); expect(lon).toBeCloseTo(page!.frame.center[0], 9); expect(lat).toBeCloseTo(page!.frame.center[1], 9);
});
test('a gap stays a gap, a walk is drawn by itself, and a day with nothing kept has no line', () => {
  const run = (a: LonLat[][], b: LonLat[][]) => { const g = litSteps(a, b, 350, 338, true); for (;;) { const r = g.next(); if (r.done) return r.value; } };
  const two = run([line.slice(0, 400), line.slice(900, 1300)], [line.slice(1300, 1500)])!;
  expect(two.drives.match(/M/g)).toHaveLength(2); expect(two.walks.match(/M/g)).toHaveLength(1);
  expect(run([], [])).toBeNull();
});
