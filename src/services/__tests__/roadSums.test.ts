/** The database adds up somebody's roads: the same figures as reading every piece and adding them up here, which held the app up after each trip. */
import { roadKey, totals } from '../../core/explore';
import { ExploredRow, familyStats, newRoadM, personStats, rowToPiece } from '../stats';
import { getDb } from '../../data/db';

let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const NAMES = ['Main Street', 'MAIN STREET', 'main street', 'Élan Road', 'élan road', '', null, null, 'South Road'];
const PEOPLE = ['a', 'b', 'c'];
let db: any, all: ExploredRow[];
const put = (u: string, id: string, way: number, lon: number, lat: number, name: string | null, hw: string | null, un: number, len = 20 + rnd() * 40) =>
  db.runAsync('INSERT OR REPLACE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)', u, id, way, lon, lat, lon, lat, len, name, hw, un);
beforeAll(async () => {
  db = await getDb();
  await db.execAsync('BEGIN');
  for (let i = 0; i < 4000; i++) {
    const way = Math.floor(rnd() * 300), edge = rnd() < 0.2; // some exactly on the edge of a square, both sides of Greenwich and of the equator
    const lon = pick([138, -3, 0]) + (edge ? pick([-0.2, 0, 0.2, 0.4, 0.6]) : rnd() * 1.4 - 0.7), lat = pick([-35, 51, 0]) + (edge ? pick([-0.4, 0, 0.2]) : rnd() * 1.4 - 0.7), name = pick(NAMES), hw = pick(['track', 'residential', null]), un = rnd() < 0.2 ? 1 : 0, len = 20 + rnd() * 40;
    for (const u of PEOPLE) if (rnd() < 0.5) await put(u, `p${i}`, way, lon, lat, rnd() < 0.05 ? 'Renamed Road' : name, hw, un, len);
  }
  await db.execAsync('COMMIT');
  all = await db.getAllAsync('SELECT * FROM explored ORDER BY user_id, piece_id');
});

test.each(PEOPLE)('one person: %s', async (u) => {
  const t = totals(all.filter((r) => r.user_id === u).map(rowToPiece)), s = await personStats(u);
  expect(t.uniqueRoads).toBeGreaterThan(100);
  expect(s.uniqueRoads).toBe(t.uniqueRoads); expect(s.unsealedKm).toBeCloseTo(t.unsealedKm, 6); expect(s.uniqueKm).toBe((await newRoadM(u)) / 1000);
  expect(Math.abs(s.uniqueKm - t.uniqueKm)).toBeLessThan(0.001); // whole metres
});
test('together: a piece several of them have counts once, and a road two of them have is shared', async () => {
  const one = new Map(all.map((r) => [r.piece_id, r])), t = totals([...one.values()].map(rowToPiece)), who = new Map<string, Set<string>>();
  for (const r of all) { const k = roadKey(rowToPiece(r)); who.set(k, (who.get(k) ?? new Set()).add(r.user_id)); }
  const f = await familyStats(PEOPLE);
  expect(f.uniqueRoads).toBe(t.uniqueRoads); expect(f.unsealedKm).toBeCloseTo(t.unsealedKm, 6); expect(Math.abs(f.uniqueKm - t.uniqueKm)).toBeLessThan(0.003);
  expect(f.sharedRoads).toBe([...who.values()].filter((s) => s.size >= 2).length);
  expect(await familyStats([])).toEqual({ uniqueKm: 0, uniqueRoads: 0, unsealedKm: 0, sharedRoads: 0 });
});
test('no road yet, and no piece is read one by one', async () => {
  const got: number[] = [], was = db.getAllAsync; db.getAllAsync = async function (...a: any[]) { const r = await was.apply(db, a); got.push(r.length); return r; };
  try { expect((await personStats('nobody')).uniqueRoads).toBe(0); for (let i = 0; i < 3000; i++) await put('long', `l${i}`, i % 5, 138.1, -35.1, 'Long Road', null, 0); expect((await personStats('long')).uniqueRoads).toBe(1); expect(Math.max(...got)).toBeLessThan(10); } finally { db.getAllAsync = was; }
});
