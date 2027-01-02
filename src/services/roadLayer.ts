import { onceEach } from '../core/once';
import { purposeColor, dominantPurpose, piecePurposes } from '../core/purpose';
import { RoadRow, RoadStyle, hotness, roadText } from '../core/roadText';
import { decodePolyline } from '../core/geo';
import { ring, softArea } from '../core/smallWalks';
import { gathering, together } from '../core/farLights';
import { LightRoads, sketch, sketchText } from '../core/lightRoads';
import { Walked, walked } from '../core/mapLamps';
import { getDb, kvSet } from '../data/db';
import { Me, Member, ViewMode } from '../state/store';
import { piecePurposeRows } from './journal';
import { breather } from './pauses';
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
let kept: { key: string; data: string; far: string } | null = null;
/** The same roads from far up, gathered into pools of light (core/farLights.ts). None while the map still has last time's sketch of them. */
export const farLights = (roads: string, walks: string): string => together(kept?.data === roads ? kept.far : NO_ROADS, keptWalks?.data === walks ? keptWalks.far : NO_ROADS);
/** `view`: whose roads and how they are drawn. `instead`: the newer one that took over from this one while it was being made */
interface Making { key: string; view: string; job: Promise<string>; instead?: Making }
let making: Making | null = null;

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
  // Roads that changed while they were being made (a trip matched just after opening): what was being made is out of date and
  // nobody would draw it, so it stops there and whoever waits for it gets the new one. Another way of looking at them stops nothing.
  const mine: Making = { key, view: JSON.stringify([mode, ids, colors]), job: null as any }, before = making;
  mine.job = build(mode, me, ids, colors, sums as { user_id: string; newest: number }[], () => !!mine.instead)
    .then((made) => { if (made == null) return mine.instead!.job; if (making === mine) kept = { key, ...made }; return made.data; })
    .finally(() => { if (making === mine) making = null; });
  if (before?.view === mine.view) before.instead = mine;
  making = mine;
  return mine.job;
}

/** Their own roads as they were last time, as a quick sketch (core/lightRoads.ts): kept only on this phone, and gone with the rest of their data. */
const LIGHT = 'roads:light';
/**
 * Something true to draw at once, before the whole layer is ready. Null when there is nothing kept, or when roads have gone since
 * (a deleted trip): what is no longer theirs is never drawn, not even for a moment.
 */
export async function lightLayer(mode: ViewMode, me: Pick<Me, 'id' | 'color'>): Promise<string | null> {
  if (mode.kind !== 'me') return null;
  // in one go: asked for in two, the second would wait its turn behind everything else that is opening
  const r = await (await getDb()).getFirstAsync<{ v: string; n: number }>('SELECT v, (SELECT COUNT(*) FROM explored WHERE user_id = ?) AS n FROM kv WHERE k = ?', me.id, LIGHT);
  if (!r) return null;
  const k = JSON.parse(r.v) as LightRoads;
  return k.user === me.id && k.n > 0 && r.n >= k.n ? sketchText(k, me.color) : null;
}

async function build(mode: ViewMode, me: Pick<Me, 'id' | 'color'>, ids: string[], colors: string[], sums: { user_id: string; newest: number }[], stopped: () => boolean): Promise<{ data: string; far: string } | null> {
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
  const out = roadText(), far = gathering(), light = mode.kind === 'me' ? sketch(me.id) : null;
  for (const id of ids) {
    let last: RoadRow | null = null;
    for (;;) {
      const rows: RoadRow[] = await db.getAllAsync<RoadRow>(
        `SELECT user_id, way_id, seq, piece_id, lon1, lat1, lon2, lat2, last_at FROM explored WHERE user_id = ? ${last ? 'AND (way_id, seq, piece_id) > (?, ?, ?)' : ''} ORDER BY way_id, seq, piece_id LIMIT ${PAGE}`,
        ...(last ? [id, last.way_id, last.seq, last.piece_id] : [id]));
      if (stopped()) { trace('map-roads-stopped', { ms: Date.now() - t0 }); return null; }
      out.add(rows, (r) => { const s = styleOf(r), hot = s && hotness(r.last_at, newest.get(r.user_id) ?? 0); if (s) far.add(r); return hot ? { ...s!, hot } : s; });
      light?.add(rows, (r) => hotness(r.last_at, newest.get(r.user_id) ?? 0));
      if (rows.length < PAGE) break;
      last = rows[rows.length - 1];
      await breathe();
    }
  }
  if (light) kvSet(LIGHT, light.done()).catch(() => {});
  await breathe();
  const data = out.done();
  await breathe();
  const pools = far.done();
  trace('map-roads', { ms: Date.now() - t0, kb: Math.round(data.length / 1024), far: Math.round(pools.length / 1024) });
  return { data, far: pools };
}

let keptWalks: { key: string; me: string; data: string; far: string; ways: Walked[] } | null = null;
/** The same walks, for the lamps beside them. Laps of a garden have none. */
export async function walkedLines(meId: string): Promise<Walked[]> { await walksLayer(meId); return keptWalks?.me === meId ? keptWalks.ways : []; }
/** Your recorded walks (only you see them; never shared with family). */
export async function walksLayer(meId: string): Promise<string> {
  const db = await getDb();
  const where = "FROM journeys WHERE user_id = ? AND activity = 'walk' AND status = 'complete'";
  const sum = await db.getFirstAsync(`SELECT COUNT(*) AS n, TOTAL(LENGTH(route)) AS l, TOTAL(started_at) AS s ${where}`, meId);
  const key = JSON.stringify([meId, sum]);
  if (keptWalks?.key === key) return keptWalks.data;
  const parts: string[] = [], ways: Walked[] = [], rest = breather(), once = onceEach(), far = gathering();
  let last = '';
  for (;;) {
    const rows: { id: string; route: string | null }[] = await db.getAllAsync(`SELECT id, route ${where} AND id > ? ORDER BY id LIMIT 25`, meId, last);
    for (const r of rows) {
     const all = ((r.route ? JSON.parse(r.route) : []) as string[]).map((enc) => decodePolyline(enc));
     // laps of a garden: a ring about where they were, not a scribble that looks exact
     const small = softArea(all.flat());
     if (!small) for (const l of all) if (l.length > 1) { ways.push(walked(l)); for (let i = 1; i < l.length; i++) far.add({ lon1: l[i - 1][0], lat1: l[i - 1][1], lon2: l[i][0], lat2: l[i][1] }); }
     for (const coordinates of small ? [ring(small)] : all.flatMap(once)) {
      if (coordinates.length >= 2) parts.push(JSON.stringify({ type: 'Feature', properties: small ? {} : { icon: 'rlt-m-prints', o: 1 }, geometry: { type: 'LineString', coordinates } }));
     }
     await rest();
    }
    if (rows.length < 25) break;
    last = rows[rows.length - 1].id;
    await breathe();
  }
  const data = `{"type":"FeatureCollection","features":[${parts.join(',')}]}`;
  keptWalks = { key, me: meId, data, far: far.done(), ways };
  return data;
}
