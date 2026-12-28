import { useEffect, useState } from 'react';
import { movingUntil } from '../core/moving';
import { trace } from '../services/trace';
import { useApp } from '../state/store';

/** Is the car moving right now? Changes only when the answer does, not every second. */
export function useMoving(fastAt: number | null, lastFixAt: number | null): boolean {
  const [, tick] = useState(0);
  const until = movingUntil(fastAt, lastFixAt), is = Date.now() < until;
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
  const moving = useMoving(live.fastAt, live.lastFixAt);
  const locked = !!r && r.activity !== 'walk' && r.role === 'driver' && r.state === 'recording' && moving;
  useEffect(() => { trace('locked', { locked, speed: live.speed }); }, [locked]);
  return locked;
}
