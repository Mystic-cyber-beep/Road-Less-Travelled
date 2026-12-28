import { useEffect, useState } from 'react';
import { trace } from '../services/trace';
import { useApp } from '../state/store';

/** Is the car moving right now? Changes only when the answer does, not every second. */
export function useMoving(speed: number | null, lastFixAt: number | null): boolean {
  const fresh = () => !!speed && speed > 3 && !!lastFixAt && Date.now() - lastFixAt < 30_000;
  const [, tick] = useState(0);
  const is = fresh();
  useEffect(() => {
    if (!is) return;
    const id = setTimeout(() => tick((n) => n + 1), Math.max(0, lastFixAt! + 30_500 - Date.now()));
    return () => clearTimeout(id);
  }, [is, lastFixAt]);
  return is;
}

/** Driving safety: a driver on the move sees only the essential controls. */
export function useDriverLocked(): boolean {
  const r = useApp((s) => s.recording);
  const live = useApp((s) => s.live);
  const moving = useMoving(live.speed, live.lastFixAt);
  const locked = !!r && r.activity !== 'walk' && r.role === 'driver' && r.state === 'recording' && moving;
  useEffect(() => { trace('locked', { locked, speed: live.speed }); }, [locked]);
  return locked;
}
