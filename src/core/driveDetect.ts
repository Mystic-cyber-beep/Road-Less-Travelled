import { haversine, LonLat } from './geo';
import { FOOT, StepReading, stepsIn, surelyWalking } from './onFoot';

/**
 * Automatic drive detection, as a pure state machine so it can be tested without a phone.
 *
 * The phone wakes us when it leaves a small zone around where it last stopped (a geofence:
 * done by the phone's own low-power location system, no GPS running). We then record while
 * "checking": if the fixes show driving speeds it becomes a journey; if not (a walk to the
 * shops) the check is thrown away. A journey ends after a few minutes without moving.
 */
export interface DetectFix {
  t: number;
  lat: number;
  lon: number;
  speed: number | null; // m/s, from the GPS
  acc: number | null; // metres
}

export interface DetectState {
  phase: 'checking' | 'driving' | 'walking';
  startedAt: number;
  origin: LonLat | null; // first good fix of the check
  originAt: number;
  fastFixes: number;
  lastFixAt: number;
  lastPos: LonLat | null;
  lastPosAt: number;
  stillAnchor: LonLat | null; // where we last counted as moving
  lastMovingAt: number;
  /** during a walk: fixes at vehicle speed close together (getting into a car or bus ends the walk) */
  fastInWalk?: number;
  fastInWalkAt?: number;
  /** the steps say they left on foot (core/onFoot.ts): when, and the steps before the first place was located */
  foot?: { from: number; steps: number; /** they had been there a good while, not just parked */ long?: boolean };
  /** during a drive: the car has been standing since then and somebody seems to be on foot; not yet known to be over (core/parked.ts) */
  parkedAt?: number;
  /** during a check: a place nobody could have got to since the one before; not believed until the next one agrees */
  stray?: { p: LonLat; t: number };
}

export type Decision = 'none' | 'confirm' | 'walk' | 'abandon' | 'end';

/** Which kinds of trip automatic recording should keep (each is its own opt-in). */
export interface DetectOpts { drives: boolean; walks: boolean }
export const DRIVES_ONLY: DetectOpts = { drives: true, walks: false };

export const DETECT = {
  /** ≈ 25 km/h: faster than walking, running or most cycling */
  driveSpeed: 7,
  fastFixesNeeded: 3,
  /** or this far from where the check started, at an average driving pace… */
  confirmDistance: 800,
  confirmPace: 6,
  /** …within this long, else it wasn't a drive */
  checkTimeout: 6 * 60_000,
  /** slower than ≈ 8 km/h counts as stopped (traffic lights, queues) */
  stopSpeed: 2.2,
  stillRadius: 60,
  /** stopped this long → the journey is over */
  stopAfter: 5 * 60_000,
  /** no fixes at all for this long (phone off, underground car park) → over */
  gapEnd: 15 * 60_000,
  maxAccuracy: 50,
  /** a walk: well away from where it started, at walking pace, after a few minutes. Once it is one it is
   *  always kept, however short (owner, 30 Dec): pottering about never gets this far */
  walkAway: 250,
  walkAfter: 3 * 60_000,
  walkPaceMin: 0.5,
  walkPaceMax: 2.6,
  walkStillRadius: 40,
  /** people pause on walks (a view, a chat): a longer stop ends it */
  walkStopAfter: 8 * 60_000,
  /** left on foot, by the steps: a dog walk is slow, so it has longer to get away */
  footPaceMin: 0.25,
  footTimeout: 12 * 60_000,
  footStill: 150_000,
};

/** A check on someone who left on foot: how far they get is measured from the door, from when they set off. */
export const newFootState = (now: number, door: LonLat, foot: NonNullable<DetectState['foot']>): DetectState => ({ ...newDetectState(now), origin: door, originAt: foot.from, foot });

/**
 * Walked to the car, then drove: when the driving began. The walk to it is no part of the drive. Null when it can't be told,
 * or there was next to no walk.
 */
export function boarded(fixes: DetectFix[]): number | null {
  const at = pulledAway(fixes, 30);
  return at != null && !drivingBy(fixes, at) ? at : null;
}

/** The last place before two in a row at a car's speed, at least 20 seconds in. */
function pulledAway(fixes: DetectFix[], acc: number): number | null {
  const ok = fixes.filter((f) => f.acc == null || f.acc <= acc);
  // no speed given: how far apart the places are, less what they could be wrong by
  const v = (i: number) => (ok[i].speed != null && ok[i].speed! >= 0 ? ok[i].speed!
    : i ? (haversine([ok[i - 1].lon, ok[i - 1].lat], [ok[i].lon, ok[i].lat]) - ((ok[i].acc ?? 10) + (ok[i - 1].acc ?? 10)) / 2) / Math.max(1, (ok[i].t - ok[i - 1].t) / 1000) : 0);
  for (let i = 1; i < ok.length - 1; i++)
    if (v(i) >= 4 && v(i + 1) >= 4) return ok[i - 1].t - fixes[0].t >= 20_000 ? ok[i - 1].t : null;
  return null;
}

/**
 * The same when the places alone can't tell (rough ones seem to jump as fast as a car), or nobody knew the trip began on
 * foot: a walk down the street to another car, a lift or a bus. Cut only when the phone counted steps enough for the way
 * there. Without steps nothing is cut: a slow start, or a queue of cars, is driving too.
 */
export function boardedAfterWalk(fixes: DetectFix[], steps: StepReading[]): number | null {
  const fast = steps.length ? pulledAway(fixes, 15) : null, at = fast && rodeSlowly(fixes, steps, fast);
  if (at == null || at - fixes[0].t < 20_000) return null;
  const way = fixes.filter((f) => f.t <= at && (f.acc ?? 10) <= 60), a = way[0], b = way[way.length - 1];
  // the furthest they got from the first place: round a block and back is a way too
  const far = Math.max(...way.map((f) => haversine([a.lon, a.lat], [f.lon, f.lat]) - ((f.acc ?? 10) + (a.acc ?? 10)) / 2)), n = stepsIn(steps, a.t, b.t);
  return n != null && n >= 30 && n >= far / FOOT.stride ? at : null;
}

/** When the driving began in a trip that may have begun on foot; null: leave it whole. `foot`: they were seen to leave on foot. */
export function beganDriving(fixes: DetectFix[], steps: StepReading[], foot: boolean): number | null {
  const seen = foot ? boarded(fixes) : null;
  if (seen == null) return boardedAfterWalk(fixes, steps);
  const at = steps.length ? rodeSlowly(fixes, steps, seen) : seen;
  return at - fixes[0].t >= 20_000 ? at : null;
}

/**
 * Slowly out of a car park, round and round perhaps: the way travelled, over a minute at most, is far more than the steps in
 * it. The ride began there, not when it got fast. Only ever earlier than `till`, so it never takes more out of a drive; and
 * only from exact places, because rough ones wander about by themselves. A phone that tells of steps once a minute is
 * believed only about whole reports: where it can't be known how many were taken, nothing is changed.
 * Still so: if the last minute's steps are never told at all, that much of the walk is left in the drive: up to 148 m walking briskly, 244 m jogging (measured).
 */
function rodeSlowly(fixes: DetectFix[], steps: StepReading[], till: number): number {
  const ok: DetectFix[] = [], most = mostSteps(steps, fixes[0].t);
  for (const f of fixes) if (f.t <= till && (f.acc ?? 10) <= 12 && (!ok.length || f.t - ok[ok.length - 1].t >= 9000)) ok.push(f);
  for (let j = 1; j < ok.length; j++) {
    let way = 0;
    for (let i = j - 1; i >= 0 && ok[j].t - ok[i].t <= 63_000; i--) {
      const a = ok[i], b = ok[i + 1];
      way += Math.max(0, haversine([a.lon, a.lat], [b.lon, b.lat]) - ((a.acc ?? 10) + (b.acc ?? 10)) / 2);
      const n = most(a.t, ok[j].t);
      if (n != null && way > n * FOOT.stride + 60) return a.t;
    }
  }
  return till;
}

/**
 * The most steps that can have been taken between two moments: from the last report before the first to the first report
 * after the second. Android tells of nothing once somebody stops, so no later report means no more steps only when the
 * next one is well overdue, going by the longest wait between reports on this trip. Null: not known.
 */
function mostSteps(r: StepReading[], since: number): (from: number, to: number) => number | null {
  const last = r[r.length - 1];
  let wait = 0;
  for (let i = 1; i < r.length; i++) if (r[i - 1].t >= since) wait = Math.max(wait, r[i].t - r[i - 1].t);
  return (from, to) => {
    let a: StepReading | null = null;
    for (const x of r) if (x.t <= from) a = x;
    const b = r.find((x) => x.t >= to) ?? (wait && to >= last.t + wait + 10_000 ? last : null);
    return a && b ? b.n - a.n : null;
  };
}

/** Were they driving already by then, as far as the places too rough for `boarded` can say? Then its start would cut off real driving. */
function drivingBy(fixes: DetectFix[], till: number): boolean {
  const seen = fixes.filter((f) => f.t <= till && (f.acc ?? 10) <= 200);
  return seen.some((b, i) => (b.speed ?? 0) >= 4 || seen.slice(0, i).some((a) => {
    const s = (b.t - a.t) / 1000;
    return s >= 5 && s <= 60 && haversine([a.lon, a.lat], [b.lon, b.lat]) - (a.acc ?? 10) - (b.acc ?? 10) >= 4 * s;
  }));
}

/** Too far from one place to the next for anything on the ground (432 km/h): the phone was wrong about one of them. */
export const leapt = (a: LonLat, at: number, b: LonLat, bt: number) => { const d = haversine(a, b); return d >= 250 && d > 120 * Math.max(1, (bt - at) / 1000); };

export function newDetectState(now: number): DetectState {
  return { phase: 'checking', startedAt: now, origin: null, originAt: now, fastFixes: 0, lastFixAt: now, lastPos: null, lastPosAt: now, stillAnchor: null, lastMovingAt: now };
}

/** On foot, and by the steps plainly walking away: a walk already, without the distance and time `detectStep` asks for. */
export function walkBySteps(s: DetectState, steps: StepReading[], acc = 10): DetectState | null {
  if (s.phase !== 'checking' || !s.foot || s.fastFixes || !s.origin || !s.lastPos) return null;
  return surelyWalking(steps, s.foot, haversine(s.origin, s.lastPos), acc, s.lastPosAt) ? { ...s, phase: 'walking', lastMovingAt: s.lastPosAt, stillAnchor: s.lastPos, fastInWalk: 0 } : null;
}

/** Feed new fixes; returns the new state and what should happen. */
export function detectStep(s0: DetectState, fixes: DetectFix[], cfg = DETECT, opts: DetectOpts = DRIVES_ONLY): { state: DetectState; decision: Decision } {
  let s = { ...s0 };
  for (const f of fixes) {
    // a long silence ends a confirmed journey or walk before this fix is considered
    if (s.phase !== 'checking' && f.t - s.lastFixAt > cfg.gapEnd) return { state: s, decision: 'end' };
    s.lastFixAt = Math.max(s.lastFixAt, f.t);
    if (f.acc != null && f.acc > cfg.maxAccuracy) continue;
    const p: LonLat = [f.lon, f.lat];
    // one place kilometres off is no drive (practice phone, run 117: a trip was kept with nobody moving). When the next one is
    // there too, it was the earlier ones that were wrong: how far they get is measured from here
    if (s.phase === 'checking' && s.lastPos && leapt(s.lastPos, s.lastPosAt, p, f.t)) {
      if (!s.stray || leapt(s.stray.p, s.stray.t, p, f.t)) { s.stray = { p, t: f.t }; continue; }
      s.lastPos = s.stray.p; s.lastPosAt = s.stray.t; s.stillAnchor = s.stray.p;
      // (the door somebody walked out of is known: only kilometres say that it wasn't there)
      if (!s.foot || (s.origin && haversine(s.origin, p) >= cfg.confirmDistance)) { s.origin = s.stray.p; s.originAt = s.stray.t; }
    }
    delete s.stray;
    // speed from the GPS, or worked out from the previous good fix
    let v = f.speed != null && f.speed >= 0 ? f.speed : null;
    if (v == null && s.lastPos && f.t > s.lastPosAt) v = haversine(s.lastPos, p) / ((f.t - s.lastPosAt) / 1000);
    if (!s.origin) { s.origin = p; s.originAt = f.t; }
    if (!s.stillAnchor) s.stillAnchor = p;

    if (s.phase === 'checking') {
      if (s.foot && haversine(s.stillAnchor, p) > cfg.walkStillRadius) { s.lastMovingAt = f.t; s.stillAnchor = p; }
      if (v != null && v >= cfg.driveSpeed && v < 70) s.fastFixes++;
      const away = haversine(s.origin, p);
      const pace = f.t > s.originAt ? away / ((f.t - s.originAt) / 1000) : 0;
      if (s.fastFixes >= cfg.fastFixesNeeded || (away >= cfg.confirmDistance && pace >= cfg.confirmPace)) {
        // a drive: kept only if drives are being recorded automatically
        if (!opts.drives) return { state: { ...s, lastPos: p, lastPosAt: f.t }, decision: 'abandon' };
        s = { ...s, phase: 'driving', lastMovingAt: f.t, stillAnchor: p, lastPos: p, lastPosAt: f.t };
        return { state: s, decision: 'confirm' };
      }
      if (opts.walks && s.fastFixes === 0 && away >= cfg.walkAway && f.t - s.originAt >= cfg.walkAfter && pace >= (s.foot ? cfg.footPaceMin : cfg.walkPaceMin) && pace <= cfg.walkPaceMax) {
        s = { ...s, phase: 'walking', lastMovingAt: f.t, stillAnchor: p, lastPos: p, lastPosAt: f.t, fastInWalk: 0 };
        return { state: s, decision: 'walk' };
      }
      // on foot, still going, and not back at the door: not over yet
      const going = !!s.foot && f.t - s.startedAt <= cfg.footTimeout && away > cfg.stillRadius && f.t - s.lastMovingAt < cfg.footStill;
      if (f.t - s.startedAt > cfg.checkTimeout && !going) return { state: { ...s, lastPos: p, lastPosAt: f.t }, decision: 'abandon' };
    } else if (s.phase === 'walking') {
      // getting into a car or onto a bus ends the walk (the drive is picked up on its own)
      // (a stray fast reading now and then on a long walk is the GPS, not a car)
      if (v != null && v >= cfg.driveSpeed && v < 70) {
        s.fastInWalk = f.t - (s.fastInWalkAt ?? f.t) <= 60_000 ? (s.fastInWalk ?? 0) + 1 : 1;
        s.fastInWalkAt = f.t;
      }
      if ((s.fastInWalk ?? 0) >= cfg.fastFixesNeeded) return { state: { ...s, lastPos: p, lastPosAt: f.t }, decision: 'end' };
      if (haversine(s.stillAnchor, p) > cfg.walkStillRadius) {
        s.lastMovingAt = f.t;
        s.stillAnchor = p;
      }
      if (f.t - s.lastMovingAt >= cfg.walkStopAfter) return { state: { ...s, lastPos: p, lastPosAt: f.t }, decision: 'end' };
    } else {
      if ((v != null && v >= cfg.stopSpeed && v < 70) || haversine(s.stillAnchor, p) > cfg.stillRadius) {
        s.lastMovingAt = f.t;
        s.stillAnchor = p;
      }
      if (f.t - s.lastMovingAt >= cfg.stopAfter) return { state: { ...s, lastPos: p, lastPosAt: f.t }, decision: 'end' };
    }
    s.lastPos = p;
    s.lastPosAt = f.t;
  }
  return { state: s, decision: 'none' };
}

/** With no new fixes (e.g. the app was opened), has the check or journey run out? */
export function detectIdle(s: DetectState, now: number, cfg = DETECT): Decision {
  const most = s.foot && now - s.lastFixAt < 120_000 ? cfg.footTimeout : cfg.checkTimeout;
  if (s.phase === 'checking') return now - s.startedAt > most + 60_000 ? 'abandon' : 'none';
  if (now - s.lastFixAt > cfg.gapEnd) return 'end';
  const stop = s.phase === 'walking' ? cfg.walkStopAfter : cfg.stopAfter;
  return now - s.lastMovingAt >= stop + 60_000 ? 'end' : 'none';
}

/** Walks keep tripping the zone: make it bigger after recent false alarms (saves battery). */
export function zoneRadius(recentMisses: number[], now: number): number {
  const n = recentMisses.filter((t) => now - t < 60 * 60_000).length;
  return n >= 4 ? 1000 : n >= 2 ? 500 : 200;
}

/** Local time `hour`:00 on the next day (or today, if that is still ahead). */
export function nextLocalHour(now: number, hour: number): number {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}
