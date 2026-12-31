import { LonLat, bboxOf, haversine } from './geo';
import { LIT, shareTaken } from './unlit';

/** The way there ends at the place: turned round when it was written down the other way. */
export const towards = (line: LonLat[], to: LonLat): LonLat[] => (haversine(line[0], to) < haversine(line[line.length - 1], to) ? [...line].reverse() : line);

/**
 * Has whoever is looking been down this road? The same test as the unlit road, so the two never disagree. Only the pieces of
 * their trips that come near it are looked at, so it is quick however long somebody has had the app.
 */
export function beenDown(road: LonLat[], tracks: LonLat[][]): boolean {
  const b = bboxOf(road), d = 0.0008, near = (p: LonLat, q: LonLat) => Math.max(p[0], q[0]) >= b.minLon - d && Math.min(p[0], q[0]) <= b.maxLon + d && Math.max(p[1], q[1]) >= b.minLat - d && Math.min(p[1], q[1]) <= b.maxLat + d;
  const pieces: LonLat[][] = [];
  for (const t of tracks) { let run: LonLat[] = []; for (let i = 1; i < t.length; i++) { if (near(t[i - 1], t[i])) { if (!run.length) run.push(t[i - 1]); run.push(t[i]); } else if (run.length) { pieces.push(run); run = []; } } if (run.length) pieces.push(run); }
  return !!pieces.length && shareTaken(road.slice(1).map((q, i): [LonLat, LonLat] => [road[i], q]), pieces) >= LIT;
}
