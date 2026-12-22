import { NO_ACTIVITY, STARTERS, challengeDone, challengeProgress, familyProgress, stepLabel, stepValue, validCustom } from '../challenges';

test('starter adventures progress from real activity and complete only when every step is done', () => {
  const spec = STARTERS.backyard;
  expect(challengeProgress(spec, NO_ACTIVITY)).toBe(0);
  const some = { ...NO_ACTIVITY, newStreets: 5, visits: { picnic: 1 } };
  expect(challengeDone(spec, some)).toBe(false);
  expect(challengeProgress(spec, some)).toBeCloseTo(2 / 3);
  expect(challengeDone(spec, { ...some, placesSaved: 1 })).toBe(true);
});

test('visits count any of the listed kinds; labels read naturally', () => {
  const s = { kind: 'visit' as const, goal: 2, kinds: ['reserve' as const, 'picnic' as const] };
  expect(stepValue(s, { ...NO_ACTIVITY, visits: { reserve: 1, picnic: 1, beach: 3 } })).toBe(2);
  expect(stepLabel(s)).toBe('Stop at 2 public parks or reserves or picnic spots');
  expect(stepLabel(STARTERS.lookouts.steps[1], (k) => `${k} km`)).toBe('Drive 10 km of road you’ve never driven');
});

test('custom challenges are checked for sensible goals', () => {
  const ok = { title: 'Waterfalls of the Hills', blurb: '', days: 30, motif: 'waterfall' as const, palette: 'ocean' as const, steps: [{ kind: 'visit' as const, goal: 3, kinds: ['waterfall' as const] }] };
  expect(validCustom(ok)).toBeNull();
  expect(validCustom({ ...ok, title: ' ' })).toMatch(/name/);
  expect(validCustom({ ...ok, steps: [{ kind: 'new_road_km', goal: 5000 }] })).toMatch(/between/);
  expect(validCustom({ ...ok, steps: [{ kind: 'visit', goal: 1 }] })).toMatch(/kind of place/);
});

test('family challenges add up everyone’s shared new road', () => {
  expect(familyProgress([{ userId: 'a', km: 20 }, { userId: 'b', km: 35 }], 50)).toEqual({ total: 55, done: true, share: 1 });
});
