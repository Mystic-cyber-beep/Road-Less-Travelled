import { haversine, LonLat } from './geo';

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
  phase: 'checking' | 'driving';
  startedAt: number;
  origin: LonLat | null; // first good fix of the check
  originAt: number;
  fastFixes: number;
  lastFixAt: number;
  lastPos: LonLat | null;
  lastPosAt: number;
  stillAnchor: LonLat | null; // where we last counted as moving
  lastMovingAt: number;
}

export type Decision = 'none' | 'confirm' | 'abandon' | 'end';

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
};

export function newDetectState(now: number): DetectState {
  return { phase: 'checking', startedAt: now, origin: null, originAt: now, fastFixes: 0, lastFixAt: now, lastPos: null, lastPosAt: now, stillAnchor: null, lastMovingAt: now };
}

/** Feed new fixes; returns the new state and what should happen. */
export function detectStep(s0: DetectState, fixes: DetectFix[], cfg = DETECT): { state: DetectState; decision: Decision } {
  let s = { ...s0 };
  for (const f of fixes) {
    // a long silence ends a confirmed journey before this fix is considered
    if (s.phase === 'driving' && f.t - s.lastFixAt > cfg.gapEnd) return { state: s, decision: 'end' };
    s.lastFixAt = Math.max(s.lastFixAt, f.t);
    if (f.acc != null && f.acc > cfg.maxAccuracy) continue;
    const p: LonLat = [f.lon, f.lat];
    // speed from the GPS, or worked out from the previous good fix
    let v = f.speed != null && f.speed >= 0 ? f.speed : null;
    if (v == null && s.lastPos && f.t > s.lastPosAt) v = haversine(s.lastPos, p) / ((f.t - s.lastPosAt) / 1000);
    if (!s.origin) { s.origin = p; s.originAt = f.t; }
    if (!s.stillAnchor) s.stillAnchor = p;

    if (s.phase === 'checking') {
      if (v != null && v >= cfg.driveSpeed && v < 70) s.fastFixes++;
      const away = haversine(s.origin, p);
      const pace = f.t > s.originAt ? away / ((f.t - s.originAt) / 1000) : 0;
      if (s.fastFixes >= cfg.fastFixesNeeded || (away >= cfg.confirmDistance && pace >= cfg.confirmPace)) {
        s = { ...s, phase: 'driving', lastMovingAt: f.t, stillAnchor: p, lastPos: p, lastPosAt: f.t };
        return { state: s, decision: 'confirm' };
      }
      if (f.t - s.startedAt > cfg.checkTimeout) return { state: { ...s, lastPos: p, lastPosAt: f.t }, decision: 'abandon' };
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
  if (s.phase === 'checking') return now - s.startedAt > cfg.checkTimeout + 60_000 ? 'abandon' : 'none';
  if (now - s.lastFixAt > cfg.gapEnd) return 'end';
  return now - s.lastMovingAt >= cfg.stopAfter + 60_000 ? 'end' : 'none';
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
