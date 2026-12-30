import { LonLat, haversine } from '../core/geo';
import { NEAR, Near } from '../core/nearWords';
import { foldName } from '../core/placeMatch';
import { getDb, kvGet, kvSet } from '../data/db';
import { catalogueIn } from './catalogue';
import type { Place } from './geocode';
import { overpassRequest } from './roadData';

/**
 * "Petrol", "toilets", "coffee near me": what the map has close by, nearest first.
 *
 * The road-map server is asked about whole squares of the map, never about a point, and the phone works out what
 * is nearest. At most two requests for one search. What a day out can turn on (petrol, toilets, water, a
 * chemist, a hospital, a charger) is asked for together and kept, so it is there with no reception and the phone
 * holds no record of which was looked for. Everything else is remembered only while the app is open.
 */
export interface NearPlace extends Place { near: true; distance: number }
export interface NearFound {
  list: NearPlace[];
  /** everything there is this far out has been looked at, in metres */
  reach: number;
  /** the map couldn't be asked: what's listed was kept from before, or came with the app */
  offline: boolean;
}
/** [category, name, lon, lat, detail, osm] */
type Kept = [string, string, number, number, string, string];
interface Block { box: [number, number, number, number]; at: number; list: Kept[] }

const FRESH = 30 * 86_400_000, MOST = 3000, KEEP = 24, LIST = 12;
const SMALL = 0.05, USUAL = 0.1, WIDE = 0.3;
const mem = new Map<string, Block>(), coming = new Map<string, Promise<Block | null>>();
const INDEX = 'near:blocks';
const NEEDED = NEAR.filter((k) => k.needed);
export const forgetNearby = () => { mem.clear(); coming.clear(); };

/** The square someone is in and its neighbours: `side` degrees each, so at least one whole square in every direction. One square alone where there's too much. */
export function blockAt([lon, lat]: LonLat, side: number, alone = false): { key: string; box: Block['box'] } {
  const x = Math.floor(lon / side), y = Math.floor(lat / side), m = alone ? 0 : 1, r = (v: number) => Math.round(v * 1e6) / 1e6;
  return { key: `${side}${alone ? 'a' : ''}_${x}_${y}`, box: [r((x - m) * side), r((y - m) * side), r((x + 1 + m) * side), r((y + 1 + m) * side)] };
}
export function nearQuery(cats: Near[], [w, s, e, n]: Block['box']): string {
  return `[out:json][timeout:25];\n(\n${cats.flatMap((c) => c.tags.map((t) => `  nwr${t}(${s},${w},${n},${e});`)).join('\n')}\n);\nout center tags ${MOST};`;
}
/** How far from here to the nearest edge of what was looked at. */
function edge(p: LonLat, [w, s, e, n]: Block['box']): number {
  const k = 111_320 * Math.max(0.05, Math.cos((p[1] * Math.PI) / 180));
  return Math.max(0, Math.min((p[0] - w) * k, (e - p[0]) * k, (p[1] - s) * 110_574, (n - p[1]) * 110_574));
}

const holds = (tags: Record<string, string>, filter: string) => [...filter.matchAll(/\["([^"]+)"(?:(=|~|!~)"([^"]*)")?\]/g)].every(([, k, op, v]) =>
  !op ? tags[k] != null : op === '=' ? tags[k] === v : op === '~' ? tags[k] != null && new RegExp(v).test(tags[k]) : tags[k] == null || !new RegExp(v).test(tags[k]));
function read(json: any, cats: Near[]): Kept[] {
  const out: Kept[] = [];
  for (const el of json?.elements ?? []) {
    const t: Record<string, string> = el.tags ?? {}, lon = el.lon ?? el.center?.lon, lat = el.lat ?? el.center?.lat;
    if (typeof lon !== 'number' || typeof lat !== 'number') continue;
    for (const c of cats) {
      if (!c.tags.some((f) => holds(t, f))) continue;
      const street = t['addr:street'] ? [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ') : '';
      const says = [street, t['addr:suburb'] ?? t['addr:city'], t.opening_hours === '24/7' ? 'Open 24 hours by the map' : '', c.id === 'toilets' && t.wheelchair === 'yes' ? 'Wheelchair access' : '', t.fee === 'yes' ? 'There’s a fee' : ''];
      out.push([c.id, (t.name || t.brand || t.operator && `${c.one}, ${t.operator}` || c.one).slice(0, 80), Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6, says.filter(Boolean).join(' · ').slice(0, 120), `${String(el.type ?? 'n')[0]}${el.id}`]);
    }
  }
  return out;
}

async function kept(): Promise<Record<string, number>> { return (await kvGet<Record<string, number>>(INDEX, {}).catch(() => ({}))) ?? {}; }
async function keep(key: string, b: Block) {
  const all = { ...(await kept()), [key]: b.at }, old = Object.keys(all).sort((x, y) => all[y] - all[x]).slice(KEEP);
  await kvSet(`near:b:${key}`, b);
  for (const k of old) { delete all[k]; await (await getDb()).runAsync('DELETE FROM kv WHERE k = ?', `near:b:${k}`); }
  await kvSet(INDEX, all);
}
/** Ask the map about a block, once however many are waiting for it. Null when there's too much in it to send whole. */
function ask(cats: Near[], id: string, at: LonLat, side: number, alone: boolean, needed: boolean): Promise<Block | null> {
  const { key, box } = blockAt(at, side, alone), name = `${id}:${key}`;
  const on = coming.get(name);
  if (on) return on;
  const p = (async () => {
    const json = await overpassRequest(nearQuery(cats, box), 20_000, 30_000);
    if ((json?.elements?.length ?? 0) >= MOST) return null;
    const b: Block = { box, at: Date.now(), list: read(json, cats) };
    if (mem.size >= 40) mem.delete(mem.keys().next().value!);
    mem.set(name, b);
    if (needed) await keep(key, b).catch(() => {});
    return b;
  })().finally(() => coming.delete(name));
  coming.set(name, p);
  return p;
}
/** Blocks already on the phone that someone here is inside, newest first. */
async function have(what: Near, at: LonLat): Promise<Block[]> {
  const inside = (b: Block) => at[0] >= b.box[0] && at[0] <= b.box[2] && at[1] >= b.box[1] && at[1] <= b.box[3];
  const out = [...mem].filter(([k, b]) => k.startsWith(`${what.needed ? 'needed' : what.id}:`) || k.startsWith(`${what.id}:`)).map(([, b]) => b).filter(inside);
  if (what.needed) for (const k of Object.keys(await kept())) {
    if (mem.has(`needed:${k}`)) continue;
    const m = /^([\d.]+)a?_(-?\d+)_(-?\d+)$/.exec(k); // only the ones near enough are read
    if (!m || Math.abs(at[0] / Number(m[1]) - Number(m[2])) > 2.5 || Math.abs(at[1] / Number(m[1]) - Number(m[3])) > 2.5) continue;
    const b = await kvGet<Block | null>(`near:b:${k}`, null).catch(() => null);
    if (b) { mem.set(`needed:${k}`, b); if (inside(b)) out.push(b); }
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Nearest first, one of each: a shop mapped as a point and as a building is one, and so are toilets side by side. */
function sort(what: Near, at: LonLat, blocks: Block[]): NearPlace[] {
  const all: NearPlace[] = blocks.flatMap((b) => b.list).filter((k) => k[0] === what.id).map(([, name, lon, lat, detail, osm]) => ({
    id: `near:${osm}`, name, detail, lonlat: [lon, lat], kind: what.id, near: true, distance: haversine(at, [lon, lat]), osm: { type: osm[0].toUpperCase(), id: Number(osm.slice(1)) },
  }));
  if (what.kinds) {
    const r = 0.6 / Math.max(0.2, Math.cos((at[1] * Math.PI) / 180));
    for (const e of catalogueIn([at[0] - r, at[1] - 0.6, at[0] + r, at[1] + 0.6])) {
      if (e.name && (what.kinds.includes(e.kind) || e.also?.some((k) => what.kinds!.includes(k)))) all.push({ id: e.id, name: e.name, detail: '', lonlat: e.lonlat as LonLat, kind: what.id, near: true, distance: haversine(at, e.lonlat as LonLat) });
    }
  }
  const out: NearPlace[] = [];
  for (const p of all.sort((a, b) => a.distance - b.distance)) {
    if (out.length >= 60) break;
    if (!out.some((x) => haversine(x.lonlat, p.lonlat) < (foldName(x.name) === foldName(p.name) ? 120 : 0) || x.osm && p.osm && x.osm.id === p.osm.id && x.osm.type === p.osm.type)) out.push(p);
  }
  return out;
}
const enough = (l: NearPlace[], reach: number) => l.filter((p) => p.distance <= reach).length >= 3;

/** What the phone already has, at once, with nothing asked of anyone. */
export async function nearKept(what: Near, at: LonLat): Promise<NearFound> {
  const b = await have(what, at), reach = Math.max(0, ...b.map((x) => edge(at, x.box)));
  return { list: sort(what, at, b).slice(0, LIST), reach, offline: false };
}

export async function findNear(what: Near, at: LonLat, stop?: AbortSignal): Promise<NearFound> {
  const here = () => { if (stop?.aborted) throw new Error('Search stopped'); };
  let blocks = await have(what, at);
  const fresh = () => blocks.filter((b) => Date.now() - b.at < FRESH), reachOf = (l: Block[]) => Math.max(0, ...l.map((x) => edge(at, x.box)));
  here();
  const good = fresh();
  if (good.length && (enough(sort(what, at, good), reachOf(good)) || good.some((b) => b.box[2] - b.box[0] > 0.8))) return { list: sort(what, at, good).slice(0, LIST), reach: reachOf(good), offline: false };
  let asked = 0, offline = false;
  try {
    // close by first, unless that has been looked at already
    const near = what.dense ? SMALL : USUAL;
    if (!good.some((b) => edge(at, b.box) > near * 80_000)) {
      asked++;
      let b = await (what.needed ? ask(NEEDED, 'needed', at, near, false, true) : ask([what], what.id, at, near, false, false));
      here();
      if (!b) { asked++; b = await ask([what], what.id, at, SMALL, true, false); } // a very big city
      if (b) blocks = [b, ...blocks];
    }
    here();
    if (asked < 2 && !enough(sort(what, at, fresh()), reachOf(fresh()))) {
      const b = await (what.needed ? ask(NEEDED, 'needed', at, WIDE, false, true) : ask([what], what.id, at, WIDE, false, false));
      if (b) blocks = [b, ...blocks];
    }
  } catch (e) { if (stop?.aborted) throw e; offline = true; }
  here();
  return { list: sort(what, at, blocks).slice(0, LIST), reach: reachOf(offline ? blocks : fresh()), offline };
}
