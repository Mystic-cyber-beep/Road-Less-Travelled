import { groupByDay, lifeHeadline, lifeSummary, periodRange, LifeJourney, daysOut, daysSince, daysWords } from '../lifeMapped';

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();
const j = (o: Partial<LifeJourney>): LifeJourney => ({
  id: Math.random().toString(36), started_at: at(2026, 12, 24), ended_at: null, status: 'complete',
  distance_m: 10_000, new_m: 0, purpose: null, places: null, activity: 'drive', steps: null, ...o,
});

test('period ranges: Monday weeks, months, years, moving back', () => {
  const now = at(2026, 12, 24, 15); // a Thursday
  const w = periodRange('week', now);
  expect(new Date(w.start).getDay()).toBe(1);
  expect(new Date(w.start).getDate()).toBe(21);
  expect(w.end - w.start).toBeGreaterThan(6.9 * 86400e3);
  expect(new Date(periodRange('week', now, -1).start).getDate()).toBe(14);
  expect(new Date(periodRange('month', now, -1).start).getMonth()).toBe(10);
  expect(new Date(periodRange('year', now, 1).start).getFullYear()).toBe(2027);
  const d = periodRange('day', now);
  expect(now >= d.start && now < d.end).toBe(true);
});

test('summary counts only recorded, completed journeys and keeps untagged trips unclassified', () => {
  const r = periodRange('day', at(2026, 12, 24));
  const s = lifeSummary([
    j({ purpose: 'work', distance_m: 20_000, ended_at: at(2026, 12, 24) + 30 * 60e3 }),
    j({ purpose: null, distance_m: 5000, new_m: 8000 }), // matching over-credit is capped at the distance
    j({ activity: 'walk', distance_m: 1200, steps: 1600, places: '["Semaphore"]' }),
    j({ status: 'recording', distance_m: 99_000 }),
    j({ started_at: at(2026, 12, 23), distance_m: 50_000 }),
  ], r);
  expect(s.trips).toBe(3);
  expect(s.km.work).toBe(20);
  expect(s.km.unclassified).toBe(5);
  expect(s.km.adventure).toBe(0);
  expect(s.newKm).toBe(5);
  expect(s.walkKm).toBeCloseTo(1.2);
  expect(s.steps).toBe(1600);
  expect(s.movingMs).toBe(30 * 60e3);
  expect(s.places[0]).toEqual({ name: 'Semaphore', times: 1 });
});

test('a drive finished without reception counts straight away, before its roads are known', () => {
  const week = periodRange('week', at(2026, 12, 24));
  const s = lifeSummary([j({ status: 'pending', distance_m: 6400, moving_ms: 12 * 60e3 })], week);
  expect(s.trips).toBe(1);
  expect(s.driveKm).toBeCloseTo(6.4);
  expect(s.newKm).toBe(0);
  expect(lifeHeadline(s, 'week')).not.toMatch(/Nothing/);
  // still recording, or finished with nothing measured yet: not counted
  expect(lifeSummary([j({ status: 'recording' }), j({ status: 'paused' }), j({ status: 'processing', distance_m: 0 })], week).trips).toBe(0);
});

test('no steps recorded is unknown, not zero; a quiet period is not judged', () => {
  const s = lifeSummary([j({ activity: 'walk', steps: null })], periodRange('day', at(2026, 12, 24)));
  expect(s.steps).toBeNull();
  const quiet = lifeSummary([], periodRange('week', at(2026, 12, 24)));
  expect(lifeHeadline(quiet, 'week')).not.toMatch(/only|just|failed|lazy|0 km|lovely|well done|great job/i);
});

test('a first little walk is celebrated', () => {
  const s = lifeSummary([j({ activity: 'walk', distance_m: 400 }), j({ started_at: at(2026, 1, 1) })], periodRange('day', at(2026, 12, 24)));
  expect(s.firstWalk).toBe(true);
  expect(lifeHeadline(s, 'day')).toBe('Your first walk mapped');
});

test('grouping by day: newest day first, trips in time order', () => {
  const g = groupByDay([
    { id: 'a', started_at: at(2026, 12, 24, 9) },
    { id: 'b', started_at: at(2026, 12, 23, 18) },
    { id: 'c', started_at: at(2026, 12, 24, 17) },
    { id: 'd', started_at: at(2026, 12, 24, 7) },
  ]);
  expect(g.map((x) => x.items.map((i) => i.id).join(''))).toEqual(['dac', 'b']);
});

test('days: several trips in one day are one day, quiet days between are not counted as driving, and time with the app counts both ends', () => {
  const at = (d: number, h: number) => ({ started_at: new Date(2026, 11, d, h).getTime() });
  expect(daysOut([at(24, 8), at(24, 17), at(26, 9), at(29, 23)])).toBe(3);
  expect(daysOut([])).toBe(0);
  expect(daysSince(at(24, 23).started_at, at(30, 1).started_at)).toBe(7);
  expect(daysSince(at(30, 8).started_at, at(30, 9).started_at)).toBe(1);
  expect([daysWords(1), daysWords(6)]).toEqual(['1 day', '6 days']);
});
