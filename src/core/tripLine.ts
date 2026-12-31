import { LonLat, haversine } from './geo';
import { behind } from './vehicleMarkers';

/**
 * The line of the trip being recorded, in two pieces: the older one, which stays exactly as it is while the newest one grows,
 * so a position late in a long drive costs no more than one early on. They meet at one shared point. Together they are the same line as ever.
 * The map gets the two ready separately. So when a stretch goes over to the older piece, the newest keeps it a few seconds longer: no hole,
 * whichever comes first. (Not for good: the line is dashed, and two rows of dashes on top of each other look like another line.)
 */
export const PIECE = 120, OVERLAP_MS = 2500;
export interface TripLine { /** GeoJSON, as text: the very same text for as long as it hasn't changed */ older: string; newest: string }
const NONE = '{"type":"FeatureCollection","features":[]}';
const feature = (coords: string) => `{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"icon":"rlt-m-prints","o":1},"geometry":{"type":"LineString","coordinates":[${coords}]}}]}`;
const same = (a: LonLat, b: LonLat) => a === b || (a[0] === b[0] && a[1] === b[1]);

/** The newest points, back to at least `m` metres along the way (all of them, if it isn't that long). */
export function recent(track: LonLat[], m: number): LonLat[] {
  let i = track.length - 1;
  for (let left = m; i > 0 && left >= 0; i--) left -= haversine(track[i], track[i - 1]);
  return i > 0 ? track.slice(i) : track;
}

export function tripLine(clock: () => number = Date.now): { /** `body` and `more`: how far behind them the line stops (vehicleMarkers.ts behind) */ draw(trip: string, track: LonLat[], body: number, more: number): TripLine } {
  let id = '', pieces: { pts: LonLat[]; text: string }[] = [], older = { k: 0, version: 0, text: NONE }, version = 0, keep = { from: 0, till: 0 }, last: { key: string; track: LonLat[]; out: TripLine } | null = null;
  /** A new position adds to the points already here. Points read again from what was saved are new ones, so then they are all compared, and only what differs is written out again. */
  const upTo = (track: LonLat[], k: number) => {
    const n = pieces.length;
    if (n && (track.length < n * PIECE || track[0] !== pieces[0].pts[0] || track[n * PIECE - 1] !== pieces[n - 1].pts[PIECE - 1])) {
      const fit = Math.min(n, Math.floor(track.length / PIECE)); let changed = fit < n;
      pieces = pieces.slice(0, fit).map((x, i) => {
        const pts = track.slice(i * PIECE, (i + 1) * PIECE);
        if (pts.every((p, j) => same(p, x.pts[j]))) return { pts, text: x.text };
        changed = true;
        return { pts, text: JSON.stringify(pts).slice(1, -1) };
      });
      if (changed) version++;
    }
    while (pieces.length < k) { const i = pieces.length, pts = track.slice(i * PIECE, (i + 1) * PIECE); pieces.push({ pts, text: JSON.stringify(pts).slice(1, -1) }); }
  };
  return {
    draw(trip, track, body, more) {
      if (trip !== id) { id = trip; pieces = []; older = { k: 0, version: ++version, text: NONE }; last = null; keep = { from: 0, till: 0 }; }
      const key = `${body}|${more}`;
      if (last && last.track === track && last.key === key) return last.out;
      // where the line will be cut off is always in the newest piece
      const n = track.length, step = n > 1 ? Math.min(120, haversine(track[n - 2], track[n - 1])) : 0, back = n - recent(track, Math.max(body, step) + more).length, k = Math.floor(back / PIECE);
      upTo(track, k);
      if (older.k !== k) keep = k > older.k && last ? { from: keep.till > clock() ? Math.min(keep.from, older.k) : older.k, till: clock() + OVERLAP_MS } : { from: k, till: 0 };
      const from = keep.till > clock() ? Math.min(keep.from, k) : k;
      if (older.k !== k || older.version !== version) older = { k, version, text: k ? feature(`${pieces.slice(0, k).map((x) => x.text).join(',')},${JSON.stringify(track[k * PIECE])}`) : NONE };
      const now = behind(from ? track.slice(from * PIECE) : track, body, more), out = { older: older.text, newest: now.length > 1 ? feature(JSON.stringify(now).slice(1, -1)) : NONE };
      last = { key, track, out };
      return out;
    },
  };
}
