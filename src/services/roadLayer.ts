import { purposeColor, dominantPurpose, piecePurposes } from '../core/purpose';
import { RoadRow, RoadStyle, hotness, roadText } from '../core/roadText';
import { decodePolyline } from '../core/geo';
import { ring, softArea } from '../core/smallWalks';
import { getDb } from '../data/db';
import { Me, Member, ViewMode } from '../state/store';
import { piecePurposeRows } from './journal';
import { trace } from './trace';

export const NO_ROADS = '{"type":"FeatureCollection","features":[]}';
const PAGE = 1000;
/** Lets touches and the screen in between two slices of work. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** Users whose roads are visible in a view mode. */
export function usersForView(mode: ViewMode, meId: string, members: { userId: string; sharing: boolean }[]): string[] {
  switch (mode.kind) {
    case 'me': case 'purpose': return [meId];
    case 'member': return [mode.userId];
    case 'family': return [...new Set([meId, ...members.filter((m) => m.sharing).map((m) => m.userId)])];
    default: return [];
  }
}

// every copy of the map shares one answer, and it is only made again when the roads themselves changed
let kept: { key: string; data: string } | null = null;
let making: { key: string; job: Promise<string> } | null = null;

export async function exploredLayer(mode: ViewMode, me: Pick<Me, 'id' | 'color'>, members: Member[], version: number): Promise<string> {
  const ids = usersForView(mode, me.id, members);
  if (!ids.length) return NO_ROADS;
  const db = await getDb();
  const marks = ids.map(() => '?').join(',');
  const sums = await db.getAllAsync(
    `SELECT user_id, COUNT(*) AS n, TOTAL(way_id) AS w, TOTAL(seq) AS s, TOTAL(lon1 + 3 * lon2) AS x, TOTAL(lat1 + 3 * lat2) AS y, MAX(last_at) AS newest, TOTAL(last_at / 86400000) AS days FROM explored WHERE user_id IN (${marks}) GROUP BY user_id ORDER BY user_id`, ...ids);
  const colors = ids.map((id) => (id === me.id ? me.color : members.find((m) => m.userId === id)?.color ?? '#888888'));
  // colours by purpose also change with a trip's purpose, which the roads don't show
  const key = JSON.stringify([mode, ids, colors, sums, mode.kind === 'purpose' ? version : 0]);
  if (kept?.key === key) return kept.data;
  if (making?.key === key) return making.job;
  const job = build(mode, me, ids, colors, sums as { user_id: string; newest: number }[]);
  making = { key, job };
  try {
    const data = await job;
    if (making?.job === job) kept = { key, data };
    return data;
  } finally { if (making?.job === job) making = null; }
}

async function build(mode: ViewMode, me: Pick<Me, 'id' | 'color'>, ids: string[], colors: string[], sums: { user_id: string; newest: number }[]): Promise<string> {
  const db = await getDb();
  const t0 = Date.now(), having = sums.map((r) => r.user_id), newest = new Map(sums.map((r) => [r.user_id, r.newest]));
  let styleOf: (r: RoadRow) => RoadStyle | null;
  if (mode.kind === 'purpose') {
    // your roads, each in the colour of the most adventurous trip that drove it
    const pp = piecePurposes(await piecePurposeRows(me.id));
    styleOf = (r) => {
      const k = dominantPurpose(pp.get(r.piece_id));
      return mode.show.includes(k) ? { color: purposeColor(k), slot: 0, user: me.id } : null;
    };
  } else {
    // in the family view a road driven by three people shows three thin stripes side by side
    const order = ids.filter((id) => having.includes(id)), n = order.length;
    const styles = new Map(order.map((id, i) => [id, { color: colors[ids.indexOf(id)], slot: mode.kind === 'family' && n > 1 ? i - (n - 1) / 2 : 0, user: id }]));
    styleOf = (r) => styles.get(r.user_id) ?? null;
  }
  const out = roadText();
  for (const id of ids) {
    let last: RoadRow | null = null;
    for (;;) {
      const rows: RoadRow[] = await db.getAllAsync<RoadRow>(
        `SELECT user_id, way_id, seq, piece_id, lon1, lat1, lon2, lat2, last_at FROM explored WHERE user_id = ? ${last ? 'AND (way_id, seq, piece_id) > (?, ?, ?)' : ''} ORDER BY way_id, seq, piece_id LIMIT ${PAGE}`,
        ...(last ? [id, last.way_id, last.seq, last.piece_id] : [id]));
      out.add(rows, (r) => { const s = styleOf(r), hot = s && hotness(r.last_at, newest.get(r.user_id) ?? 0); return hot ? { ...s!, hot } : s; });
      if (rows.length < PAGE) break;
      last = rows[rows.length - 1];
      await breathe();
    }
  }
  const data = out.done();
  trace('map-roads', { ms: Date.now() - t0, kb: Math.round(data.length / 1024) });
  return data;
}

let keptWalks: { key: string; data: string } | null = null;
/** Your recorded walks (only you see them; never shared with family). */
export async function walksLayer(meId: string): Promise<string> {
  const db = await getDb();
  const where = "FROM journeys WHERE user_id = ? AND activity = 'walk' AND status = 'complete'";
  const sum = await db.getFirstAsync(`SELECT COUNT(*) AS n, TOTAL(LENGTH(route)) AS l, TOTAL(started_at) AS s ${where}`, meId);
  const key = JSON.stringify([meId, sum]);
  if (keptWalks?.key === key) return keptWalks.data;
  const parts: string[] = [];
  let last = '';
  for (;;) {
    const rows: { id: string; route: string | null }[] = await db.getAllAsync(`SELECT id, route ${where} AND id > ? ORDER BY id LIMIT 25`, meId, last);
    for (const r of rows) {
     const all = ((r.route ? JSON.parse(r.route) : []) as string[]).map((enc) => decodePolyline(enc));
     // laps of a garden: a ring about where they were, not a scribble that looks exact
     const small = softArea(all.flat());
     for (const coordinates of small ? [ring(small)] : all) {
      if (coordinates.length >= 2) parts.push(JSON.stringify({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }));
     }
    }
    if (rows.length < 25) break;
    last = rows[rows.length - 1].id;
    await breathe();
  }
  const data = `{"type":"FeatureCollection","features":[${parts.join(',')}]}`;
  keptWalks = { key, data };
  return data;
}
