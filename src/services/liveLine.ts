import { useEffect, useRef, useState } from 'react';
import { straight } from '../core/bySteps';
import type { LonLat } from '../core/geo';
import { LiveLine, NO_LINE, liveLine } from '../core/liveLine';
import { inSteps } from './pauses';

/** The line of the trip being recorded, for a map. A new position is drawn at once; a long trip that has just been opened again is gone through a little at a time first, and what comes meanwhile is drawn with it. */
export function watchLiveLine(walk: boolean, show: (l: LiveLine) => void) {
  const line = liveLine(walk);
  let on = true, busy = false, next: LonLat[] | null = null;
  const look = async (track: LonLat[]): Promise<void> => {
    if (!on) return;
    if (busy) { next = track; return; }
    if (line.left(track) <= 3) return show(straight(line.steps(track)));
    busy = true;
    const l = await inSteps('new positions', line.steps(track), () => !on).catch(() => null);
    busy = false;
    if (!on) return;
    if (l) show(l);
    if (next) { const t = next; next = null; return look(t); }
  };
  return { look, stop: () => { on = false; } };
}
export function useLiveLine(track: LonLat[], walk: boolean): LiveLine {
  const [l, setL] = useState(NO_LINE), watch = useRef<ReturnType<typeof watchLiveLine> | null>(null);
  useEffect(() => { const w = (watch.current = watchLiveLine(walk, setL)); return () => w.stop(); }, [walk]);
  useEffect(() => { watch.current?.look(track); }, [track, walk]);
  return l;
}
