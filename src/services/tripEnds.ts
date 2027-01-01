import type { Steps } from '../core/bySteps';
import { privateSpotsSteps } from '../core/gems';
import { LonLat, decodePolyline } from '../core/geo';
import { pausesSteps, stoodSomewhere } from '../core/hidden';
import { effectivePurpose } from '../core/purpose';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { inSteps, yieldToUI } from './pauses';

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

/**
 * The first and last position there is of a trip, however poor, and both sides of every long stop in it (core/hidden.ts). `none`: its
 * positions aren't on this phone; `unsure`: and it took so long that it stood somewhere, so nothing of its way may be shown.
 */
export async function endsAndPauses(id: string): Promise<{ ends: LonLat[]; stood: LonLat[]; none: boolean; unsure: boolean }> {
  type P = { t: number; lat: number; lon: number; acc: number | null };
  const db = await getDb(), j = await db.getFirstAsync<{ a: number | null; b: number | null; started_at: number; ended_at: number | null; distance_m: number; activity: string | null }>('SELECT MAX(COALESCE(own_from, 0), 0) AS a, MIN(COALESCE(ended_at, 9e15), COALESCE(own_to, 9e15)) AS b, started_at, ended_at, distance_m, activity FROM journeys WHERE id = ?', id);
  // of every minute its first and last position, its first and last good one, and the middle of it: small to read, however long the trip
  const mine = [id, j?.a ?? 0, j?.b ?? 9e15], of = 'FROM points WHERE journey_id = ? AND t >= ? AND t <= ?', rows = new Map<number, P>();
  for (const good of ['', ' AND COALESCE(acc, 0) <= 60']) for (const which of ['MIN', 'MAX']) { for (const r of await db.getAllAsync<P>(`SELECT ${which}(t) AS t, lat, lon, acc ${of}${good} GROUP BY t / 60000`, ...mine)) rows.set(r.t, r); await yieldToUI(); }
  if (!rows.size) return { ends: [], stood: [], none: true, unsure: !!j && stoodSomewhere(j.distance_m, (j.ended_at ?? j.started_at) - j.started_at, j.activity === 'walk') };
  const middles = await db.getAllAsync<P>(`WITH a AS (SELECT t / 60000 AS m, t, lat, lon, COALESCE(acc, 0) <= 60 AS good ${of}), b AS (SELECT *, MAX(good) OVER (PARTITION BY m) AS best FROM a),
    c AS (SELECT *, COUNT(*) OVER (PARTITION BY m) AS n, ROW_NUMBER() OVER (PARTITION BY m ORDER BY lat) AS i, ROW_NUMBER() OVER (PARTITION BY m ORDER BY lon) AS k FROM b WHERE good = best)
    SELECT CAST(AVG(t) AS INTEGER) AS t, MAX(CASE WHEN i = n / 2 + 1 THEN lat END) AS lat, MAX(CASE WHEN k = n / 2 + 1 THEN lon END) AS lon FROM c GROUP BY m ORDER BY m`, ...mine);
  await yieldToUI();
  const l = [...rows.values()].sort((a, b) => a.t - b.t).map((r) => ({ t: r.t, p: [r.lon, r.lat] as LonLat, acc: r.acc }));
  return { ends: [l[0].p, l[l.length - 1].p], stood: (await inSteps('measuring a trip', pausesSteps(l, middles.map((r) => ({ t: r.t, p: [r.lon, r.lat] as LonLat })))))!, none: false, unsure: false };
}
/** The same for a whole story: every long stop of its trips, and whether one of them can't be told. */
export async function storyPauses(ids: string[]): Promise<{ stood: LonLat[]; unsure: boolean }> {
  const all = []; for (const id of ids) all.push(await endsAndPauses(id));
  return { stood: all.flatMap((x) => x.stood), unsure: all.some((x) => x.unsure) };
}
