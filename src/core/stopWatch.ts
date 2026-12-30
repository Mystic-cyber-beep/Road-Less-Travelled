import { LonLat, haversine } from './geo';
import { DETECT, DetectFix } from './driveDetect';

/**
 * Has someone who started recording by hand stopped? Uses only what the phone measured: fixes that
 * keep arriving from one spot. Losing GPS is not the same as stopping, so silence alone ends a
 * recording only after a long time, and never before the first fix.
 */
export interface StopWatch {
  anchor: LonLat | null;
  /** the last fix that had clearly moved away from the anchor */
  lastMovingAt: number;
  lastFixAt: number;
  /** the person chose to keep recording through stops */
  keep?: boolean;
  /** it has been well away from where it began. Until then, a walk may be laps of a garden */
  went?: boolean;
}
export type StopState = { state: 'moving' | 'stopped' | 'no-gps' | 'end'; stoppedMs: number; endsInMs: number | null };

export const STOP = {
  walkAfter: DETECT.walkStopAfter,
  driveAfter: DETECT.stopAfter,
  /** show "stopped" (with the countdown) once still for this long */
  notice: 2 * 60_000,
  /** no fixes at all for this long, after having had some: over, ended at the last fix */
  silence: 30 * 60_000,
};

export const newStopWatch = (now: number, keep?: boolean): StopWatch => ({ anchor: null, lastMovingAt: now, lastFixAt: 0, ...(keep ? { keep } : {}) });

export function stepStopWatch(s0: StopWatch, fixes: DetectFix[], walk: boolean): StopWatch {
  const s = { ...s0 };
  for (const f of fixes) {
    if (f.t <= s.lastFixAt) continue; // out of order or repeated
    s.lastFixAt = f.t;
    if (f.acc != null && f.acc > DETECT.maxAccuracy) continue;
    const p: LonLat = [f.lon, f.lat];
    if (!s.anchor) { s.anchor = p; s.lastMovingAt = Math.max(s.lastMovingAt, f.t); continue; }
    // on foot GPS wanders about as far as its own accuracy: that isn't walking
    const away = haversine(s.anchor, p) > Math.max(walk ? DETECT.walkStillRadius : DETECT.stillRadius, 1.5 * (f.acc ?? 0));
    const fast = !walk && f.speed != null && f.speed >= DETECT.stopSpeed && f.speed < 70;
    if (away || fast) { s.lastMovingAt = f.t; s.anchor = p; s.went = true; }
  }
  return s;
}

/** A walk that stays close in is still a walk while steps are being taken: at least this many a minute, for up to an hour. */
export const CLOSE_IN = { every: 60_000, steps: 30, most: 60 * 60_000 };
/** Is it time to ask the step counter whether this walk, which GPS sees as standing still, is still going? */
export const askSteps = (s: StopWatch, startedAt: number): boolean =>
  !s.went && s.lastFixAt - s.lastMovingAt >= CLOSE_IN.every && s.lastFixAt - startedAt <= CLOSE_IN.most;

export function readStopWatch(s: StopWatch, now: number, walk: boolean): StopState {
  if (!s.lastFixAt) return { state: 'no-gps', stoppedMs: 0, endsInMs: null };
  const after = walk ? STOP.walkAfter : STOP.driveAfter;
  const silent = now - s.lastFixAt;
  // only the time fixes actually showed the phone in one place counts as stopped
  const still = Math.max(0, s.lastFixAt - s.lastMovingAt);
  if (!s.keep && (still >= after || silent >= STOP.silence)) return { state: 'end', stoppedMs: still, endsInMs: 0 };
  if (silent > 60_000) return { state: 'no-gps', stoppedMs: still, endsInMs: null };
  if (still < STOP.notice) return { state: 'moving', stoppedMs: still, endsInMs: null };
  return { state: 'stopped', stoppedMs: still, endsInMs: s.keep ? null : after - still };
}
