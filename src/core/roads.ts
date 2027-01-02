import { BBox, LonLat, bearing, haversine, lerp } from './geo';

/**
 * Road model.
 *
 * Roads come from OpenStreetMap (via Overpass). Each way is cut into short "pieces"
 * (max PIECE_MAX_M long) between OSM nodes. Exploration is recorded per piece, so only the
 * stretch actually driven is coloured, never a whole street.
 *
 * Piece ids are derived from the two OSM node ids the piece lies between, not the way id,
 * so they stay stable when mappers split or merge ways.
 */
export const PIECE_MAX_M = 50;

/** Tile grid for caching road data: 0.05° (~5 km) cells. Works anywhere in Australia/world. */
export const TILE_DEG = 0.05;
const PER_DEG = 20; // 1 / TILE_DEG, kept integral to avoid floating point drift at tile edges
const cell = (v: number) => Math.floor(v * PER_DEG + 1e-9);

export const MAIN_CLASSES = [
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
  'living_street', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link',
  'tertiary_link', 'track', 'road',
];

/** Values of access-like tags that mean the public may not legally drive there. */
export const RESTRICTED = ['private', 'no', 'customers', 'delivery', 'agricultural', 'forestry', 'permit', 'military', 'emergency'];
/** More of them that directions keep off too. Exploring goes on counting such a road: somebody may have driven it already, and nothing lit ever goes dark. */
export const NOT_BY_CAR = [...RESTRICTED, 'psv', 'bus', 'residents', 'foot', 'bicycle'];

const UNSEALED = new Set([
  'unpaved', 'gravel', 'fine_gravel', 'dirt', 'earth', 'ground', 'sand', 'mud', 'grass', 'compacted', 'pebblestone', 'rock', 'clay', 'shells', 'woodchips',
]);

export interface RawWay {
  id: number;
  nodes: number[];
  geometry: LonLat[];
  tags: Record<string, string>;
}

/** Compact way stored in the tile cache. */
export interface Way {
  id: number;
  n: number[]; // node ids
  c: LonLat[]; // coords (rounded to 6dp)
  h: string; // highway class
  nm?: string; // name or ref
  ow?: 1 | -1; // oneway direction
  us?: 1; // unsealed
  fw?: 1; // 4wd only
  rb?: 1; // part of a roundabout (missing on roads saved before 30 Dec 2026)
  ms?: number; // signed speed limit in km/h, where the map has a plain number (same)
  /** for directions only (same): t toll, f ford, d only for reaching places on it, n not for walking, r lanes change direction, b not for the public's cars, only buses or residents say (missing on roads saved before 2 Jan 2027) */
  x?: string;
  /** whether to send someone down it on purpose (roadCare). Missing on roads saved before this was looked at: unknown, so never suggested */
  cr?: number;
}

export function tileKeyFor(lon: number, lat: number): string {
  return `${cell(lon)}_${cell(lat)}`;
}

export function tileBBox(key: string): BBox {
  const [x, y] = key.split('_').map(Number);
  return { minLon: x / PER_DEG, minLat: y / PER_DEG, maxLon: (x + 1) / PER_DEG, maxLat: (y + 1) / PER_DEG };
}

export function tilesForBBox(b: BBox): string[] {
  const keys: string[] = [];
  const last = (v: number) => Math.max(cell(v) - 1, Math.ceil(v * PER_DEG - 1e-9) - 1);
  const x0 = cell(b.minLon), x1 = Math.max(x0, last(b.maxLon));
  const y0 = cell(b.minLat), y1 = Math.max(y0, last(b.maxLat));
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.push(`${x}_${y}`);
  return keys;
}

/** Can the public legally drive a car on this way? */
export function isEligible(tags: Record<string, string>): boolean {
  const h = tags.highway;
  if (!h) return false;
  if (tags.area === 'yes') return false;
  if (h === 'service') {
    // Only named general service roads (e.g. "Lookout Road"), never driveways/car parks.
    if (tags.service || !tags.name) return false;
  } else if (!MAIN_CLASSES.includes(h)) return false;
  if (!carMay(tags, RESTRICTED)) return false;
  if (tags.construction || h === 'construction' || tags.disused === 'yes' || tags.abandoned === 'yes') return false;
  return true;
}

const carMay = (tags: Record<string, string>, shut: string[]): boolean => !['access', 'vehicle', 'motor_vehicle', 'motorcar'].some((k) => {
  const v = tags[k];
  // Explicit permission for cars overrides a general restriction (e.g. access=no + motorcar=yes).
  return v && shut.includes(v.split(';')[0].trim()) && (k === 'motorcar' || !['yes', 'designated', 'permissive', 'destination'].includes(tags.motorcar ?? tags.motor_vehicle ?? ''));
});

/** roadCare: not a road to send a walker along; not one to send anybody down. */
export const NO_FOOT = 1, KEEP_OUT = 2;
const OPEN = ['yes', 'permissive', 'designated', 'public', 'official'];
const kmhOf = (v: string | undefined): number | null => {
  if (!v) return null;
  if (/:(urban|living_street)$/.test(v)) return 50;
  const m = /^(\d{1,3})( mph)?$/.exec(v);
  return m ? +m[1] * (m[2] ? 1.609344 : 1) : null;
};
/**
 * What the map says about sending a person down this road. Stricter than isEligible (which is whether a car
 * may be there at all): anything short of plainly open is kept out, and a walker is only sent where the map
 * shows a footpath, or the street is a quiet one. Saying nothing isn't a yes on a busy road.
 */
export function roadCare(t: Record<string, string>): number {
  let care = 0;
  const h = t.highway;
  for (const k of ['access', 'vehicle', 'motor_vehicle', 'motorcar']) if ((t[k] && !OPEN.includes(t[k])) || t[`${k}:conditional`]) care |= KEEP_OUT;
  if (h === 'track' || h === 'service' || h === 'road') care |= KEEP_OUT; // often somebody's land, whatever the map leaves out
  if (t.ownership === 'private' || t.hazard || (t.ford && t.ford !== 'no') || /^(very_bad|horrible|very_horrible|impassable)$/.test(t.smoothness ?? '')) care |= KEEP_OUT;
  if (t['foot:conditional'] || (t.foot && !OPEN.includes(t.foot)) || t.motorroad === 'yes' || /^(motorway|trunk)/.test(h)) return care | NO_FOOT;
  const path = [t.sidewalk, t['sidewalk:both'], t['sidewalk:left'], t['sidewalk:right']].some((v) => v && !['no', 'none'].includes(v));
  const kmh = kmhOf(t.maxspeed);
  if (path || (t.foot && t.tunnel !== 'yes')) return care;
  const quiet = h === 'living_street' || (h === 'residential' && (kmh ?? 50) <= 60) || (h === 'tertiary' && kmh != null && kmh <= 60) || (h === 'unclassified' && kmh != null && kmh <= 50);
  return quiet && t.tunnel !== 'yes' ? care : care | NO_FOOT;
}

export function compactWay(w: RawWay): Way | null {
  if (!isEligible(w.tags)) return null;
  if (!w.nodes || !w.geometry || w.nodes.length < 2 || w.nodes.length !== w.geometry.length) return null;
  const t = w.tags;
  const way: Way = {
    id: w.id,
    n: w.nodes,
    c: w.geometry.map(([lon, lat]) => [Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6] as LonLat),
    h: t.highway,
  };
  const nm = t.name ?? t.ref;
  if (nm) way.nm = nm;
  const ow = t.oneway;
  if (ow === 'yes' || ow === '1' || ow === 'true' || t.junction === 'roundabout' || ((t.highway === 'motorway' || t.highway === 'motorway_link') && ow !== 'no')) way.ow = 1;
  else if (ow === '-1' || ow === 'reverse') way.ow = -1;
  if (t.junction === 'roundabout' || t.junction === 'circular') way.rb = 1;
  const ms = /^(\d{1,3})( mph)?$/.exec(t.maxspeed ?? '');
  if (ms && +ms[1] >= 5) way.ms = Math.round(+ms[1] * (ms[2] ? 1.609344 : 1));
  const car = t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access;
  const x = (t.toll === 'yes' ? 't' : '') + (t.ford && t.ford !== 'no' ? 'f' : '') + (car === 'destination' ? 'd' : '') + (t.foot === 'no' || t.foot === 'use_sidepath' ? 'n' : '') + (/^(reversible|alternating)$/.test(ow ?? '') ? 'r' : '') + (carMay(t, NOT_BY_CAR) ? '' : 'b');
  if (x) way.x = x;
  const surface = t.surface;
  if ((surface && UNSEALED.has(surface)) || (!surface && t.highway === 'track')) way.us = 1;
  if (t['4wd_only'] === 'yes' || t['4wd_only'] === 'recommended') way.fw = 1;
  way.cr = roadCare(t);
  return way;
}

/** Parse an Overpass JSON response (`out body geom`). */
export function parseOverpass(json: any): Way[] {
  const out: Way[] = [];
  for (const el of json?.elements ?? []) {
    if (el.type !== 'way' || !el.geometry) continue;
    const raw: RawWay = {
      id: el.id,
      nodes: el.nodes,
      geometry: el.geometry.map((g: any) => [g.lon, g.lat] as LonLat),
      tags: el.tags ?? {},
    };
    const w = compactWay(raw);
    if (w) out.push(w);
  }
  return out;
}

/** Overpass QL for all candidate roads in a bbox. Eligibility is re-checked client side. */
/**
 * Overpass QL for the roads in a bbox. The modest timeout/maxsize matter: Overpass admits
 * queries by their declared budget, so small declared budgets are served first when busy.
 */
export function overpassQuery(b: BBox, timeoutS = 40): string {
  return `[out:json][timeout:${timeoutS}][maxsize:268435456];(${everyRoad(`${b.minLat.toFixed(5)},${b.minLon.toFixed(5)},${b.maxLat.toFixed(5)},${b.maxLon.toFixed(5)}`)});out body geom qt;`;
}
/** The part of a question that asks for every road in a box, "south,west,north,east". */
export const everyRoad = (box: string): string => `way["highway"~"^(${MAIN_CLASSES.join('|')})$"](${box});way["highway"="service"]["name"][!"service"](${box});`;

/** Overpass QL that sums eligible road length (metres) inside an OSM area (relation id). */
export function overpassLengthQuery(relationId: number): string {
  const re = `^(${MAIN_CLASSES.join('|')})$`;
  const restricted = `^(${RESTRICTED.join('|')})$`;
  const areaId = 3600000000 + relationId;
  const f = `["access"!~"${restricted}"]["vehicle"!~"${restricted}"]["motor_vehicle"!~"${restricted}"]["motorcar"!~"${restricted}"]["area"!="yes"]`;
  return `[out:json][timeout:600];area(${areaId})->.a;(way(area.a)["highway"~"${re}"]${f};way(area.a)["highway"="service"]["name"][!"service"]${f};);make stat length=sum(length()),count=count(ways);out;`;
}

export interface Piece {
  /** Stable id `${minNode}-${maxNode}-${k}`. */
  id: string;
  wayId: number;
  /** Position along the way (segment index + fraction); used to merge pieces into lines. */
  seq: number;
  a: LonLat;
  b: LonLat;
  /** Graph node keys of the two ends. */
  na: string;
  nb: string;
  len: number;
  bearing: number;
  oneway: 0 | 1 | -1;
  highway: string;
  name?: string;
  unsealed: boolean;
  fourWd: boolean;
  /** roadCare; missing = not known */
  care?: number;
}

export function piecesOfWay(w: Way): Piece[] {
  const pieces: Piece[] = [];
  for (let i = 0; i < w.n.length - 1; i++) {
    const A = w.c[i], B = w.c[i + 1];
    const nA = w.n[i], nB = w.n[i + 1];
    const segLen = haversine(A, B);
    if (segLen < 0.01) continue;
    const parts = Math.max(1, Math.ceil(segLen / PIECE_MAX_M));
    const fwd = nA < nB; // canonical direction runs from smaller node id
    const lo = fwd ? nA : nB, hi = fwd ? nB : nA;
    const nodeKey = (j: number) => {
      // j: 0..parts measured from A
      if (j === 0) return `n${nA}`;
      if (j === parts) return `n${nB}`;
      const jc = fwd ? j : parts - j;
      return `m${lo}-${hi}-${jc}`;
    };
    for (let k = 0; k < parts; k++) {
      const a = parts === 1 ? A : lerp(A, B, k / parts);
      const b = parts === 1 ? B : lerp(A, B, (k + 1) / parts);
      const kc = fwd ? k : parts - 1 - k;
      pieces.push({
        id: `${lo}-${hi}-${kc}`,
        wayId: w.id,
        seq: i + k / parts,
        a, b,
        na: nodeKey(k),
        nb: nodeKey(k + 1),
        len: segLen / parts,
        bearing: bearing(a, b),
        oneway: w.ow ?? 0,
        highway: w.h,
        name: w.nm,
        unsealed: !!w.us,
        fourWd: !!w.fw,
        ...(w.cr != null ? { care: w.cr } : {}),
      });
    }
  }
  return pieces;
}

interface Edge { piece: number; to: string; }

/**
 * In-memory road graph with a spatial index. Built from cached tiles for the area of a
 * journey, a Surprise Me search or an exploration route.
 */
export class RoadNetwork {
  pieces: Piece[] = [];
  byId = new Map<string, number>();
  adj = new Map<string, Edge[]>();
  private grid = new Map<string, number[]>();
  private static CELL = 0.001; // ~100 m
  private seenWays = new Set<number>();

  constructor(ways: Way[] = []) {
    this.addWays(ways);
  }

  addWays(ways: Way[]) {
    for (const w of ways) {
      if (this.seenWays.has(w.id)) continue;
      this.seenWays.add(w.id);
      for (const p of piecesOfWay(w)) {
        if (this.byId.has(p.id)) continue; // overlapping ways share pieces
        const idx = this.pieces.length;
        this.pieces.push(p);
        this.byId.set(p.id, idx);
        this.link(p.na, idx, p.nb);
        this.link(p.nb, idx, p.na);
        this.index(idx);
      }
    }
  }

  get wayCount() {
    return this.seenWays.size;
  }

  private link(from: string, piece: number, to: string) {
    let l = this.adj.get(from);
    if (!l) this.adj.set(from, (l = []));
    l.push({ piece, to });
  }

  private index(idx: number) {
    const p = this.pieces[idx];
    const C = RoadNetwork.CELL;
    const x0 = Math.floor(Math.min(p.a[0], p.b[0]) / C), x1 = Math.floor(Math.max(p.a[0], p.b[0]) / C);
    const y0 = Math.floor(Math.min(p.a[1], p.b[1]) / C), y1 = Math.floor(Math.max(p.a[1], p.b[1]) / C);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const k = `${x},${y}`;
        let l = this.grid.get(k);
        if (!l) this.grid.set(k, (l = []));
        l.push(idx);
      }
  }

  /** Piece indices whose bounding box is within `radius` metres of p (coarse). */
  near(p: LonLat, radius: number): number[] {
    const C = RoadNetwork.CELL;
    const dLat = radius / 111320;
    const dLon = radius / (111320 * Math.cos((p[1] * Math.PI) / 180));
    const x0 = Math.floor((p[0] - dLon) / C), x1 = Math.floor((p[0] + dLon) / C);
    const y0 = Math.floor((p[1] - dLat) / C), y1 = Math.floor((p[1] + dLat) / C);
    const out = new Set<number>();
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const l = this.grid.get(`${x},${y}`);
        if (l) for (const i of l) out.add(i);
      }
    return [...out];
  }

  /** Total length (m) of all pieces. */
  totalLength(filter?: (p: Piece) => boolean): number {
    let s = 0;
    for (const p of this.pieces) if (!filter || filter(p)) s += p.len;
    return s;
  }
}

/** Minimal binary heap keyed by number. */
export class MinHeap<T> {
  private keys: number[] = [];
  private vals: T[] = [];
  get size() {
    return this.keys.length;
  }
  push(k: number, v: T) {
    const keys = this.keys, vals = this.vals;
    let i = keys.length;
    keys.push(k);
    vals.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= k) break;
      keys[i] = keys[p];
      vals[i] = vals[p];
      i = p;
    }
    keys[i] = k;
    vals[i] = v;
  }
  pop(): [number, T] | undefined {
    const keys = this.keys, vals = this.vals;
    if (!keys.length) return undefined;
    const rk = keys[0], rv = vals[0];
    const lk = keys.pop()!, lv = vals.pop()!;
    if (keys.length) {
      let i = 0;
      const n = keys.length;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        let mk = lk;
        if (l < n && keys[l] < mk) { m = l; mk = keys[l]; }
        if (r < n && keys[r] < mk) { m = r; mk = keys[r]; }
        if (m === i) break;
        keys[i] = keys[m];
        vals[i] = vals[m];
        i = m;
      }
      keys[i] = lk;
      vals[i] = lv;
    }
    return [rk, rv];
  }
}
