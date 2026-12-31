import type { Steps } from './bySteps';
import { A_FEW } from './bySteps';
import { DASH } from './litMap';

/**
 * A street somebody has been down, on their still maps: the same golden street as on the big map (core/litMap.ts), with footprints
 * along it where they walked and road paint in their own colour where they drove. From too far away for either there is only the light.
 */
/** From this close (the picture's own zoom) the paint and the footprints are drawn. */
export const MARKS_FROM = 13;
/** How wide the street is then, and its paint; the dashes are the big map's, in dots. */
export const STREET = { road: 8, walk: 7, paint: 2.2 };
export const PAINT = `${(DASH.on * STREET.paint).toFixed(1)} ${(DASH.off * STREET.paint).toFixed(1)}`;
/** The footprints, as on the big map. */
export const PRINT = '#4A3208';
type XY = [number, number];
/** Footprints along a way already on a picture, left and right in turn, as one drawing. */
export function* printsSteps(lines: XY[][], { every = 8, side = 2.3, size = 1.9, most = 260 } = {}): Steps<string> {
  let d = '', n = 0, done = 0, long = 0;
  for (const l of lines) for (let i = 1; i < l.length; i++) { long += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); if (++done % A_FEW === 0) yield; }
  const step = Math.max(every, long / most);
  for (const l of lines) {
    let to = step / 2, at = 0;
    for (let i = 1; i < l.length; i++) {
      if (++done % A_FEW === 0) yield;
      const [a, b] = [l[i - 1], l[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!len) continue;
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, turn = ((Math.atan2(uy, ux) * 180) / Math.PI).toFixed(0);
      for (; to <= at + len; to += step) {
        const k = to - at, s = n++ % 2 ? side : -side, x = a[0] + ux * k - uy * s, y = a[1] + uy * k + ux * s;
        // the sole, and the heel behind it
        for (const [back, rx, ry] of [[0, size, size * 0.56], [size * 1.75, size * 0.55, size * 0.46]]) { const X = x - ux * back, Y = y - uy * back, vx = ux * rx, vy = uy * rx; d += `M${(X - vx).toFixed(1)},${(Y - vy).toFixed(1)}a${rx.toFixed(2)},${ry.toFixed(2)} ${turn} 1 0 ${(vx * 2).toFixed(2)},${(vy * 2).toFixed(2)}a${rx.toFixed(2)},${ry.toFixed(2)} ${turn} 1 0 ${(-vx * 2).toFixed(2)},${(-vy * 2).toFixed(2)}`; }
      }
      at += len;
    }
  }
  return d;
}
