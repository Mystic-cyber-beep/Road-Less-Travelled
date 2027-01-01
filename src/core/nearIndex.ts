import type { LonLat } from './geo';

const R = 6_371_000, D = Math.PI / 180;
/**
 * Things by where they are, so that what is within `m` metres of a place is found without looking at all of them. In cubes, on the ball
 * itself: nothing goes wrong near the poles or where the east meets the west. `about` gives a few too many; whoever asks measures.
 */
export function nearIndex<T>(m: number) {
  const cubes = new Map<string, T[]>(), size = m * 1.01, at = (p: LonLat) => { const c = Math.cos(p[1] * D) * R; return [c * Math.cos(p[0] * D), c * Math.sin(p[0] * D), Math.sin(p[1] * D) * R].map((x) => Math.floor(x / size)); };
  return {
    add(p: LonLat, x: T) { const k = at(p).join(), l = cubes.get(k); if (l) l.push(x); else cubes.set(k, [x]); },
    *about(p: LonLat): Generator<T> { const [x, y, z] = at(p); for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (let k = z - 1; k <= z + 1; k++) { const l = cubes.get(`${i},${j},${k}`); if (l) yield* l; } },
  };
}
