import { AppState } from 'react-native';
import { LonLat, bearing, haversine } from '../core/geo';
import { LampRun, addAhead, apartAt, lampsBehind, newRun, roadAhead, stepLamps } from '../core/lampsAhead';
import { tileKeyFor } from '../core/roads';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { savedWays } from './roadData';

/**
 * The street lamps beside the trip being recorded, for the map while somebody can see it. Nothing here runs without the map open
 * and the app in front, no timer is ever set, no road is ever asked for, and nothing is kept: it only looks at roads this phone
 * already has, and only every so often along the way (core/lampsAhead.ts).
 */
/** A square bigger than this is a great deal to read for a decoration: there, lamps are simply lit as they go. */
const MOST = 4_000_000;
const size = new Map<string, number>();
export async function lookAhead(p: LonLat, heading: number, walk: boolean, speed: number | null): Promise<LonLat[] | null> {
  const key = tileKeyFor(p[0], p[1]);
  if (!size.get(key)) size.set(key, (await (await getDb()).getFirstAsync<{ n: number }>('SELECT LENGTH(data) AS n FROM road_tiles WHERE key = ?', key))?.n ?? 0);
  const n = size.get(key)!;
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
    let wants = false;
    if (!run.at ? t.length > 1 : haversine(run.at, p) > 250 || (was && t.length < was.length)) { run = lampsBehind(t, o); wants = true; }
    else ({ run, wants } = stepLamps(run, p, o));
    if (run.lamps !== before.lamps) changed(run);
    if (!wants || looking || t.length < 2) return;
    let k = t.length - 2; while (k > 0 && haversine(t[k], p) < 12) k--;
    looking = true;
    lookAhead(p, bearing(t[k], p), o.walk, o.speed).then((line) => {
      if (!on || !line || !run.at || store.get().recording?.journeyId !== id) return;
      run = addAhead(run, line, o); changed(run);
    }).catch(() => {}).finally(() => { looking = false; });
  };
  const off = store.subscribe(look), sub = AppState.addEventListener('change', look);
  look();
  return () => { on = false; off(); sub.remove(); };
}
