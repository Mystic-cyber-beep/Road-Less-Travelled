import { AppState } from 'react-native';
import type { RoadLamp } from '../core/lampsAhead';
import { LAMPS_IN, LampView, OFF_IN, Squares, Stretch, fineOf, groundFor, restingSteps, streetSteps, walkSteps } from '../core/mapLamps';
import { tileKeyFor } from '../core/roads';
import { getDb } from '../data/db';
import { mapState, onMoving, onSettled } from '../state/mapState';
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

async function been(box: Box, s: Squares, me: string, walks: boolean, stopped: () => boolean): Promise<Stretch[]> {
  // The phone's database does the thinning: one stretch from each few points of screen. A strip of the view at a time, so no answer
  // is ever long enough to hold the screen up while it is taken in, and a view that has been left is asked no more about.
  const db = await getDb(), fine = fineOf(s), rows = Math.max(1, Math.round(s.lat / fine.lat / 2)), out: Stretch[] = [];
  const from = Math.floor((box[1] - PAST) / fine.lat), to = Math.ceil((box[3] + PAST) / fine.lat);
  for (let r = from; r < to && !stopped(); r += rows) {
    const some = await db.getAllAsync<{ lon1: number; lat1: number; lon2: number; lat2: number; h: number }>(
      `SELECT lon1, lat1, lon2, lat2, MIN((way_id * 7919 + CAST(seq * 104729 AS INTEGER)) % 1000003) AS h FROM explored WHERE lat1 >= ? AND lat1 < ? AND lon1 BETWEEN ? AND ? AND user_id = ?
       GROUP BY CAST(lat1 / ? AS INTEGER), CAST(lon1 / ? AS INTEGER)`, r * fine.lat, Math.min(to, r + rows) * fine.lat, box[0] - PAST * 2, box[2] + PAST * 2, me, fine.lat, fine.lon);
    for (const x of some) out.push({ a: [x.lon1, x.lat1], b: [x.lon2, x.lat2], h: x.h });
  }
  if (walks && !stopped()) for (const x of (await inSteps('street lamps', walkSteps(await walkedLines(me), box, fine), stopped)) ?? []) out.push(x);
  return out;
}
async function around(box: Box, stopped: () => boolean): Promise<Stretch[]> {
  const keys = [...new Set([box[0], (box[0] + box[2]) / 2, box[2]].flatMap((x) => [box[1], (box[1] + box[3]) / 2, box[3]].map((y) => tileKeyFor(x, y))))];
  let n = 0; for (const k of keys) n += await roadSize(k);
  if (!n || n > MOST || stopped()) return [];
  return (await inSteps('street lamps', streetSteps((await savedWays(keys, stopped)).values(), box), stopped)) ?? [];
}

/** All the lamps for a view. Null when it was no longer wanted before it was done. */
export async function lampsFor(v: LampView, stopped: () => boolean = () => false): Promise<RoadLamp[] | null> {
  if (v.zoom < LAMPS_IN) return [];
  const t0 = Date.now(), { box, s } = groundFor(v), st = store.get();
  const mine = await been(box, s, st.me.id, st.showWalks, stopped);
  const t1 = Date.now();
  if (stopped()) return null;
  const streets = v.zoom >= OFF_IN ? await around(box, stopped) : [];
  if (stopped()) return null;
  const out = await inSteps('street lamps', restingSteps(mine, streets, v, s), stopped);
  trace('map-lamps', { ms: Date.now() - t0, asking: t1 - t0, from: mine.length, streets: streets.length, lamps: out?.length ?? -1 });
  return out;
}

/**
 * Says which lamps to draw whenever the map comes to rest, or there are new roads. The ones already standing stay until the new ones
 * are ready. Work under way when the map moves off again is dropped there and then. Gives back how to stop.
 */
export function watchResting(changed: (l: RoadLamp[]) => void): () => void {
  let on = true, key = '', /** what is drawn now */ drawn = '', turn = 0;
  const look = () => {
    if (!on || !mapState.bounds || AppState.currentState !== 'active') return;
    const v: LampView = { bounds: mapState.bounds, zoom: mapState.zoom }, s = store.get(), k = v.zoom < LAMPS_IN ? 'far' : `${groundFor(v).key}|${s.dataVersion}|${s.me.id}|${s.showWalks}`;
    if (k === key) return;
    key = k;
    const mine = ++turn;
    lampsFor(v, () => !on || mine !== turn).then((l) => { if (on && mine === turn && l) { drawn = k; changed(l); } }, () => { if (mine === turn) key = drawn; });
  };
  const off = () => { if (key !== drawn) { turn++; key = drawn; } };
  let seen = '';
  const a = onSettled(look), m = onMoving(off), b = store.subscribe(() => { const s = store.get(), n = `${s.dataVersion}|${s.me.id}|${s.showWalks}`; if (n !== seen) { seen = n; look(); } }), c = AppState.addEventListener('change', look);
  look();
  return () => { on = false; a(); m(); b(); c.remove(); };
}
