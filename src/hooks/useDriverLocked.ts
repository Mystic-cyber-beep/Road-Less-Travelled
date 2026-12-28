import { useEffect, useState } from 'react';
import { Moving, movingUntil, stepMoving } from '../core/moving';
import { trace } from '../services/trace';
import { useApp } from '../state/store';

// one answer for every screen, so a screen opened between two readings agrees with the rest
let known: Moving = { trip: null, fastAt: null };
/** Is the car moving right now? Changes only when the answer does, not every second. */
export function useMoving(trip: string | null, speed: number | null, lastFixAt: number | null): boolean {
  const [, tick] = useState(0);
  known = stepMoving(known, trip, speed, lastFixAt);
  const until = movingUntil(known, lastFixAt), is = Date.now() < until;
  useEffect(() => {
    if (!is) return;
    const id = setTimeout(() => tick((n) => n + 1), Math.max(0, until + 200 - Date.now()));
    return () => clearTimeout(id);
  }, [is, until]);
  return is;
}

/** Driving safety: a driver on the move sees only the essential controls. */
export function useDriverLocked(): boolean {
  const r = useApp((s) => s.recording);
  const live = useApp((s) => s.live);
  const moving = useMoving(r?.journeyId ?? null, live.speed, live.lastFixAt);
  const locked = !!r && r.activity !== 'walk' && r.role === 'driver' && r.state === 'recording' && moving;
  useEffect(() => { trace('locked', { locked, speed: live.speed }); }, [locked]);
  return locked;
}
