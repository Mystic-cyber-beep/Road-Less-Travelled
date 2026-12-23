/**
 * Adventures and challenges: actionable checklists whose progress comes only from what you
 * actually did after starting them (recorded drives and walks, places you saved, built-in
 * places you stopped at). Nothing rewards speed, distance in a hurry or risk.
 */
import type { PlaceKind } from './places';
import type { Motif, PaletteName } from '../components/art';

export type StepKind =
  | 'new_road_km' // km of road you'd never driven
  | 'new_streets' // different named streets driven for the first time
  | 'visit' // stop at (or save) a public place of these kinds
  | 'save_place' // save a place you've been to in Discoveries
  | 'photo_place' // ...with a photo
  | 'walks' // record walks
  | 'walk_km' // distance on foot
  | 'adventure_trips' // trips tagged (or suggested as) Adventure
  | 'new_towns'; // suburbs or towns you'd never been through

export interface Step { kind: StepKind; goal: number; kinds?: PlaceKind[] }

export interface ChallengeSpec {
  title: string;
  blurb: string;
  steps: Step[];
  days: number | null; // time to complete, or open-ended
  motif: Motif;
  palette: PaletteName;
}

/** Activity since a challenge started. */
export interface Activity {
  newRoadKm: number;
  newStreets: number;
  visits: Partial<Record<PlaceKind, number>>;
  placesSaved: number;
  placesWithPhoto: number;
  walks: number;
  walkKm: number;
  adventureTrips: number;
  newTowns: number;
}
export const NO_ACTIVITY: Activity = { newRoadKm: 0, newStreets: 0, visits: {}, placesSaved: 0, placesWithPhoto: 0, walks: 0, walkKm: 0, adventureTrips: 0, newTowns: 0 };

export const STARTERS: Record<string, ChallengeSpec> = {
  backyard: {
    title: 'Backyard Explorer', blurb: 'Adventure starts close to home. Find the streets you always drive past.', days: 14, motif: 'signpost', palette: 'meadow',
    steps: [{ kind: 'new_streets', goal: 5 }, { kind: 'visit', goal: 1, kinds: ['reserve', 'picnic'] }, { kind: 'save_place', goal: 1 }],
  },
  lookouts: {
    title: 'Lookout Hunter', blurb: 'Climb a little higher and see where you live from above.', days: 30, motif: 'peaks', palette: 'dusk',
    steps: [{ kind: 'visit', goal: 2, kinds: ['lookout'] }, { kind: 'new_road_km', goal: 10 }, { kind: 'photo_place', goal: 1 }],
  },
  water: {
    title: 'Follow the Water', blurb: 'A beach, a waterfall, and the quiet roads between them.', days: 30, motif: 'waterfall', palette: 'ocean',
    steps: [{ kind: 'visit', goal: 1, kinds: ['beach'] }, { kind: 'visit', goal: 1, kinds: ['waterfall'] }, { kind: 'adventure_trips', goal: 2 }],
  },
  onfoot: {
    title: 'On Foot', blurb: 'Some places are best found walking.', days: 14, motif: 'forest', palette: 'forest',
    steps: [{ kind: 'walks', goal: 3 }, { kind: 'walk_km', goal: 5 }, { kind: 'visit', goal: 1, kinds: ['reserve', 'waterfall', 'lookout'] }],
  },
  towns: {
    title: 'New Horizons', blurb: 'Pass through places you’ve only seen on signs.', days: null, motif: 'town', palette: 'desert',
    steps: [{ kind: 'new_towns', goal: 3 }, { kind: 'new_road_km', goal: 25 }, { kind: 'save_place', goal: 2 }],
  },
};

const KIND_WORDS: Record<PlaceKind, [string, string]> = {
  lookout: ['lookout', 'lookouts'], waterfall: ['waterfall', 'waterfalls'], beach: ['beach', 'beaches'],
  picnic: ['picnic spot', 'picnic spots'], reserve: ['park or reserve', 'parks or reserves'], camp: ['campground', 'campgrounds'],
  garden: ['garden', 'gardens'], heritage: ['heritage site', 'heritage sites'], scenic: ['scenic drive', 'scenic drives'],
  thrift: ['op shop', 'op shops'], cafe: ['café', 'cafés'], market: ['market', 'markets'], farm: ['farm gate', 'farm gates'],
};
const or = (kinds: PlaceKind[], n: number) => kinds.map((k) => KIND_WORDS[k][n === 1 ? 0 : 1]).join(' or ');

/** "Visit 2 lookouts", "Drive 10 km of new road" (km in the phone's units via fmtKm). */
export function stepLabel(s: Step, fmtKm: (km: number) => string = (k) => `${k} km`): string {
  switch (s.kind) {
    case 'new_road_km': return `Drive ${fmtKm(s.goal)} of road you’ve never driven`;
    case 'new_streets': return `Explore ${s.goal} street${s.goal === 1 ? '' : 's'} you’ve never driven`;
    case 'visit': return `Stop at ${s.goal === 1 ? 'a' : s.goal} public ${or(s.kinds ?? ['reserve'], s.goal)}`;
    case 'save_place': return `Save ${s.goal === 1 ? 'a new place' : `${s.goal} new places`} you’ve been to`;
    case 'photo_place': return `Save a place with ${s.goal === 1 ? 'a photo' : `${s.goal} photos`}`;
    case 'walks': return `Record ${s.goal} walk${s.goal === 1 ? '' : 's'}`;
    case 'walk_km': return `Walk ${fmtKm(s.goal)}`;
    case 'adventure_trips': return `Take ${s.goal} adventure trip${s.goal === 1 ? '' : 's'}`;
    case 'new_towns': return `Pass through ${s.goal} new suburb${s.goal === 1 ? '' : 's'} or town${s.goal === 1 ? '' : 's'}`;
  }
}

/** How to make progress, in a sentence (shown under each step). */
export const STEP_HINT: Record<StepKind, string> = {
  new_road_km: 'Turn on Wander: amber roads are the ones you’ve never driven.',
  new_streets: 'Wander shows unfamiliar streets in amber near you.',
  visit: 'Counts when a drive or walk you record ends there, or when you save it in Discoveries.',
  save_place: 'Discoveries › Save a place here, after you’ve been.',
  photo_place: 'Add a photo when you save a place.',
  walks: 'Start › Walking.',
  walk_km: 'Start › Walking. Steps are optional.',
  adventure_trips: 'Trips with lots of new road count; or tag a trip Adventure in Journeys.',
  new_towns: 'Places are named after each drive, when there’s reception.',
};

export function stepValue(s: Step, a: Activity): number {
  switch (s.kind) {
    case 'new_road_km': return a.newRoadKm;
    case 'new_streets': return a.newStreets;
    case 'visit': return (s.kinds ?? []).reduce((n, k) => n + (a.visits[k] ?? 0), 0);
    case 'save_place': return a.placesSaved;
    case 'photo_place': return a.placesWithPhoto;
    case 'walks': return a.walks;
    case 'walk_km': return a.walkKm;
    case 'adventure_trips': return a.adventureTrips;
    case 'new_towns': return a.newTowns;
  }
}

export const stepDone = (s: Step, a: Activity) => stepValue(s, a) >= s.goal;
export const challengeDone = (spec: ChallengeSpec, a: Activity) => spec.steps.every((s) => stepDone(s, a));
export function challengeProgress(spec: ChallengeSpec, a: Activity): number {
  return spec.steps.reduce((p, s) => p + Math.min(1, stepValue(s, a) / s.goal), 0) / spec.steps.length;
}

/** Custom challenges keep to sensible, safe goals. */
export const STEP_LIMITS: Record<StepKind, [number, number]> = {
  new_road_km: [1, 500], new_streets: [1, 100], visit: [1, 20], save_place: [1, 30], photo_place: [1, 30],
  walks: [1, 60], walk_km: [1, 300], adventure_trips: [1, 60], new_towns: [1, 50],
};
export function validCustom(spec: ChallengeSpec): string | null {
  if (!spec.title.trim() || spec.title.trim().length > 40) return 'Give it a name (up to 40 letters).';
  if (!spec.steps.length || spec.steps.length > 6) return 'Choose between one and six steps.';
  for (const s of spec.steps) {
    const [lo, hi] = STEP_LIMITS[s.kind];
    if (!(s.goal >= lo && s.goal <= hi)) return `Choose a goal between ${lo} and ${hi}.`;
    if (s.kind === 'visit' && !s.kinds?.length) return 'Choose what kind of place to visit.';
  }
  if (spec.days != null && !(spec.days >= 1 && spec.days <= 366)) return 'Choose up to a year.';
  return null;
}

/** Family challenge: a shared goal reached together, from roads each person already shares. */
export function familyProgress(contrib: { userId: string; km: number }[], goalKm: number) {
  const total = contrib.reduce((s, c) => s + c.km, 0);
  return { total, done: total >= goalKm, share: Math.min(1, total / goalKm) };
}
