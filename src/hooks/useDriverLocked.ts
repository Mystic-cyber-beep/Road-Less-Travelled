import { useEffect, useState } from 'react';
import { movingUntil } from '../core/moving';
import { trace } from '../services/trace';
import { store, useApp } from '../state/store';
import { useTripShape } from '../state/trip';

/** Is the car moving right now? Changes only when the answer does, not with every position or every second. */
export function useMoving(): boolean {
  const until = () => { const l = store.get().live; return movingUntil(l.fastAt, l.lastFixAt); };
  const is = useApp(() => Date.now() < until()), [, tick] = useState(0);
  useEffect(() => {
    if (!is) return;
    let id: ReturnType<typeof setTimeout>;
    const look = () => { const left = until() - Date.now(); if (left <= 0) tick((n) => n + 1); else id = setTimeout(look, left + 200); };
    look();
    return () => clearTimeout(id);
  }, [is]);
  return is;
}

/** Driving safety: a driver on the move sees only the essential controls. */
export function useDriverLocked(): boolean {
  const r = useTripShape(), moving = useMoving();
  const locked = !!r && r.activity !== 'walk' && r.role === 'driver' && r.state === 'recording' && moving;
  useEffect(() => { trace('locked', { locked, speed: store.get().live.speed }); }, [locked]);
  return locked;
}
