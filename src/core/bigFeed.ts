import { LonLat } from './geo';
import { driveBetween, driveEstimate, upToFive } from './driveEstimate';

/** What the Feed's road is made of. No screens in here, so it can all be tested. */
export interface Going { /** where it is: some countries' roads are slower */ spot?: LonLat; /** where whoever is looking is */ from?: LonLat | null; name: string; m: number | null; lead: number; /** a photo somebody has looked at and that makes you want to go */ big: boolean }

/** Minutes there, up to the next five, or null when nobody knows. Always said as a guess, and the same guess as everywhere else in the app: with both ends known, core/driveEstimate's driveBetween. */
export const minutes = (m: number | null, at?: LonLat, from?: LonLat | null) => (m == null || m > 600_000 ? null : upToFive((at && from ? driveBetween(from, at) : driveEstimate(m, at)).min));
/** "20 min", "1 h 15". */
export const clock = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60}` : ''}`);

/** The best photos of each place, once each: the ones picked by eye in their own order, then the rest that were looked at. A plain street never gets here. */
export function leading<T extends Going>(xs: T[]): T[] {
  const seen = new Set<string>();
  return [...xs].filter((x) => x.big).sort((a, b) => a.lead - b.lead).filter((x) => { const k = x.name.split(',')[0].toLowerCase(); return seen.has(k) ? false : !!seen.add(k); });
}

/**
 * The road, one place at a time: today's own pick first, then always further out. Nothing is ever closer than what came before it.
 * Too far to drive, or a phone that doesn't know where it is: at the end, best first.
 */
export function outwards<T extends Going>(xs: T[]): T[] {
  const [first, ...rest] = xs; if (!first) return [];
  const near = rest.filter((x) => minutes(x.m) != null).sort((a, b) => minutes(a.m, a.spot, a.from)! - minutes(b.m, b.spot, b.from)! || a.m! - b.m!), far = rest.filter((x) => minutes(x.m) == null).sort((a, b) => a.lead - b.lead);
  return [first, ...near, ...far];
}
/** The little sign on the road beside each one. */
export const signFor = (m: number | null, first?: boolean, at?: LonLat, from?: LonLat | null) => { const n = minutes(m, at, from); return n == null ? (m == null ? (first ? 'Today' : 'One day') : 'One day, far away') : first ? `Today, ${clock(n)} away` : `${clock(n)} away`; };

/** Under a photo: just who took it, where the licence lets the rest be one press away (Creative Commons, or nobody's). Anything else is said in full. */
export function shortCredit(short: string, full: string): { text: string; more: boolean } {
  const [who, licence] = short.replace(/^(©|Photo:)\s*/, '').split(' · ');
  return who && /^(CC[ -]|CC0|Public domain)/i.test(licence ?? '') ? { text: `© ${who}`, more: true } : { text: full, more: false };
}
export const MAP_BY = 'Map © OpenMapTiles, OpenStreetMap';
/** What to say under a pin's picture. `instead`: the photo wouldn't load and this is what is there, so nobody is thanked for a photo that can't be seen. */
export function underPicture(photo: { short: string; credit: string } | null, instead: string | null): { text: string; more: boolean } {
  if (instead || !photo) return { text: instead ?? MAP_BY, more: false };
  const c = shortCredit(photo.short, photo.credit);
  return c.more ? { ...c, text: c.text.replace('© ', 'Photo: ') } : c;
}

/**
 * One thing at a time, and after every third place something of another kind, the whole width of the screen: a postcard from your
 * family, your own roads, a drive worth taking for itself. Nothing is left out and two of them never touch while there are places to put between.
 */
export function paced<T>(places: T[], moments: T[]): T[] {
  const rest = [...moments], out: T[] = [];
  places.forEach((x, i) => { out.push(x); if (i % 3 === 2 && rest.length) out.push(rest.shift()!); });
  return [...out, ...rest];
}
