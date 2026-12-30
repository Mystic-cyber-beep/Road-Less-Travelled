import { periodRange } from '../lifeMapped';
import { LifeRow, dayBefore, factsOf, inTheOrder, joinPieces, lifeLines, lifeTitle, offsetOf, photoPins, quietWords, recordedIn, seen, stoppedAt, timeOut } from '../today';
import { setUnits } from '../units';

beforeAll(() => setUnits('km'));
afterAll(() => setUnits('auto'));
const NOW = new Date(2027, 5, 9, 15, 0).getTime(), H = 3600_000; // a Wednesday
const at = (d: number, h = 9, m = 0) => new Date(2027, 5, d, h, m).getTime();
const row = (id: string, start: number, o: Partial<LifeRow> = {}): LifeRow => ({ id, started_at: start, ended_at: start + H, status: 'complete', distance_m: 12_000, new_m: 0, purpose: null, places: null, activity: 'drive', steps: null, moving_ms: null, title: null, role: 'driver', ...o });
const dur = (ms: number) => `${Math.round(ms / 60_000)} min`;
const lines = (rows: LifeRow[], p: 'day' | 'week' | 'month' | 'year' | 'all' = 'day') => lifeLines(factsOf(rows, periodRange(p, NOW)), p, dur);
const flat = (rows: LifeRow[], p?: any) => lines(rows, p).map((x) => `${x.big} ${x.words}`.trim());

test('a day says what was recorded, and nothing about what wasn’t', () => {
  expect(flat([row('a', at(9), { new_m: 3000 }), row('b', at(9, 11), { activity: 'walk', distance_m: 2300, steps: 3100 }), row('old', at(8))])).toEqual(['2.3 km walked', '12 km on the road', '120 min out']);
  expect(lines([])).toEqual([]);
  expect(lines([row('a', at(9), { new_m: 3000 })])[0].small).toBe('3.0 km of it new to you');
  expect(lines([row('a', at(9))])[0].small).toBeUndefined(); // no "nothing new"
});

test('a few steps in the backyard are seen: metres, not 0.0 km', () => {
  expect(flat([row('w', at(9), { activity: 'walk', distance_m: 64, ended_at: at(9) + 4 * 60_000 })])).toEqual(['64 m walked', '4 min out']);
  expect(flat([row('w', at(9), { activity: 'walk', distance_m: 3, ended_at: at(9) + 30_000 })])).toEqual(['A walk too small to measure']);
});

test('time covered by two recordings counts once', () => {
  expect(timeOut([{ started_at: 0, ended_at: 10 }, { started_at: 5, ended_at: 12 }, { started_at: 6, ended_at: 7 }, { started_at: 20, ended_at: 25 }, { started_at: 30, ended_at: null }])).toBe(17);
});

test('quiet days talk about the phone, never the person', () => {
  const all = (['day', 'week', 'month', 'year'] as const).flatMap((p) => [0, -1].flatMap((o) => [true, false].flatMap((any) => [true, false].map((w) => quietWords(p, o, any, w)))));
  for (const w of all) expect(`${w.title} ${w.text}`).not.toMatch(/you did|didn.t|should|try|only \d|streak|goal|missed|inactive|lazy/i);
  expect(quietWords('day', 0, true, false).title).toBe('Nothing recorded yet today');
  expect(quietWords('day', -3, true, false).title).toBe('Nothing recorded this day');
  expect(quietWords('week', 0, true, false).title).toBe('Nothing recorded yet this week');
  expect(quietWords('day', -1, true, true).title).toBe('Only work was recorded');
});

test('longer stretches lead with how the map grew, and leave it out when it didn’t', () => {
  const rows = [row('a', at(8), { new_m: 8000, places: '["Stirling","Hahndorf"]' }), row('b', at(9), { places: '["Stirling"]' })];
  expect(flat(rows, 'week')).toEqual(['8.0 km of new road on your map', '24 km on the road', '120 min out', '2 places']);
  expect(flat([row('b', at(9))], 'week')).toEqual(['12 km on the road', '60 min out']);
  expect(flat(rows, 'all')[0]).toBe('24 km on the road');
});

test('work stays out until asked for', () => {
  const rows = [row('a', at(9)), row('w', at(9, 12), { purpose: 'work' })];
  expect(seen(rows, false).map((x) => x.id)).toEqual(['a']);
  expect(seen(rows, true)).toHaveLength(2);
});

test('moving through days, weeks, months and years lands on the right one and never in the future', () => {
  for (const p of ['day', 'week', 'month', 'year'] as const) for (const o of [0, -1, -2, -14, -40]) expect(offsetOf(p, periodRange(p, NOW, o).start, NOW)).toBe(o);
  expect(offsetOf('day', NOW + 40 * 24 * H, NOW)).toBe(0);
  expect(offsetOf('all', 5, NOW)).toBe(0);
  expect(lifeTitle('day', 0, NOW, 'en-AU')).toEqual({ title: 'Today', sub: 'Wednesday 9 June' });
  expect(lifeTitle('day', -4, NOW, 'en-AU')).toEqual({ title: 'Saturday', sub: '5 June' });
  expect(lifeTitle('week', 0, NOW, 'en-AU').sub).toBe('7 June to 13 June');
  expect(lifeTitle('month', -6, NOW, 'en-AU')).toEqual({ title: 'December', sub: '2026' });
});

test('ways in: only stretches with a recording are offered', () => {
  const rows = [row('a', at(9)), row('b', at(7)), row('c', at(7, 14)), row('d', new Date(2027, 1, 3).getTime()), row('e', new Date(2025, 1, 3).getTime()), row('bad', at(8), { status: 'recording' })];
  expect(recordedIn(rows, periodRange('week', NOW)).map((x) => new Date(x.start).getDate())).toEqual([7, 9]);
  expect(recordedIn(rows, periodRange('year', NOW)).map((x) => new Date(x.start).getMonth())).toEqual([1, 5]);
  expect(recordedIn(rows, periodRange('all', NOW)).map((x) => new Date(x.start).getFullYear())).toEqual([2025, 2027]);
  expect(dayBefore(rows, at(9, 0))).toBe(at(7, 0));
  expect(dayBefore(rows, 0)).toBeNull();
});

test('a found stop takes the name of the public place there; your own name stays', () => {
  const s = (o: object) => ({ at: 100, end: 200, name: null, lonlat: [138.5, -34.85] as [number, number], journeyId: 'a', ...o });
  const jetty = { name: 'Semaphore Jetty', at: 150, lonlat: [138.501, -34.85] as [number, number], journeyId: 'a' };
  expect(stoppedAt([s({})], [jetty]).map((x) => x.name)).toEqual(['Semaphore Jetty']);
  expect(stoppedAt([s({ name: 'Fish and chips' })], [jetty]).map((x) => x.name)).toEqual(['Fish and chips']);
  expect(stoppedAt([s({ lonlat: [138.6, -34.9] })], [jetty]).map((x) => x.name)).toEqual([null, 'Semaphore Jetty']);
  expect(stoppedAt([], [{ ...jetty, name: null }])).toEqual([]);
  const f = factsOf([row('a', at(9))], periodRange('day', NOW), ['A', 'B', 'C', 'D', null].map((name) => s({ name })));
  expect(lifeLines(f, 'day', dur).find((x) => x.key === 'stops')).toMatchObject({ big: '5 stops', small: 'A, B, C and 1 more' });
});

test('the day in order, and photos only where their place is known', () => {
  expect(inTheOrder([row('b', at(9, 12)), row('a', at(9))], [{ at: at(9, 10), end: null, name: 'Lake', lonlat: null, journeyId: null }]).map((m) => m.journey?.id ?? m.stop!.name)).toEqual(['a', 'Lake', 'b']);
  const track = [{ t: 0, p: [138.5, -34.9] as [number, number] }, { t: 60_000, p: [138.51, -34.9] as [number, number] }];
  const pins = photoPins([
    { id: '1', uri: 'a', takenAt: 58_000 }, { id: '2', uri: 'b', takenAt: 60_000 }, { id: '3', uri: 'c', takenAt: 58_000, assumed: true }, { id: '4', uri: 'd' },
    { id: '5', uri: 'e', takenAt: 9e6 }, { id: '6', uri: null, at: [138.5, -34.9] }, { id: '7', uri: 'f', at: [138.6, -34.9] }, { id: '8', uri: 'g', missing: true, at: [138.6, -34.9] },
  ], [track], 100);
  expect(pins.map((p) => [p.id, p.n])).toEqual([['1', 2], ['7', 1]]);
});

test('new roads join into lines, each piece once, whichever way round it was saved', () => {
  const p = (n: number): [number, number] => [138 + n / 1000, -34];
  expect(joinPieces([[p(2), p(3)], [p(2), p(1)], [p(3), p(4)], [p(9), p(8)]])).toEqual([[p(1), p(2), p(3), p(4)], [p(9), p(8)]]);
  const loop = joinPieces([[p(1), p(2)], [p(2), p(3)], [p(3), p(1)]]);
  expect(loop).toHaveLength(1);
  expect(loop[0]).toHaveLength(4);
  expect(joinPieces([])).toEqual([]);
});
