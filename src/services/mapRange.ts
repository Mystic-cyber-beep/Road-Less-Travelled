import { useEffect, useState } from 'react';
import { LonLat } from '../core/geo';
import { MapRange, RangeFix, lineKm, rangeLines, timeInRange } from '../core/mapRange';
import { PurposeKey, purposeColor } from '../core/purpose';
import { ring, softArea } from '../core/smallWalks';
import { WALK_COLOR } from '../core/walk';
import { OWN, getDb } from '../data/db';
import { store, useApp } from '../state/store';

/** Lines drawn for the chosen time, already coloured, plus what to say about them. */
export interface RangeMap {
  fc: GeoJSON.FeatureCollection;
  bounds: LonLat[];
  journeys: number;
  driveKm: number;
  walkKm: number;
  ms: number;
}

const MAX_FIXES = 60_000; // a busy month: thinned evenly, never a full-database scan

/**
 * Your own recorded fixes inside the range (indexed by journey and time), one query per view.
 * Purpose filter as on the map's Layers (By purpose); walks dashed in the walk colour.
 */
export async function loadRangeMap(range: Extract<MapRange, { kind: 'range' }>, opts: { purposes?: PurposeKey[]; color: string }): Promise<RangeMap> {
  const db = await getDb();
  const me = store.get().me.id;
  const js = await db.getAllAsync<{ id: string; started_at: number; ended_at: number | null; activity: string | null; purpose: string | null }>(
    'SELECT id, started_at, ended_at, activity, purpose FROM journeys WHERE user_id = ? AND started_at < ? AND COALESCE(ended_at, ?) >= ? ORDER BY started_at',
    me, range.end, Date.now(), range.start,
  );
  const shown = js.filter((j) => !opts.purposes || j.activity === 'walk' || opts.purposes.includes((j.purpose ?? 'unclassified') as PurposeKey));
  const features: GeoJSON.Feature[] = [];
  const bounds: LonLat[] = [];
  let driveKm = 0, walkKm = 0, journeys = 0;
  const total = shown.length
    ? (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM points WHERE journey_id IN (${shown.map(() => '?').join(',')}) AND t >= ? AND t < ?`, ...shown.map((j) => j.id), range.start, range.end))?.n ?? 0
    : 0;
  const step = Math.max(1, Math.ceil(total / MAX_FIXES));
  for (const j of shown) {
    const fixes = await db.getAllAsync<RangeFix>(
      `SELECT journey_id AS journey, seg, t, lon, lat, acc FROM points WHERE journey_id = ? AND t >= ? AND t < ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN} ORDER BY seg, t`,
      j.id, range.start, range.end,
    );
    const thin = step > 1 ? fixes.filter((_, i) => i % step === 0 || i === fixes.length - 1) : fixes;
    const ls = rangeLines(thin, range.start, range.end, { ms: 5 * 60_000 * step, m: 2000 * step });
    if (!ls.length) continue;
    journeys++;
    const walk = j.activity === 'walk';
    // laps of a garden: a ring about where they were, and no distance made out of the wobble
    const small = walk ? softArea(ls.flat()) : null, km = small ? 0 : lineKm(ls);
    if (walk) walkKm += km; else driveKm += km;
    const color = walk ? WALK_COLOR : opts.purposes ? purposeColor((j.purpose ?? 'unclassified') as PurposeKey) : opts.color;
    for (const l of small ? [ring(small)] : ls) {
      features.push({ type: 'Feature', properties: { color, walk: walk ? 1 : 0, journey: j.id, ...(walk && !small ? { icon: 'rlt-m-prints', o: 1 } : {}) }, geometry: { type: 'LineString', coordinates: l } });
      bounds.push(l[0], l[Math.floor(l.length / 2)], l[l.length - 1]);
    }
  }
  // between one recording segment and the next, the recording was paused
  const segs = shown.length
    ? await db.getAllAsync<{ id: string; a: number; b: number }>(`SELECT journey_id AS id, MIN(t) AS a, MAX(t) AS b FROM points WHERE journey_id IN (${shown.map(() => '?').join(',')}) GROUP BY journey_id, seg ORDER BY journey_id, seg`, ...shown.map((j) => j.id))
    : [];
  const paused = new Map<string, { from: number; to: number }[]>();
  segs.forEach((s, i) => { if (i && segs[i - 1].id === s.id && s.a > segs[i - 1].b) paused.set(s.id, [...(paused.get(s.id) ?? []), { from: segs[i - 1].b, to: s.a }]); });
  const timed = shown.map((j) => ({ ...j, paused: paused.get(j.id) }));
  return { fc: { type: 'FeatureCollection', features }, bounds, journeys, driveKm, walkKm, ms: timeInRange(timed, range.start, range.end) };
}

export function useRangeMap(): { range: MapRange; map: RangeMap | null; loading: boolean } {
  const range = useApp((s) => s.mapRange);
  const viewMode = useApp((s) => s.viewMode);
  const me = useApp((s) => s.me);
  const version = useApp((s) => s.dataVersion);
  const [got, setMap] = useState<{ of: MapRange; map: RangeMap } | null>(null), map = got?.of === range ? got.map : null; // never the last day's roads under the next day's name
  const [loading, setLoading] = useState(false);
  const live = useApp((s) => (s.recording && range.kind === 'range' && Date.now() < range.end ? s.live.fixes : 0));
  useEffect(() => {
    if (range.kind !== 'range') { setMap(null); return; }
    let on = true;
    setLoading(true);
    loadRangeMap(range, { color: me.color, ...(viewMode.kind === 'purpose' ? { purposes: viewMode.show } : {}) })
      .then((m) => on && setMap({ of: range, map: m })).catch(() => on && setMap(null)).finally(() => on && setLoading(false));
    return () => { on = false; };
    // an active recording today adds to the map every so often, not on every fix
  }, [range, viewMode, me.color, version, Math.floor(live / 20)]);
  return { range, map, loading };
}

/** Choosing a day, week or month puts away whatever place the map was showing, with its card. */
export const setMapRange = (r: MapRange) => store.set({ mapRange: r, ...(r.kind === 'range' ? { focus: null } : {}) });
