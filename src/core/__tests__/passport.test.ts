import { ACHIEVEMENTS, StatsSnapshot } from '../achievements';
import { PATCHES, level, nextUp, progressText } from '../passport';
import { effectivePurpose, guessPurpose } from '../purpose';

const snap: StatsSnapshot = { uniqueKm: 37.4, drivenKm: 120, uniqueRoads: 12, unsealedKm: 0, journeys: 9, longestJourneyKm: 42, nightJourneys: 0, earlyJourneys: 1, places: 3, states: 1, discoveries: 0, discoveryCategories: 0, outback: false, familyMembers: 1, sharedRoads: 0 };

test('every achievement has a patch', () => {
  for (const a of ACHIEVEMENTS) expect(PATCHES[a.id]).toBeDefined();
});

test('progress text reads naturally', () => {
  const byId = (id: string) => ACHIEVEMENTS.find((a) => a.id === id)!;
  expect(progressText(byId('unique_km_50'), snap)).toBe('37 of 50 km');
  expect(progressText(byId('roads_25'), snap)).toBe('12 of 25 roads');
  expect(progressText(byId('first_drive'), snap)).toBe('1 of 1 drive');
  expect(progressText(byId('outback'), snap)).toBeNull();
});

test('next up picks the closest locked achievements', () => {
  const ids = nextUp(snap, new Set(['first_drive', 'unique_km_10', 'early_bird'])).map((a) => a.id);
  expect(ids[0]).toBe('unique_km_50');
  expect(ids).not.toContain('first_drive');
});

test('levels', () => {
  expect(level(0).level).toBe(1);
  expect(level(37).title).toBe('Explorer');
  expect(level(119).title).toBe('Pathfinder');
});

test('purpose guesses never say work', () => {
  expect(guessPurpose(20000, 9000)).toBe('adventure');
  expect(guessPurpose(8000, 200)).toBe('everyday');
  expect(effectivePurpose({ purpose: 'work', distance_m: 1, new_m: 0 })).toEqual({ purpose: 'work', guessed: false });
  expect(effectivePurpose({ purpose: null, distance_m: 8000, new_m: 0 }).guessed).toBe(true);
});

test('a very long drive or a late-night one is never suggested as the next stamp', () => {
  const close = { ...snap, longestJourneyKm: 299, drivenKm: 0, nightJourneys: 0 };
  const everything = ACHIEVEMENTS.map((a) => a.id).filter((id) => !['long_haul', 'night_owl'].includes(id));
  expect(nextUp(close, new Set(everything))).toEqual([]);
  expect(ACHIEVEMENTS.map((a) => a.id)).toEqual(expect.arrayContaining(['long_haul', 'night_owl'])); // still earned and kept
});
