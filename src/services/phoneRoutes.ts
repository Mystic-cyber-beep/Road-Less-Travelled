import { BBox, LonLat, bboxIntersects, bboxOf, expandBBox, haversine, lerp } from '../core/geo';
import { readAnswer, writeList } from '../core/bigJson';
import { Junction, PhoneWay, exitsAgain, kerbNear, nextJunction, phoneWaySlowly } from '../core/phoneRoute';
import { gently } from '../core/slices';
import { BIG_ROADS, MID_ROADS, SquareKind } from '../core/roadSquares';
import { Way, everyRoad, tileKeyFor } from '../core/roads';
import { Rules, WayGraph, Wish, addRules, footWay, noRules as nothing, readRules, rulesFor } from '../core/wayGraph';
import type { RouteStep } from '../core/navigation';
import { fmtKm } from '../core/units';
import { getDb, inTransaction } from '../data/db';
import { store } from '../state/store';
import { PRIORITY, RoadsBusy, aboutHere, claimTiles, ensureTiles, holdBackground, missingTiles, overpassRequest, roadsOf, saveTiles, savedWays, setRoadFocus, tilesAlongTrack, tilesAround, yieldToUI } from './roadData';
import { WAITED_FOR, breather } from './pauses';
import { getSquares, squaresOn } from './roadSquares';
import { Damaged, shippedRoads } from './shippedRoads';
import { NoRoute, RoutePrefs, RouteProvider } from './routing';
import { TRACING } from './trace';
import { exploredCounts } from './stats';

/**
 * Routes worked out on the phone itself, so no route service exists to be told anything, and a wrong turn
 * with no reception still gets a new route. Before leaving, any missing squares of the road map between
 * here and there are fetched from OpenStreetMap's server, as the map does while you look around it: that
 * shows it an area, not a person's position.
 *
 * That server is free, shared and often slow, so it is asked for as little as possible, in as few questions:
 *  - only squares along the way, not the whole rectangle around it;
 *  - every street only at the two ends (or all the way, up to NEAR). Between: roads that go somewhere near the
 *    ends, and only the big ones beyond that. Smaller ones there are fetched only if no sensible way is found;
 *  - everything missing goes in one question, or a few for a long trip, never more than two at once;
 *  - banned turns come with it; footpaths only for a walk, and only around that walk.
 * Everything is kept on the phone and not asked for again for four months. The streets beside the way are
 * added once there is a route (streetsBeside), so a wrong turn into one of them has a way too.
 *
 * Near home none of that is needed when the app came with its road map (services/shippedRoads.ts): then nothing is fetched.
 * Every long piece of this is cut small, so a press, or a trip being recorded, never waits for it.
 *
 * The free road-data server is for development only: a paid app needs its own (docs/ROAD_DATA_OPTIONS.md).
 */
export const PHONE_KM = { drive: 150, walk: 12 };
const NEAR = 4000, SHORT = 12_000, ENDS = 6000, EXTRAS_MS = 20_000, KEEP = 120 * 86_400_000;

// ——— squares of map kept for directions only, apart from the explored-roads map ———
/** mid: roads that go somewhere. big: only the main ones. rules: banned turns for a square of every street. */
type Kind = 'mid' | 'big' | 'rules' | 'foot';
const PER_DEG: Record<Kind | 'full', number> = { mid: 10, big: 10, rules: 20, foot: 20, full: 20 }; // about 10 km, and 5 km
interface Square { ways: Way[]; rules: Rules }
const boxOf = (kind: Kind | 'full', k: string): BBox => { const [x, y] = k.split('_').map(Number), n = PER_DEG[kind]; return { minLon: x / n, minLat: y / n, maxLon: (x + 1) / n, maxLat: (y + 1) / n }; };
/** The squares within `m` of the straight line between two points; `ends`, only those this near one end. */
function squaresAlong(kind: Kind | 'full', a: LonLat, b: LonLat, m: number, ends = Infinity): string[] {
  const n = PER_DEG[kind], all = expandBBox(bboxOf([a, b]), m), out: string[] = [], parts = Math.max(1, Math.ceil(haversine(a, b) / 500));
  const line = Array.from({ length: parts + 1 }, (_, i) => lerp(a, b, i / parts));
  const inside = (w: BBox, p: LonLat) => p[0] >= w.minLon && p[0] <= w.maxLon && p[1] >= w.minLat && p[1] <= w.maxLat;
  for (let x = Math.floor(all.minLon * n); x <= Math.floor(all.maxLon * n); x++) for (let y = Math.floor(all.minLat * n); y <= Math.floor(all.maxLat * n); y++) {
    const k = `${x}_${y}`, box = boxOf(kind, k), wide = expandBBox(box, m);
    if (line.some((p) => inside(wide, p)) && (ends === Infinity || [a, b].some((p) => inside(expandBBox(box, ends), p)))) out.push(k);
  }
  return out;
}
const table = async () => { const db = await getDb(); await db.execAsync('CREATE TABLE IF NOT EXISTS nav_squares (key TEXT PRIMARY KEY NOT NULL, fetched_at INTEGER NOT NULL, data TEXT NOT NULL)'); return db; };

/** Squares that may go in one question together. */
interface Area { full: string[]; mid: string[]; big: string[]; rules: string[]; foot: string[] }
const none = (): Area => ({ full: [], mid: [], big: [], rules: [], foot: [] });
const bb = (b: BBox) => `${b.minLat.toFixed(5)},${b.minLon.toFixed(5)},${b.maxLat.toFixed(5)},${b.maxLon.toFixed(5)}`;
const ROADS = { big: BIG_ROADS, mid: MID_ROADS };
/** Neighbours in a row become one box, so the question is short. */
function boxes(kind: Kind | 'full', keys: string[]): string[] {
  const rows = new Map<number, number[]>(), n = PER_DEG[kind], out: string[] = [];
  for (const k of keys) { const [x, y] = k.split('_').map(Number); rows.set(y, [...(rows.get(y) ?? []), x]); }
  for (const [y, xs] of rows) { xs.sort((a, b) => a - b); for (let i = 0; i < xs.length;) { let j = i; while (xs[j + 1] === xs[j] + 1) j++; out.push(bb({ minLon: xs[i] / n, maxLon: (xs[j] + 1) / n, minLat: y / n, maxLat: (y + 1) / n })); i = j + 1; } }
  return out;
}
/** One question for all of it. Asking for no more time and memory than it needs lets a busy server take it sooner. */
export function areaQuery(a: Area): string {
  const ways = [
    ...boxes('full', a.full).map((b) => everyRoad(b)),
    ...(['mid', 'big'] as const).flatMap((k) => boxes(k, a[k]).map((b) => `way["highway"~"${ROADS[k]}"](${b});`)),
    ...boxes('foot', a.foot).map((b) => `way["highway"~"^(footway|path|pedestrian|steps|cycleway|bridleway)$"]["access"!~"^(private|no)$"](${b});way["highway"="service"]["service"!="driveway"]["access"!~"^(private|no)$"](${b});`),
  ].join('');
  const turns = [...boxes('rules', a.rules), ...boxes('mid', a.mid), ...boxes('big', a.big)];
  return `[out:json][timeout:60][maxsize:134217728];${ways ? `(${ways});out body geom qt;` : ''}${turns.length ? `(${turns.map((b) => `way["highway"]["junction"~"^(roundabout|circular)$"](${b});`).join('')});out ids;(${turns.map((b) => `rel["type"="restriction"](${b});`).join('')});out body;(${turns.map((b) => `node["barrier"](${b});`).join('')});out tags;` : ''}`;
}
const textOf = async (s: Square, rest: () => Promise<void>) => `{"ways":${await writeList(s.ways, rest)},"rules":${JSON.stringify(s.rules)}}`;
/** An answer, cut into the squares it was asked for. */
async function keep(a: Area, json: any): Promise<void> {
  if (!Array.isArray(json?.elements)) throw new Error('not an answer');
  const roads = await roadsOf(json), rules = readRules(json), db = await table(), rows: [string, Square][] = [], rest = breather();
  // each road's outline once, not once for every square; and a rest after each square, so a press is always answered
  type Boxed = { w: Way; b: BBox };
  const boxed = async (ways: Way[]) => { const out: Boxed[] = []; for (let i = 0; i < ways.length; i++) { out.push({ w: ways[i], b: bboxOf(ways[i].c) }); if (i % 200 === 199) await rest(); } return out; };
  const within = async (ways: Boxed[], b: BBox) => { const out: Way[] = []; for (let i = 0; i < ways.length; i++) { if (bboxIntersects(ways[i].b, b)) out.push(ways[i].w); if (i % 4000 === 3999) await rest(); } await rest(); return out; };
  const all = await boxed(roads);
  // banned turns carry no position: each square keeps those of its own roads
  const own = (ways: Way[]): Rules => rulesFor(rules, ways);
  for (const kind of ['mid', 'big'] as const) { const re = new RegExp(ROADS[kind]), some = a[kind].length ? all.filter((x) => re.test(x.w.h)) : []; for (const k of a[kind]) { const ways = await within(some, boxOf(kind, k)); rows.push([`${kind}:${k}`, { ways, rules: own(ways) }]); } }
  for (const k of a.rules) rows.push([`rules:${k}`, { ways: [], rules: a.full.includes(k) ? own(await within(all, boxOf('full', k))) : rules }]);
  if (a.foot.length) { const paths = json.elements.filter((e: any) => e.type === 'way').flatMap((e: any) => { const w = footWay(e); return w ? [w] : []; }), lines = await boxed(paths); for (const k of a.foot) rows.push([`foot:${k}`, { ways: await within(lines, boxOf('foot', k)), rules: nothing() }]); }
  if (a.full.length) await saveTiles(roads, a.full);
  const ready: [string, string][] = [];
  for (const [k, s] of rows) ready.push([k, await textOf(s, rest)]);
  await inTransaction(async () => { for (const [k, data] of ready) await db.runAsync('INSERT OR REPLACE INTO nav_squares (key, fetched_at, data) VALUES (?, ?, ?)', k, Date.now(), data); });
}

/** What of it isn't on the phone. */
async function missingOf(a: Area): Promise<Area> {
  const keys = (['mid', 'big', 'rules', 'foot'] as const).flatMap((k) => a[k].flatMap((x) => (k === 'big' ? [`big:${x}`, `mid:${x}`] : [`${k}:${x}`]))), have = new Set<string>();
  const db = await table();
  if (keys.length) for (const r of await db.getAllAsync<{ key: string }>(`SELECT key FROM nav_squares WHERE fetched_at > ? AND key IN (${keys.map(() => '?').join(',')})`, Date.now() - KEEP, ...keys)) have.add(r.key);
  const came = await shippedRoads(), here = (kind: Kind | 'full', k: string) => !!came && (kind === 'rules' ? came.turns && came.has('full', k) : kind === 'foot' ? false : came.has(kind, k) || (kind === 'big' && came.has('mid', k)));
  const lack = (kind: Kind) => a[kind].filter((k) => !here(kind, k) && !have.has(`${kind}:${k}`) && !(kind === 'big' && have.has(`mid:${k}`)));
  return { full: await missingTiles(a.full.filter((k) => !here('full', k))), mid: lack('mid'), big: lack('big'), rules: lack('rules'), foot: lack('foot') };
}
const count = (a: Area) => a.full.length + a.mid.length + a.big.length + a.foot.length;

/** Shared out over as few questions as their size allows: a town square of every street is about 1 MB. */
const SIZE = { full: 1, foot: 0.7, mid: 0.7, big: 0.4 }, MOST = 12;
let most = MOST;
function questions(a: Area): Area[] {
  const out: Area[] = [none()]; let size = 0;
  for (const kind of ['full', 'foot', 'mid', 'big'] as const) for (const k of a[kind]) {
    if (size && size + SIZE[kind] > most) { out.push(none()); size = 0; }
    out[out.length - 1][kind].push(k); size += SIZE[kind];
    if (kind === 'full' && a.rules.includes(k)) out[out.length - 1].rules.push(k);
  }
  out[0].rules.push(...a.rules.filter((k) => !a.full.includes(k)));
  return out.filter((x) => count(x) || x.rules.length);
}
/** On their way right now, so pressing again waits for the same answer and never asks twice. */
const coming = new Map<string, Promise<void>>();
/** `joined`: some of it was already being asked for by an earlier try, which may yet fail. */
async function askFor(a: Area, more: () => boolean, joined: () => void): Promise<void> {
  const held: Promise<unknown>[] = [];
  const left = (kind: Kind) => a[kind].filter((k) => { const c = coming.get(`${kind}:${k}`); if (c) held.push(c); return !c; });
  const some = { mid: left('mid'), big: left('big'), rules: left('rules'), foot: left('foot') }, tiles = claimTiles(a.full), ask: Area = { full: tiles.ask, ...some };
  if (held.length || tiles.ask.length < a.full.length) joined();
  held.push(tiles.coming);
  const keys = (['mid', 'big', 'rules', 'foot'] as const).flatMap((k) => ask[k].map((x) => `${k}:${x}`));
  if (count(ask) || ask.rules.length) {
    let ok = false;
    const mine = (async () => { await keep(ask, await overpassRequest(areaQuery(ask), 100_000, Infinity, more)); ok = true; })()
      .finally(() => { for (const k of keys) coming.delete(k); tiles.done(ok ? [] : ask.full); });
    for (const k of keys) coming.set(k, mine);
    held.push(mine);
  } else tiles.done([]);
  await Promise.all(held);
}
/** What our own ready-made squares have of it, when a build uses them. What they don't have is asked for as before. */
async function fromSquares(a: Area, more: () => boolean): Promise<void> {
  const tiles = claimTiles(a.full), bans = new Set(a.rules), left = new Set(tiles.ask), db = await table();
  const want: { kind: SquareKind; key: string }[] = [...new Set([...tiles.ask, ...a.rules])].map((key) => ({ kind: 'full', key }));
  for (const kind of ['foot', 'mid', 'big'] as const) for (const key of a[kind]) want.push({ kind, key });
  const row = (k: string, s: Square) => db.runAsync('INSERT OR REPLACE INTO nav_squares (key, fetched_at, data) VALUES (?, ?, ?)', k, Date.now(), JSON.stringify(s));
  try {
    await getSquares(want, async (kind, k, s) => {
      if (kind !== 'full') { await row(`${kind}:${k}`, s); return; }
      if (left.has(k)) { await saveTiles(s.ways, [k]); left.delete(k); }
      if (bans.has(k)) await row(`rules:${k}`, { ways: [], rules: s.rules });
    }, more);
  } finally { tiles.done([...left]); }
}
async function unplugged(): Promise<boolean> { try { const n = require('@react-native-community/netinfo'); return (await (n.default ?? n).fetch()).isConnected === false; } catch { return false; } }
/** Get what's missing. Says what still is, and whether the servers were too busy (rather than the phone having no reception). */
async function fetchArea(a: Area, signal?: AbortSignal, step?: (lack: Area) => void): Promise<{ lack: Area; busy: boolean }> {
  let lack = await missingOf(a), busy = false;
  step?.(lack);
  // the phone says it has no connection at all: said now, not after a minute of trying
  if ((count(lack) || lack.rules.length) && (await unplugged())) return { lack, busy: false };
  const resume = holdBackground(), more = () => !signal?.aborted;
  if (squaresOn() && (count(lack) || lack.rules.length)) { await fromSquares(lack, more).catch(() => {}); lack = await missingOf(a); if (more()) step?.(lack); }
  let todo = questions(lack), joined = false;
  signal?.addEventListener('abort', resume);
  const one = async () => {
    for (let q = todo.shift(); q && more(); q = todo.shift()) {
      try { await askFor(q, more, () => { joined = true; }); }
      catch (e) {
        if (e instanceof RoadsBusy) busy = true;
        // too much in one question: smaller ones from now on
        if (/runtime error|timed out|out of memory/i.test(String((e as Error)?.message))) most = 3;
      }
      const now = await missingOf(a);
      if (more()) step?.(now);
    }
  };
  try {
    await Promise.all([one(), one()]);
    lack = await missingOf(a);
    // an earlier try's question that came to nothing: asked once more, for the person waiting now
    if (joined && more() && (count(lack) || lack.rules.length)) { todo = questions(lack); await Promise.all([one(), one()]); lack = await missingOf(a); }
  } finally { resume(); signal?.removeEventListener('abort', resume); }
  return { lack, busy };
}
/** The roads of these squares, one square at a time: a road server's when it is newer than the map that came with the app, otherwise that one. */
async function eachSquare(a: Area, rest: () => Promise<void>, got: (s: Square) => Promise<void>): Promise<void> {
  const db = await table(), came = await shippedRoads(), marks = (k: string[]) => k.map(() => '?').join(',');
  const read = async (from: 'nav_squares' | 'road_tiles', key: string) => (await db.getFirstAsync<{ data: string }>(`SELECT data FROM ${from} WHERE key = ?`, key))?.data;
  for (const kind of ['mid', 'big', 'rules', 'foot'] as const) {
    if (!a[kind].length) continue;
    const names = a[kind].flatMap((k) => (kind === 'big' ? [`mid:${k}`, `big:${k}`] : [`${kind}:${k}`]));
    const saved = new Map((await db.getAllAsync<{ key: string; fetched_at: number }>(`SELECT key, fetched_at FROM nav_squares WHERE key IN (${marks(names)})`, ...names)).map((r) => [r.key, r.fetched_at]));
    for (const k of a[kind]) {
      const name = kind === 'big' && saved.has(`mid:${k}`) ? `mid:${k}` : `${kind}:${k}`, at = saved.get(name), pack = kind === 'mid' || kind === 'big' ? (came?.has(kind, k) ? kind : kind === 'big' && came?.has('mid', k) ? 'mid' : null) : null;
      if (at != null && !(pack && at <= came!.at)) await got(await readAnswer((await read('nav_squares', name)) ?? '{"ways":[],"rules":{"turns":[],"round":[]}}', rest, 'ways'));
      else if (pack) await came!.read(pack, [k], async (_, s) => got(s));
      await rest();
    }
  }
  const newer = new Set(came && a.full.length ? (await db.getAllAsync<{ key: string }>(`SELECT key FROM road_tiles WHERE fetched_at > ? AND key IN (${marks(a.full)})`, came.at, ...a.full)).map((r) => r.key) : a.full);
  const mine = a.full.filter((k) => newer.has(k) || !came!.has('full', k)), theirs = a.full.filter((k) => !mine.includes(k)), bans = a.rules.filter((k) => mine.includes(k) && came?.turns && came.has('full', k));
  for (const ways of (await savedWays(mine)).values()) await got({ ways, rules: nothing() });
  if (theirs.length) await came!.read('full', theirs, async (_, s) => { await got(s); await rest(); });
  if (bans.length) await came!.read('full', bans, async (_, s) => { await got({ ways: [], rules: s.rules }); await rest(); });
}

// ——— the road map for a trip ———
/** `every`: smaller roads all the way, for someone who wants roads they've never been on, or dirt ones. */
function areaFor(from: LonLat, to: LonLat, walk: boolean, every = false): Area {
  // chosen around about here, not the exact spot (roadData.ts, aboutHere)
  const a = aboutHere(from), b = aboutHere(to), far = haversine(from, to);
  if (walk) { const m = Math.max(1200, far * 0.2); return { ...none(), full: squaresAlong('full', a, b, m), foot: squaresAlong('foot', a, b, m) }; }
  if (far <= NEAR || (every && far <= SHORT)) { const full = squaresAlong('full', a, b, every ? Math.max(2000, far * 0.3) : 1500); return { ...none(), full, rules: full }; }
  const full = [...new Set([...tilesAround(a, 1200), ...tilesAround(b, 1200)])], wide = Math.max(2500, Math.min(14_000, far * 0.2));
  const mid = every ? squaresAlong('mid', a, b, wide) : squaresAlong('mid', a, b, Math.min(6000, wide), ENDS), is = new Set(mid);
  return { ...none(), full, rules: full, mid, big: squaresAlong('big', a, b, wide).filter((k) => !is.has(k)) };
}
/** The last road map used, so a new route on the way is quick. */
let kept: { id: string; g: WayGraph; area: Area; box: BBox; walk: boolean } | null = null;
export const forgetPhoneRoads = () => { kept = null; roadsBeen = null; };
export const keptRoads = (): WayGraph | null => kept?.g ?? null;
const idOf = (a: Area, walk: boolean) => [walk ? 'w' : 'd', ...a.mid, '|', ...a.big, '|', ...[...a.full].sort()].join();

/** Null once nobody wants it any more. */
async function graphOf(a: Area, walk: boolean, more?: () => boolean): Promise<WayGraph | null> {
  const ways: Way[] = [], rules = nothing(), rest = breather(WAITED_FOR), had = new Set<string>();
  // the newer squares first: where a road is in both, theirs is the one with roundabouts and limits
  await eachSquare(a, rest, async (s) => { for (const w of s.ways) ways.push(w); addRules(rules, s.rules, had); await rest(); });
  return gently(WayGraph.making(ways, rules, { walk }), rest, more);
}
/**
 * Once there is a way by car: the streets beside it, so a wrong turn into one still gets a new way with no
 * reception. Nobody waits for this, and it is far fewer squares than the whole area. The map is put together with them
 * here, before the car leaves, so a wrong turn only has to look at it.
 */
export async function streetsBeside(line: LonLat[]): Promise<void> {
  const k = kept;
  if (!k || k.walk || haversine(line[0], line[line.length - 1]) > 30_000) return;
  const close: LonLat[] = [];
  for (let i = 1; i < line.length; i++) { const n = Math.max(1, Math.ceil(haversine(line[i - 1], line[i]) / 500)); for (let j = 0; j < n; j++) close.push(lerp(line[i - 1], line[i], j / n)); }
  const keys = tilesAlongTrack(close, 250), came = await shippedRoads(), want = (await missingTiles(keys.filter((x) => !came?.has('full', x)))).slice(0, 12);
  const lost = want.length ? await ensureTiles(want, undefined, 2, false, PRIORITY.normal) : [];
  const more = keys.filter((x) => !lost.includes(x) && !k.area.full.includes(x));
  if (!more.length || kept !== k) return;
  const area = { ...k.area, full: [...k.area.full, ...more], rules: [...k.area.rules, ...more] }, g = await graphOf(area, false, () => kept === k);
  if (g && kept === k) kept = { ...k, g, area };
}

/** How much of a road has been explored, from the 50 m pieces the app keeps (core/roads.ts names them by their two ends). */
let roadsBeen: { who: string; n: Map<string, number>; at: number } | null = null;
/** `again`: on the way, as it was when they set off; a trip only counts once it is over. And as it was a moment ago, for somebody trying one choice after another. */
async function beenOn(again = false, more?: () => boolean): Promise<Wish['been']> {
  const who = store.get().me.id;
  let n = roadsBeen?.who === who && (again || Math.abs(Date.now() - roadsBeen.at) < 120_000) ? roadsBeen.n : null;
  if (!n) { n = await exploredCounts([who, 'local'], breather(WAITED_FOR), more); if (!n) return undefined; roadsBeen = { who, n, at: Date.now() }; }
  const had = n;
  return (w, from, to) => {
    let all = 0, been = 0;
    for (let i = from; i < to; i++) {
      const parts = Math.max(1, Math.ceil(haversine(w.c[i], w.c[i + 1]) / 50)), a = w.n[i], b = w.n[i + 1];
      all += parts; been += Math.min(parts, had.get(a < b ? `${a}-${b}` : `${b}-${a}`) ?? 0);
    }
    return all ? been / all : 0;
  };
}
async function wishOf(p: RoutePrefs | undefined, again = false, more?: () => boolean): Promise<Wish> {
  const been = p?.fresh ? await beenOn(again, more) : undefined;
  return { ...(been ? { been } : {}), ...(p?.dirt ? { dirt: 'welcome' as const } : store.get().settings.allowUnsealed ? {} : { dirt: 'avoid' as const }) };
}

/**
 * A drive from the squares already on the phone, for a trip that is only being planned. Nothing is ever asked of anyone: with a square
 * missing there is no answer. It also leaves the road map somebody is being guided on alone.
 */
export async function keptDrive(from: LonLat, to: LonLat, wanted: () => boolean = () => true): Promise<PhoneWay | null> {
  const far = haversine(from, to), here = async (a: Area) => !count({ ...(await missingOf({ ...a, rules: [] })), foot: [] });
  if (far > PHONE_KM.drive * 1000) return null;
  let area = areaFor(from, to, false);
  if (far > NEAR && far <= SHORT) { const full = [...new Set([...area.full, ...squaresAlong('full', aboutHere(from), aboutHere(to), Math.min(3000, far * 0.25))])]; if (await here({ ...none(), full })) area = { ...none(), full, rules: full }; }
  if (!(await here(area)) || !wanted()) return null;
  const g = await graphOf(area, false, wanted);
  if (!g || !wanted()) return null;
  const way = await gently(phoneWaySlowly(g, from, to, { wish: await wishOf(undefined), most: store.get().settings.maxDetour }), breather(), wanted);
  // the big roads alone may lead a long way round
  return way && wanted() && way.distance <= far * 2 + 5000 && haversine(way.line[0], from) < 1000 && haversine(way.line[way.line.length - 1], to) < 1000 ? way : null;
}

export const phoneProvider: RouteProvider = {
  name: 'this phone', onPhone: true,
  async route(q, signal, onProgress) {
    // the file of roads that came with the app turned out to be damaged: the road servers, as if it hadn't come
    try { return await routeOf(q, signal, onProgress); } catch (e) { if (e instanceof Damaged) return routeOf(q, signal, onProgress); throw e; }
  },
};
const routeOf: RouteProvider['route'] = async ({ from, to, heading, walk = false, again, prefs }, signal, onProgress) => {
  const far = haversine(from, to), most = (walk ? PHONE_KM.walk : PHONE_KM.drive) * 1000;
  if (far > most) throw new NoRoute('far');
  const wanted = () => !signal?.aborted, unwanted = () => new NoRoute('offline');
  const began = Date.now(), wish = walk ? (prefs?.fresh ? { been: await beenOn(again, wanted) } : {}) : await wishOf(prefs, again, wanted);
  if (!wanted()) throw unwanted();
  const wayOn = async (g: WayGraph): Promise<PhoneWay | null> => { const w = await gently(phoneWaySlowly(g, from, to, { heading, wish, most: store.get().settings.maxDetour }), breather(WAITED_FOR), wanted); if (!wanted()) throw unwanted(); return w; };
  let area = areaFor(from, to, walk, !!(prefs?.fresh || prefs?.dirt)), gone = 0, noPaths = false, noRules = false, g: WayGraph;
  const get = async (a: Area) => {
    const all = count(a);
    const { lack, busy } = await fetchArea(a, signal, (l) => onProgress?.(all - count(l), all));
    if (signal?.aborted) throw new NoRoute('offline');
    // with a third of the map missing, a route could be a very long way round
    if (lack.mid.length || lack.big.length || lack.full.length > a.full.length / 3) throw new NoRoute(busy ? 'slow' : 'offline', all - count(lack), all);
    gone = lack.full.length; noPaths = lack.foot.length > 0; noRules = lack.rules.length > 0;
    onProgress?.(all, all);
  };
  const build = async (a: Area) => {
    const id = idOf(a, walk), fresh = kept?.id === id && !gone && !a.foot.length ? kept.g : await graphOf(a, walk, wanted);
    if (!fresh || !wanted()) throw unwanted();
    kept = { id, g: fresh, area: a, box: expandBBox(bboxOf([from, to]), 3000), walk };
    return fresh;
  };
  const holds = (p: LonLat) => !!kept && p[0] >= kept.box.minLon && p[0] <= kept.box.maxLon && p[1] >= kept.box.minLat && p[1] <= kept.box.maxLat;
  let got = began;
  if (again) {
    // on the way nothing is fetched to wait for: the same road map as at the start, with the streets added since
    if (kept && kept.walk === walk && holds(from) && holds(to)) {
      g = kept.g;
    } else { if (!walk && far <= SHORT) area = { ...area, full: [...new Set([...area.full, ...squaresAlong('full', from, to, Math.max(2000, far * 0.3))])] }; g = await build(area); }
    if (signal?.aborted) throw new NoRoute('offline');
  } else {
    setRoadFocus(from);
    // a short street can be the way through between two main roads: with every street already on the phone, none is left out
    if (!walk && area.mid.length && far <= SHORT) {
      const full = [...new Set([...area.full, ...squaresAlong('full', aboutHere(from), aboutHere(to), Math.min(3000, far * 0.25))])], lack = await missingOf({ ...none(), full, rules: full });
      if (!count(lack) && !lack.rules.length) area = { ...area, full, rules: full };
    }
    const lack = await missingOf(area);
    // every road is here and only the banned turns aren't: worth a short wait, not a long one
    if (!lack.full.length && !lack.mid.length && !lack.big.length && (lack.rules.length || lack.foot.length)) {
      onProgress?.(count(area) - lack.foot.length, count(area));
      let enough: ReturnType<typeof setTimeout>;
      await Promise.race([fetchArea(area, signal), new Promise((r) => { enough = setTimeout(r, EXTRAS_MS); })]).finally(() => clearTimeout(enough));
      const l = await missingOf(area); noPaths = l.foot.length > 0; noRules = l.rules.length > 0;
      if (signal?.aborted) throw new NoRoute('offline');
      onProgress?.(count(area), count(area));
    } else await get(area);
    got = Date.now(); g = await build(area);
  }
  let way = await wayOn(g), rougher = false;
  // the big roads alone don't lead there, or only a long way round: now the smaller ones are worth asking for
  if (!again && area.big.length && (!way || way.distance > far * 2 + 5000)) {
    const more = areaFor(from, to, walk, true), first = way;
    try { await get({ ...more, full: [...new Set([...area.full, ...more.full])] }); got = Date.now(); way = await wayOn(await build(more)) ?? first; }
    catch (e) { if (!first || signal?.aborted) throw e; rougher = true; }
  }
  if (!way) throw new NoRoute(gone || !g.edges ? 'offline' : 'none');
  const steps = walk ? way.steps : await countedExits(way, area.full);
  if (TRACING) (require('./driveCheck') as typeof import('./driveCheck')).timed({ download: got - began, work: Date.now() - got, again: !!again, km: Math.round(way.distance / 100) / 10 });
  const rough = way.unsealed > 100;
  return {
    line: way.line, distance: way.distance, duration: way.duration, steps, limits: way.limits, notices: [], walk,
    about: [...(rough ? ['unsealed' as const] : []), ...(way.toll ? ['toll' as const] : []), ...(way.ford ? ['ford' as const] : []), ...(way.gate ? ['gate' as const] : [])],
    ...(rough ? { unsealed: way.unsealed } : {}), ...(prefs?.fresh ? { fresh: way.fresh } : {}),
    by: 'this phone', credit: '© OpenStreetMap contributors', at: Date.now(),
    note: [gone || rougher ? 'Some of the road map couldn’t be downloaded, so there may be a better way.' : '', noPaths ? 'Footpaths couldn’t be downloaded, so this keeps to streets.' : '', noRules ? 'Banned turns couldn’t be downloaded, so watch the signs at every turn.' : ''].filter(Boolean).join(' ') || undefined,
  };
};
/** Between the two ends only the bigger roads are at hand, so a roundabout's small exits are missing there: count them from the squares of every road, if the phone has them. Nothing is asked of anyone for this. */
async function countedExits(way: PhoneWay, full: string[]): Promise<RouteStep[]> {
  const whole = new Set(full), key = (p: LonLat) => tileKeyFor(p[0], p[1]), want = [...new Set(way.rings.map((r) => key(r.lonlat)))].filter((k) => !whole.has(k));
  if (!want.length) return way.steps;
  const lack = new Set(await missingTiles(want)), came = await shippedRoads(), have = want.filter((k) => !lack.has(k) || came?.has('full', k)), ways: Way[] = [];
  if (have.length) await eachSquare({ ...none(), full: have }, breather(), async (s) => { for (const w of s.ways) ways.push(w); });
  const is = new Set(have);
  // those at the ends were counted from every road already
  const fixed = exitsAgain(way.steps, way.rings.filter((r) => !whole.has(key(r.lonlat))), (p) => (is.has(key(p)) ? ways : null));
  return fixed;
}
/** "150 km", for saying why there's none. */
export const phoneReach = (walk?: boolean): string => fmtKm((walk ? PHONE_KM.walk : PHONE_KM.drive) * 1000, 0);

// ——— for "Left, right or straight" and "Come and get me": what's on the phone already, fetching nothing ———
let near: { id: string; g: WayGraph } | null = null;
async function around(p: LonLat): Promise<WayGraph> {
  const full = tilesAround(p, 2500), rules = full, id = [...full].sort().join();
  if (near?.id !== id) { const g = (await graphOf({ ...none(), full, rules }, false))!; if (!g.edges) return g; near = { id, g }; }
  return near.g;
}
/** The next choice of road for someone driving this way, marked with which are dirt and which they've never been on. */
export async function junctionAhead(here: LonLat, heading: number, o: { after?: number; within?: number } = {}): Promise<Junction | null> {
  return nextJunction(await around(here), here, heading, { ...o, been: await beenOn() });
}
/** Where a car can stop for someone standing here. */
export async function pickUpSpot(at: LonLat) { return kerbNear(await around(at), at); }
