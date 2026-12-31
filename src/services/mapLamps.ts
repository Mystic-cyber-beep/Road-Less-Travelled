import { AppState } from 'react-native';
import type { RoadLamp } from '../core/lampsAhead';
import { LAMPS_IN, LampView, OFF_IN, Stretch, fineOf, groundFor, restingSteps, streetSteps } from '../core/mapLamps';
import { tileKeyFor } from '../core/roads';
import { getDb } from '../data/db';
import { mapState, onSettled } from '../state/mapState';
import { store } from '../state/store';
import { inSteps } from './pauses';
import { roadSize, savedWays } from './roadData';
import { walkedLines } from './roadLayer';
import { trace } from './trace';

/**
 * The lamps on your own map (core/mapLamps.ts), worked out once each time the map comes to rest somewhere new. No timer runs, no
 * road is asked for from anywhere, and nothing is kept: only this phone's own roads are looked at.
 */
/** More of a road map than this is a great deal to read for a decoration: there, only the lit ones show. */
const MOST = 4_000_000;
/** A stretch that begins just outside still runs in: about 110 m, more than twice the longest (core/roads.ts PIECE_MAX_M). In degrees. */
const PAST = 0.001;
type Box = [number, number, number, number];

async function been(box: Box, fine: { lon: number; lat: number }, me: string, walks: boolean): Promise<Stretch[]> {
  // the phone's database does the thinning: one stretch from each few points of screen, so a lifetime of roads comes back as a few hundred
  const rows = await (await getDb()).getAllAsync<{ lon1: number; lat1: number; lon2: number; lat2: number; h: number }>(
    `SELECT lon1, lat1, lon2, lat2, MIN((way_id * 7919 + CAST(seq * 104729 AS INTEGER)) % 1000003) AS h FROM explored WHERE lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ? AND user_id = ?
     GROUP BY CAST(lat1 / ? AS INTEGER), CAST(lon1 / ? AS INTEGER) LIMIT 12000`, box[1] - PAST, box[3] + PAST, box[0] - PAST * 2, box[2] + PAST * 2, me, fine.lat, fine.lon);
  const out = rows.map((r): Stretch => ({ a: [r.lon1, r.lat1], b: [r.lon2, r.lat2], h: r.h }));
  if (walks) for (const s of await walkedLines(me)) if (s.a[0] >= box[0] && s.a[0] <= box[2] && s.a[1] >= box[1] && s.a[1] <= box[3]) out.push(s);
  return out;
}
async function around(box: Box): Promise<Stretch[]> {
  const keys = [...new Set([box[0], (box[0] + box[2]) / 2, box[2]].flatMap((x) => [box[1], (box[1] + box[3]) / 2, box[3]].map((y) => tileKeyFor(x, y))))];
  let n = 0; for (const k of keys) n += await roadSize(k);
  if (!n || n > MOST) return [];
  return (await inSteps('street lamps', streetSteps([...(await savedWays(keys)).values()].flat(), box))) ?? [];
}

/** All the lamps for a view. Null when it was no longer wanted before it was done. */
export async function lampsFor(v: LampView, stopped: () => boolean = () => false): Promise<RoadLamp[] | null> {
  if (v.zoom < LAMPS_IN) return [];
  const t0 = Date.now(), { box, s } = groundFor(v), st = store.get();
  const mine = await been(box, fineOf(s), st.me.id, st.showWalks);
  const t1 = Date.now();
  if (stopped()) return null;
  const streets = v.zoom >= OFF_IN ? await around(box) : [];
  if (stopped()) return null;
  const out = await inSteps('street lamps', restingSteps(mine, streets, v, s), stopped);
  trace('map-lamps', { ms: Date.now() - t0, asking: t1 - t0, from: mine.length, streets: streets.length, lamps: out?.length ?? -1 });
  return out;
}

/** Says which lamps to draw whenever the map comes to rest, or there are new roads. Gives back how to stop. */
export function watchResting(changed: (l: RoadLamp[]) => void): () => void {
  let on = true, key = '', turn = 0;
  const look = () => {
    if (!on || !mapState.bounds || AppState.currentState !== 'active') return;
    const v: LampView = { bounds: mapState.bounds, zoom: mapState.zoom }, s = store.get(), k = v.zoom < LAMPS_IN ? 'far' : `${groundFor(v).key}|${s.dataVersion}|${s.me.id}|${s.showWalks}`;
    if (k === key) return;
    key = k;
    const mine = ++turn;
    lampsFor(v, () => !on || mine !== turn).then((l) => { if (on && mine === turn && l) changed(l); }, () => { if (mine === turn) key = ''; });
  };
  let seen = '';
  const a = onSettled(look), b = store.subscribe(() => { const s = store.get(), n = `${s.dataVersion}|${s.me.id}|${s.showWalks}`; if (n !== seen) { seen = n; look(); } }), c = AppState.addEventListener('change', look);
  look();
  return () => { on = false; a(); b(); c.remove(); };
}
