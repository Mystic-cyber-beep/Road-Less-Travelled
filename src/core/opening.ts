import { LonLat, haversine } from './geo';
import { Cam, metresPerPx, onScreen } from './chase';

/**
 * How the map page opens: leaning back over somebody's own part of the world, wide enough to see the coast or
 * the hills, with a few round photos standing on it. Only the sums; nothing here draws or reads anything.
 */
export interface Area { w: number; s: number; e: number; n: number }
/** Metres of driven road in a small square of the world. */
export interface RoadCell { lon: number; lat: number; m: number }
/** The part of the screen left free, in points from the top left. */
export interface Free { left: number; right: number; top: number; bottom: number }

/** How far the opening view leans. The working map leans less, so its names stay easy to read. */
export const OPENING_LEAN = 50;
const REACH = 60_000, LEAST = 44_000, MOST = 80_000;
/** Somebody with a few days of roads: close enough that those roads fill the picture. */
const OWN_LEAST = 13_000, OWN_ENOUGH = 3000;
/** Somebody with no roads yet: the streets and suburbs around them, close enough to picture a first walk. */
const NEW_LEAST = 24_000;
const M = 111_320, east = (lat: number) => M * Math.max(0.05, Math.cos((lat * Math.PI) / 180));

/** The stretch holding all but the last scraps of the road at either end. */
function middle(cells: RoadCell[], of: (c: RoadCell) => number): [number, number] {
  const l = [...cells].sort((a, b) => of(a) - of(b)), all = l.reduce((s, c) => s + c.m, 0);
  let run = 0, lo = of(l[0]), hi = of(l[l.length - 1]), started = false;
  for (const c of l) {
    run += c.m;
    if (!started && run >= all * 0.03) { lo = of(c); started = true; }
    if (run >= all * 0.97) { hi = of(c); break; }
  }
  return [lo, hi];
}
/** Never street level and never half a state. */
const sized = ([lo, hi]: [number, number], metre: number, least: number): [number, number] => {
  const c = (lo + hi) / 2, half = Math.max(least, Math.min(MOST, (hi - lo) * metre * 1.15)) / metre / 2;
  return [c - half, c + half];
};

/**
 * Where somebody drives: their roads within an hour or so of where they are (or, when the phone doesn't know,
 * of where they drive most). Nobody's roads near: the country around them. Null: nothing to go on at all.
 */
export function drivingArea(cells: RoadCell[], near: LonLat | null): Area | null {
  const at: LonLat | null = near ?? (cells.length ? ((c) => [c.lon, c.lat] as LonLat)(cells.reduce((a, b) => (b.m > a.m ? b : a))) : null);
  if (!at) return null;
  // measured from the same side of the date line as they are
  const round = cells.map((c) => ({ ...c, lon: at[0] + ((((c.lon - at[0] + 180) % 360) + 360) % 360) - 180 })).filter((c) => haversine([c.lon, c.lat], at) <= REACH);
  const least = round.reduce((s, c) => s + c.m, 0) >= OWN_ENOUGH ? OWN_LEAST : cells.length ? LEAST : NEW_LEAST;
  const [w, e] = sized(round.length ? middle(round, (c) => c.lon) : [at[0], at[0]], east(at[1]), least), [s, n] = sized(round.length ? middle(round, (c) => c.lat) : [at[1], at[1]], M, least);
  return { w, s: Math.max(-80, s), e, n: Math.min(80, n) };
}

/** Pins counted together ("5 pins"), less any that would sit on their roads at this zoom: the roads are what there is to see. */
export function offRoads<F extends { geometry: any }>(pins: readonly F[], cells: readonly RoadCell[], zoom: number): F[] {
  return pins.filter((f) => { const at = f.geometry.coordinates as LonLat, near = 34 * metresPerPx(zoom, at[1]) + 1500; return !cells.some((c) => haversine([c.lon, c.lat], at) < near); });
}

/** Near enough the same view that moving the map from one to the other would only be a jolt. */
export function sameArea(a: Area, b: Area): boolean {
  const w = a.e - a.w, h = a.n - a.s;
  return Math.abs(a.w + a.e - b.w - b.e) / 2 < w * 0.3 && Math.abs(a.s + a.n - b.s - b.n) / 2 < h * 0.3 && Math.abs(Math.log((b.n - b.s) / h)) < 0.3;
}

/** The camera that shows an area in the free part of the screen, leaning `lean` degrees, north up. */
export function openingCam(a: Area, size: { width: number; height: number }, free: Free, lean: number): Cam {
  const lon = (a.w + a.e) / 2, pts: LonLat[] = [[a.w, a.n], [a.e, a.n], [a.w, a.s], [a.e, a.s]];
  let best: Cam = { center: [lon, (a.s + a.n) / 2], zoom: 7, bearing: 0, pitch: lean };
  for (let zoom = 7; zoom <= 12.6; zoom += 0.1) {
    let lat = (a.s + a.n) / 2;
    const cam = (): Cam => ({ center: [lon, lat], zoom, bearing: 0, pitch: lean });
    const ys = () => { const y = pts.map((q) => size.height / 2 + onScreen(cam(), size.height, q).y); return [Math.min(...y), Math.max(...y)]; };
    // slide north or south until the area sits in the middle of what is free
    for (let k = 0; k < 6; k++) { const [t, b] = ys(); lat += (((free.top + free.bottom) / 2 - (t + b) / 2) * metresPerPx(zoom, lat)) / Math.max(0.3, Math.cos((lean * Math.PI) / 180)) / M; }
    const [t, b] = ys();
    if (b - t > free.bottom - free.top) break;
    // the far edge may run off the sides a little: what matters is the middle and the near side
    if (Math.max(...pts.map((q) => Math.abs(onScreen(cam(), size.height, q).x))) > (free.right - free.left) * 0.62) break;
    best = cam();
  }
  return best;
}

/** A photo that could stand on the map, best first. */
export interface StemPick { id: string; lonlat: LonLat }
/** The round photo and its stem, in points. */
export const STEM = { photo: 66, stem: 24 };
/**
 * Which photos stand up in this view: up to six, wholly in the free part of the screen, never touching each
 * other. The ones already standing stay if they still fit, so nothing flickers as the map moves.
 */
export function standing<P extends StemPick>(all: readonly P[], cam: Cam, size: { width: number; height: number }, free: Free, before: readonly string[] = [], most = 6): P[] {
  const r = STEM.photo / 2, tall = STEM.photo + STEM.stem, kept = new Set(before), out: { p: P; x: number; y: number }[] = [];
  for (const p of [...all.filter((x) => kept.has(x.id)), ...all.filter((x) => !kept.has(x.id))]) {
    if (out.length >= most) break;
    const q = onScreen(cam, size.height, p.lonlat), x = size.width / 2 + q.x, y = size.height / 2 + q.y;
    if (!q.x && !q.y && haversine(p.lonlat, cam.center) > 1000) continue; // behind the camera
    if (x - r < free.left || x + r > free.right || y - tall < free.top || y > free.bottom) continue;
    // a photo covers neither another photo nor the foot of one
    if (out.some((o) => Math.abs(o.x - x) < STEM.photo + 6 && Math.abs(o.y - y) < tall + 12)) continue;
    out.push({ p, x, y });
  }
  // the nearest (lowest on the screen) is drawn last, in front
  return out.sort((a, b) => a.y - b.y).map((o) => o.p);
}

/** How much bolder than usual somebody's roads are drawn from far off: a week of driving has to be seen, years of it must not run together. */
export const boldness = (metres: number | null): number => (metres == null ? 1.2 : Math.round((1.55 - 0.65 * Math.min(1, Math.max(0, Math.log10(Math.max(1, metres / 1000)) - 1.3) / 2)) * 100) / 100);

/** A box on the screen, in points from its top left. */
export interface Box { x0: number; y0: number; x1: number; y1: number; /** a name may have stepped aside to here: no card or photo goes on it, but a place's own small dot may */ maybe?: true }
const meets = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
export const onTo = (cam: Cam, size: { width: number; height: number }, p: LonLat): [number, number] => { const q = onScreen(cam, size.height, p); return [size.width / 2 + q.x, size.height / 2 + q.y]; };

/** A name the map has drawn: where its middle is and how big its letters are. */
export interface MapName { at: LonLat; text: string; size: number }
/** What nothing may stand on: the squares their own roads run through, and the names of towns. */
export function covered(cells: readonly RoadCell[], names: readonly MapName[], cam: Cam, size: { width: number; height: number }): Box[] {
  const on = (b: Box) => b.x1 > 0 && b.y1 > 0 && b.x0 < size.width && b.y0 < size.height, half = 0.01; // a square is a fiftieth of a degree
  return [
    ...cells.map((c): Box => { const [x0, y1] = onTo(cam, size, [c.lon - half, c.lat - half]), [x1, y0] = onTo(cam, size, [c.lon + half, c.lat + half]); return { x0: Math.min(x0, x1) - 3, y0: Math.min(y0, y1) - 3, x1: Math.max(x0, x1) + 3, y1: Math.max(y0, y1) + 3 }; }),
    // a name sits on its place, or steps to any side of it when something stands there (posterMap.ts ASIDE): none of those is covered
    ...names.flatMap((n): Box[] => {
      const [x, y] = onTo(cam, size, n.at), wide = n.text.length * 0.6, w = Math.min(wide, 8) * n.size / 2 + 4, h = Math.ceil(wide / 8) * n.size * 0.62 + 3, off = n.size * 0.9; // broken at eight letters' width
      return [{ x0: x - w, y0: y - h, x1: x + w, y1: y + h }, { x0: x - w * 2 - off, y0: y - h, x1: x + w * 2 + off, y1: y + h, maybe: true }, { x0: x - w, y0: y - h * 2 - off, x1: x + w, y1: y + h * 2 + off, maybe: true }];
    }),
  ].filter(on);
}
/** A standing photo and its stem, foot at the place, covers none of them. */
export const standsClear = (at: LonLat, cam: Cam, size: { width: number; height: number }, blocks: readonly Box[]): boolean => {
  const [x, y] = onTo(cam, size, at), b = { x0: x - STEM.photo / 2, y0: y - STEM.photo - STEM.stem, x1: x + STEM.photo / 2, y1: y };
  return !blocks.some((k) => meets(b, k));
};

/** The place's own small dot is in view, and on none of their roads and no name. */
export function dotFits(at: LonLat, cam: Cam, size: { width: number; height: number }, free: Free, blocks: readonly Box[]): boolean {
  const [x, y] = onTo(cam, size, at);
  return x >= free.left && x <= free.right && y >= free.top && y <= free.bottom && !blocks.some((k) => !k.maybe && meets({ x0: x - 6, y0: y - 6, x1: x + 6, y1: y + 6 }, k));
}

/** Where the card about a place goes: across and up (or down) from it, on a thin line. */
export interface Aside { dx: number; dy: number }
const STEPS = [16, 36, 60, 90, 125], FAR = 140;
/**
 * A clear spot for a card of this size near a place: on none of their roads, on no town's name, wholly in the free part of the screen, with
 * its line as short as it can be and crossing as little as it can. Null: there is none, and nothing is shown there.
 */
export function aside(at: LonLat, card: { width: number; height: number }, cam: Cam, size: { width: number; height: number }, free: Free, blocks: readonly Box[]): Aside | null {
  const [x, y] = onTo(cam, size, at);
  if (!dotFits(at, cam, size, free, blocks)) return null;
  let best: Aside | null = null, least = Infinity;
  for (const sx of [1, -1]) for (const sy of [-1, 1]) for (const a of STEPS) for (const b of STEPS) {
    const long = Math.hypot(a, b);
    if (long > FAR || long >= least) continue;
    const x0 = sx > 0 ? x + a : x - a - card.width, y0 = sy > 0 ? y + b : y - b - card.height, box = { x0, y0, x1: x0 + card.width, y1: y0 + card.height };
    if (box.x0 < free.left || box.x1 > free.right || box.y0 < free.top || box.y1 > free.bottom || blocks.some((k) => meets(box, k))) continue;
    // the line doesn't cross their roads or a name either
    let clear = true;
    for (let i = 1; i < 12 && clear; i++) { const px = x + (sx * a * i) / 12, py = y + (sy * b * i) / 12; if (blocks.some((k) => px > k.x0 && px < k.x1 && py > k.y0 && py < k.y1)) clear = false; }
    if (clear) { least = long; best = { dx: sx * a, dy: sy * b }; }
  }
  return best;
}

/**
 * Places near their roads that none of them has reached yet: the things to go and light up, best first. `all` is best first; the nearer of the
 * good ones wins, because an hour's drive is a reason to go and half a day is not.
 */
export function unlit<P extends StemPick>(all: readonly P[], cells: readonly RoadCell[]): P[] {
  return all.slice(0, 80).map((p, i) => ({ p, i, far: Math.min(...cells.map((c) => haversine([c.lon, c.lat], p.lonlat))) }))
    .filter((k) => k.far >= 3000 && k.far <= 40_000) // a square of roads is about two kilometres across
    .sort((a, b) => a.i / 12 + a.far / 9000 - b.i / 12 - b.far / 9000).map((k) => k.p);
}
