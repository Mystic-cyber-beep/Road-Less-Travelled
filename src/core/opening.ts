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
  const least = round.reduce((s, c) => s + c.m, 0) >= OWN_ENOUGH ? OWN_LEAST : LEAST;
  const [w, e] = sized(round.length ? middle(round, (c) => c.lon) : [at[0], at[0]], east(at[1]), least), [s, n] = sized(round.length ? middle(round, (c) => c.lat) : [at[1], at[1]], M, least);
  return { w, s: Math.max(-80, s), e, n: Math.min(80, n) };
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

/**
 * One place near their roads that none of them has reached yet: the thing to go and light up. `all` is best first; the nearer of the good
 * ones wins, because an hour's drive is a reason to go and half a day is not.
 */
export function unlit<P extends StemPick>(all: readonly P[], cells: readonly RoadCell[]): P | null {
  let best: P | null = null, most = -Infinity;
  all.slice(0, 80).forEach((p, i) => {
    const far = Math.min(...cells.map((c) => haversine([c.lon, c.lat], p.lonlat)));
    if (far < 3000 || far > 40_000) return; // a square of roads is about two kilometres across
    const s = -i / 12 - far / 9000;
    if (s > most) { most = s; best = p; }
  });
  return best;
}
