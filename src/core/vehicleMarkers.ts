import { Figure, PersonId, isPerson, personId, readFigure } from './figure';
import { LonLat, bearingDiff, haversine } from './geo';

/**
 * How you appear on the map: a miniature vehicle facing the way you're going, a walker, or a
 * plain dot. This only changes the drawing: it is never part of what is recorded.
 */
export const MARKERS = ['car', 'convertible', '4wd', 'motorbike', 'campervan', 'caravan', 'truck', 'bicycle', 'walk', 'walkhat', 'walkumbrella', 'walkdog', 'dot'] as const;
export type MarkerId = (typeof MARKERS)[number];
/** Anything that can stand on a map: a marker from the list, or a person somebody has made their own (figure.ts). */
export type Marker = MarkerId | PersonId;
export const MARKER_LABEL: Record<MarkerId, string> = {
  car: 'Car', convertible: 'Convertible', '4wd': '4WD', motorbike: 'Motorbike', campervan: 'Campervan', caravan: 'Towing a caravan',
  truck: 'Bus or truck', bicycle: 'Bicycle', walk: 'Backpack', walkhat: 'Sun hat', walkumbrella: 'Umbrella', walkdog: 'With a dog', dot: 'Simple dot',
};
/** People on foot stay upright on the screen, whichever way they walk. */
export const WALKERS = ['walk', 'walkhat', 'walkumbrella', 'walkdog'] as const satisfies readonly MarkerId[];
export const onFoot = (m: string): boolean => (WALKERS as readonly string[]).includes(m) || isPerson(m);
export const isMarker = (x: unknown): x is MarkerId => MARKERS.includes(x as MarkerId);
/** What somebody sharing with you looks like. A person from a newer app than this one is still a person. */
export const readMarker = (x: unknown): Marker => (isMarker(x) || isPerson(x) ? x : typeof x === 'string' && /^p[a-z]\d/.test(x) ? 'walk' : 'dot');

/** `rest`: what stands on the map while nothing is being recorded and you aren't going anywhere. */
export const RESTS = ['auto', 'walk', 'drive', 'dot'] as const;
export type Rest = (typeof RESTS)[number];
/** `walk`: what you carry (or a dot); `figure`: who carries it, null for the older single figure. */
export interface MapLook { drive: MarkerId; walk: MarkerId; figure: Figure | null; trail: boolean; rest: Rest }
export const DEFAULT_LOOK: MapLook = { drive: 'car', walk: 'walk', figure: null, trail: true, rest: 'auto' };
/** Saved choices, with anything missing or unknown (an older or newer version) put back to the default. */
export function readLook(x: any): MapLook {
  return { drive: isMarker(x?.drive) ? x.drive : DEFAULT_LOOK.drive, walk: isMarker(x?.walk) ? x.walk : DEFAULT_LOOK.walk, figure: readFigure(x?.figure), trail: typeof x?.trail === 'boolean' ? x.trail : DEFAULT_LOOK.trail,
    rest: RESTS.includes(x?.rest) ? x.rest : DEFAULT_LOOK.rest };
}
/** You on foot, as you have made yourself. */
export const walkerOf = (look: MapLook): Marker => (look.figure && onFoot(look.walk) ? personId(look.figure, look.walk as (typeof WALKERS)[number]) : look.walk);
/**
 * Which picture to show, and how far to turn it. Every marker is drawn from a set of directions seen at
 * a slant; `bearing` is the way the map is turned, so the picture always matches the screen, and the last
 * few degrees are made up by turning a vehicle's picture (a person is never tilted). No direction yet:
 * a friendly three-quarter view. `turn` is measured on the map, so it stays right while the map turns.
 */
export function spriteOf(m: Exclude<Marker, 'dot'> | 'train' | 'ferry', heading: number | null, bearing: number, stride: 0 | 1 | 2 = 0): { n: number; turn: number } {
  const walks = onFoot(m), step = walks ? 45 : 22.5, count = 360 / step;
  const h = heading ?? bearing + (walks ? 135 : 45);
  const k = ((Math.round((h - bearing) / step) % count) + count) % count;
  const turn = ((((h - k * step) % 360) + 540) % 360) - 180;
  // the walkers' pictures are listed all eight directions standing, then left foot, then right foot
  return walks ? { n: stride * count + k, turn: 0 } : { n: k, turn };
}
/** How much of the trail to draw: about the same length on the screen at every zoom, in real metres. */
export const metresPerPoint = (zoom: number, lat: number): number => (78_271.5 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
export const trailMetres = (zoom: number, lat: number): number => Math.min(450, Math.max(30, 120 * metresPerPoint(zoom, lat)));

/**
 * The line without its newest bit. The marker slides to each new position, and its picture has a length:
 * a trail drawn right up to the newest point would run ahead of it, or across it. So the trail stops
 * where the marker is sliding from, or at its back edge, whichever is further back (and `moreM` before that).
 */
export function behind(track: LonLat[], bodyM: number, moreM = 0): LonLat[] {
  const n = track.length;
  if (n < 2) return [];
  let left = Math.max(bodyM, Math.min(120, haversine(track[n - 2], track[n - 1]))) + moreM;
  for (let i = n - 1; i > 0; i--) {
    const d = haversine(track[i], track[i - 1]);
    if (d > left) {
      const k = left / d, a = track[i], b = track[i - 1];
      return [...track.slice(0, i), [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]];
    }
    left -= d;
  }
  return [];
}

export const markerFor = (look: MapLook, activity?: 'walk' | null): Marker => (activity === 'walk' ? walkerOf(look) : look.drive);

export interface Fix { t: number; lat: number; lon: number; speed: number | null; heading: number | null; acc: number | null }
/** Which way the marker points, and whether it is moving. */
export interface Motion { moving: boolean; heading: number | null; at: number; lat: number; lon: number; slowSince: number | null; /** where the way they are going was last worked out from */ from?: { lat: number; lon: number; t: number } }

const MOVE = 1.1; // m/s: quicker than a still phone's GPS wander, slower than an ordinary walk
const STILL_MS = 8_000;

/**
 * GPS direction is only meaningful on the move: standing still it spins. So the marker turns only
 * with a good moving fix, keeps its last direction when stopped, and ignores wild single turns
 * from poor fixes. A phone that gives no direction (or 0, which some say for "don't know") has it worked
 * out over the last few metres, however many fixes they took: at a walk, or slowly in a car, one is not enough.
 */
export function stepMotion(m: Motion | null, f: Fix): Motion {
  if (m && f.t < m.at) return m; // a late fix never turns the marker back
  const poor = f.acc != null && f.acc > 60;
  const was = m ? m.from ?? { lat: m.lat, lon: m.lon, t: m.at } : { lat: f.lat, lon: f.lon, t: f.t }, dt = (f.t - was.t) / 1000;
  const d = haversine([was.lon, was.lat], [f.lon, f.lat]), far = d > Math.max(8, (f.acc ?? 10) * 0.7);
  const speed = f.speed != null && f.speed >= 0 ? f.speed : dt > 0 && dt < 60 && d > (f.acc ?? 15) ? d / dt : 0;
  const quick = speed >= MOVE && !poor;
  const slowSince = quick ? null : m?.slowSince ?? f.t;
  const moving = quick || (!!m?.moving && f.t - slowSince! < STILL_MS);
  let heading = m?.heading ?? null;
  if (quick) {
    const given = f.heading != null && f.heading > 0 && f.heading <= 360 ? f.heading : null;
    const worked = far ? courseOf([was.lon, was.lat], [f.lon, f.lat]) : null;
    const next = given ?? worked;
    if (next != null) heading = heading == null || bearingDiff(heading, next) >= 4 ? Math.round(next) % 360 : heading;
  }
  const from = !poor && ((quick && far) || dt >= 60) ? { lat: f.lat, lon: f.lon, t: f.t } : was;
  return { moving, heading, at: f.t, lat: f.lat, lon: f.lon, slowSince, from };
}
/** The way the last few metres of a trip went: which way they face on a map opened while they stand still, before any fix has said. */
export function courseOfTrack(track: LonLat[] | null, leastM = 8): number | null {
  const n = track?.length ?? 0;
  for (let i = n - 2; i >= 0; i--) if (haversine(track![i], track![n - 1]) >= leastM) return Math.round(courseOf(track![i], track![n - 1])) % 360;
  return null;
}

function courseOf(a: LonLat, b: LonLat): number {
  const r = Math.PI / 180, y = Math.sin((b[0] - a[0]) * r) * Math.cos(b[1] * r);
  const x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}

/**
 * The short fading trail behind a marker: the last stretch of points really recorded, split into
 * pieces that get fainter with distance. A gap in the points is left as a gap, never joined up.
 */
export function fadingTrail(track: LonLat[], maxM = 450, pieces = 6, gapM = 400): { line: LonLat[]; o: number }[] {
  const back: LonLat[] = [];
  let left = maxM;
  for (let i = track.length - 1; i >= 0; i--) {
    if (!back.length) { back.push(track[i]); continue; }
    const d = haversine(back[back.length - 1], track[i]);
    if (d > gapM) break;
    if (d > left) {
      const a = back[back.length - 1], k = left / d; // cut on the recorded line itself
      back.push([a[0] + (track[i][0] - a[0]) * k, a[1] + (track[i][1] - a[1]) * k]);
      break;
    }
    back.push(track[i]);
    left -= d;
  }
  if (back.length < 2) return [];
  let total = 0;
  for (let i = 1; i < back.length; i++) total += haversine(back[i - 1], back[i]);
  if (total < 5) return [];
  const step = total / pieces, out: { line: LonLat[]; o: number }[] = [];
  let cur: LonLat[] = [back[0]], run = 0, n = 0;
  for (let i = 1; i < back.length; i++) {
    let a = back[i - 1];
    const b = back[i];
    let d = haversine(a, b);
    while (n < pieces - 1 && run + d >= step && d > 0) {
      const k = (step - run) / d, c: LonLat = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      cur.push(c);
      out.push({ line: cur, o: fade(n++, pieces) });
      cur = [c]; a = c; d = haversine(a, b); run = 0;
    }
    cur.push(b);
    run += d;
  }
  if (cur.length > 1) out.push({ line: cur, o: fade(n, pieces) });
  return out;
}
const fade = (i: number, n: number) => Math.round((1 - i / n) ** 1.4 * 85) / 100;

/** The accuracy circle, in real metres (null when it would be smaller than the marker or meaningless). */
export function accuracyRing(p: LonLat, acc: number | null, sides = 40): LonLat[] | null {
  if (acc == null || acc < 12 || acc > 5000) return null;
  const dLat = acc / 111_320, dLon = acc / (111_320 * Math.max(0.05, Math.cos((p[1] * Math.PI) / 180)));
  const ring: LonLat[] = [];
  for (let i = 0; i <= sides; i++) { const a = (i / sides) * 2 * Math.PI; ring.push([p[0] + Math.cos(a) * dLon, p[1] + Math.sin(a) * dLat]); }
  ring[sides] = ring[0];
  return ring;
}

// ───────────────────────── driving, or on foot?
export type Travel = 'drive' | 'walk' | 'unsure';
/** `steady`: the present unbroken stretch at walking pace; `quick`: since when it has been faster than anyone walks. */
export interface TravelState {
  as: Travel;
  parkedSince: number | null; // slow or still since
  steady: { t: number; lat: number; lon: number; last: number } | null;
  quick: number | null;
  at: number; lat: number; lon: number;
}
const FOOT = { min: 0.6, max: 2.6 }, VEHICLE = 5.5; // m/s
/**
 * Someone parks and walks the last bit: which marker is right? Only a clear answer changes it. Walking
 * is a minute and a half of unbroken steps' pace that really gets somewhere, after having stopped (a
 * queue of cars stops and starts, so it never qualifies). Parked and pottering is "unsure": a plain dot.
 * This is only for the marker other people see; the recording is never touched by it.
 */
export function stepTravel(s: TravelState | null, f: Fix, began: 'drive' | 'walk'): TravelState {
  if (!s) return { as: began, parkedSince: null, steady: null, quick: null, at: f.t, lat: f.lat, lon: f.lon };
  if (f.t <= s.at || (f.acc ?? 999) > 35) return s; // a poor position decides nothing
  const dt = (f.t - s.at) / 1000, d = haversine([s.lon, s.lat], [f.lon, f.lat]);
  const speed = f.speed != null && f.speed >= 0 ? f.speed : d / dt;
  const n: TravelState = { ...s, at: f.t, lat: f.lat, lon: f.lon };
  if (speed >= VEHICLE) {
    n.quick = s.quick ?? f.t; n.steady = null; n.parkedSince = null;
    if (s.as === 'drive' || f.t - n.quick >= 8_000) n.as = 'drive';
    return n;
  }
  n.quick = null;
  if (speed > FOOT.max) { n.steady = null; n.parkedSince = null; return n; }
  n.parkedSince = s.parkedSince ?? f.t;
  if (speed < FOOT.min || dt > 40) n.steady = null;
  else n.steady = s.steady ? { ...s.steady, last: f.t } : { t: f.t, lat: f.lat, lon: f.lon, last: f.t };
  if (n.as === 'walk') return n; // standing still on a walk is still a walk
  const w = n.steady;
  if (w && f.t - w.t >= 90_000 && haversine([w.lon, w.lat], [f.lon, f.lat]) >= 60) n.as = 'walk';
  else if (n.as === 'drive' && w && f.t - n.parkedSince >= 60_000 && f.t - w.t >= 20_000) n.as = 'unsure';
  return n;
}
export const travelMarker = (look: MapLook, as: Travel): Marker => (as === 'unsure' ? 'dot' : as === 'walk' ? walkerOf(look) : look.drive);
