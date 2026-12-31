import { LonLat, bboxOf, haversine } from './geo';
import { LIT, shareTaken } from './unlit';

/** The way there ends at the place: turned round when it was written down the other way. */
export const towards = (line: LonLat[], to: LonLat): LonLat[] => (haversine(line[0], to) < haversine(line[line.length - 1], to) ? [...line].reverse() : line);

/**
 * Has whoever is looking been down this road? The same test as the unlit road, so the two never disagree. Only the pieces of
 * their trips that come near it are looked at, so it is quick however long somebody has had the app.
 * It stops for breath after every few bends, so whoever asks can let the screen go first (services/leads.ts).
 */
export function* askRoad(road: LonLat[], tracks: LonLat[][]): Generator<void, boolean> {
  const b = bboxOf(road), d = 0.0008, near = (p: LonLat, q: LonLat) => Math.max(p[0], q[0]) >= b.minLon - d && Math.min(p[0], q[0]) <= b.maxLon + d && Math.max(p[1], q[1]) >= b.minLat - d && Math.min(p[1], q[1]) <= b.maxLat + d;
  const pieces: LonLat[][] = [];
  for (const t of tracks) { let run: LonLat[] = []; for (let i = 1; i < t.length; i++) { if (near(t[i - 1], t[i])) { if (!run.length) run.push(t[i - 1]); run.push(t[i]); } else if (run.length) { pieces.push(run); run = []; } } if (run.length) pieces.push(run); }
  if (!pieces.length) return false;
  let all = 0, had = 0;
  for (let i = 0; i < road.length - 1; i += 12) {
    const some = road.slice(i + 1, i + 13).map((q, k): [LonLat, LonLat] => [road[i + k], q]), len = some.reduce((s, [p, q]) => s + haversine(p, q), 0);
    all += len; had += len * shareTaken(some, pieces);
    yield;
  }
  return all > 0 && had / all >= LIT;
}
/** The answer all at once. */
export function beenDown(road: LonLat[], tracks: LonLat[][]): boolean {
  const ask = askRoad(road, tracks);
  for (;;) { const r = ask.next(); if (r.done) return r.value; }
}
