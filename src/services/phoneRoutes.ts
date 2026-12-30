import { BBox, LonLat, bboxIntersects, bboxOf, expandBBox, haversine } from '../core/geo';
import { Junction, kerbNear, nextJunction, phoneWay } from '../core/phoneRoute';
import { MAIN_CLASSES, Way, parseOverpass } from '../core/roads';
import { Rules, WayGraph, Wish, footWay, noRules as nothing, readRules } from '../core/wayGraph';
import { fmtKm } from '../core/units';
import { getDb, inTransaction } from '../data/db';
import { store } from '../state/store';
import { PRIORITY, ensureTiles, overpassRequest, savedWays, setRoadFocus, tilesAround, tilesForCorridor, yieldToUI } from './roadData';
import { NoRoute, RoutePrefs, RouteProvider } from './routing';
import { TRACING } from './trace';
import { exploredIdSet } from './stats';

/**
 * Routes worked out on the phone itself, so no route service exists to be told anything, and a wrong turn
 * with no reception still gets a new route. Before leaving, any missing squares of the road map between
 * here and there are fetched from OpenStreetMap's server, as the map does while you look around it: that
 * shows it an area, not a person's position. On the way nothing is fetched at all.
 *
 * To ask that server for as little as possible:
 *  - a short trip uses the 5 km squares the app keeps anyway; a longer one uses those only at its two ends
 *    and one light square of main roads per 25 km between (no suburban streets);
 *  - banned turns are a tiny question of their own, asked once for the whole area;
 *  - footpaths are fetched only when someone asks for a walk, and only around that walk.
 * Everything is kept on the phone and not asked for again for four months.
 *
 * The free road-data server is for development only: a paid app needs its own (docs/NAVIGATION_FEASIBILITY.md).
 */
export const PHONE_KM = { drive: 150, walk: 12 };
const SHORT = 12_000, KEEP = 120 * 86_400_000;

// ——— squares of map kept for directions only, apart from the explored-roads map ———
type Kind = 'main' | 'rules' | 'foot';
const PER_DEG: Record<Kind, number> = { main: 4, rules: 20, foot: 20 }; // about 25 km, and 5 km
interface Square { ways: Way[]; rules: Rules }
const boxOf = (kind: Kind, k: string): BBox => { const [x, y] = k.split('_').map(Number), n = PER_DEG[kind]; return { minLon: x / n, minLat: y / n, maxLon: (x + 1) / n, maxLat: (y + 1) / n }; };
const squaresFor = (kind: Kind, b: BBox): string[] => {
  const n = PER_DEG[kind], out: string[] = [];
  for (let x = Math.floor(b.minLon * n); x <= Math.floor(b.maxLon * n); x++) for (let y = Math.floor(b.minLat * n); y <= Math.floor(b.maxLat * n); y++) out.push(`${x}_${y}`);
  return out;
};
const table = async () => { const db = await getDb(); await db.execAsync('CREATE TABLE IF NOT EXISTS nav_squares (key TEXT PRIMARY KEY NOT NULL, fetched_at INTEGER NOT NULL, data TEXT NOT NULL)'); return db; };

const bb = (b: BBox) => `${b.minLat.toFixed(5)},${b.minLon.toFixed(5)},${b.maxLat.toFixed(5)},${b.maxLon.toFixed(5)}`;
const RULES = (b: string) => `way["highway"]["junction"~"^(roundabout|circular)$"](${b});out ids;rel["type"="restriction"](${b});out body;`;
export function squareQuery(kind: Kind, b: BBox): string {
  const at = bb(b), head = `[out:json][timeout:${kind === 'main' ? 90 : 40}][maxsize:268435456];`;
  if (kind === 'rules') return head + RULES(at);
  if (kind === 'foot') return `${head}(way["highway"~"^(footway|path|pedestrian|steps|cycleway|bridleway)$"]["access"!~"^(private|no)$"](${at});way["highway"="service"]["service"!="driveway"]["access"!~"^(private|no)$"](${at}););out body geom qt;`;
  const main = MAIN_CLASSES.filter((c) => !['residential', 'living_street', 'track', 'road'].includes(c));
  return `${head}way["highway"~"^(${main.join('|')})$"](${at});out body geom qt;${RULES(at)}`;
}
export function readSquare(kind: Kind, json: any): Square {
  const ways = kind === 'rules' ? [] : kind === 'main' ? parseOverpass(json) : (json?.elements ?? []).filter((e: any) => e.type === 'way').flatMap((e: any) => { const w = footWay(e); return w ? [w] : []; });
  return { ways, rules: kind === 'foot' ? nothing() : readRules(json) };
}

/** Fetch what's missing, a few squares at a time, and say how many couldn't be. */
async function fetchSquares(kind: Kind, keys: string[], signal?: AbortSignal, step?: () => void): Promise<number> {
  const db = await table(), have = new Set<string>();
  for (const r of await db.getAllAsync<{ key: string }>(`SELECT key FROM nav_squares WHERE fetched_at > ? AND key IN (${keys.map(() => '?').join(',')})`, Date.now() - KEEP, ...keys.map((k) => `${kind}:${k}`))) have.add(r.key);
  const want = keys.filter((k) => !have.has(`${kind}:${k}`));
  // neighbours in one request: four big squares, or the whole of a small area
  const most = kind === 'main' ? 2 : kind === 'rules' ? 64 : 4;
  const groups: string[][] = [];
  const rows = new Map<number, string[]>();
  for (const k of want) { const y = Math.floor(Number(k.split('_')[1]) / (kind === 'main' ? 1 : kind === 'rules' ? 8 : 2)); rows.set(y, [...(rows.get(y) ?? []), k]); }
  for (const r of rows.values()) for (let i = 0; i < r.length; i += most) groups.push(r.slice(i, i + most));
  let missing = 0;
  for (const g of groups) {
    if (signal?.aborted) throw new NoRoute('offline');
    const area = g.map((k) => boxOf(kind, k)).reduce((a, b) => ({ minLon: Math.min(a.minLon, b.minLon), minLat: Math.min(a.minLat, b.minLat), maxLon: Math.max(a.maxLon, b.maxLon), maxLat: Math.max(a.maxLat, b.maxLat) }));
    try {
      const all = readSquare(kind, await overpassRequest(squareQuery(kind, area), kind === 'main' ? 100_000 : 45_000, kind === 'main' ? 150_000 : 60_000));
      await inTransaction(async () => {
        for (const k of g) {
          const box = boxOf(kind, k), ways = all.ways.filter((w) => bboxIntersects(bboxOf(w.c), box));
          // rules carry no position, so each square of the request keeps them all: they're few
          await db.runAsync('INSERT OR REPLACE INTO nav_squares (key, fetched_at, data) VALUES (?, ?, ?)', `${kind}:${k}`, Date.now(), JSON.stringify({ ways, rules: all.rules }));
        }
      });
    } catch (e) { if (e instanceof NoRoute) throw e; missing += g.length; }
    step?.();
  }
  return missing;
}
async function savedSquares(kind: Kind, keys: string[]): Promise<Square[]> {
  if (!keys.length) return [];
  const db = await table();
  return (await db.getAllAsync<{ data: string }>(`SELECT data FROM nav_squares WHERE key IN (${keys.map(() => '?').join(',')})`, ...keys.map((k) => `${kind}:${k}`))).map((r) => JSON.parse(r.data) as Square);
}

// ——— the road map for a trip ———
interface Area { full: string[]; main: string[]; rules: string[]; foot: string[] }
function areaFor(from: LonLat, to: LonLat, walk: boolean): Area {
  const far = haversine(from, to), box = (m: number) => expandBBox(bboxOf([from, to]), m);
  if (walk) { const m = Math.max(700, far * 0.2); return { full: tilesForCorridor(from, to, m), main: [], rules: [], foot: squaresFor('foot', box(m)) }; }
  if (far <= SHORT) { const m = Math.max(2000, far * 0.3); return { full: tilesForCorridor(from, to, m), main: [], rules: squaresFor('rules', box(m)), foot: [] }; }
  return { full: [...new Set([...tilesAround(from, 2500), ...tilesAround(to, 2500)])], main: squaresFor('main', box(Math.min(12_000, far * 0.2))), rules: [], foot: [] };
}
/** The last road map used, so a new route on the way is quick. */
let kept: { id: string; g: WayGraph } | null = null;
export const forgetPhoneRoads = () => { kept = null; };
export const keptRoads = (): WayGraph | null => kept?.g ?? null;
const idOf = (a: Area, walk: boolean) => [walk ? 'w' : 'd', ...a.main, '|', ...[...a.full].sort()].join();

async function graphOf(a: Area, walk: boolean): Promise<WayGraph> {
  const ways: Way[] = [], rules = nothing();
  // the newer squares first: where a road is in both, theirs is the one with roundabouts and limits
  for (const kind of ['main', 'rules', 'foot'] as const) for (const s of await savedSquares(kind, a[kind])) { for (const w of s.ways) ways.push(w); rules.turns.push(...s.rules.turns); rules.round.push(...s.rules.round); }
  await yieldToUI();
  for (const l of (await savedWays(a.full)).values()) for (const w of l) ways.push(w);
  await yieldToUI();
  const seen = new Set<string>();
  rules.turns = rules.turns.filter((r) => { const k = `${r.from},${r.via},${r.to},${r.only}`; return !seen.has(k) && !!seen.add(k); });
  return new WayGraph(ways, rules, { walk });
}

/** How much of a road has been explored, from the 50 m pieces the app keeps (core/roads.ts names them by their two ends). */
async function beenOn(): Promise<Wish['been']> {
  const s = store.get(), n = new Map<string, number>();
  for (const id of await exploredIdSet([s.me.id, 'local'])) { const k = id.slice(0, id.lastIndexOf('-')); n.set(k, (n.get(k) ?? 0) + 1); }
  return (w, from, to) => {
    let all = 0, been = 0;
    for (let i = from; i < to; i++) {
      const parts = Math.max(1, Math.ceil(haversine(w.c[i], w.c[i + 1]) / 50)), a = w.n[i], b = w.n[i + 1];
      all += parts; been += Math.min(parts, n.get(a < b ? `${a}-${b}` : `${b}-${a}`) ?? 0);
    }
    return all ? been / all : 0;
  };
}
async function wishOf(p: RoutePrefs | undefined): Promise<Wish> {
  const been = p?.fresh ? await beenOn() : undefined;
  return { ...(been ? { been } : {}), ...(p?.dirt ? { dirt: 'welcome' as const } : store.get().settings.allowUnsealed ? {} : { dirt: 'avoid' as const }) };
}

export const phoneProvider: RouteProvider = {
  name: 'this phone', onPhone: true,
  async route({ from, to, heading, walk = false, again, prefs }, signal, onProgress) {
    const far = haversine(from, to), most = (walk ? PHONE_KM.walk : PHONE_KM.drive) * 1000;
    if (far > most) throw new NoRoute('far');
    const area = areaFor(from, to, walk);
    const began = Date.now();
    let gone = 0, noPaths = false, noRules = false;
    if (!again) {
      setRoadFocus(from);
      const total = area.full.length + area.main.length;
      let n = 0;
      const lost = await ensureTiles(area.full, (d) => onProgress?.((n = d), total), area.full.length > 12 ? 2 : 1, false, PRIORITY.now);
      if (signal?.aborted) throw new NoRoute('offline');
      const lostMain = area.main.length ? await fetchSquares('main', area.main, signal, () => onProgress?.(Math.min(total, (n += 2)), total)) : 0;
      if (area.rules.length) noRules = (await fetchSquares('rules', area.rules, signal)) > 0;
      if (area.foot.length) noPaths = (await fetchSquares('foot', area.foot, signal)) > 0;
      gone = lost.length + lostMain;
      // with a third of the map missing, a route could be a very long way round
      if (gone > total / 3 || lostMain) throw new NoRoute('offline');
      if (gone || area.foot.length || area.rules.length) kept = null;
    }
    const got = Date.now(), id = idOf(area, walk);
    const g = kept?.id === id ? kept.g : await graphOf(area, walk);
    if (signal?.aborted) throw new NoRoute('offline');
    kept = { id, g };
    const way = phoneWay(g, from, to, { heading, wish: walk ? (prefs?.fresh ? { been: await beenOn() } : {}) : await wishOf(prefs), most: store.get().settings.maxDetour });
    if (!way) throw new NoRoute(gone || !g.edges ? 'offline' : 'none');
    if (TRACING) (require('./driveCheck') as typeof import('./driveCheck')).timed({ download: got - began, work: Date.now() - got, again: !!again, km: Math.round(way.distance / 100) / 10 });
    const rough = way.unsealed > 100;
    return {
      line: way.line, distance: way.distance, duration: way.duration, steps: way.steps, limits: way.limits, notices: [], walk,
      about: [...(rough ? ['unsealed' as const] : []), ...(way.toll ? ['toll' as const] : []), ...(way.ford ? ['ford' as const] : [])],
      ...(rough ? { unsealed: way.unsealed } : {}), ...(prefs?.fresh ? { fresh: way.fresh } : {}),
      by: 'this phone', credit: '© OpenStreetMap contributors', at: Date.now(),
      note: [gone ? 'Some of the road map couldn’t be downloaded, so there may be a better way.' : '', noPaths ? 'Footpaths couldn’t be downloaded, so this keeps to streets.' : '', noRules ? 'Banned turns couldn’t be downloaded, so watch the signs at every turn.' : ''].filter(Boolean).join(' ') || undefined,
    };
  },
};
/** "150 km", for saying why there's none. */
export const phoneReach = (walk?: boolean): string => fmtKm((walk ? PHONE_KM.walk : PHONE_KM.drive) * 1000, 0);

// ——— for "Left, right or straight" and "Come and get me": what's on the phone already, fetching nothing ———
let near: { id: string; g: WayGraph } | null = null;
async function around(p: LonLat): Promise<WayGraph> {
  const full = tilesAround(p, 2500), rules = squaresFor('rules', expandBBox(bboxOf([p]), 2500)), id = [...full].sort().join();
  if (near?.id !== id) { const g = await graphOf({ full, main: [], rules, foot: [] }, false); if (!g.edges) return g; near = { id, g }; }
  return near.g;
}
/** The next choice of road for someone driving this way, marked with which are dirt and which they've never been on. */
export async function junctionAhead(here: LonLat, heading: number, o: { after?: number; within?: number } = {}): Promise<Junction | null> {
  return nextJunction(await around(here), here, heading, { ...o, been: await beenOn() });
}
/** Where a car can stop for someone standing here. */
export async function pickUpSpot(at: LonLat) { return kerbNear(await around(at), at); }
