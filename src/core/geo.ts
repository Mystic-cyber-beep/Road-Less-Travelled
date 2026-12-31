import { Steps, straight } from './bySteps';
/**
 * Small, dependency-free geodesy helpers. Coordinates are [lon, lat] (GeoJSON order).
 */
export type LonLat = [number, number];

export interface BBox {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

const R = 6371008.8; // mean earth radius, metres
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

export function haversine(a: LonLat, b: LonLat): number {
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Initial bearing a -> b in degrees, 0..360. */
export function bearing(a: LonLat, b: LonLat): number {
  const p1 = toRad(a[1]);
  const p2 = toRad(b[1]);
  const dl = toRad(b[0] - a[0]);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Smallest absolute difference between two bearings, 0..180. */
export function bearingDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** Linear interpolation between two coordinates (fine for short pieces). */
export function lerp(a: LonLat, b: LonLat, t: number): LonLat {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/**
 * Local equirectangular projection around a reference latitude. Accurate to well under
 * a metre over the few-hundred-metre distances used for matching.
 */
export function makeProjector(refLat: number) {
  const kx = (Math.PI / 180) * R * Math.cos(toRad(refLat));
  const ky = (Math.PI / 180) * R;
  return {
    toXY: (p: LonLat): [number, number] => [p[0] * kx, p[1] * ky],
    toLonLat: (x: number, y: number): LonLat => [x / kx, y / ky],
  };
}

export interface Projection {
  /** Distance from point to segment, metres. */
  dist: number;
  /** Position along segment 0..1. */
  t: number;
  point: LonLat;
}

/** Project point p onto segment a-b. */
export function projectToSegment(p: LonLat, a: LonLat, b: LonLat): Projection {
  const proj = makeProjector(p[1]);
  const [px, py] = proj.toXY(p);
  const [ax, ay] = proj.toXY(a);
  const [bx, by] = proj.toXY(b);
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return { dist: Math.hypot(px - cx, py - cy), t, point: proj.toLonLat(cx, cy) };
}

export function lineLength(coords: LonLat[]): number {
  let d = 0;
  for (let i = 1; i < coords.length; i++) d += haversine(coords[i - 1], coords[i]);
  return d;
}

/** The same with places to stop: every step of a long recording is worked out by itself. */
export function* lengthSteps(coords: LonLat[]): Steps<number> {
  let d = 0;
  for (let i = 1; i < coords.length; i++) { if (i % 100 === 0) yield; d += haversine(coords[i - 1], coords[i]); }
  return d;
}

export function bboxOf(coords: LonLat[]): BBox {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const [lon, lat] of coords) {
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }
  return { minLon, minLat, maxLon, maxLat };
}

/** Expand bbox by a distance in metres. */
export function expandBBox(b: BBox, metres: number): BBox {
  const dLat = metres / 111320;
  const midLat = (b.minLat + b.maxLat) / 2;
  const dLon = metres / (111320 * Math.max(0.1, Math.cos(toRad(midLat))));
  return { minLon: b.minLon - dLon, minLat: b.minLat - dLat, maxLon: b.maxLon + dLon, maxLat: b.maxLat + dLat };
}

export function bboxIntersects(a: BBox, b: BBox): boolean {
  return !(a.maxLon < b.minLon || a.minLon > b.maxLon || a.maxLat < b.minLat || a.minLat > b.maxLat);
}

export function pointInBBox(p: LonLat, b: BBox): boolean {
  return p[0] >= b.minLon && p[0] <= b.maxLon && p[1] >= b.minLat && p[1] <= b.maxLat;
}

/** Ray-casting point in polygon. `rings` is GeoJSON polygon coordinates (outer + holes). */
export function pointInPolygon(p: LonLat, rings: LonLat[][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Point inside a Polygon or MultiPolygon geometry. */
export function pointInGeometry(
  p: LonLat,
  geom: { type: 'Polygon'; coordinates: LonLat[][] } | { type: 'MultiPolygon'; coordinates: LonLat[][][] },
): boolean {
  if (geom.type === 'Polygon') return pointInPolygon(p, geom.coordinates);
  return geom.coordinates.some((poly) => pointInPolygon(p, poly));
}

/** Encode coordinates using Google's polyline algorithm (precision 5). Compact storage for routes. */
export function encodePolyline(coords: LonLat[], precision = 5): string {
  const factor = 10 ** precision;
  let out = '';
  let pLat = 0, pLon = 0;
  const enc = (v: number) => {
    v = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (v >= 0x20) {
      s += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    return s + String.fromCharCode(v + 63);
  };
  for (const [lon, lat] of coords) {
    const iLat = Math.round(lat * factor);
    const iLon = Math.round(lon * factor);
    out += enc(iLat - pLat) + enc(iLon - pLon);
    pLat = iLat;
    pLon = iLon;
  }
  return out;
}

export function decodePolyline(str: string, precision = 5): LonLat[] {
  const factor = 10 ** precision;
  const coords: LonLat[] = [];
  let i = 0, lat = 0, lon = 0;
  const dec = () => {
    let result = 0, shift = 0, b: number;
    do {
      b = str.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < str.length) {
    lat += dec();
    lon += dec();
    coords.push([lon / factor, lat / factor]);
  }
  return coords;
}

/** Ramer–Douglas–Peucker simplification (tolerance metres). */
export const simplify = (coords: LonLat[], tolerance: number): LonLat[] => straight(simplifySteps(coords, tolerance));
/** The same with places to stop: for a day's drive this is the longest part of measuring it. */
export function* simplifySteps(coords: LonLat[], tolerance: number): Steps<LonLat[]> {
  if (coords.length < 3) return coords.slice();
  const keep = new Uint8Array(coords.length);
  keep[0] = keep[coords.length - 1] = 1;
  const stack: [number, number][] = [[0, coords.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0, idx = -1;
    yield;
    for (let k = s + 1; k < e; k++) {
      if (k % 128 === 0) yield;
      const d = projectToSegment(coords[k], coords[s], coords[e]).dist;
      if (d > maxD) { maxD = d; idx = k; }
    }
    if (maxD > tolerance && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return coords.filter((_, k) => keep[k]);
}

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** "south-west", for a direction in degrees. */
export const compassWord = (deg: number): string => WINDS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
