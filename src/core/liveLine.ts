import { A_FEW, Steps } from './bySteps';
import { LonLat, haversine, simplifySteps } from './geo';

/**
 * The line of the trip being recorded, thinned as it grows. It is worked out a piece at a time and a piece that is done is never looked at
 * again, so a position late in a long drive costs no more than one early on. The map is given it in two: `older`, the very same text until
 * another piece is done, and `newest`. They share the last finished piece, so there is no hole while the map gets one of them ready (the line is not dashed: twice looks like once).
 */
export const PIECE = 120, HOLE_M = 1500, NEAR_M = 5;
export interface LiveLine { older: string; newest: string }
const same = (a: LonLat, b: LonLat) => a === b || (a[0] === b[0] && a[1] === b[1]);
const fc = (lines: string[]) => `{"type":"FeatureCollection","features":[${lines.map((c) => `{"type":"Feature","properties":{},"geometry":{"type":"LineString","coordinates":${c}}}`).join(',')}]}`;
export const NO_LINE: LiveLine = { older: fc([]), newest: fc([]) };

/** One piece: with a hole in the recording it is two lines. A drive keeps what can be seen, a walk every step. */
function* textOf(pts: LonLat[], walk: boolean): Steps<string[]> {
  const parts: LonLat[][] = [[]];
  for (let i = 0; i < pts.length; i++) { if (i && haversine(pts[i - 1], pts[i]) > HOLE_M) parts.push([]); parts[parts.length - 1].push(pts[i]); }
  const out: string[] = [];
  for (const l of parts) if (l.length > 1) out.push(JSON.stringify(walk || l.length < 3 ? l : yield* simplifySteps(l, NEAR_M)));
  return out;
}
export function liveLine(walk: boolean) {
  let done: { pts: LonLat[]; text: string[] }[] = [], older = NO_LINE.older;
  /** From one shared point to the next. */
  const piece = (track: LonLat[], i: number) => track.slice(i * PIECE, (i + 1) * PIECE + 1);
  /** How many are finished: a piece is once the first point of the next one is there. */
  const whole = (track: LonLat[]) => Math.max(0, Math.floor((track.length - 1) / PIECE));
  const fits = (track: LonLat[]) => { const n = done.length; return !n || (n <= whole(track) && track[0] === done[0].pts[0] && track[n * PIECE] === done[n - 1].pts[PIECE]); };
  return {
    /** How many pieces it would have to go through for this: one or two is nothing, a whole trip read again from the phone is for `inSteps`. */
    left: (track: LonLat[]) => (fits(track) ? whole(track) - done.length : whole(track)) + 1,
    *steps(track: LonLat[]): Steps<LiveLine> {
      const n = whole(track), was = done, next = fits(track) ? done.slice() : [];
      if (!next.length) for (let i = 0; i < Math.min(n, was.length); i++) { // points read again from what was saved are new ones: only what differs is worked out again
        if (i % A_FEW === 0) yield;
        const pts = piece(track, i);
        if (!pts.every((p, j) => same(p, was[i].pts[j]))) break;
        next.push({ pts, text: was[i].text });
      }
      const had = next.length;
      for (let i = had; i < n; i++) { yield; const pts = piece(track, i); next.push({ pts, text: yield* textOf(pts, walk) }); }
      const now = yield* textOf(track.slice(n * PIECE), walk);
      if (n !== was.length || had < n) older = n ? fc(next.flatMap((x) => x.text)) : NO_LINE.older;
      done = next;
      return { older, newest: fc([...(n ? done[n - 1].text : []), ...now]) };
    },
  };
}
