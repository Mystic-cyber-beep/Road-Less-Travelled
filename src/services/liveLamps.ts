import { AppState } from 'react-native';
import { LonLat, bearing, haversine } from '../core/geo';
import { LampRun, addAhead, apartAt, lampsBehind, newRun, roadAhead, stepLamps } from '../core/lampsAhead';
import { tileKeyFor } from '../core/roads';
import { store } from '../state/store';
import { roadSize, savedWays } from './roadData';

/**
 * The street lamps beside the trip being recorded, for the map while somebody can see it. Nothing here runs without the map open
 * and the app in front, no timer is ever set, no road is ever asked for, and nothing is kept: it only looks at roads this phone
 * already has, and only every so often along the way (core/lampsAhead.ts).
 */
/** A square bigger than this is a great deal to read for a decoration: there, lamps are simply lit as they go. */
const MOST = 4_000_000;
export async function lookAhead(p: LonLat, heading: number, walk: boolean, speed: number | null): Promise<LonLat[] | null> {
  const key = tileKeyFor(p[0], p[1]);
  const n = await roadSize(key);
  if (!n || n > MOST) return null;
  const ways = (await savedWays([key])).get(key);
  return ways ? roadAhead(ways, p, heading, apartAt(walk, speed) * 5, walk) : null;
}
/** Watches the trip and says when the lamps change. Gives back how to stop. */
export function watchLamps(changed: (r: LampRun) => void): () => void {
  let run: LampRun = newRun(), track: LonLat[] | null = null, id = '', looking = false, on = true;
  const look = () => {
    const s = store.get(), rec = s.recording;
    // in a pocket or behind another app nothing is drawn, so nothing is worked out: it catches up when they come back
    if (!on || !rec || rec.state !== 'recording' || AppState.currentState !== 'active') return;
    const t = s.live.track, o = { walk: rec.activity === 'walk', speed: s.live.speed };
    if (rec.journeyId !== id) { id = rec.journeyId; run = newRun(); track = null; }
    if (t === track || !t.length) return;
    const was = track; track = t;
    const p = t[t.length - 1], before = run;
    let wants = false, shown = false;
    if (!run.at ? t.length > 1 : haversine(run.at, p) > 250 || (was && t.length < was.length)) { run = lampsBehind(t, o); wants = true; shown = true; changed(run); /* the map has just been opened, or come back to: at once */ }
    else ({ run, wants } = stepLamps(run, p, o));
    let due = !shown && run.lamps !== before.lamps;
    const say = () => { if (due && on) { due = false; changed(run); } };
    if (!wants || looking || t.length < 2) return say();
    let k = t.length - 2; while (k > 0 && haversine(t[k], p) < 12) k--;
    looking = true;
    lookAhead(p, bearing(t[k], p), o.walk, o.speed).then((line) => {
      if (!on || !line || !run.at || store.get().recording?.journeyId !== id) return;
      const had = run, next = run.waits[0]?.id;
      run = addAhead(run, line, o);
      // while one is still to come on, those put up beyond it are drawn along with it: one drawing of the map, not two
      if (run.lamps !== had.lamps && (next === undefined || had.waits.some((w) => !run.waits.some((x) => x.id === w.id)))) due = true;
    }).catch(() => {}).finally(() => { looking = false; say(); }); // one that has just come on, and those put up beyond, at the same time
  };
  const off = store.subscribe(look), sub = AppState.addEventListener('change', look);
  look();
  return () => { on = false; off(); sub.remove(); };
}
