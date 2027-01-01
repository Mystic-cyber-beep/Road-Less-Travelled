import type { Steps } from '../core/bySteps';
import { privateSpotsSteps } from '../core/gems';
import { LonLat, decodePolyline } from '../core/geo';
import { pausesSteps } from '../core/hidden';
import { effectivePurpose } from '../core/purpose';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { inSteps } from './pauses';
import { isPublic } from './stamp';

/** Where every trip began and ended, and the places they keep coming back to: worked out once, in small steps, and kept until a trip changes. */
export interface TripEnds { /** newest first */ trips: { id: string; ends: LonLat[] }[]; spots: LonLat[] }
let kept: { key: string; prefs: unknown; is: Promise<TripEnds> } | null = null;

/** What the answer depends on, asked in one go: any trip saved, changed, joined or deleted makes another. */
async function keyNow(): Promise<string> {
  const me = store.get().me.id;
  const r = await (await getDb()).getFirstAsync<Record<string, number>>(`SELECT COUNT(*) AS n, MAX(updated_at) AS last, TOTAL(updated_at % 1000003) AS sum, TOTAL(LENGTH(route) * 7.0 + LENGTH(COALESCE(purpose, '')) * 31.0 + LENGTH(status)) AS size,
    TOTAL((started_at % 1000003) * 1.0 * (1 + LENGTH(route) % 97) + distance_m + new_m) AS more, SUM(purpose = 'work') AS work FROM journeys WHERE user_id = ?`, me);
  return `${me} ${JSON.stringify(r)}`;
}
export async function tripEnds(): Promise<TripEnds> {
  const key = await keyNow(), prefs = store.get().purposePrefs;
  if (kept?.key === key && kept.prefs === prefs) return kept.is;
  const mine = { key, prefs, is: work() };
  kept = mine;
  mine.is.catch(() => { if (kept === mine) kept = null; });
  return mine.is;
}
async function work(): Promise<TripEnds> {
  const db = await getDb(), me = store.get().me.id;
  type R = { id: string; route: string; status: string; purpose: string | null; distance_m: number; new_m: number; started_at: number };
  const trips: TripEnds['trips'] = [], all: { lonlat: LonLat; work: boolean }[][] = [];
  // a hundred at a time: reading them is one go for the phone, however many
  for (let from: number | null = null, seen = new Set<string>(); ;) {
    const rows: R[] = await db.getAllAsync<R>(`SELECT id, route, status, purpose, distance_m, new_m, started_at FROM journeys WHERE user_id = ? AND route IS NOT NULL ${from == null ? '' : 'AND started_at <= ?'} ORDER BY started_at DESC, id LIMIT ${100 + seen.size}`, ...(from == null ? [me] : [me, from]));
    const fresh = rows.filter((r) => !seen.has(r.id));
    await inSteps('measuring a trip', (function* (): Steps<void> {
      for (const r of fresh) {
        yield;
        let segs: LonLat[][] = [];
        try { segs = (JSON.parse(r.route) as string[]).map((e) => decodePolyline(e)); } catch { /* nothing to go by */ }
        const flat = segs.flat(), line = segs.filter((s) => s.length > 1);
        trips.push({ id: r.id, ends: line.length ? [line[0][0], line[line.length - 1][line[line.length - 1].length - 1]] : [] });
        if (r.status === 'complete' && flat.length) { const w = effectivePurpose(r).purpose === 'work'; all.push([{ lonlat: flat[0], work: w }, { lonlat: flat[flat.length - 1], work: w }]); }
      }
    })());
    if (!fresh.length) break;
    from = rows[rows.length - 1].started_at; seen = new Set(rows.filter((r) => r.started_at === from).map((r) => r.id));
  }
  return { trips, spots: (await inSteps('measuring a trip', privateSpotsSteps(all.reverse().flat())))! };
}

/** Places everybody knows that they stopped at on these trips. */
export async function openStops(ids: string[]): Promise<LonLat[]> {
  const out: LonLat[] = [], db = await getDb();
  for (const id of ids) for (const s of await db.getAllAsync<{ place_id: string; lat: number | null; lon: number | null }>('SELECT place_id, lat, lon FROM place_stops WHERE user_id = ? AND journey_id = ?', store.get().me.id, id)) if (s.lat != null && s.lon != null && isPublic({ id: s.place_id })) out.push([s.lon, s.lat]);
  return out;
}
/** The first and last position there is of a trip, however poor, and both sides of every long stop in it (core/hidden.ts). `none`: its positions aren't on this phone. */
export async function endsAndPauses(id: string): Promise<{ ends: LonLat[]; stood: LonLat[]; none: boolean }> {
  type P = { t: number; lat: number; lon: number; acc: number | null };
  const db = await getDb(), j = await db.getFirstAsync<{ a: number | null; b: number | null }>('SELECT MAX(COALESCE(own_from, 0), 0) AS a, MIN(COALESCE(ended_at, 9e15), COALESCE(own_to, 9e15)) AS b FROM journeys WHERE id = ?', id);
  // the first and the last of every minute: what is on either side of a gap is always one of them
  const rows: P[] = [];
  for (const which of ['MIN', 'MAX']) rows.push(...(await db.getAllAsync<P>(`SELECT ${which}(t) AS t, lat, lon, acc FROM points WHERE journey_id = ? AND t >= ? AND t <= ? GROUP BY t / 60000`, id, j?.a ?? 0, j?.b ?? 9e15)));
  rows.sort((a, b) => a.t - b.t);
  if (!rows.length) return { ends: [], stood: [], none: true };
  const l = rows.map((r) => ({ t: r.t, p: [r.lon, r.lat] as LonLat, acc: r.acc })), stood = (await inSteps('measuring a trip', pausesSteps(l, await openStops([id]))))!;
  return { ends: [l[0].p, l[l.length - 1].p], stood, none: false };
}
