import { CAMERA, GUIDE, Limits, calmPlace, longWay, turnTo } from './calm';
import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, bearing, haversine, simplifySteps } from './geo';
import { Item, MovePoint, Play, Speed, StoryLeg, StoryStop, Timeline, between, footNear, onScreenPace, stepping } from './tripStory';

/**
 * The chase view: the map leans back and the camera follows behind whoever is travelling. Everything here
 * is pure and only reads the timeline: nothing recorded is changed, a gap or a flight has no camera path
 * (those keep the flat view), and how unsure a position was is worked out from what the phone itself said.
 */
export type MoveItem = Extract<Item, { kind: 'move' }>;

/** Metres on the ground for one point of the screen (the map's own 512-point tiles). */
export const metresPerPx = (zoom: number, lat: number) => (78_271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
const zoomFor = (mpp: number, lat: number) => Math.log2((78_271.517 * Math.cos((lat * Math.PI) / 180)) / Math.max(1e-4, mpp));

export interface ChasePath {
  item: MoveItem; onFoot: boolean;
  /** where each recorded point is shown: a car at the lights stands still, whatever the phone made of it (heldStill) */
  seen: LonLat[];
  /** how far along each recorded point is, in metres */
  run: number[];
  /** the line as drawn, and which recorded point each of its corners is */
  line: LonLat[]; idx: number[];
  /** the middle of it, and from one side to the other */
  mid: LonLat; span: number;
}
/** A car is standing when it has been this near one place (metres) for this long. Crawling along isn't standing, so what got `on` from it in that time has to be less. */
const STANDS = { near: 14, ms: 6_000, surely: 30_000, on: 5 }, WILD = 25;
/**
 * Where to show whoever is driving. At a red light the phone goes on wandering round a few metres on the spot, and now and then one
 * reading lands well off the road and the next is back on it. Drawn as they came, the car spun round and round at every set of lights and
 * hopped aside. So while it stands it is shown standing, in the middle of those readings, and a lone wild one is taken back to the road
 * between its neighbours. Only what is shown: the recording, its times and its distances are as they were.
 */
export function* heldStill(pts: MovePoint[]): Steps<LonLat[]> {
  const n = pts.length, out = pts.map((x) => x.p);
  if (n < 3 || pts.some((x) => x.t == null)) return out;
  for (let i = 1; i < n - 1; i++) {
    if (i % A_FEW === 0) yield;
    const a = out[i - 1], b = out[i], c = pts[i + 1].p, t = pts[i + 1].t! - pts[i - 1].t!, worse = (pts[i].acc ?? 0) > 1.8 * Math.max(pts[i - 1].acc ?? 0, pts[i + 1].acc ?? 0, 5);
    if (!(t > 0) || t > (worse ? 12_000 : 3_000)) continue;
    const on = between(a, c, (pts[i].t! - pts[i - 1].t!) / t);
    if (haversine(on, b) > WILD && haversine(a, b) + haversine(b, c) > haversine(a, c) * 1.3 + WILD) out[i] = on;
  }
  for (let i = 0; i < n; i++) {
    if (i % A_FEW === 0) yield;
    const o = out[i]; let x = 0, y = 0, j = i;
    for (; j + 1 < n; j++) { // from the middle of where it has been so far, which hardly moves however it wanders
      if (j % A_FEW === 0) yield;
      const k = j - i + 1, q = out[j + 1], e = ((((q[0] - o[0] + 180) % 360) + 360) % 360) - 180;
      if (haversine([o[0] + x / k, o[1] + y / k], q) > STANDS.near) break;
      x += e; y += q[1] - o[1];
    }
    const ms = pts[j].t! - pts[i].t!, all = j - i + 1;
    if (all < 3 || ms < STANDS.ms) continue;
    if (ms < STANDS.surely) { const third = Math.max(1, Math.floor(all / 3)), mean = (from: number): LonLat => { let u = 0, v = 0; for (let k = from; k < from + third; k++) { u += out[k][0] / third; v += out[k][1] / third; } return [u, v]; }; if (haversine(mean(i), mean(j - third + 1)) > STANDS.on) continue; }
    for (let k = i; k <= j; k++) { if (k % A_FEW === 0) yield; out[k] = [((((o[0] + x / all + 180) % 360) + 360) % 360) - 180, o[1] + y / all]; }
    i = j;
  }
  return out;
}

const paths = new WeakMap<MoveItem, ChasePath>();
export const pathOf = (item: MoveItem): ChasePath => paths.get(item) ?? straight(pathSteps(item));
/** The same with places to stop. Run once over a story before it is shown (services/longTrip.ts), so `pathOf` finds every part of it ready. */
export function* pathSteps(item: MoveItem): Steps<ChasePath> {
  const known = paths.get(item);
  if (known) return known;
  const onFoot = item.leg.mode === 'walk', pts = onFoot ? item.pts.map((x) => x.p) : yield* heldStill(item.pts), run = [0];
  let w = 0, e = 0, s = pts[0][1], n = s;
  for (let i = 0; i < pts.length; i++) {
    if (i % A_FEW === 0) yield;
    if (i) run.push(run[i - 1] + haversine(pts[i - 1], pts[i]));
    const x = ((((pts[i][0] - pts[0][0] + 180) % 360) + 360) % 360) - 180;
    w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, pts[i][1]); n = Math.max(n, pts[i][1]);
  }
  // a walk keeps every turn; a drive keeps what can be seen
  const at = new Map(pts.map((p, i) => [p, i])), line = yield* simplifySteps(pts, onFoot ? 1 : 5);
  const mid = between([pts[0][0] + w, (s + n) / 2], [pts[0][0] + e, (s + n) / 2], 0.5);
  const out: ChasePath = { item, onFoot, seen: pts, run, line, idx: line.map((p) => at.get(p)!), mid, span: Math.max(haversine([pts[0][0] + w, mid[1]], [pts[0][0] + e, mid[1]]), haversine([mid[0], s], [mid[0], n])) };
  paths.set(item, out);
  return out;
}

const lastAtOrBefore = (a: number, len: number, get: (i: number) => number) => { let lo = 0, hi = len - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (get(m) <= a) lo = m; else hi = m - 1; } return lo; };
/** Metres travelled when this much of the item has been played. */
export function runAt(p: ChasePath, o: number): number {
  const { pts } = p.item, i = lastAtOrBefore(o, pts.length, (k) => pts[k].o);
  if (i >= pts.length - 1) return p.run[pts.length - 1];
  const d = pts[i + 1].o - pts[i].o;
  return p.run[i] + (p.run[i + 1] - p.run[i]) * (d > 0 ? Math.max(0, Math.min(1, (o - pts[i].o) / d)) : 1);
}
/** The place this many metres along what was recorded. */
export function placeAt(p: ChasePath, m: number): LonLat {
  const pts = p.seen, x = Math.max(0, Math.min(p.run[p.run.length - 1], m)), i = Math.min(pts.length - 2, lastAtOrBefore(x, pts.length, (k) => p.run[k])), d = p.run[i + 1] - p.run[i];
  return between(pts[i], pts[i + 1], d > 0 ? (x - p.run[i]) / d : 0);
}

// ───────────────────────── the camera
export const PITCH = 60, PITCH_SMALL = 48, TICK = 250;
/** How long each glide is given. Longer than a step, so a phone that is a little late never stands still between two. */
export const GLIDE = 400;
/** A step of the clock at this speed, and how long the glide after it is given: about sixteen points of road at most, so the trail, which is drawn once a step, can never be left further behind than the vehicle hides. */
export const tickOf = (speed: Speed): number => ({ 2: TICK, 10: TICK, 30: 150, 50: 125, 100: 100, 200: 75 })[speed];
export const glideOf = (speed: Speed): number => ({ 2: GLIDE, 10: GLIDE, 30: 255, 50: 210, 100: 158, 200: 106 })[speed];
/** How much of a trip's time passes in a step that took this long. A phone that can't keep up plays it a little slower, instead of leaping. */
export const stepMs = (took: number, speed: Speed): number => Math.min(took, glideOf(speed));
/** After a part nobody recorded, everything waits this long at the start of the next one: the view comes to it, and the road, its lamps and the vehicle set off together. */
export const ARRIVE = 700;
/** A walk no bigger than this (a garden, a lap of the block, over to the lake) is seen whole, from one place: the walker goes round, the way they've come fills in, and the map keeps still. */
export const SMALL = 260;
export const isSmall = (p: ChasePath) => p.onFoot && p.span <= SMALL;
export interface Cam { center: LonLat; zoom: number; bearing: number; pitch: number }
/** A camera that is moving: how fast it is turning too (core/calm.ts). Give the map only the camera. */
export interface Moving extends Cam { rate: number }

/** How close to look. On foot it is much closer, and closer again for a short walk. `width`: the map's, on screen. */
export function chaseZoom(p: ChasePath, speed: Speed, width: number): number {
  const lat = p.item.pts[0].p[1], v = (p.run[p.run.length - 1] / Math.max(1, p.item.len / 1000)) * speed;
  if (isSmall(p)) return Math.max(15.6, Math.min(20, zoomFor(Math.max(p.span, 12) / (width * 0.44), lat)));
  const pace = zoomFor(Math.max(0.1, v) / (onScreenPace(speed) * (p.onFoot ? 34 / 46 : 1)), lat); // slow enough to sit back and watch, and plainly faster at the fastest
  return p.onFoot ? Math.max(15.5, Math.min(18.6, pace)) : Math.max(9.5, Math.min(16.2, pace));
}

/** Which way the road goes around here: from a little behind to a good way ahead, so a wobble or one corner doesn't swing the view. Null where it only doubles back. */
export function wayAhead(p: ChasePath, o: number, zoom: number): number | null {
  const mpp = metresPerPx(zoom, p.mid[1]), reach = Math.max(p.onFoot ? 14 : 40, mpp * 110), m = runAt(p, o);
  const a = placeAt(p, m - reach * 0.45), b = placeAt(p, m + reach), d = haversine(a, b);
  return d < Math.min(reach * 0.4, p.run[p.run.length - 1] * 0.3) || d < 2 ? null : bearing(a, b);
}
/** Turn some of the way there, slower on foot, and never whip round. */
export function easeBearing(from: number, to: number | null, ms: number, onFoot: boolean): number {
  if (to == null) return from;
  const d = ((((to - from) % 360) + 540) % 360) - 180, most = ((onFoot ? 26 : 40) * ms) / 1000;
  const step = d * (1 - Math.exp(-ms / (onFoot ? 1600 : 1100)));
  return (from + Math.max(-most, Math.min(most, step)) + 360) % 360;
}
/** Where the camera should be when the item has been played to `o`. `prev`: where it was heading before (null: start afresh, looking along the road). */
export function chaseCam(p: ChasePath, o: number, speed: Speed, width: number, prev: Cam | null, ms: number): Cam {
  const zoom = chaseZoom(p, speed, width);
  if (isSmall(p)) return { center: p.mid, zoom, bearing: 0, pitch: PITCH_SMALL };
  const way = wayAhead(p, o, zoom);
  return { center: placeAt(p, runAt(p, o)), zoom, bearing: prev ? easeBearing(prev.bearing, way, ms, p.onFoot) : way ?? 0, pitch: PITCH };
}
/** The replay's camera: behind the traveller, turning slowly (core/calm.ts), never jumping to another height or shaking at a kink. `run`: metres along. */
export function calmCam(p: ChasePath, run: number, speed: Speed, width: number, prev: Moving | null, ms: number, rest = false, limits: Limits = CAMERA): Moving {
  const want = chaseZoom(p, speed, width), zoom = prev ? prev.zoom + (want - prev.zoom) * (1 - Math.exp(-ms / 1400)) : want;
  if (isSmall(p)) return { center: p.mid, zoom: want, bearing: 0, pitch: PITCH_SMALL, rate: 0 };
  const far = onScreenPace(speed) / 46; // the same few seconds of road, however fast it goes by
  // coming up to a stop the view settles instead of starting another turn
  const way = prev && rest ? null : longWay(p, run, zoom, 140 * far, 320 * far), t = prev ? turnTo({ deg: prev.bearing, rate: prev.rate }, way, ms, limits) : { deg: way ?? 0, rate: 0 };
  return { center: calmPlace(p, run, metresPerPx(zoom, p.mid[1]) * 60), zoom, bearing: t.deg, pitch: PITCH, rate: t.rate };
}
/** The end of a story: the view drifts up until everywhere that was travelled is in it, still facing the way it was. Null when that is too far apart to be one picture. */
export function wholeCam(tl: Timeline, box: { width: number; height: number }, bearingNow: number): Cam | null {
  const all = tl.items.filter((x): x is MoveItem => x.kind === 'move' && x.pts.length > 1).map(pathOf);
  if (!all.length) return null;
  const o = all[0].mid, x = (p: LonLat) => ((((p[0] - o[0] + 180) % 360) + 360) % 360) - 180, pts = all.flatMap((p) => p.line);
  const xs = pts.map(x), ys = pts.map((p) => p[1]), min = (v: number[]) => v.reduce((a, b) => Math.min(a, b)), max = (v: number[]) => v.reduce((a, b) => Math.max(a, b));
  const w = min(xs), e = max(xs), s = min(ys), n = max(ys), c = between([o[0] + w, (s + n) / 2], [o[0] + e, (s + n) / 2], 0.5);
  const across = Math.max(haversine([o[0] + w, c[1]], [o[0] + e, c[1]]), haversine([c[0], s], [c[0], n]));
  if (across > 400_000 || tl.items.some((i) => i.kind === 'flight')) return null;
  return { center: c, zoom: Math.min(18, zoomFor(Math.max(across, 40) / (Math.min(box.width, box.height) * 0.6), c[1])), bearing: bearingNow, pitch: PITCH_SMALL };
}
/**
 * The same camera for somebody moving right now (directions), one position at a time. `heading` null (standing
 * still, or not known) comes to rest where it is. Hand back all of it as `prev`; give the map everything but `rate`. Glide to it: easeTo({ ...cam, duration: ms + 60, easing: 'linear' }).
 */
export function followCam(q: { at: LonLat; heading: number | null; metresPerSecond: number; onFoot: boolean; width: number; prev: (Cam & { rate?: number }) | null; ms: number; zoom?: number }): Moving {
  // where the road will be some seconds from now stays in view: closer when slow, further out at speed
  const want = q.zoom ?? Math.max(q.onFoot ? 17 : 14.5, Math.min(q.onFoot ? 18.4 : 17.2, zoomFor((Math.max(q.onFoot ? 1 : 6, q.metresPerSecond) * 12) / (q.width * 0.9), q.at[1])));
  const zoom = q.prev ? q.prev.zoom + (want - q.prev.zoom) * (1 - Math.exp(-q.ms / 2500)) : want;
  const t = q.prev ? turnTo({ deg: q.prev.bearing, rate: q.prev.rate ?? 0 }, q.heading, q.ms, q.heading == null ? { ...GUIDE, gain: 180 } : GUIDE) : { deg: q.heading ?? 0, rate: 0 };
  return { center: q.at, zoom, bearing: t.deg, pitch: PITCH, rate: t.rate };
}
/** One still, leaning look at a place, for a poster picture of it. */
export const stillCam = (center: LonLat, more: { zoom?: number; bearing?: number } = {}): Cam => ({ center, zoom: more.zoom ?? 13.6, bearing: more.bearing ?? 0, pitch: PITCH });
/**
 * Where a place falls on the screen, from the middle of the map, right and down in points. The map's own
 * sum for a leaning camera (it stands one and a half map-heights back), so a walker can be moved smoothly
 * by the phone itself while the map keeps still.
 */
export function onScreen(cam: Cam, height: number, p: LonLat): { x: number; y: number } {
  const mpp = metresPerPx(cam.zoom, cam.center[1]), k = Math.PI / 180, dLon = ((((p[0] - cam.center[0] + 180) % 360) + 360) % 360) - 180;
  const e = (dLon * k * 6_378_137 * Math.cos(cam.center[1] * k)) / mpp, n = ((p[1] - cam.center[1]) * k * 6_378_137) / mpp;
  const b = cam.bearing * k, x = e * Math.cos(b) - n * Math.sin(b), up = e * Math.sin(b) + n * Math.cos(b), far = 1.5 * height;
  const depth = far + up * Math.sin(cam.pitch * k);
  return depth <= 1 ? { x: 0, y: 0 } : { x: (x * far) / depth, y: (-up * Math.cos(cam.pitch * k) * far) / depth };
}

// ───────────────────────── the line behind
const CHUNK = 120;
/** How many corners of the drawn line are behind us. */
export const cornersAt = (p: ChasePath, o: number) => lastAtOrBefore(o, p.idx.length, (k) => p.item.pts[p.idx[k]].o) + 1;
/** The finished part changes only now and then; the short live part is all that is redrawn as it moves. It never runs ahead of where it is. */
export function behind(p: ChasePath, o: number): { done: LonLat[]; live: LonLat[]; cut: number } {
  const n = cornersAt(p, o), cut = Math.floor((n - 1) / CHUNK) * CHUNK, here = placeAt(p, runAt(p, o)), live = p.line.slice(cut, n), last = live[live.length - 1];
  return { done: cut ? p.line.slice(0, cut + 1) : [], live: last && haversine(last, here) < 0.05 ? live : [...live, here], cut };
}

// ───────────────────────── being honest about where
/** Below this the phone was as sure as a phone gets, and the line says enough. */
export const UNSURE = { foot: 10, road: 30 };
const step5 = (m: number) => Math.min(100, Math.ceil(m / 5) * 5);
/** How unsure the phone was just here, in metres, rounded up; null when it was sure enough, or didn't say. */
export function unsureAt(p: ChasePath, o: number): number | null {
  const { pts } = p.item, i = lastAtOrBefore(o, pts.length, (k) => pts[k].o), a = Math.max(pts[i].acc ?? 0, pts[Math.min(pts.length - 1, i + 1)].acc ?? 0);
  return a > (p.onFoot ? UNSURE.foot : UNSURE.road) ? step5(a) : null;
}
const doubts = new WeakMap<ChasePath, number[]>();
/** The worst doubt on each finished stretch of the line: found once, because this is asked several times a second. */
function doubtsOf(p: ChasePath): number[] {
  let d = doubts.get(p);
  if (!d) {
    d = p.idx.slice(1).map((end, i) => { let a = 0; for (let k = p.idx[i]; k <= end; k++) a = Math.max(a, p.item.pts[k].acc ?? 0); return a; });
    doubts.set(p, d);
  }
  return d;
}
/** The stretches where it was unsure, up to here: each as wide on the ground as the phone's own doubt. */
export function unsureBands(p: ChasePath, o: number): { line: LonLat[]; m: number }[] {
  const known = doubtsOf(p), n = cornersAt(p, o), out: { line: LonLat[]; m: number }[] = [], { pts } = p.item;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    let a = last ? 0 : known[i];
    if (last) for (let k = p.idx[i], end = lastAtOrBefore(o, pts.length, (x) => pts[x].o); k <= end; k++) a = Math.max(a, pts[k].acc ?? 0);
    const to = last ? placeAt(p, runAt(p, o)) : p.line[i + 1], m = a > (p.onFoot ? UNSURE.foot : UNSURE.road) ? step5(a) : 0, prev = out[out.length - 1];
    if (!m || (last && haversine(p.line[i], to) < 0.05)) continue;
    if (prev && prev.m === m && prev.line[prev.line.length - 1] === p.line[i]) prev.line.push(to);
    else out.push({ line: [p.line[i], to], m });
  }
  return out;
}
/**
 * A "stop" found in a walk that was really the walk itself: ten minutes of laps in a garden never leave the
 * 60 metres a stop is allowed, yet the phone measured walking speed, or they went further than its doubt can
 * explain. Such a stop is not shown, so the walk is (with its doubt drawn). One the person has kept, named or changed is theirs, and always stays.
 */
export function walkedThrough(s: StoryStop & { kept?: boolean }, legs: StoryLeg[]): boolean {
  if (s.source !== 'found' || s.parked || s.kept || s.name || s.media.length || s.start == null || s.end == null || !s.lonlat) return false;
  const leg = legs.find((l) => l.mode === 'walk' && l.points.length > 1 && (s.journeyId ? l.journeyId === s.journeyId : l.start != null && l.end != null && s.start! >= l.start && s.start! <= l.end));
  const p = leg?.points.filter((x) => x.t >= s.start! && x.t <= s.end!) ?? [];
  if (p.length < 6) return false;
  if (stepping(p)) return true;
  const near = footNear(p), far = p.map((x) => haversine([x.lon, x.lat], s.lonlat!)).sort((a, b) => a - b);
  return far[Math.floor(far.length * 0.75)] > near * 0.75 && haversineSpan(p.map((x) => [x.lon, x.lat])) > near * 1.8;
}
const haversineSpan = (p: LonLat[]) => { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return haversine([Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]); };

// ───────────────────────── words and pictures
/** One short line, large: the place being come to or just left, else what this part is called or where it leads. Nothing when there is nothing to say. */
export function captionOf(tl: Timeline, s: Play, item: Item | undefined, speed: Speed, dayNow: { at: number; label: string } | null, days: number, plain: string): string {
  if (s.stop != null) return tl.stops[s.stop].stop.name ?? '';
  const watch = 4_000 * speed;
  const near = tl.stops.filter((m) => m.stop.name && Math.abs(m.at - s.pos) < watch).sort((a, b) => Math.abs(a.at - s.pos) - Math.abs(b.at - s.pos))[0];
  if (near && item?.kind === 'move') return near.at > s.pos ? `To ${near.stop.name}` : near.stop.name!;
  if (days > 1 && dayNow && s.pos - dayNow.at < watch * 0.8) return dayNow.label;
  const next = tl.stops.slice(s.next).find((m) => m.stop.name);
  return item?.leg.title || (item?.kind === 'move' && next ? `To ${next.stop.name}` : plain);
}
/** How far somebody has walked by now in this part, in the journey's own measure: every step of a short walk counts. */
export function soFar(tl: Timeline, item: MoveItem, o: number): number | null {
  const { leg } = item, all = tl.items.filter((x): x is MoveItem => x.kind === 'move' && x.leg.id === leg.id).map(pathOf), whole = (p: ChasePath) => p.run[p.run.length - 1];
  const i = all.findIndex((p) => p.item === item), sum = all.reduce((s, p) => s + whole(p), 0);
  if (leg.mode !== 'walk' || i < 0 || !(leg.meters > 0) || !sum) return null;
  return (leg.meters * (all.slice(0, i).reduce((s, p) => s + whole(p), 0) + runAt(all[i], o))) / sum;
}
/** The few photos worth standing up on the map right now, nearest in the story first: more would hide the road and cost a phone dearly. */
export function photosNear(tl: Timeline, pos: number, most = 3): number[] {
  return tl.stops.map((m, i) => ({ i, d: Math.abs(m.at - pos), ok: !!m.stop.lonlat && m.stop.media.some((x) => x.kind === 'photo' && x.uri != null && !x.missing) })).filter((x) => x.ok).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, most).map((x) => x.i).sort((a, b) => a - b);
}
/** Which way to face the picture on a turned map. */
export const facing = (heading: number | null, bearingNow: number) => (heading == null ? null : (((heading - bearingNow) % 360) + 360) % 360);
