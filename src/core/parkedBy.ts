import { LonLat, haversine, projectToSegment } from './geo';
import { NavFix, NavState, RoutePlan } from './navigation';

/**
 * Parked near the place, though not at it: behind the building, in the side street, across the road. Kara parked behind her
 * daughter's work (2 January, 1.0.197) and was never told she had made it. Between walls the readings are 20 to 60 m out and the speed
 * with them is made up, so neither is believed: what counts is whether the middle of many readings stays where it is.
 * A red light or a queue on the way in is standing still too, so there it takes far longer.
 */
export interface Beside { heard: { t: number; lonlat: LonLat; acc: number }[]; /** the furthest from the place they have been, m */ far: number }
export const newBeside = (): Beside => ({ heard: [], far: 0 });
const KEEP = 200_000, VAGUE = 100, NEAR = { drive: 150, walk: 70 }, WENT = 200;
export function hearBeside(b: Beside, f: NavFix, to: LonLat): Beside {
  if (f.acc == null || f.acc > VAGUE || f.t <= (b.heard[b.heard.length - 1]?.t ?? -Infinity)) return b;
  return { heard: [...b.heard.filter((x) => f.t - x.t <= KEEP), { t: f.t, lonlat: f.lonlat, acc: f.acc }], far: f.acc <= 50 ? Math.max(b.far, haversine(f.lonlat, to)) : b.far };
}
const mid = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const middle = (l: Beside['heard']): LonLat => [mid(l.map((x) => x.lonlat[0])), mid(l.map((x) => x.lonlat[1]))];
/** Where they have stood all of the last `ms`, or null: moved on, or not enough heard to say. */
export function stoodAt(b: Beside, now: number, ms: number): LonLat | null {
  const all = b.heard, l = all.filter((x) => now - x.t <= ms);
  if (!l.length || l.length < Math.min(all.length, Math.max(6, ms / 10_000)) || l.length < 6 || now - all[0].t < ms || now - l[l.length - 1].t > 15_000) return null;
  const n = Math.floor(l.length / 3), parts = [l.slice(0, n), l.slice(n, 2 * n), l.slice(2 * n)].map(middle), most = Math.min(45, Math.max(25, mid(l.map((x) => x.acc))));
  if (haversine(middle(l.slice(-8)), middle(l)) > most * 1.3) return null; // off again just now, as when the lights change
  return haversine(parts[0], parts[2]) < most && haversine(parts[0], parts[1]) < most && haversine(parts[1], parts[2]) < most ? middle(l) : null;
}
/** there: they have parked. maybe: it looks like it, so ask quietly. */
export function besideIt(b: Beside, p: RoutePlan, s: NavState, now: number, walk = false): { is: 'no' | 'maybe' | 'there'; at?: LonLat; away?: number } {
  const no = { is: 'no' as const }, line = p.route.line, end = p.along[p.along.length - 1], last = b.heard[b.heard.length - 1];
  if (!last || s.phase === 'arrived' || (b.far < WENT && s.along < WENT)) return no; // set out from right beside it
  if (p.route.stops?.some((x) => x.along > s.along + 50)) return no; // on the way somewhere else first
  const near = walk ? NEAR.walk : NEAR.drive, from = (at: LonLat) => Math.min(haversine(at, p.to), haversine(at, line[line.length - 1]));
  // gone quiet close by, as in a garage under the building: where they are isn't known any more, so only asked
  if (now - last.t > 45_000) { const at = middle(b.heard.slice(-5)); return now - last.t < 1_800_000 && from(at) <= near ? { is: 'maybe', at, away: haversine(at, p.to) } : no; }
  const at = stoodAt(b, now, 25_000);
  if (!at || from(at) > near) return no;
  let off = Infinity; for (let i = 1; i < line.length; i++) off = Math.min(off, projectToSegment(at, line[i - 1], line[i]).dist);
  const round = end > 1500 && s.along < end / 2 && haversine(line[0], p.to) < WENT; // a way that ends where it began, and they're only passing (a new way found close by begins there too)
  const left = end - s.along, onWay = s.phase === 'following' && left > 30 && off < Math.max(20, Math.min(40, last.acc)), far = s.phase === 'following' && left > 400;
  const away = haversine(at, p.to), long = (ms: number) => !!stoodAt(b, now, ms);
  if (!far && !round && (long(180_000) || (!onWay && long(away <= 60 ? 45_000 : 60_000)))) return { is: 'there', at, away };
  return (!onWay && !far) || long(60_000) ? { is: 'maybe', at, away } : no;
}
