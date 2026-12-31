import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, haversine, projectToSegment } from './geo';
import { hideZone, marksSteps } from './hidden';

/** The stretches of a line where nothing is `hidden`, never joined across a gap. A step that passes through a hidden circle is a gap too. */
export const clearParts = (line: LonLat[], zones: { c: LonLat; r: number }[]): LonLat[][] => straight(clearPartsSteps(line, zones));
/** The same with places to stop, for a long line. */
export function* clearPartsSteps(line: LonLat[], zones: { c: LonLat; r: number }[]): Steps<LonLat[][]> {
  let n = 0;
  const out: LonLat[][] = [];
  let part: LonLat[] = [];
  const end = () => { if (part.length > 1) out.push(part); part = []; };
  for (const p of line) {
    if (++n % Math.max(1, Math.ceil(A_FEW / (zones.length + 1))) === 0) yield;
    if (zones.some((z) => haversine(p, z.c) < z.r)) { end(); continue; }
    const before = part[part.length - 1];
    if (before && zones.some((z) => projectToSegment(z.c, before, p).dist < z.r)) end();
    part.push(p);
  }
  end();
  return out;
}

/** The one shared rule for what is left out round a private spot. For a trip in several pieces, give `clearParts()` each piece with these. */
export const homeZones = (spots: LonLat[], r: number, secret: string) => spots.map((s) => hideZone(s, r, secret));

/** What is left of a line once the circles are cut out of it, for anything shared. An end the cutting made is taken back to a line fixed on the ground (core/hidden.ts). */
export function* apartSteps(run: LonLat[], zones: { c: LonLat; r: number }[]): Steps<LonLat[][]> {
  const { line, marks } = yield* marksSteps(run), out: LonLat[][] = [];
  for (const p of yield* clearPartsSteps(line, zones)) {
    let a = 0, b = p.length;
    if (p[0] !== line[0]) while (a < b && !marks.has(p[a])) a++;
    if (p[b - 1] !== line[line.length - 1]) while (b > a && !marks.has(p[b - 1])) b--;
    if (b - a > 1) out.push(p.slice(a, b));
  }
  return out;
}

/**
 * A trip's line with home left out, for anything that is shared: nothing within `r` metres of where it began, where
 * it ended, or the person's usual spots (`myPrivateSpots()`), however often it passes them. Give each part to
 * `sharedLine()` by itself: joined up, they would draw a line straight through the gap.
 */
export function awayFromHome(track: LonLat[], spots: LonLat[], secret: string, r = 500): LonLat[][] {
  if (track.length < 2) return [];
  return straight(apartSteps(track, homeZones([track[0], track[track.length - 1], ...spots], r, secret)));
}
