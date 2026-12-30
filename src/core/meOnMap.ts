import { LonLat, haversine } from './geo';
import { Fix, MapLook, Marker, Motion, Travel, TravelState, onFoot, stepTravel, travelMarker, walkerOf } from './vehicleMarkers';

/**
 * Which "you" stands on your own map. It only ever says what is known: a walk being recorded is a walker,
 * a drive is your vehicle, and with nothing being recorded it is the way you last really travelled, or
 * what you picked. It works from positions the map is already showing: nothing here asks the phone for
 * more, records anything, or changes a recording.
 */
export interface MeRec { id: string; paused: boolean; /** automatic recording hasn't decided yet what this is */ checking: boolean; activity?: 'walk' }
/** The last trip saved on this phone, and where it ended. */
export interface LastTrip { as: 'drive' | 'walk'; endedAt: number; end: LonLat | null }
export interface Seen { key: string; travel: TravelState }

/** This long after stopping, a vehicle is no longer "how you are travelling": you're a person again. */
export const PARKED_MS = 30 * 60_000;
const NEAR_M = 150;
/** Steps' pace for this long before anyone is shown walking without a walk being recorded. */
const STEPS_MS = 10_000;
/** With no new position for this long, nothing on the map pretends to be moving. */
export const QUIET_MS = 12_000;
/** After parking and walking, at least this much of the way behind you was certainly walked (see stepTravel). */
export const WALKED_M = 60;

const known = (r: MeRec | null): r is MeRec => !!r && !r.checking;

/** One more position the map has shown. */
export function stepSeen(s: Seen | null, f: Fix, rec: MeRec | null, last: LastTrip | null): Seen {
  const key = known(rec) ? rec.id : 'idle';
  if (known(rec) && s?.key !== key) return { key, travel: stepTravel(null, f, rec.activity ?? 'drive') };
  // first look, or a trip was recorded and finished while no map was open
  if (!s || (!known(rec) && !!last && last.endedAt > s.travel.at && f.t - s.travel.at > 60_000)) {
    const atTheCar = !!last && last.as === 'drive' && f.t - last.endedAt < PARKED_MS && (!last.end || haversine(last.end, [f.lon, f.lat]) < NEAR_M);
    return { key, travel: { ...stepTravel(null, f, atTheCar ? 'drive' : 'walk'), parkedSince: atTheCar ? last!.endedAt : null } };
  }
  let travel = stepTravel(s.travel, f, 'walk');
  if (!known(rec) && travel.as !== 'walk' && f.t - (travel.parkedSince ?? travel.at) >= PARKED_MS) travel = { ...travel, as: 'walk', parkedSince: null };
  return { key, travel };
}

export interface MeLook {
  id: Marker;
  state: 'walking' | 'driving' | 'paused' | 'parked' | 'resting';
  /** really moving just now: the only time the direction arrow, puffs or steps are drawn as going on */
  moving: boolean;
  stride: boolean;
  trail: 'steps' | 'puffs' | null;
  /** at most this many metres of trail, whatever the zoom */
  trailMax: number;
}

export function meLook(look: MapLook, x: { rec: MeRec | null; seen: Seen | null; motion: Motion | null; now: number; /** while sharing live: how others see you, so both maps agree */ shared?: Travel | null }): MeLook {
  const { rec, seen, motion, now } = x;
  const going = !!motion?.moving && now - motion.at < QUIET_MS;
  const steps = !!seen?.travel.steady && seen.travel.at - seen.travel.steady.t >= STEPS_MS;
  const as: Travel = seen?.travel.as ?? 'walk';
  if (known(rec)) {
    const walk = rec.activity === 'walk';
    const how: Travel = walk ? 'walk' : x.shared ?? (as === 'walk' && seen?.key === rec.id ? 'walk' : 'drive');
    const moving = going && !rec.paused;
    const id = travelMarker(look, how), foot = how === 'walk';
    return {
      id, moving, stride: moving && onFoot(id) && (walk || steps), state: rec.paused ? 'paused' : foot ? 'walking' : moving ? 'driving' : 'parked',
      trail: rec.paused || !look.trail || how === 'unsure' ? null : foot ? 'steps' : 'puffs', trailMax: foot && !walk ? WALKED_M : Infinity,
    };
  }
  const foot = x.shared ? x.shared === 'walk' : as === 'walk';
  const sure = going && (!foot || steps); // someone drifting about on poor GPS isn't walking
  const id = x.shared ? travelMarker(look, x.shared)
    : sure || look.rest === 'auto' ? (foot ? walkerOf(look) : look.drive)
      : look.rest === 'walk' ? walkerOf(look) : look.rest === 'drive' ? look.drive : 'dot';
  return { id, moving: sure, stride: sure && onFoot(id), state: sure ? (foot ? 'walking' : 'driving') : onFoot(id) || id === 'dot' ? 'resting' : 'parked', trail: null, trailMax: 0 };
}
