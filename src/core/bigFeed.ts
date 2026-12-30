import { aboutMinutes } from './live';

/** What the two bolder Feeds are made of. No screens in here, so it can all be tested. */
export interface Going { name: string; m: number | null; lead: number; /** a photo somebody has looked at and that makes you want to go */ big: boolean }

/** Minutes there, to the nearest five, or null when nobody knows. Always said as a guess. */
export const minutes = (m: number | null) => (m == null || m > 600_000 ? null : Math.max(5, Math.ceil(aboutMinutes(m) / 5) * 5));
/** "20 min", "1 h 15". */
export const clock = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60}` : ''}`);

/** The best photos of each place, once each: the ones picked by eye in their own order, then the rest that were looked at. A plain street never gets here. */
export function leading<T extends Going>(xs: T[]): T[] {
  const seen = new Set<string>();
  return [...xs].filter((x) => x.big).sort((a, b) => a.lead - b.lead).filter((x) => { const k = x.name.split(',')[0].toLowerCase(); return seen.has(k) ? false : !!seen.add(k); });
}

/** The road: everything in order of how long it takes, with a signpost wherever the time has really moved on. */
export type Stop<T> = { kind: 'sign'; /** null: further than anyone would drive */ min: number | null } | { kind: 'big'; x: T; side: 'left' | 'right' } | { kind: 'two'; xs: [T, T] };
export function road<T extends Going>(xs: T[]): Stop<T>[] {
  const go = xs.filter((x) => minutes(x.m) != null).sort((a, b) => minutes(a.m)! - minutes(b.m)! || a.m! - b.m!), out: Stop<T>[] = [];
  let side: 'left' | 'right' = 'right', n = 0;
  const big = (x: T) => { out.push({ kind: 'big', x, side }); side = side === 'right' ? 'left' : 'right'; };
  for (let i = 0; i < go.length;) {
    const min = minutes(go[i].m)!, end = go.findIndex((x, k) => k > i && minutes(x.m)! >= min * 1.4);
    // between two signposts the best photo comes first
    const band = go.slice(i, end < 0 ? undefined : end).sort((a, b) => a.lead - b.lead);
    i += band.length;
    out.push({ kind: 'sign', min });
    for (let k = 0; k < band.length; n++) {
      // two smaller ones share a bend now and then, never straight after a signpost
      if (k && n % 3 === 1 && band[k + 1]) { out.push({ kind: 'two', xs: [band[k], band[k + 1]] }); k += 2; } else big(band[k++]);
    }
  }
  // too far to drive, or this phone doesn't know where it is: at the end, best first
  const rest = xs.filter((x) => minutes(x.m) == null).sort((a, b) => a.lead - b.lead);
  if (rest.some((x) => x.m != null)) out.push({ kind: 'sign', min: null });
  rest.forEach(big);
  return out;
}

/** Under a photo: just who took it, where the licence lets the rest be one press away (Creative Commons, or nobody's). Anything else is said in full. */
export function shortCredit(short: string, full: string): { text: string; more: boolean } {
  const [who, licence] = short.replace(/^(©|Photo:)\s*/, '').split(' · ');
  return who && /^(CC[ -]|CC0|Public domain)/i.test(licence ?? '') ? { text: `© ${who}`, more: true } : { text: full, more: false };
}
