import { CAMERA, CAR, Turn, calmPlace, glidePlace, longWay, nearWay, turnTo } from './calm';
import { ChasePath, PITCH, PITCH_SMALL, chaseZoom, isSmall, metresPerPx, pathSteps, placeAt } from './chase';
import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, bearing, haversine, simplifySteps } from './geo';
import { JOIN_M, Stretch, Zone, areaOf, hideZone, onFrom, pausesSteps, turnAt, turnedBy } from './hidden';
import { CREDIT, LookId, lookOf } from './posterMap';
import { AHEAD, lampsSteps } from './replayLamps';
import { Item, MODE_INFO, Media, Mode, MovePoint, StoryLeg, StoryStop, StorySprite, TRAVEL_LABEL, Timeline, howWords, travelOf, viewOf } from './tripStory';
import { dayAt, dayLabel } from './tripTime';

/**
 * A trip story as a short upright video, planned here and drawn by the phone itself (modules/rlt-film). Pure.
 *
 * It looks like the app's own chase view: a poster map leaning back under a painted sky, the same camera
 * following behind whoever is travelling, photos standing where they were taken, very few and very big words,
 * and a postcard at the end. The ground is a handful of flat map pictures which the phone leans back itself,
 * so the camera can move on every frame.
 *
 * What it promises:
 *  - places near where the story starts and ends, and near where the person often starts or finishes, are left out unless they say otherwise:
 *    the line, the stops and the photos there. The hidden circle isn't centred on the door, so its middle gives nothing away;
 *  - no clock times, no journey names and no addresses: only the title and the day, and the names given to stops once they say so;
 *  - a break in the recording is said, never drawn across; a flight is called an illustration;
 *  - every photo keeps its credit, on the picture and at the end, and the map keeps its own.
 */
export const FILM = {
  w: 720, h: 1280, fps: 30, dp: 360, tall: 640, most: 30_000,
  /** the sky's height, and how far down the screen the camera looks */ sky: 170, eye: 400,
  /** one picture of the ground, and how far each runs under the next */ cell: 768, bleed: 4,
  /** how fast the ground goes by at most, in points a second, and the furthest out the ground is looked at from (metres a point) */ pace: 52, wide: 64, /** the most pictures of the ground */ pictures: 56,
} as const;
export const HIDE_CHOICES = [500, 1000, 2000, 0] as const;
export type Hide = (typeof HIDE_CHOICES)[number];
export const MAP_CREDIT = `Map: ${CREDIT}`;

/** A flat picture of the ground, north up, one cell and its two bleeds across. */
export interface FilmMap { center: LonLat; zoom: number }
/** Places on the ground are points from `origin` at this zoom: x east, y south. `cells`: which picture, and its corner. */
export interface Ground { zoom: number; origin: [number, number]; lon: number; cells: [number, number, number][] }
export interface Pin { x: number; y: number; name: string; uri: string | number | null }
export interface Line { pts: number[]; color: string; dashed: boolean }
/** `cams`: x, y, how close (1: as pictured) and the way it looks, evenly through the scene */
interface View { ground: Ground; cams: number[]; pitch: number; lines: Line[] }
export type MapScene = View & {
  kind: 'map'; ms: number; /** the opening: its lines draw themselves, and its words are in the sky */ title: boolean; pins: Pin[];
  /** who is travelling: x, y and how far along the way, 0 to 1, over and over. `go`: how far they have come on every frame; `face`: which way they look (degrees, never wrapped) */
  run: { pts: number[]; color: string; dashed: boolean; sprite: StorySprite | null; dot: boolean; foot: boolean; go: number[]; face: number[]; spot?: number[];
    /** street lamps beside the way: x, y, how far along the way it comes on, and which way it leans (degrees, clockwise from north), over and over. `glow`: how much of the way one takes to come on; 0: all lit from the start */ lamps?: number[]; glow?: number; /** footprints left by a walk: x, y, how far along, and the way they point */ feet?: number[] } | null;
  /** big words, each from this many ms in */ says: { from: number; head: string; sub: string }[];
};
export type PhotoScene = { kind: 'photo'; ms: number; uri: string | number; head: string; sub: string; credit: string; /** where it stood on the screen, to open out from */ from: [number, number] | null };
/** The postcard, lying on the whole map. `stamp`: the trip's own map, and the way travelled across it from 0 to 1. */
export type EndScene = Omit<View, 'ground'> & { kind: 'end'; ms: number; ground: Ground | null; uri: string | number | null; stamp: { map: number; lines: Line[] } | null; day: string; year: string; head: string; hand: string; small: string[] };
export type Scene = MapScene | PhotoScene | EndScene;
export interface Film { look: LookId; maps: FilmMap[]; scenes: Scene[]; ms: number; /** drawn on every frame */ note: string; hidden: { stops: number; photos: number; line: boolean }; leftOut: { photos: number; videos: number; /** parts of the way that only the opening shows */ parts: number } }

// ───────────────────────── places on the ground, and on the screen
const RAD = Math.PI / 180, FAR = 1.5 * (FILM.tall - FILM.sky);
const world = (p: LonLat, z: number, lon: number): [number, number] => {
  const s = 512 * 2 ** z, y = Math.max(-85, Math.min(85, p[1])) * RAD, x = ((((p[0] - lon + 180) % 360) + 360) % 360) - 180 + lon;
  return [((x + 180) / 360) * s, ((1 - Math.log(Math.tan(y) + 1 / Math.cos(y)) / Math.PI) / 2) * s];
};
const groundAt = (zoom: number, first: LonLat): Ground => { const w = world(first, zoom, first[0]); return { zoom, origin: [Math.floor(w[0]), Math.floor(w[1])], lon: first[0], cells: [] }; };
export const onGround = (g: Ground, p: LonLat): [number, number] => { const w = world(p, g.zoom, g.lon); return [w[0] - g.origin[0], w[1] - g.origin[1]]; };
export const fromGround = (g: Ground, x: number, y: number): LonLat => { const s = 512 * 2 ** g.zoom, lon = ((x + g.origin[0]) / s) * 360 - 180; return [((((lon + 180) % 360) + 360) % 360) - 180, Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + g.origin[1])) / s))) / RAD]; };
/** The poster map's own sum for a leaning camera (core/chase.ts onScreen), from points on the ground. Null: behind the camera. */
export function onFilm(c: readonly number[], pitch: number, x: number, y: number): [number, number] | null {
  const b = c[3] * RAD, dx = (x - c[0]) * c[2], dy = (c[1] - y) * c[2], sx = dx * Math.cos(b) - dy * Math.sin(b), up = dx * Math.sin(b) + dy * Math.cos(b), depth = FAR + up * Math.sin(pitch * RAD);
  return depth < FAR * 0.1 ? null : [FILM.dp / 2 + (sx * FAR) / depth, FILM.eye - (up * Math.cos(pitch * RAD) * FAR) / depth];
}
/** …and back. */
export function toGround(c: readonly number[], pitch: number, px: number, py: number): [number, number] {
  const v = FILM.eye - py, up = (v * FAR) / (FAR * Math.cos(pitch * RAD) - v * Math.sin(pitch * RAD)), sx = ((px - FILM.dp / 2) * (FAR + up * Math.sin(pitch * RAD))) / FAR, b = c[3] * RAD;
  return [c[0] + (sx * Math.cos(b) + up * Math.sin(b)) / c[2], c[1] - (up * Math.cos(b) - sx * Math.sin(b)) / c[2]];
}
const LOOK_X = [0, 60, 120, 180, 240, 300, 360], LOOK_Y = [FILM.sky + 6, 184, 200, 225, 265, 330, 420, 530, FILM.tall];
/** The pictures of the ground that a camera needs on its way. */
function cover(g: Ground, cams: number[], pitch: number, add: (m: FilmMap) => number) {
  const seen = new Set<string>(), top = 512 * 2 ** g.zoom;
  for (let i = 0; i < cams.length + 20; i += 24) { const c = cams.slice(Math.min(i, cams.length - 4)).slice(0, 4); for (const px of LOOK_X) for (const py of LOOK_Y) seen.add(toGround(c, pitch, px, py).map((v) => Math.floor(v / FILM.cell)).join()); }
  for (const k of seen) {
    const [x, y] = k.split(',').map((v) => Number(v) * FILM.cell), mid = y + FILM.cell / 2 + g.origin[1];
    if (mid > 0 && mid < top) g.cells.push([add({ center: fromGround(g, x + FILM.cell / 2, y + FILM.cell / 2), zoom: g.zoom }), x, y]); // past the pole there is only paint
  }
}
/** A leaning look that holds all of these places between two heights on the screen. */
function* wholeView(pts: LonLat[], top: number, bottom: number): Steps<{ g: Ground; at: [number, number] }> {
  const v = viewOf(pts, { width: FILM.dp, height: FILM.tall - FILM.sky }, 20, 18)!;
  let zoom = Math.max(1, v.zoom - 0.8), at = v.center;
  for (let n = 0; n < 30; n++) {
    yield;
    const g = groundAt(zoom, at), cam = [...onGround(g, at), 1, 0], on = pts.map((p) => onFilm(cam, PITCH, ...onGround(g, p)));
    if (on.some((q) => !q)) { zoom -= 0.4; continue; }
    const xs = on.map((q) => q![0]), ys = on.map((q) => q![1]), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    const grow = Math.min((FILM.dp - 90) / Math.max(1, r - l), (bottom - top) / Math.max(1, b - t));
    at = fromGround(g, ...toGround(cam, PITCH, (l + r) / 2, Math.max(FILM.sky + 30, FILM.eye + ((t + b) / 2 - (top + bottom) / 2) * 0.8)));
    zoom = Math.max(1, Math.min(pts.length > 1 ? 18 : 14, zoom + Math.max(-0.8, Math.min(0.8, Math.log2(grow) * 0.7))));
  }
  const g = groundAt(zoom, at);
  return { g, at: onGround(g, at) };
}

const r2 = (n: number) => Math.round(n * 100) / 100, round = (n: number) => Math.round(n * 10) / 10, r4 = (n: number) => Math.round(n * 1e4) / 1e4;
/** The person's words stay on two lines of the picture. */
const words = (x: string | null | undefined, n = 60) => { const s = (x ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s; };
/** One or two big words for how somebody travelled: "Driving", never "4WD · Driving". */
export const filmWords = (mode: Mode, role: 'driver' | 'passenger') => { const w = howWords(mode, role); return w.includes(' · ') ? TRAVEL_LABEL[travelOf(mode, role)] : w; };
// ───────────────────────── calm movement
const EASE = 0.42;
/** Sets off gently, goes evenly and pulls up gently: neither the speed nor how it changes ever jumps. */
export const glide = (k: number): number => { const u = Math.max(0, Math.min(1, k)), v = 1 / (1 - EASE), up = (q: number) => v * EASE * (q ** 3 - q ** 4 / 2); return u < EASE ? up(u / EASE) : u > 1 - EASE ? 1 - up((1 - u) / EASE) : v * (u - EASE / 2); };
/** The film is planned before it is drawn, so the camera can also be evened out over the moments just before and after each frame. `ends`: it still starts and ends exactly where it did. */
function settle(cams: number[], step: number, which: number[], secs: number, ends = false) {
  const n = cams.length / step;
  for (const j of which) { const v = Array.from({ length: n }, (_, i) => cams[i * step + j]); for (let i = 0; i < n; i++) { const wide = Math.round(FILM.fps * secs), w = ends ? Math.min(i, n - 1 - i, wide) : wide; let sum = 0, all = 0; for (let d = -w; d <= w; d++) { const k = w + 1 - Math.abs(d); sum += v[Math.max(0, Math.min(n - 1, i + d))] * k; all += k; } cams[i * step + j] = r4(sum / all); } }
}
/** How far apart the street lamps stand in the picture. */
const FILM_APART = 84;
/** A choice for whoever watches: a small vehicle, or only a glowing dot; and whether the map may turn at all. */
export interface Motion { dot?: boolean; still?: boolean }
const spread = <X,>(all: X[], n: number): X[] => (all.length <= n ? all : Array.from({ length: n }, (_, i) => all[Math.round((i * (all.length - 1)) / Math.max(1, n - 1))]));
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

interface StopView { at: number; name: string; lonlat: LonLat | null; day: string; pic: { uri: string | number; credit: string; caption: string; still: boolean } | null }
/** A part of the way, really recorded. Each point's `o` is how far along it is, in metres. */
interface Run { leg: StoryLeg; pts: MovePoint[]; m: number; start: number | null; passing: { o: number; stop: StopView }[]; to: StopView | null; note: string }
type Flown = Extract<Item, { kind: 'flight' }>;

/** What a video is called until somebody chooses otherwise: never their trip's own name, which would go out unnoticed. */
export const FILM_TITLE = 'Took the long way';
/** Is there anything in it they named or wrote themselves? */
export const hasOwnWords = (legs: StoryLeg[], stops: StoryStop[]) => legs.some((l) => l.mode === 'flight' && !!l.to?.name) || stops.some((s) => !s.hidden && ((!!s.name && !s.id.startsWith('photos:')) || s.media.some((m) => !!m.caption)));
export const filmPlan = (...a: Parameters<typeof filmSteps>): Film | null => straight(filmSteps(...a));
/** The same with places to stop: for hours of driving, planning it is long (services/longTrip.ts). */
export function* filmSteps(tl: Timeline, o: { /** what they called the stops and wrote on photos goes in too: only if they said so */ ownWords?: boolean; title: string; hide: Hide; spots: LonLat[]; /** both sides of every long stop, found from all that was recorded (services/tripEnds.ts) */ stood?: LonLat[]; /** one of its trips stood somewhere, and where can't be told */ unsure?: boolean; /** this phone's own number (services/hideSecret.ts). With something to hide and none, there is no film */ secret: string | null; look: LookId; tz: string; locale?: string; distance: (m: number) => string; minutes: (ms: number) => string; demo?: boolean; motion?: Motion }): Steps<Film | null> {
  const look = lookOf(o.look), color = (l: StoryLeg) => look.travel[travelOf(l.mode, l.role)];
  const all = tl.items.flatMap((i) => (i.kind === 'move' ? i.pts.map((p) => p.p) : i.kind === 'flight' ? i.line : []));
  if (o.hide && (!o.secret || o.unsure)) return null;
  const hole = (s: LonLat): Zone => hideZone(s, o.hide, o.secret!), usual: Zone[] = o.hide ? o.spots.map(hole) : [];
  const stood = o.hide ? [...(o.stood ?? []), ...(yield* pausesSteps(tl.items.flatMap((i) => (i.kind === 'move' ? i.pts.map((x) => ({ t: x.t, p: x.p, acc: x.acc, part: i })) : []))))] : [];
  const zones: Zone[] = o.hide && all.length ? [hole(all[0]), hole(all[all.length - 1]), ...stood.map(hole), ...usual] : [], area = areaOf(zones);
  const near = (p: LonLat | null | undefined) => !!p && area.has(p);
  const hidden = { stops: 0, photos: 0, line: false }, leftOut = { photos: 0, videos: 0, parts: 0 };
  const day = (t: number | null, tz: string) => (t == null ? '' : dayLabel(dayAt(t, tz), o.locale)), title = words(o.title) || FILM_TITLE;

  // ——— the stops that may be shown
  // a stop that doesn't know its own place is still hidden with what is round it: by its time, and by where it falls in the story
  const nearest = (far: (at: number, t: number | null) => number): LonLat | null => {
    let best: LonLat | null = null, d = Infinity;
    for (const i of tl.items) if (i.kind === 'move') for (const p of i.pts) { const x = far(i.at + p.o, p.t); if (x < d) { d = x; best = p.p; } }
    return best;
  };
  const stops: StopView[] = [];
  let count = 0, photos = 0;
  for (const { at, stop } of tl.stops) {
    const p = stop.lonlat ?? nearest((x) => Math.abs(x - at)), then = stop.lonlat || stop.start == null ? null : nearest((_, t) => (t == null ? Infinity : Math.abs(t - stop.start!))), pics = stop.media.filter((m) => !m.missing);
    if (near(p) || near(then)) { hidden.stops++; hidden.photos += pics.length; continue; }
    const card = stop.id.startsWith('photos:'); // the photos of a whole journey: nowhere in particular
    if (!card) count++;
    leftOut.videos += pics.filter((m) => m.kind === 'video').length; photos += pics.filter((m) => m.kind === 'photo').length;
    yield;
    // nothing is fetched for a video, so a picture kept on the web isn't in it. A real photo before a still.
    const x = pics.map((m) => ({ m, uri: m.kind === 'video' ? m.poster : m.uri })).filter((q): q is { m: Media; uri: string | number } => q.uri != null && (typeof q.uri === 'number' || !/^https?:/.test(q.uri))).sort((a, b) => Number(a.m.kind === 'video') - Number(b.m.kind === 'video'))[0];
    stops.push({ at, name: o.ownWords ? words(stop.name, 40) : '', lonlat: card ? null : p, day: day(stop.start, stop.tz), pic: x ? { uri: x.uri, still: x.m.kind === 'video', credit: [x.m.kind === 'video' ? 'A still from a video' : '', x.m.credit ?? ''].filter(Boolean).join(' · '), caption: o.ownWords ? words(x.m.caption, 80) : '' } : null });
  }
  const chosen = new Set(spread(stops.filter((s) => s.pic), 3)), standing = [...chosen].filter((s) => s.lonlat);
  leftOut.photos = photos - [...chosen].filter((s) => !s.pic!.still).length;

  // ——— the parts of the way, joined up wherever nothing breaks them
  type Bit = { at: number; run?: Run; stop?: StopView; flight?: Flown; note?: string };
  const bits: Bit[] = [];
  // cut where something is hidden, then each cut road begins and ends at a turn, as on a postcard
  const parts: Stretch<MovePoint[]>[] = [], whose = new Map<MovePoint, Extract<Item, { kind: 'move' }>>();
  for (const it of tl.items) if (it.kind === 'move') {
    let run: MovePoint[] = [], from = false, n = 0;
    const end = (to: boolean) => { if (run.length > 1) parts.push({ line: run, from, to }); run = []; from = to; };
    for (const p of it.pts) { if (++n % 50 === 0) yield; if (near(p.p)) { hidden.line = true; end(true); from = true; continue; } if (run.length && haversine(run[run.length - 1].p, p.p) > JOIN_M) end(false); whose.set(p, it); run.push(p); }
    end(false);
  }
  const shown = yield* turnedBy(parts, function* (l): Steps<MovePoint[] | null> {
    const plain = yield* simplifySteps(l.map((x) => x.p), 15), m = turnAt(plain);
    if (!m) return m == null ? null : l;
    // the recorded position nearest after that place, on the piece of the plainer line it is on
    const [at, next] = onFrom(plain, m), before = plain[plain.indexOf(next) - 1], k = Math.cos((at[1] * Math.PI) / 180) ** 2, on = (p: LonLat) => (p[0] - at[0]) * (next[0] - before[0]) * k + (p[1] - at[1]) * (next[1] - before[1]);
    let a = l.findIndex((x) => x.p === before);
    while (a < l.length && l[a].p !== next && on(l[a].p) < 0) a++;
    return l.slice(a);
  });
  for (const run of shown) if (run.length > 1) { const it = whose.get(run[0])!; bits.push({ at: it.at + run[0].o, run: { leg: it.leg, pts: run, m: 0, start: run[0].t ?? it.start, passing: [], to: null, note: '' } }); }
  for (const it of tl.items) {
    if (it.kind === 'move') continue;
    if (it.kind === 'flight') {
      // a trip often starts or ends at an airport, which is nobody's home: only one beside a usual place is left out
      if (o.spots.some((s, i) => usual[i] && [it.line[0], it.line[it.line.length - 1]].some((p) => haversine(s, p) < usual[i].r))) { hidden.line = true; continue; }
      bits.push({ at: it.at, flight: it });
    } else if (it.why === 'lost' || it.why === 'paused' || it.why === 'hand') {
      if (near(it.from) || near(it.to) || (it.why !== 'hand' && (it.ms ?? 0) < 60_000)) continue;
      const long = it.ms ? ` for ${o.minutes(it.ms)}` : '';
      bits.push({ at: it.at, note: it.why === 'hand' ? `${filmWords(it.leg.mode, it.leg.role)}: entered by hand, no route recorded` : it.why === 'paused' ? `Recording was paused${long}` : `Nothing was recorded${long}` });
    }
  }
  for (const s of stops) bits.push({ at: s.at - 0.001, stop: s }); // before the way that sets off from it
  bits.sort((a, b) => a.at - b.at);
  type Beat = { run?: Run; photo?: StopView; flight?: Flown; notes: string[] };
  const beats: Beat[] = [], tail: string[] = [];
  let notes: string[] = [], last: Run | null = null;
  const take = () => { const n = notes; notes = []; return n; };
  for (const b of bits) {
    if (b.note) { notes.push(b.note); last = null; }
    else if (b.flight) { beats.push({ flight: b.flight, notes: take() }); last = null; }
    else if (b.stop) {
      if (chosen.has(b.stop)) { if (last) last.to = b.stop; beats.push({ photo: b.stop, notes: take() }); last = null; }
      else if (last && b.stop.name && b.stop.lonlat) last.passing.push({ o: last.m, stop: b.stop });
    } else if (b.run) {
      const r = b.run, tip: LonLat | undefined = last?.pts[last.pts.length - 1].p;
      const into: Run = last && tip && last.leg.mode === r.leg.mode && last.leg.role === r.leg.role && haversine(tip, r.pts[0].p) < 150 ? last : { ...r, pts: [] };
      let n = 0;
      for (const p of r.pts) { if (++n % A_FEW === 0) yield; const q = into.pts[into.pts.length - 1]; if (q) into.m += haversine(q.p, p.p); into.pts.push({ ...p, o: into.m }); }
      if (into !== last) { beats.push({ run: into, notes: take() }); last = into; }
    }
  }
  tail.push(...notes);
  const runs = beats.flatMap((b) => (b.run && b.run.m > 0 ? [b.run] : [])), flights = beats.flatMap((b) => (b.flight ? [b.flight] : [])), meters = runs.reduce((s, r) => s + r.m, 0);
  // each way as it is drawn: nothing in the picture is smaller than this. Once, however many views of it there are
  const plain = new Map<Run, LonLat[]>();
  for (const r of runs) plain.set(r, yield* simplifySteps(r.pts.map((p) => p.p), Math.max(1, meters / 6_000)));
  const whole = [...runs.flatMap((r) => plain.get(r)!), ...flights.flatMap((f) => f.line), ...standing.map((s) => s.lonlat!)];
  if (!runs.length && !flights.length && !chosen.size) return null;

  // ——— which of them get their moment: the way to each photo first, then the longest
  const worth = (r: Run) => (r.to ? 2 : 1) * Math.sqrt(r.m), kept = new Set([...runs].sort((a, b) => worth(b) - worth(a)).slice(0, 3)), fly = new Set(spread(flights, 1));
  leftOut.parts = runs.length - kept.size + flights.length - fly.size;
  // what wasn't recorded is said with the next thing that is shown
  let carry: string[] = [];
  const saying = new Map<Beat, string>(), said = (n: string[]) => (n.length > 1 ? `${n[0]}, and ${n.length - 1} more ${n.length === 2 ? 'gap' : 'gaps'}` : n[0] ?? '');
  for (const b of beats) { carry.push(...b.notes); if (b.photo || (b.run && kept.has(b.run)) || (b.flight && fly.has(b.flight))) { saying.set(b, said(carry)); carry = []; } }
  const left = said([...carry, ...tail]);
  const credits = [...new Set([...chosen].map((s) => s.pic!.credit.replace(/^A still from a video( · )?/, '')).filter(Boolean))];
  const T = { title: 3_200, photo: 2_800, flight: 3_600, end: 4_600 + credits.length * 250 };
  const room = FILM.most - T.title - T.end - chosen.size * T.photo - fly.size * T.flight, moving = kept.size ? Math.max(kept.size * 3_000, Math.min(room, 4_000 + kept.size * 5_000 + [...kept].reduce((n, r) => n + r.passing.length, 0) * 1_400 + (kept.size === 1 && !chosen.size && [...kept][0].m > 40_000 ? 6_000 : 0))) : 0;
  const share = [...kept].reduce((s, r) => s + Math.sqrt(r.m), 0) || 1, long = new Map([...kept].map((r) => [r, Math.floor(2_600 + ((moving - kept.size * 2_600) * Math.sqrt(r.m)) / share)]));
  const days = [...new Set(tl.items.map((i) => day(i.start, i.leg.startTz)).filter(Boolean))], firstDay = tl.items.find((i) => i.start != null), stampDay = firstDay ? dayAt(firstDay.start!, firstDay.leg.startTz).split('-') : null;

  const still = !!o.motion?.still;
  // ——— the scenes; further out if it would take too many pictures of the ground
  const paths = new Map<Run, ChasePath>(), drawn: LonLat[][] = [];
  for (const i of tl.items) if (i.kind === 'move' && i.pts.length > 1) drawn.push((yield* pathSteps(i)).line);
  const make = function* (closer: number): Steps<{ maps: FilmMap[]; scenes: Scene[] }> {
    const maps: FilmMap[] = [], add = (m: FilmMap) => maps.push(m) - 1, scenes: Scene[] = [];
    const draw = (g: Ground, l: LonLat[]) => l.flatMap((p) => onGround(g, p).map(round));
    const pin = (g: Ground, s: StopView, photo = true): Pin => { const [x, y] = onGround(g, s.lonlat!); return { x: round(x), y: round(y), name: s.name, uri: photo ? s.pic?.uri ?? null : null }; };
    const way = (r: Run, g: Ground): Line => ({ pts: draw(g, plain.get(r)!), color: color(r.leg), dashed: false });
    const lines = (g: Ground): Line[] => [...runs.map((r) => way(r, g)), ...flights.map((f): Line => ({ pts: draw(g, f.line), color: look.travel.flying, dashed: true }))];

    // the opening: the whole way draws itself while the camera comes in. The end lies on the same view
    const w = whole.length ? yield* wholeView(whole, 285, 560) : null;
    let endCams: number[] = [];
    if (w) {
      const cams = Array.from({ length: 77 }, (_, i) => { const k = glide(i / 76); return [round(w.at[0]), round(w.at[1]), r4(0.9 + 0.1 * k), still ? 0 : r4(-5 * (1 - k))]; }).flat();
      endCams = [...cams.slice(-4), ...cams.slice(-4, -2), 1.03, still ? 0 : 2];
      cover(w.g, [...cams, ...endCams], PITCH, add);
      scenes.push({ kind: 'map', ms: T.title, ground: w.g, cams, pitch: PITCH, lines: lines(w.g), title: true, run: null, pins: standing.map((s) => pin(w.g, s)), says: [{ from: 0, head: title, sub: days.length > 1 ? `${days[0]} to ${days[days.length - 1]}` : days[0] ?? '' }] });
    }
    let shownDay = '';
    const been: StopView[] = []; // photos stand where they have been, and where they are going next
    for (const b of beats) {
      const note = saying.get(b) ?? '';
      if (b.run && long.has(b.run)) {
        const r = b.run, whole = long.get(r)!, foot = r.leg.mode === 'walk', path = paths.get(r) ?? (yield* pathSteps({ kind: 'move', at: 0, len: r.m, leg: r.leg, start: r.start, end: null, pts: r.pts })), small = isSmall(path);
        paths.set(r, path);
        // unhurried: a long way is not raced through. It has one to three moments along it, one fading into the next, and the last is always where it ends
        const hold = 350, lat = r.pts[0].p[1], most = (ms: number) => (FILM.pace * ((ms - hold) / 1000) * (1 - EASE)) / closer * (foot ? 12 : FILM.wide), parts = r.m > most(whole) * 1.3 ? Math.max(1, Math.min(3, Math.floor(whole / 6_500))) : 1;
        for (let part = 0; part < parts; part++) {
        const ms = Math.floor(whole / parts), secs = (ms - hold) / 1000, points = (FILM.pace * secs * (1 - EASE)) / closer, zoomOf = (mpp: number) => Math.log2(metresPerPx(0, lat) / mpp);
        const mpp = Math.max(foot ? 0.35 : 2.4, Math.min(foot ? 12 : FILM.wide, r.m / points)), shown = small ? r.m : Math.min(r.m, mpp * points), start = parts > 1 ? ((r.m - shown) * part) / (parts - 1) : r.m - shown;
        const zoom = small ? chaseZoom(path, 2, FILM.dp) : zoomOf(mpp), pitch = small ? PITCH_SMALL : PITCH, perSec = small ? r.m / secs : mpp * FILM.pace;
        const mppOf = metresPerPx(zoom, lat); // metres a point, as shown
        const g = groundAt(zoom, r.pts[0].p), n = Math.max(2, Math.round((ms / 1000) * FILM.fps)), dt = 1000 / FILM.fps, cams: number[] = [], go: number[] = [], face: number[] = [], spot: number[] = [];
        let cam: Turn = { deg: still || small ? 0 : longWay(path, start, zoom) ?? 0, rate: 0 }, look: Turn | null = null;
        for (let i = 0; i <= n; i++) {
          if (i % 10 === 0) yield;
          const m = start + glide((i * dt) / (secs * 1000)) * shown;
          if (i && !still && !small) cam = turnTo(cam, (n - i) * dt < 2_200 ? null : longWay(path, m, zoom), dt, CAMERA); // it has stopped turning by the time they stop
          const facing = nearWay(path, m, zoom);
          look = look ? turnTo(look, facing, dt, CAR) : { deg: facing ?? cam.deg, rate: 0 };
          const c = onGround(g, small ? path.mid : calmPlace(path, m, perSec * 1.6));
          cams.push(r4(c[0]), r4(c[1]), 1, r4(cam.deg)); go.push(Math.round((m / r.m) * 1e6) / 1e6); face.push(r4(look.deg));
          const at = onGround(g, glidePlace(path, m, zoom)); spot.push(r4(at[0]), r4(at[1]));
        }
        settle(cams, 4, [0, 1], 0.8, true); settle(cams, 4, [3], 0.8); settle(face, 1, [0], 0.4); settle(spot, 2, [0, 1], 0.15, true);
        cover(g, cams, pitch, add);
        // street lamps, each on as they reach it; and a walk leaves footprints. Only along the way as shown, and never one inside a hidden circle
        const lit = (yield* lampsSteps(path, mppOf, [...r.passing.map((p) => p.stop), ...standing].flatMap((s) => (s.lonlat ? [s.lonlat] : [])), { step: mppOf * FILM_APART, from: start - mppOf * 320, to: start + shown + mppOf * FILM_APART * AHEAD, lines: drawn })).filter((l) => !near(l.p)).flatMap((l) => [...onGround(g, l.p).map(r2), Math.round((l.m / r.m) * 1e6) / 1e6, r2(l.over)]);
        const feet: number[] = [];
        if (foot) for (let m = Math.max(0, start - mppOf * 320), step = mppOf * 15; m <= start + shown; m += step) feet.push(...onGround(g, placeAt(path, m)).map(r2), Math.round((m / r.m) * 1e6) / 1e6, r2(bearing(placeAt(path, m - step / 2), placeAt(path, m + step / 2))));
        const every = Math.max(1, Math.ceil(r.pts.length / 1500)), some = r.pts.filter((_, i) => i % every === 0 || i === r.pts.length - 1), d = day(r.start, r.leg.startTz);
        // words only when there is something to say: where they are heading, how they travel when it isn't by car, or a place going by
        const how = filmWords(r.leg.mode, r.leg.role), going = r.to?.name ? `To ${r.to.name}` : how === TRAVEL_LABEL.driving || how === TRAVEL_LABEL.passenger ? '' : how;
        const says = part ? [{ from: 0, head: '', sub: '' }] : [{ from: 0, head: going, sub: [going !== how && r.to?.name && how !== TRAVEL_LABEL.driving && how !== TRAVEL_LABEL.passenger ? how : '', note || (d !== shownDay && days.length > 1 ? d : '')].filter(Boolean).join('. ') }];
        const when = (m: number) => { const i = go.findIndex((x) => x * r.m >= m); return i < 0 ? ms : Math.round(i * dt); };
        shownDay = d;
        for (const p of r.passing) { if (p.o < start || p.o > start + shown) continue; const t = Math.max(says[says.length - 1].from + 1_500, when(p.o) - 700); if (t < ms - 1_300) says.push({ from: t, head: p.stop.name, sub: '' }); }
        // said once, for long enough to read, and then the view has the screen to itself
        for (let i = says.length - 1; i >= 0; i--) if ((says[i].head || says[i].sub) && (says[i + 1]?.from ?? ms) - says[i].from > 4_200) says.splice(i + 1, 0, { from: says[i].from + 3_400, head: '', sub: '' });
        scenes.push({ kind: 'map', ms, ground: g, cams, pitch, lines: runs.slice(0, runs.indexOf(r)).map((x) => way(x, g)), title: false, says,
          run: { pts: some.flatMap((p) => [...onGround(g, p.p).map(r2), Math.round((p.o / r.m) * 1e6) / 1e6]), color: color(r.leg), dashed: false, sprite: o.motion?.dot ? null : MODE_INFO[r.leg.mode].sprite, dot: !!o.motion?.dot, foot, go, face, spot, lamps: lit, glow: still ? 0 : (mppOf * 14) / r.m, ...(foot ? { feet } : {}) }, pins: [...r.passing.map((p) => pin(g, p.stop, false)), ...[...been, ...(r.to?.lonlat ? [r.to] : [])].map((s) => pin(g, s))] });
        }
      } else if (b.flight && fly.has(b.flight)) {
        const f = b.flight, { g, at } = yield* wholeView(f.line, 235, 470), cams = [...at.map(round), 0.96, still ? 0 : -2, ...at.map(round), 1, still ? 0 : 2], n = f.line.length - 1, steps = Math.round((T.flight / 1000) * FILM.fps);
        cover(g, cams, PITCH, add);
        scenes.push({ kind: 'map', ms: T.flight, ground: g, cams, pitch: PITCH, lines: [], title: false, pins: [], run: { pts: f.line.flatMap((p, i) => [...onGround(g, p).map(round), r4(i / n)]), color: look.travel.flying, dashed: true, sprite: null, dot: false, foot: false, go: Array.from({ length: steps + 1 }, (_, i) => r4(glide((i / steps) / 0.9))), face: [] },
          says: [{ from: 0, head: words(o.ownWords && f.leg.to?.name ? `Flying to ${f.leg.to.name}` : 'Flying', 34), sub: ['An illustration of the flight, not a track', note].filter(Boolean).join('. ') }] });
      } else if (b.photo) {
        const s = b.photo, before = scenes[scenes.length - 1];
        if (s.lonlat) been.push(s);
        let from: [number, number] | null = null; // it opens out from where it stands, when that is in view
        if (s.lonlat && before?.kind === 'map' && !before.title) { const q = onFilm(before.cams.slice(-4), before.pitch, ...onGround(before.ground, s.lonlat)); if (q && q[0] > -20 && q[0] < FILM.dp + 20 && q[1] > FILM.sky && q[1] < FILM.tall + 20) from = [round(q[0]), round(q[1] - 60)]; }
        scenes.push({ kind: 'photo', ms: T.photo, uri: s.pic!.uri, head: s.name || s.pic!.caption || s.day, sub: note || (s.name ? s.pic!.caption : ''), credit: s.pic!.credit, from });
      }
    }
    // the end: a postcard to keep, with the trip's own map as its stamp
    const best = [...chosen].filter((s) => !s.pic!.still).pop() ?? null, v = whole.length ? viewOf(whole, { width: 300, height: 360 }, 34, whole.length > 1 ? 17 : 14) : null;
    let stamp: EndScene['stamp'] = null;
    if (v) { const g = groundAt(v.zoom, v.center), c = onGround(g, v.center), size = FILM.cell + 2 * FILM.bleed; stamp = { map: add({ center: v.center, zoom: v.zoom }), lines: lines(g).map((l) => ({ ...l, pts: l.pts.map((x, i) => r4((x - c[i % 2]) / size + 0.5)) })) }; }
    const hand = [meters >= 50 ? o.distance(meters) : '', count ? `${count} ${count === 1 ? 'stop' : 'stops'}` : ''].filter(Boolean).join(', ');
    scenes.push({ kind: 'end', ms: T.end, ground: w?.g ?? null, cams: endCams, pitch: PITCH, lines: w ? lines(w.g) : [], uri: best?.pic!.uri ?? null, stamp, day: stampDay ? `${Number(stampDay[2])} ${MONTHS[Number(stampDay[1]) - 1]}` : '', year: stampDay?.[0] ?? '', head: title, hand,
      small: [left, credits.length ? `Photos (cropped, words added): ${credits.map((c) => c.replace(/^Photos?: /, '')).join('; ')}` : '', MAP_CREDIT].filter(Boolean) });
    return { maps, scenes };
  };
  let closer = 1, made = yield* make(closer);
  while (made.maps.length > FILM.pictures && closer > 0.3) made = yield* make((closer *= 0.8));
  return { look: o.look, ...made, ms: made.scenes.reduce((s, x) => s + x.ms, 0), note: o.demo ? 'Made up for testing. Not a real trip.' : '', hidden, leftOut };
}
