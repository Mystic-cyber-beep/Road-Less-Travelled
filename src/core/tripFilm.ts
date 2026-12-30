import { LonLat, haversine } from './geo';
import { Media, Mode, MODE_INFO, StorySprite, Timeline, howWords, viewOf } from './tripStory';
import { dayAt, dayLabel } from './tripTime';

/**
 * A trip story as a short video file, planned here and drawn by the phone itself (modules/rlt-film). Pure.
 *
 * What it promises:
 *  - places near where the story starts and ends, and near where the person often starts or finishes, are left out unless they say otherwise:
 *    the line, the stops and the photos there. The hidden circle isn't centred on the door, so its middle gives nothing away;
 *  - no clock times, no journey names and no addresses: only the title, the names given to stops, and the day;
 *  - a break in the recording is said, never drawn across; a flight is called an illustration;
 *  - every photo keeps its credit, on the picture and at the end, and the map keeps its own.
 */
export const FILM = { w: 720, h: 1280, fps: 24, dp: 360, tall: 640 } as const;
export const HIDE_CHOICES = [500, 1000, 2000, 0] as const;
export type Hide = (typeof HIDE_CHOICES)[number];
export const MAP_CREDIT = 'Map: OpenFreeMap © OpenMapTiles, data from OpenStreetMap';

export interface FilmMap { center: LonLat; zoom: number }
/** `line`: x, y (on the 360 × 640 picture) and how far through the scene, 0 to 1, over and over */
export type Scene =
  | { kind: 'title' | 'say'; ms: number; map: number; head: string; sub: string; at?: [number, number] }
  | { kind: 'move'; ms: number; map: number; line: number[]; color: string; dashed: boolean; sprite: StorySprite | null; head: string; sub: string }
  | { kind: 'photo'; ms: number; uri: string | number; head: string; sub: string; credit: string }
  | { kind: 'end'; ms: number; head: string; lines: string[] };
export interface Film { maps: FilmMap[]; scenes: Scene[]; ms: number; /** drawn on every frame */ note: string; hidden: { stops: number; photos: number; line: boolean }; leftOut: { photos: number; videos: number } }

interface Zone { c: LonLat; r: number }
/** A circle that surely covers `r` metres round the spot, but isn't centred on it. The same spot always gets the same circle, so two videos can't be compared to find it. */
export function hideZone(spot: LonLat, r: number): Zone {
  const seed = Math.abs(Math.sin(Math.round(spot[0] * 300) * 12.9898 + Math.round(spot[1] * 300) * 78.233) * 43758.5453) % 1, a = seed * 2 * Math.PI, off = r * 0.4;
  return { c: [spot[0] + (off * Math.sin(a)) / (111_195 * Math.max(0.05, Math.cos((spot[1] * Math.PI) / 180))), spot[1] + (off * Math.cos(a)) / 111_195], r: r * 1.4 };
}

const world = (p: LonLat, z: number) => { const s = 512 * 2 ** z, y = Math.max(-85, Math.min(85, p[1])) * (Math.PI / 180); return [((p[0] + 180) / 360) * s, ((1 - Math.log(Math.tan(y) + 1 / Math.cos(y)) / Math.PI) / 2) * s]; };
/** Where a place falls on a map picture. */
export function onMap(m: FilmMap, p: LonLat): [number, number] {
  const s = 512 * 2 ** m.zoom, a = world(m.center, m.zoom), b = world(p, m.zoom);
  let dx = b[0] - a[0];
  if (dx > s / 2) dx -= s; else if (dx < -s / 2) dx += s;
  return [FILM.dp / 2 + dx, FILM.tall / 2 + b[1] - a[1]];
}
const round = (n: number) => Math.round(n * 10) / 10;
/** The person's words stay on two lines of the picture. */
const words = (x: string | null | undefined, n = 60) => { const s = (x ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s; };

export function filmPlan(tl: Timeline, o: { title: string; hide: Hide; spots: LonLat[]; tz: string; locale?: string; color: (mode: Mode, role: 'driver' | 'passenger') => string; distance: (m: number) => string; minutes: (ms: number) => string; demo?: boolean }): Film | null {
  const all = tl.items.flatMap((i) => (i.kind === 'move' ? i.pts.map((p) => p.p) : i.kind === 'flight' ? i.line : []));
  const zones: Zone[] = o.hide && all.length ? [all[0], all[all.length - 1], ...o.spots].map((s) => hideZone(s, o.hide)) : [];
  const near = (p: LonLat | null | undefined) => !!p && zones.some((z) => haversine(z.c, p) < z.r);
  const hidden = { stops: 0, photos: 0, line: false }, leftOut = { photos: 0, videos: 0 }, maps: FilmMap[] = [], scenes: Scene[] = [], credits: string[] = [];
  let meters = 0, shownStops = 0, photos = 0;

  // one picture of the map does for everything it already shows closely enough
  const mapFor = (pts: LonLat[]): number => {
    const v = viewOf(pts, { width: FILM.dp, height: FILM.tall - 210 }, 44, pts.length > 2 ? 16.5 : 14)!, last = maps[maps.length - 1];
    if (last && (pts.length < 3 || v.zoom - last.zoom < 0.9) && pts.every((p) => { const [x, y] = onMap(last, p); return x > 24 && x < FILM.dp - 24 && y > 96 && y < FILM.tall - 110; })) return maps.length - 1;
    return maps.push({ center: v.center, zoom: Math.round(v.zoom * 100) / 100 }) - 1;
  };
  const day = (t: number | null, tz: string) => (t == null ? '' : dayLabel(dayAt(t, tz), o.locale));

  type Bit = { at: number; add: () => void };
  const bits: Bit[] = [];
  const played = tl.items.reduce((s, i) => s + (i.kind === 'move' ? Math.sqrt(i.len) : 0), 0) || 1, total = Math.max(9_000, Math.min(45_000, 6_000 + tl.total / 60));
  for (const it of tl.items) {
    const { leg } = it, color = o.color(leg.mode, leg.role), sub = day(it.start, leg.startTz), sprite = MODE_INFO[leg.mode].sprite;
    if (it.kind === 'move') {
      const runs: (typeof it.pts)[] = [];
      let run: typeof it.pts = [];
      for (const p of it.pts) { if (near(p.p)) { hidden.line = true; if (run.length) runs.push(run); run = []; } else run.push(p); }
      if (run.length) runs.push(run);
      for (const r of runs.filter((x) => x.length > 1)) bits.push({ at: it.at + r[0].o, add: () => {
        const map = mapFor(r.map((p) => p.p)), a = r[0].o, len = r[r.length - 1].o - a || 1, every = Math.max(1, Math.ceil(r.length / 400));
        for (let i = 1; i < r.length; i++) meters += haversine(r[i - 1].p, r[i].p);
        const line = r.filter((_, i) => i % every === 0 || i === r.length - 1).flatMap((p) => [...onMap(maps[map], p.p).map(round), Math.round(((p.o - a) / len) * 1e4) / 1e4]);
        scenes.push({ kind: 'move', ms: Math.round(Math.max(2_500, Math.min(12_000, (total * Math.sqrt(it.len) * (len / it.len)) / played))), map, line, color, dashed: false, sprite, head: howWords(leg.mode, leg.role), sub });
      } });
    } else if (it.kind === 'flight') {
      // a trip often starts or ends at an airport, which is nobody's home: only one beside a usual place is left out
      if (o.hide && o.spots.some((s) => [it.line[0], it.line[it.line.length - 1]].some((p) => haversine(s, p) < hideZone(s, o.hide).r))) { hidden.line = true; continue; }
      bits.push({ at: it.at, add: () => {
        const map = mapFor(it.line), n = it.line.length - 1;
        scenes.push({ kind: 'move', ms: 4_000, map, line: it.line.flatMap((p, i) => [...onMap(maps[map], p).map(round), i / n]), color, dashed: true, sprite: null, head: words(`${leg.from?.name ?? ''} to ${leg.to?.name ?? ''}`), sub: 'Flight: an illustration, not a track' });
      } });
    } else if (it.why === 'lost' || it.why === 'paused' || it.why === 'hand') {
      if (near(it.from) || near(it.to) || (it.why !== 'hand' && (it.ms ?? 0) < 60_000)) continue;
      const spots = [it.from, it.to].filter((x): x is LonLat => !!x);
      bits.push({ at: it.at, add: () => {
        const map = spots.length ? mapFor(spots) : maps.length - 1;
        if (map >= 0) scenes.push({ kind: 'say', ms: 1_600, map, head: it.why === 'hand' ? howWords(leg.mode, leg.role) : it.why === 'paused' ? 'Recording paused' : 'Nothing recorded here', sub: it.why === 'hand' ? 'Entered by hand: no route recorded' : it.ms ? `for ${o.minutes(it.ms)}` : '' });
      } });
    }
  }
  // a stop that doesn't know its own place is still hidden with what is round it: by its time, and by where it falls in the story
  const nearest = (far: (at: number, t: number | null) => number): LonLat | null => {
    let best: LonLat | null = null, d = Infinity;
    for (const i of tl.items) if (i.kind === 'move') for (const p of i.pts) { const x = far(i.at + p.o, p.t); if (x < d) { d = x; best = p.p; } }
    return best;
  };
  for (const { at, stop } of tl.stops) {
    const p = stop.lonlat ?? nearest((x) => Math.abs(x - at)), then = stop.lonlat || stop.start == null ? null : nearest((_, t) => (t == null ? Infinity : Math.abs(t - stop.start!))), pics = stop.media.filter((m) => !m.missing);
    if (near(p) || near(then)) { hidden.stops++; hidden.photos += pics.length; continue; }
    const show = pics.map((m) => ({ m, uri: m.kind === 'video' ? m.poster : m.uri })).filter((x): x is { m: Media; uri: string | number } => x.uri != null), here = show.filter((x) => typeof x.uri === 'number' || !/^https?:/.test(x.uri)); // nothing is fetched for a video
    leftOut.videos += pics.filter((m) => m.kind === 'video').length;
    const some = here.slice(0, Math.max(0, Math.min(4, 30 - photos)));
    leftOut.photos += show.filter((x) => x.m.kind === 'photo' && !some.includes(x)).length; photos += some.length;
    const card = stop.id.startsWith('photos:'); // the photos of a whole journey: nowhere in particular
    if (!card) shownStops++;
    if (!some.length && (!stop.name || card)) continue;
    bits.push({ at: at + 0.001, add: () => {
      const head = words(stop.name ?? 'A stop'), sub = day(stop.start, stop.tz);
      if (p && !card) { const map = mapFor([p]); scenes.push({ kind: 'say', ms: some.length ? 1_300 : 2_200, map, head, sub, at: onMap(maps[map], p).map(round) as [number, number] }); }
      for (const { m, uri } of some) {
        if (m.credit && !credits.includes(m.credit)) credits.push(m.credit);
        scenes.push({ kind: 'photo', ms: some.length > 2 ? 2_000 : 2_800, uri, head, sub: words(m.caption, 90), credit: [m.kind === 'video' ? 'A still from a video' : '', m.credit ?? ''].filter(Boolean).join(' · ') });
      }
    } });
  }
  bits.sort((a, b) => a.at - b.at).forEach((b) => b.add());
  if (!maps.length || !scenes.some((s) => s.kind === 'move' || s.kind === 'photo')) return null;

  const at = scenes.find((s): s is Extract<Scene, { map: number }> => 'map' in s)!.map, days = [...new Set(tl.items.map((i) => day(i.start, i.leg.startTz)).filter(Boolean))];
  scenes.unshift({ kind: 'title', ms: 2_200, map: at, head: words(o.title) || 'A day out', sub: days.length > 1 ? `${days[0]} to ${days[days.length - 1]}` : days[0] ?? '' });
  const summary = [meters >= 50 ? `${o.distance(meters)} shown` : '', shownStops ? `${shownStops} ${shownStops === 1 ? 'stop' : 'stops'}` : ''].filter(Boolean).join(' · ');
  scenes.push({ kind: 'end', ms: 2_600 + Math.min(4_000, credits.length * 500), head: 'Road Less Travelled', lines: [summary, ...(credits.length ? ['Photos', ...credits] : []), MAP_CREDIT].filter(Boolean) });
  return { maps, scenes, ms: scenes.reduce((s, x) => s + x.ms, 0), note: o.demo ? 'Made up for testing. Not a real trip.' : '', hidden, leftOut };
}
