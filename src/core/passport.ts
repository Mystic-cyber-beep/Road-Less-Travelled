import { ACHIEVEMENTS, Achievement, StatsSnapshot } from './achievements';
import type { Motif, PaletteName, PatchShape } from '../components/art';
import { fmtCount } from './units';

/**
 * How each achievement looks and reads in the Adventure Passport: an embroidered patch, and the
 * numbers behind its progress ("37 of 50 km"). Achievement ids and unlock rules are unchanged,
 * so everything already unlocked stays unlocked.
 */
export interface PatchStyle {
  motif: Motif;
  palette: PaletteName;
  shape: PatchShape;
  /** the number this achievement counts, and its goal, for "12 of 25" */
  value?: (s: StatsSnapshot) => number;
  goal?: number;
  unit?: 'km' | 'roads' | 'drives' | 'places' | 'states' | 'members';
  /** a concrete next step */
  hint: string;
}

const kmStyle = (goal: number, motif: Motif, palette: PaletteName, shape: PatchShape = 'circle'): PatchStyle =>
  ({ motif, palette, shape, value: (s) => s.uniqueKm, goal, unit: 'km', hint: 'Take a road you have never driven. Wander shows them in amber.' });

export const PATCHES: Record<string, PatchStyle> = {
  first_drive: { motif: 'trailhead', palette: 'forest', shape: 'circle', value: (s) => s.journeys, goal: 1, unit: 'drives', hint: 'Tap Start adventure on the Explore map.' },
  unique_km_10: kmStyle(10, 'road', 'meadow'),
  unique_km_50: kmStyle(50, 'hills', 'forest', 'shield'),
  unique_km_100: kmStyle(100, 'peaks', 'dusk'),
  unique_km_250: kmStyle(250, 'compass', 'ocean', 'hex'),
  unique_km_500: kmStyle(500, 'summit', 'night', 'shield'),
  unique_km_1000: kmStyle(1000, 'trophy', 'gold', 'hex'),
  unique_km_2500: kmStyle(2500, 'horizon', 'berry', 'arch'),
  unique_km_5000: kmStyle(5000, 'longroad', 'desert', 'shield'),
  roads_25: { motif: 'signpost', palette: 'meadow', shape: 'arch', value: (s) => s.uniqueRoads, goal: 25, unit: 'roads', hint: 'Turn down a side street on your next drive.' },
  roads_100: { motif: 'books', palette: 'ocean', shape: 'circle', value: (s) => s.uniqueRoads, goal: 100, unit: 'roads', hint: 'Try a different way home this week.' },
  roads_500: { motif: 'map', palette: 'desert', shape: 'hex', value: (s) => s.uniqueRoads, goal: 500, unit: 'roads', hint: 'Plan a loop through a suburb you only pass by.' },
  gravel_1: { motif: 'gravel', palette: 'desert', shape: 'circle', value: (s) => s.unsealedKm, goal: 1, unit: 'km', hint: 'Find a gravel road: they show as dashed lines on the map.' },
  gravel_50: { motif: 'dust', palette: 'gold', shape: 'shield', value: (s) => s.unsealedKm, goal: 50, unit: 'km', hint: 'Country tracks and national park roads count.' },
  long_haul: { motif: 'longroad', palette: 'dusk', shape: 'arch', value: (s) => s.longestJourneyKm, goal: 300, unit: 'km', hint: 'A full day out: 300 km in one journey.' },
  night_owl: { motif: 'night', palette: 'night', shape: 'circle', value: (s) => s.nightJourneys, goal: 1, unit: 'drives', hint: 'Record a drive after 8 pm.' },
  early_bird: { motif: 'sunrise', palette: 'dusk', shape: 'arch', value: (s) => s.earlyJourneys, goal: 1, unit: 'drives', hint: 'Catch a sunrise: start before 7 am.' },
  places_5: { motif: 'town', palette: 'berry', shape: 'circle', value: (s) => s.places, goal: 5, unit: 'places', hint: 'Drive through a neighbouring suburb.' },
  places_25: { motif: 'country', palette: 'meadow', shape: 'shield', value: (s) => s.places, goal: 25, unit: 'places', hint: 'A day trip through country towns.' },
  places_100: { motif: 'globe', palette: 'ocean', shape: 'hex', value: (s) => s.places, goal: 100, unit: 'places', hint: 'Keep collecting towns on longer trips.' },
  outback: { motif: 'outback', palette: 'desert', shape: 'arch', hint: 'Explore roads north of Port Augusta, or any arid region.' },
  interstate: { motif: 'border', palette: 'night', shape: 'shield', value: (s) => s.states, goal: 2, unit: 'states', hint: 'Cross a state or territory border.' },
  gem_1: { motif: 'gem', palette: 'berry', shape: 'hex', value: (s) => s.discoveries, goal: 1, unit: 'places', hint: 'Save a place you love in Discoveries.' },
  gem_25: { motif: 'chest', palette: 'gold', shape: 'circle', value: (s) => s.discoveries, goal: 25, unit: 'places', hint: 'Save the lookouts, cafés and beaches you find.' },
  gem_variety: { motif: 'leaf', palette: 'meadow', shape: 'arch', value: (s) => s.discoveryCategories, goal: 5, unit: 'places', hint: 'Save places in five different categories.' },
  family: { motif: 'family', palette: 'forest', shape: 'shield', value: (s) => s.familyMembers, goal: 2, unit: 'members', hint: 'Invite someone from Profile › Family and sharing.' },
  family_roads: { motif: 'heart', palette: 'berry', shape: 'circle', value: (s) => s.sharedRoads, goal: 10, unit: 'roads', hint: 'Drive a road someone in your family has explored.' },
};

const FALLBACK: PatchStyle = { motif: 'compass', palette: 'forest', shape: 'circle', hint: 'Keep exploring.' };
export const patchOf = (id: string): PatchStyle => PATCHES[id] ?? FALLBACK;

export function progressText(a: Achievement, s: StatsSnapshot | null, fmtKm?: (km: number) => string): string | null {
  const p = patchOf(a.id);
  if (!s || !p.value || !p.goal) return null;
  const v = Math.min(p.value(s), p.goal);
  if (p.unit === 'km' && fmtKm) return `${fmtKm(Math.floor(v * 10) / 10)} of ${fmtKm(p.goal)}`;
  const fmt = (n: number) => (p.unit === 'km' && n < 10 ? n.toFixed(1) : fmtCount(Math.floor(n)));
  const unit = p.unit === 'km' ? ' km' : p.unit === 'drives' ? (p.goal === 1 ? ' drive' : ' drives') : p.unit === 'roads' ? ' roads' : p.unit === 'states' ? ' states' : p.unit === 'members' ? ' people' : '';
  return `${fmt(v)} of ${fmtCount(p.goal)}${unit}`;
}

/** Never suggested as something to aim for: a very long drive and driving late at night aren't goals. Earned ones stay. */
const NEVER_SUGGESTED = new Set(['long_haul', 'night_owl']);

/** The locked achievements you're closest to, for "Next adventures". */
export function nextUp(s: StatsSnapshot, unlockedIds: Set<string>, n = 3): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !unlockedIds.has(a.id) && !NEVER_SUGGESTED.has(a.id))
    .map((a) => ({ a, p: a.progress(s) }))
    .sort((x, y) => y.p - x.p)
    .slice(0, n)
    .map((x) => x.a);
}

/** Passport level from unique km: gentle early levels, then slower. */
export function level(uniqueKm: number): { level: number; title: string; from: number; to: number } {
  const steps = [0, 10, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
  const titles = ['Newcomer', 'Explorer', 'Local Legend', 'Pathfinder', 'Roamer', 'Trailblazer', 'Road Scholar', 'Navigator', 'Legend of the Long Road', 'Atlas'];
  let i = 0;
  while (i < steps.length - 1 && uniqueKm >= steps[i + 1]) i++;
  return { level: i + 1, title: titles[i], from: steps[i], to: steps[Math.min(i + 1, steps.length - 1)] };
}

/**
 * The few milestones the Passport leads with (the full patch collection is still there, one tap
 * away, and nothing already collected is ever taken away).
 */
export const MILESTONES: string[] = ['first_drive', 'gem_1', 'unique_km_100', 'places_5', 'gravel_1', 'family'];
