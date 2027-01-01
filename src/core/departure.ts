import { haversine } from './geo';
import { FOOT, StepReading, leftOnFoot, setOff, steady } from './onFoot';

/**
 * Setting off, seen from the quiet watch (Android). While nothing is recorded the app looks about once a minute, so a
 * drive could begin a minute, and more than a kilometre, before it was noticed. A hint of movement from the phone (its
 * significant-motion sensor, or "in a vehicle") now brings a short run of closer looks, and the looks taken on the
 * way out become the trip's first points: real, measured places, never a guess.
 */
export interface Look { t: number; lat: number; lon: number; speed: number | null; acc: number | null }
export interface Parked { lat: number; lon: number; at: number }
/** a run of closer looks the phone has started by itself: when, and whether it said "in a vehicle" */
export interface Quick { since: number; vehicle: boolean; /** runs just before this one that came to nothing */ idle?: number; /** GPS is on for it */ gps?: boolean }
/** Walks are wanted, and the phone's step counter can be read: its readings, checks for nothing within the hour, and when GPS last found nobody leaving */
export interface Foot { steps: StepReading[]; misses: number; gpsAt: number; /** how many of those there were, this one included, and where the one before found them */ runs?: number; was?: Look; now: number }

export const QUICK = {
  every: 10_000,
  /** the phone goes back to its slow looks by itself after this long, whatever the app does (Motion.kt has the same) */
  max: 120_000,
  /** still at the parked place after this long: only pottering about, so back to slow looks at once */
  still: 10_000,
  /** on their feet at the same place (a cook, a nurse): after this many runs for nothing, one look each
   *  is enough, and the phone is asked again only after a short rest */
  idle: 3,
  rest: 30_000,
  /** longer when the phone says "vehicle": the engine is on, the driver is looking for their sunglasses */
  stillVehicle: 60_000,
  /** two looks further apart than this aren't one movement */
  joined: 35_000,
  /** faster than anyone runs, after taking off everything the two looks could be wrong by */
  sure: 4,
  keep: 3 * 60_000,
};

const dist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => haversine([a.lon, a.lat], [b.lon, b.lat]);
const accOf = (l: Look) => l.acc ?? 999;
const atHome = (p: Parked, l: Look) => dist(p, l) <= Math.max(60, accOf(l));

/** The looks that lead straight up to `looks[k]`: close in time, exact enough, each further from the parked place. */
function wayOut(p: Parked, looks: Look[], k: number, walking = false): number {
  let i = k;
  while (i > 0) {
    const a = looks[i - 1], b = looks[i];
    if (walking) {
      // right back to the door: the last look inside is the first point
      if (b.t - a.t > FOOT.joined || accOf(a) > 60 || dist(p, a) >= dist(p, b) + 10 || dist(p, b) <= Math.max(FOOT.door, accOf(b))) break;
    } else if (b.t - a.t > QUICK.joined || accOf(a) > 100 || dist(p, a) >= dist(p, b) || atHome(p, b)) break;
    i--;
  }
  return i;
}

/** The looks kept so far that lead away from the parked place on foot, for a walk that something else noticed first. */
export function walkedOut(p: Parked, looks: Look[], now: number): Look[] {
  const last = looks[looks.length - 1];
  return !last || now - last.t > FOOT.joined || dist(p, last) <= Math.max(FOOT.door, accOf(last)) ? [] : looks.slice(wayOut(p, looks, looks.length - 1, true));
}

/**
 * A day on their feet, away from the car, brought GPS for two minutes of every five. Once that has come to nothing twice,
 * a glance is enough. It is still tried as often: resting longer lost whole walks where there is no Wi-Fi to see them by.
 */
function glanced(looks: Look[], quick: Quick, foot: Foot): boolean {
  if (!quick.gps || quick.vehicle || (foot.runs ?? 0) <= FOOT.glances) return false;
  const good = looks.filter((l) => l.t >= quick.since && accOf(l) <= 60), last = good[good.length - 1], on = foot.now - quick.since;
  if (!last) return false; // no answer yet isn't an answer: GPS can need a minute or more, and a run given up before then would miss the walk
  // moving along, or not where they were: this may be the walk
  return on >= FOOT.glance && last.t - good[0].t >= FOOT.glance / 2 && !!foot.was && dist(foot.was, last) <= FOOT.sameSpot && dist(good[0], last) <= FOOT.sameStep;
}

/**
 * One batch of looks. `go`: this is a departure, and these are its first points. `calm`: nobody has gone anywhere, so
 * the closer looks can stop. `radius`: how far from the parked place counts as gone at any speed.
 */
export function watchLooks(before: Look[], batch: Look[], parked: Parked, radius: number, quick: Quick | null, foot: Foot | null = null): { looks: Look[]; go: Look[] | null; calm: boolean; /** they left on foot */ onFoot?: boolean; /** walking, and it isn't clear whether they have left: GPS is worth it */ closer?: boolean; /** they are still where the last GPS run found them: this one can end */ enough?: boolean } {
  const fresh = batch.filter((l) => accOf(l) <= 200 && l.t >= parked.at).sort((a, b) => a.t - b.t);
  const last = fresh.length ? fresh[fresh.length - 1].t : 0;
  const old = before.filter((l) => l.t >= parked.at && l.t >= last - QUICK.keep && (!fresh.length || l.t < fresh[0].t));
  const looks = [...old, ...fresh];
  for (let k = old.length; k < looks.length; k++) {
    const l = looks[k], acc = accOf(l), d = dist(parked, l), from = wayOut(parked, looks, k), first = looks[from];
    const told = (l.speed ?? 0) >= 5 && acc <= 100 && d >= 100;
    // no speed (Wi-Fi and mobile network give none): two steps in a row, each further out, faster than running
    const seen = k - from >= 2 && acc <= 100 && d >= 100 && dist(first, l) - accOf(first) - acc >= QUICK.sure * ((l.t - first.t) / 1000);
    if (foot && !told && !seen && k > 0
      && leftOnFoot(foot.steps, { ...looks[k - 1], d: dist(parked, looks[k - 1]) }, { ...l, d }, foot.misses >= FOOT.giveUp ? FOOT.awayLast : foot.misses >= 2 ? FOOT.awayLater : FOOT.away))
      return { looks: [], go: looks.slice(wayOut(parked, looks, k, true)), calm: false, onFoot: true };
    if (told || seen || d >= Math.max(300, 2 * acc, radius)) {
      const feet = !!foot && !told && !seen && (setOff(foot.steps, l.t, d)?.steps ?? 0) >= Math.max(50, (d - acc) / FOOT.stride / 2);
      return { looks: [], go: looks.slice(feet ? wayOut(parked, looks, k, true) : from), calm: false, ...(feet ? { onFoot: true } : {}) };
    }
  }
  const now = looks[looks.length - 1];
  const calm = !!quick && !!now && now.t - quick.since >= (quick.vehicle ? QUICK.stillVehicle : (quick.idle ?? 0) >= QUICK.idle ? 0 : QUICK.still) && atHome(parked, now);
  const lost = !!batch.length && !fresh.length && batch.every((l) => accOf(l) > 200);
  const enough = !!foot && !!quick && glanced(looks, quick, foot);
  if (!foot || !(now || lost) || !steady(foot.steps, foot.now)) return { looks, go: null, calm, ...(enough && !calm ? { enough } : {}) };
  // walking along. Further from the parked place than a room or two, or no idea where: stay with it, with GPS
  const leaving = lost || dist(parked, now) >= FOOT.doubt || accOf(now) > 60, still = calm && !leaving && (quick?.idle ?? 0) >= QUICK.idle;
  return { looks, go: null, calm: still, ...(enough && !still ? { enough } : {}), ...(leaving && !quick?.gps && foot.now - foot.gpsAt >= FOOT.gpsRest ? { closer: true } : {}) };
}

/** Metres, in a straight line, between the parked place and a trip's first point, when it's plainly more than the looks could be wrong by. */
export function startGap(parked: Parked | null, first: Look | undefined, least = 250): number | null {
  if (!parked || !first) return null;
  const d = dist(parked, first);
  return d >= least + accOf(first) && d <= 20_000 ? Math.round(d) : null;
}
