/** The Today page reads what is there and changes nothing. Made-up journeys at public places. */
import { encodePolyline } from '../../core/geo';
import { factsOf, seen } from '../../core/today';
import { periodRange } from '../../core/lifeMapped';

jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
const DAY = new Date(2027, 5, 9).getTime(), H = 3600_000, NEXT = DAY + 24 * H;
let life: typeof import('../today'), db: any;
async function journey(id: string, start: number, o: { activity?: string; purpose?: string | null; parked?: boolean; points?: boolean; photos?: string; status?: string; lon?: number } = {}) {
  let t = start, lat = -34.838;
  const lon = o.lon ?? 138.482, line: [number, number][] = [];
  const put = () => (o.points === false ? null : db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, ?, 8, 5)', id, t, lat, lon));
  for (let i = 0; i < 40; i++) { await put(); line.push([lon, lat]); t += 5000; lat -= 0.0003; }
  if (o.parked) for (let i = 0; i < 90; i++) { await put(); t += 10_000; }
  for (let i = 0; i < 40; i++) { await put(); line.push([lon, lat]); t += 5000; lat -= 0.0003; }
  await db.runAsync(`INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, title, purpose, activity, route, photos, updated_at) VALUES (?, 'u1', ?, ?, ?, 'driver', 2600, 900, ?, ?, ?, ?, ?, 0)`,
    id, start, t, o.status ?? 'complete', `T ${id}`, o.purpose ?? null, o.activity ?? 'drive', JSON.stringify([encodePolyline(line)]), o.photos ?? '[]');
  await db.runAsync("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey) VALUES ('u1', ?, 1, 0, ?, -34.84, ?, -34.85, 900, ?, ?, ?)", `p:${id}`, lon, lon, start, start, id);
}
const dump = async () => { const out: any = {}; for (const n of ['journeys', 'points', 'explored', 'place_stops', 'kv']) out[n] = await db.getAllAsync(`SELECT * FROM ${n}`).catch(() => null); return JSON.stringify(out); };

beforeAll(async () => {
  require('expo-sqlite').__resetAll();
  life = require('../today');
  const { store } = require('../../state/store');
  store.set({ me: { ...store.get().me, id: 'u1', name: 'Test' } });
  db = await require('../../data/db').getDb();
  await journey('old', DAY - 20 * 24 * H);
  await journey('drive', DAY + 9 * H, { parked: true, photos: '[{"local":"file:///x/photos/one.jpg"},{"remote":"u1/two.jpg"}]' });
  await journey('walk', DAY + 12 * H, { activity: 'walk', lon: 138.483 });
  await journey('job', DAY + 14 * H, { purpose: 'work', lon: 138.6 });
  await journey('moved', DAY + 16 * H, { points: false, lon: 138.484 });
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, status, role, updated_at) VALUES ('now', 'u1', ?, 'recording', 'driver', 0)", DAY + 18 * H);
  await db.runAsync("INSERT INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) VALUES ('u1', 'x', 'beach', 'Semaphore Beach', ?, 'drive', -34.85, 138.482)", DAY + 9 * H + 600_000);
});

test('a day is the lines, stops and photos its replay shows; Work only when asked, and reading writes nothing', async () => {
  const { loadOuting } = require('../tripStories');
  await loadOuting({ day: DAY }); // makes the story tables, as opening any story does
  const was = await dump(), d = await life.loadLifeDay(DAY, NEXT, false);
  expect(d.tracks.map((x) => [x.journeyId, x.walk, x.lines.length > 0])).toEqual([['drive', false, true], ['walk', true, true], ['moved', false, true]]); // a restored journey keeps its line
  expect(d.stops).toHaveLength(1);
  expect(d.stops[0].name).toBe('Semaphore Beach');
  expect(d.stops[0].end! - d.stops[0].at).toBeGreaterThan(10 * 60_000);
  expect((await life.loadLifeDay(DAY, NEXT, true)).tracks.map((x) => x.journeyId)).toContain('job');
  expect(await life.loadLifeDay(DAY - 24 * H, DAY, false)).toEqual({ tracks: [], stops: [], photos: [] });
  expect(await dump()).toBe(was);
});

test('the map so far: every finished journey, never the one being recorded', async () => {
  const r = await life.loadLifeRoutes();
  expect(r.map((x) => [x.id, x.work])).toEqual([['old', false], ['drive', false], ['walk', false], ['job', true], ['moved', false]]);
  expect(r[1].lines[0].length).toBe(80);
});

test('new roads are those first travelled then; Work’s are left out; too many aren’t half drawn', async () => {
  const at = async (work: boolean) => (await life.loadNewRoads(DAY, NEXT, work))!.map((l) => l[0][0]).sort();
  expect(await at(false)).toEqual([138.482, 138.483, 138.484]);
  expect(await at(true)).toEqual([138.482, 138.483, 138.484, 138.6]);
  expect(await life.loadNewRoads(DAY, NEXT, true, 2)).toBeNull();
});

test('counts photos, and the totals leave out Work and the journey being recorded', async () => {
  const rows = await life.loadLifeRows(), r = periodRange('day', DAY + H);
  expect(await life.countPhotos(rows)).toBe(2);
  const f = factsOf(seen(rows, false), r);
  expect([f.s.drives, f.s.walks]).toEqual([2, 1]);
});
