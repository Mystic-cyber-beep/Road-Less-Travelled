import { PlaceKind } from './places';

/**
 * Does an outing really fit the time? Not the straight line to the pin: the drive there and back
 * (an estimate, padded because it isn't routed), any walk from the car park both ways, time there,
 * and a buffer. A beach that is close as the crow flies but is a 2.5-hour return hike, or only
 * reachable by 4WD, doesn't fit a two-hour outing in an ordinary car.
 */
export interface FitInput {
  /** one-way drive estimate in minutes (from straight-line distance) */
  driveMin: number;
  /** is the drive time routed (true) or estimated from distance (false)? */
  routed: boolean;
  /** the reviewed walk, car park and back, in minutes (when known): the whole walk, never doubled */
  walkMin?: number;
  /** minutes to allow there, when known to need more than the usual for its kind (a big museum) */
  stayMin?: number;
  /** for a scenic drive: driving the road itself, in minutes */
  routeMin?: number;
  /** what kind of place it is: a lookout is a quick stop, a garden isn't */
  kind: PlaceKind;
  /** the access note, checked for 4WD-only access */
  access?: string;
  vehicle: '2wd' | '4wd';
}
export interface Fit {
  fits: boolean;
  totalMin: number;
  parts: { drive: number; walk: number; stay: number; buffer: number };
  reason?: 'too-long' | '4wd-only';
  approximate: boolean;
}

/** An unhurried but short stop at each kind of place (minutes), when no walk is recorded for it. */
export const STAY_MIN: Record<PlaceKind, number> = { lookout: 15, camp: 20, heritage: 25, reserve: 30, picnic: 30, beach: 30, waterfall: 30, garden: 40, scenic: 0, thrift: 25, cafe: 30, market: 45, farm: 25 };
/** With a recorded walk, the walk is the visit: this is just the time to stop and look. */
export const LOOK_MIN = 10;
/** Straight-line estimates are padded by this much, because the roads are rarely straight. */
export const UNROUTED_PAD = 1.25;

export const needs4wd = (access?: string) => !!access && /\b(4WD|4x4|four[- ]wheel[- ]drive)\b[^.]*\b(only|required|needed)\b|\b(only|required)\b[^.]*\b(4WD|4x4)\b/i.test(access);

export function gemFit(x: FitInput, minutes: number): Fit {
  const drive = Math.round(2 * x.driveMin * (x.routed ? 1 : UNROUTED_PAD)) + (x.routeMin ?? 0);
  const walk = x.walkMin ?? 0;
  const stay = walk ? LOOK_MIN : Math.max(STAY_MIN[x.kind], x.stayMin ?? 0);
  const buffer = Math.round((drive + walk + stay) * 0.1);
  const totalMin = drive + walk + stay + buffer;
  const base = { totalMin, parts: { drive, walk, stay, buffer }, approximate: !x.routed };
  if (x.vehicle === '2wd' && needs4wd(x.access)) return { ...base, fits: false, reason: '4wd-only' };
  return { ...base, fits: totalMin <= minutes, ...(totalMin > minutes ? { reason: 'too-long' as const } : {}) };
}

export const fmtMin = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`);
