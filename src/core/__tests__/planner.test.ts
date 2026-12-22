import { Candidate, pickPlans, driveMinutes } from '../planner';

const c = (id: string, kind: any, km: number, explored: number, dx = 0): Candidate => ({
  id, kind, name: id, lonlat: [138.6 + dx, -34.9 + km / 111], source: 'osm', info: {}, distanceKm: km, exploredKmNear: explored,
} as any);

test('prefers the right distance and unexplored areas', () => {
  const plans = pickPlans([c('near', 'lookout', 2, 0), c('fresh', 'lookout', 35, 0), c('known', 'lookout', 36, 20, 0.2), c('far', 'lookout', 200, 0)], 'half', 'views', 3, 7);
  expect(plans[0].id).toBe('fresh');
  expect(plans.map((p) => p.id)).not.toContain('far');
  expect(plans[0].reasons[0]).toMatch(/never driven/);
});

test('only offers what you asked for', () => {
  const plans = pickPlans([c('beach', 'beach', 30, 0), c('view', 'lookout', 30, 0, 0.3)], 'half', 'coast');
  expect(plans.map((p) => p.id)).toEqual(['beach']);
});

test('keeps suggestions apart', () => {
  const plans = pickPlans([c('a', 'lookout', 30, 0), c('b', 'lookout', 30.5, 0), c('c', 'lookout', 40, 0, 0.3)], 'half', 'views');
  expect(plans.length).toBe(2);
});

test('drive time', () => {
  expect(driveMinutes(40)).toBe(55);
});
