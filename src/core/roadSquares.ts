import { BBox, LonLat } from './geo';
import { Way } from './roads';
import { Work, allOf } from './slices';
import { LongRule, Rules, TurnRule } from './wayGraph';

/**
 * Ready-made squares of road map: one small file each, made by tools/roads/build.ts from an OpenStreetMap
 * extract and read by services/roadSquares.ts. A square holds exactly what the app keeps from a road server's
 * answer (core/roads.ts, Way), so nothing downstream can tell which it came from. Pure.
 *
 *   v1/latest.json                 which set is newest (Latest)
 *   v1/<set>/i/<lon>_<lat>.rsq     what there is in one degree, with each file's size and checksum (Index)
 *   v1/<set>/<kind>/<x>_<y>.rsq    a square
 *
 * Every .rsq is gzipped JSON. Serve them as plain bytes (application/octet-stream), never with "Content-Encoding:
 * gzip": the checksum is of the file as it is. A set never changes once made, so it can be kept for ever anywhere.
 * Anything about the shape of these that an older app couldn't read needs a new FORMAT, in a new folder beside this one.
 */
export const FORMAT = 1;
export const CREDIT = '© OpenStreetMap contributors', LICENCE = 'ODbL 1.0, openstreetmap.org/copyright';
/** full: every road a car may use, about 5 km. foot: paths. mid: roads that go somewhere, about 10 km. big: only the main ones. */
export type SquareKind = 'full' | 'foot' | 'mid' | 'big';
export const KINDS: SquareKind[] = ['full', 'foot', 'mid', 'big'];
/** Squares to a degree. */
export const SQUARES_PER_DEG: Record<SquareKind, number> = { full: 20, foot: 20, mid: 10, big: 10 };
export const MID_ROADS = '^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified)$';
export const BIG_ROADS = '^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link)$';
/** No file may be bigger than this, packed or unpacked, whatever the index says. The biggest real one is far smaller. */
export const MOST_BYTES = 3_000_000, MOST_RAW = 16_000_000;

export interface Latest { format: number; /** the set's folder: letters, digits, dots and dashes */ set: string; /** the day the map data is from */ date: string; /** everything inside is covered, so a square not listed has no roads */ area: BBox; credit: string; licence: string; /** degree → [bytes, unpacked bytes, checksum] */ index: Record<string, FileFacts> }
export type FileFacts = [bytes: number, raw: number, sha256: string];
export type Index = Record<SquareKind, Record<string, FileFacts>>;
export interface RoadSquare { ways: Way[]; rules: Rules }

export const squareBox = (kind: SquareKind, k: string): BBox => { const [x, y] = k.split('_').map(Number), n = SQUARES_PER_DEG[kind]; return { minLon: x / n, minLat: y / n, maxLon: (x + 1) / n, maxLat: (y + 1) / n }; };
export const degreeOf = (kind: SquareKind, k: string): string => { const n = SQUARES_PER_DEG[kind]; return k.split('_').map((v) => Math.floor(Number(v) / n)).join('_'); };
export const covers = (area: BBox, b: BBox): boolean => { const e = 1e-9; return b.minLon >= area.minLon - e && b.minLat >= area.minLat - e && b.maxLon <= area.maxLon + e && b.maxLat <= area.maxLat + e; };

/** Does this road go through the square? By its real shape: a long outback road's outline covers squares it never enters. */
export function squaresOf(kind: SquareKind, c: LonLat[]): string[] {
  const n = SQUARES_PER_DEG[kind], out = new Set<string>();
  const at = (v: number) => Math.floor(v * n + 1e-9);
  for (let i = 0; i < c.length; i++) {
    const [ax, ay] = c[i], [bx, by] = c[Math.min(i + 1, c.length - 1)], x0 = at(Math.min(ax, bx)), x1 = at(Math.max(ax, bx)), y0 = at(Math.min(ay, by)), y1 = at(Math.max(ay, by));
    if (x0 === x1 || y0 === y1) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.add(`${x}_${y}`); continue; }
    // a slanting stretch over several: only those it cuts through
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (cuts(ax * n, ay * n, bx * n, by * n, x, y)) out.add(`${x}_${y}`);
  }
  return [...out];
}
function cuts(ax: number, ay: number, bx: number, by: number, x: number, y: number): boolean {
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[ax - bx, ax - x], [bx - ax, x + 1 - ax], [ay - by, ay - y], [by - ay, y + 1 - ay]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

// ——— one square as text: names once each, positions as steps from the last one ———
const KEYS = ['ow', 'us', 'fw', 'rb', 'ms', 'x', 'cr'] as const;
interface Packed { v: number; k: string; date: string; credit: string; h: string[]; nm: string[]; /** [id step, class, name or -1, {the rest}, node steps, place steps] */ w: [number, number, number, object | 0, number[], number[]][]; /** banned turns: [from, via, to, only, which turn] */ t: [number, number, number, 0 | 1, number?][]; /** since 2 Jan 2027, where there are any. Bans through a whole road: [from, to, only, ...through] */ l?: number[][]; /** points no car gets past, and gates */ s?: number[]; g?: number[] }
const SIDES = ['l', 'r', 's', 'u'] as const;

/** The same roads always make the same text, whatever order they came in. */
export function packSquare(kind: SquareKind, key: string, date: string, s: RoadSquare): string {
  const ways = [...s.ways].sort((a, b) => a.id - b.id), h = [...new Set(ways.map((w) => w.h))].sort(), nm = [...new Set(ways.flatMap((w) => (w.nm ? [w.nm] : [])))].sort();
  const hi = new Map(h.map((x, i) => [x, i])), ni = new Map(nm.map((x, i) => [x, i]));
  let id = 0, node = 0, x = 0, y = 0;
  const w = ways.map((r): Packed['w'][number] => {
    const more: Record<string, unknown> = {};
    for (const k of KEYS) if (r[k] !== undefined) more[k] = r[k];
    const nodes = r.n.map((v) => { const d = v - node; node = v; return d; });
    const at = r.c.flatMap(([lon, lat]) => { const a = Math.round(lon * 1e6), b = Math.round(lat * 1e6), d = [a - x, b - y]; x = a; y = b; return d; });
    const step = r.id - id; id = r.id;
    return [step, hi.get(r.h)!, r.nm ? ni.get(r.nm)! : -1, Object.keys(more).length ? more : 0, nodes, at];
  });
  const t = s.rules.turns.map((r): Packed['t'][number] => [r.from, r.via, r.to, r.only ? 1 : 0, ...(r.side ? [SIDES.indexOf(r.side)] : [])] as Packed['t'][number]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
  const nums = (l: number[] | undefined) => (l?.length ? [...new Set(l)].sort((a, b) => a - b) : undefined), long = s.rules.long?.map((r) => [r.from, r.to, r.only ? 1 : 0, ...r.through]).sort((a, b) => (a.join() < b.join() ? -1 : 1));
  return JSON.stringify({ v: FORMAT, k: `${kind}/${key}`, date, credit: CREDIT, h, nm, w, t, l: long?.length ? long : undefined, s: nums(s.rules.shut), g: nums(s.rules.gates) } satisfies Packed);
}

/** Back into roads, or an error: a square that isn't right in every part is not used at all. */
export const unpackSquare = (kind: SquareKind, key: string, text: string): RoadSquare => allOf(unpacking(kind, key, text));
/** The same, in small pieces. */
export function* unpacking(kind: SquareKind, key: string, text: string): Work<RoadSquare> {
  const p = JSON.parse(text) as Packed, bad = (why: string): never => { throw new Error(`Road square ${kind}/${key}: ${why}`); };
  if (p?.v !== FORMAT || p.k !== `${kind}/${key}` || !Array.isArray(p.w) || !Array.isArray(p.h) || !Array.isArray(p.nm) || !Array.isArray(p.t)) bad('not one of ours');
  let id = 0, node = 0, x = 0, y = 0;
  const int = (v: unknown): number => (Number.isSafeInteger(v) ? (v as number) : bad('a number is wrong'));
  const ways: Way[] = [];
  yield;
  for (const [step, h, nm, more, nodes, at] of p.w) {
    if (ways.length % 50 === 49) yield;
    id += int(step);
    if (typeof p.h[h] !== 'string' || (nm !== -1 && typeof p.nm[nm] !== 'string') || !Array.isArray(nodes) || !Array.isArray(at) || nodes.length < 2 || at.length !== nodes.length * 2) bad('a road is wrong');
    const n = nodes.map((d) => (node += int(d))), c: LonLat[] = [];
    for (let i = 0; i < at.length; i += 2) { x += int(at[i]); y += int(at[i + 1]); if (Math.abs(x) > 180e6 || Math.abs(y) > 90e6) bad('a place is wrong'); c.push([x / 1e6, y / 1e6]); }
    const w: Way = { id, n, c, h: p.h[h] };
    if (nm !== -1) w.nm = p.nm[nm];
    if (more) for (const k of KEYS) { const v = (more as any)[k]; if (v !== undefined) (w as any)[k] = v; }
    ways.push(w);
  }
  const turns = p.t.map(([from, via, to, only, side]): TurnRule => ({ from: int(from), via: int(via), to: int(to), ...(only ? { only: true } : {}), ...(side != null && SIDES[side] ? { side: SIDES[side] } : {}) }));
  const long = p.l?.map(([from, to, only, ...through]): LongRule => ({ from: int(from), to: int(to), through: through.map(int), ...(only ? { only: true } : {}) }));
  return { ways, rules: { turns, round: ways.filter((w) => w.rb).map((w) => w.id), ...(long ? { long } : {}), ...(p.s ? { shut: p.s.map(int) } : {}), ...(p.g ? { gates: p.g.map(int) } : {}) } };
}

/** Which set is newest, checked: anything odd is as good as none. */
export function readLatest(json: any): Latest | null {
  const a = json?.area, ok = json?.format === FORMAT && /^[a-z0-9][a-z0-9.-]{0,60}$/i.test(json.set ?? '') && !String(json.set).includes('..') && /^\d{4}-\d\d-\d\d$/.test(json.date ?? '') && Number.isFinite(Date.parse(json.date))
    && a && [a.minLon, a.minLat, a.maxLon, a.maxLat].every(Number.isFinite) && a.minLon < a.maxLon && a.minLat < a.maxLat && json.index && typeof json.index === 'object';
  return ok ? (json as Latest) : null;
}
export const factsOk = (f: unknown): f is FileFacts => Array.isArray(f) && f.length === 3 && f[0] > 0 && f[0] <= MOST_BYTES && f[1] > 0 && f[1] <= MOST_RAW && /^[0-9a-f]{64}$/.test(f[2]);
