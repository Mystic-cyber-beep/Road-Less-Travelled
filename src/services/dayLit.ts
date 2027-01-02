import type { Steps } from '../core/bySteps';
import { A_FEW } from '../core/bySteps';
import { LonLat, simplifySteps } from '../core/geo';
import { Day, keptLine } from '../core/journeyDays';
import { lampSteps } from '../core/lamp';
import { MARKS_FROM, printsSteps } from '../core/stillStreet';
import { Placed, Room, roomSteps } from '../core/spotMap';
import { onForget } from '../state/forget';
import { inSteps } from './pauses';
import { frameOf, tripLines } from './placeMaps';

/** One day lit up, ready to draw: where its map sits, its lines as drawings, and its lamps. */
export interface LitDay { frame: Placed; /** where its map has no names */ room: Room; drives: string; walks: string; /** footprints along the walks, and whether road paint can be seen: only from close enough */ prints: string; close: boolean; lamps: { x: number; y: number; lean: 1 | -1 }[] }
type Dots = [number, number][];

/** Thinned to what the picture can show, framed, drawn and given its lamps, with a place to stop all the way. Null: nothing was kept of it. */
export function* litSteps(drives: LonLat[][], walks: LonLat[][], w: number, h: number, big: boolean): Steps<LitDay | null> {
  let W = Infinity, E = -Infinity, S = Infinity, N = -Infinity, n = 0;
  for (const l of [...drives, ...walks]) for (const [x, y] of l) { if (x < W) W = x; if (x > E) E = x; if (y < S) S = y; if (y > N) N = y; if (!(++n % A_FEW)) yield; }
  if (!n) return null;
  const across = Math.max(N - S, (E - W) * Math.cos(((N + S) / 2) * (Math.PI / 180))) * 111_320, thin = Math.max(3, (across / w) * 0.6);
  const thinned: LonLat[][][] = [[], []];
  for (const [i, ls] of [drives, walks].entries()) for (const l of ls) { const x = yield* simplifySteps(l, thin); if (x.length > 1) thinned[i].push(x); yield; }
  if (!thinned[0].length && !thinned[1].length) return null;
  const f = frameOf([[W, S], [E, N]], w, h, big ? 46 : Math.min(34, h * 0.24));
  yield;
  const drawn = ['', ''], all: { px: Dots; long: number }[] = [], onFoot: Dots[] = [];
  for (const i of [0, 1]) for (const l of thinned[i]) {
    const px: Dots = []; let d = '', long = 0;
    for (const p of l) {
      const [x, y] = f.at(p), was = px[px.length - 1];
      if (was) long += Math.hypot(x - was[0], y - was[1]);
      d += `${was ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`; px.push([x, y]);
      if (!(px.length % A_FEW)) yield;
    }
    drawn[i] += d; all.push({ px, long }); if (i) onFoot.push(px); yield;
  }
  const lamps: LitDay['lamps'] = [], most = big ? 16 : 8, apart = big ? 40 : 34, lines = all.map((x) => x.px);
  for (const { px } of all.sort((a, b) => b.long - a.long).slice(0, 10)) {
    if (lamps.length >= most) break;
    for (const s of yield* lampSteps(px, { most: 10, apart, off: 9, lines, tall: big ? 30 : 24, half: 4 })) if (lamps.length < most && s.y > 34 && s.x > 12 && s.x < w - 12 && !lamps.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < apart)) lamps.push({ x: s.x, y: s.y, lean: s.lean });
    yield;
  }
  const room = yield* roomSteps(f, w, h, { lines, lamps, lampH: big ? 30 : 24, covered: [[w - 136, h - 24, w, h]] });
  const close = f.zoom >= MARKS_FROM, prints = close && onFoot.length ? yield* printsSteps(onFoot) : '';
  return { frame: f, room, close, prints, drives: drawn[0], walks: drawn[1], lamps: lamps.sort((a, b) => a.y - b.y) };
}

/** The last few, kept as they were drawn: worked out again only when the day itself, or the size of its picture, has changed. */
const kept = new Map<string, Promise<LitDay | null>>();
onForget(() => kept.clear());
export function litDay(day: Day, w: number, h: number, big: boolean): Promise<LitDay | null> {
  const key = [w, h, big, ...day.items.map((j) => `${j.id},${j.status},${j.ended_at},${j.distance_m},${j.route?.length}`)].join(';'), had = kept.get(key);
  if (had) return had;
  const job = (async () => {
    const of = (walk: boolean) => { const own = day.items.filter((j) => j.ended_at && (j.activity === 'walk') === walk); return tripLines(own, (id) => keptLine(own.find((j) => j.id === id)!)); };
    const drives = await of(false), walks = await of(true);
    return inSteps('measuring a trip', litSteps(drives, walks, w, h, big));
  })();
  kept.set(key, job);
  job.catch(() => kept.delete(key));
  if (kept.size > 4) kept.delete(kept.keys().next().value!);
  return job;
}
