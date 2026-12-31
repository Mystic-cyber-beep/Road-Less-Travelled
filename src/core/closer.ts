import { bigSize } from './bigType';
import { upToFive } from './driveEstimate';
import { LonLat } from './geo';

/** "Closer than you think": the words and small rules (services/closer.ts finds the places). */

/** An estimate said as one: rounded up to five minutes, never down. */
export function driveWords(min: number): string {
  const m = upToFive(min);
  if (m < 60) return `About ${m} minutes’ drive`;
  const h = Math.floor(m / 60), r = m % 60;
  return `About ${h} hour${h > 1 ? 's' : ''}${r ? ` ${r} minutes` : ''}’${h > 1 || r ? '' : 's'} drive`;
}

/** The first sentence, for the one line on the photo. */
export function firstLine(text: string, max = 165): string {
  const s = text.trim().replace(/\s+/g, ' ');
  const one = /^.{20,}?[.!?](?=\s+[A-Z“‘]|$)/.exec(s)?.[0] ?? s;
  if (one.length <= max) return one;
  // before a list or an aside, never part-way through one
  const cut = one.slice(0, max), stop = [': ', '; ', ' (', ', '].map((x) => cut.indexOf(x, 45)).find((i) => i > 0);
  return stop ? `${cut.slice(0, stop)}.` : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

/** As big as the name can be with every word whole, on `width` points at this text size. */
export const nameSize = (name: string, width: number, scale = 1, most = 68): number => bigSize(name, width, { max: most, scale: Math.min(scale, 1.25) });

/**
 * Islands with no road to them. The drive time is worked out from distance, which knows nothing of the sea, so a place
 * across the water is never called a short drive. [west, south, east, north]
 */
type Box = [number, number, number, number];
const ISLANDS: Box[][] = ([
  [[136.5, -36.12, 137.75, -35.54], [137.75, -36.12, 138.16, -35.7]], // Kangaroo Island: its east end faces the mainland
  [[147.05, -43.55, 147.45, -43.05]], // Bruny
  [[115.43, -32.03, 115.56, -31.98]], // Rottnest
  [[153.35, -27.75, 153.57, -27.0]], // Stradbroke and Moreton
  [[152.93, -25.82, 153.38, -24.68]], // K’gari
  [[146.77, -19.19, 146.89, -19.1]], // Magnetic
  [[115.4, -8.85, 115.65, -8.64]], // Nusa Penida and Lembongan
  [[115.8, -9.0, 116.75, -8.15]], // Lombok and the Gilis
  [[174.95, -36.87, 175.25, -36.72]], // Waiheke
  [[167.4, -47.35, 168.25, -46.65]], // Rakiura
  [[137.8, -35.14, 137.86, -35.09]], // Troubridge
  [[16.33, 43.1, 17.22, 43.24]], [[16.0, 42.98, 16.27, 43.1]], [[16.4, 43.25, 16.92, 43.4]], [[16.6, 42.88, 17.2, 42.99]], [[17.3, 42.68, 17.76, 42.81]], // Hvar, Vis, Brač, Korčula, Mljet
  [[14.19, 40.53, 14.27, 40.57]], [[13.85, 40.68, 13.97, 40.77]], // Capri, Ischia
] as Box[][]);
export function waterBetween(a: LonLat, b: LonLat): boolean {
  const on = (p: LonLat, boxes: Box[]) => boxes.some(([w, s, e, n]) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n);
  return ISLANDS.some((i) => on(a, i) !== on(b, i));
}
export const needsBoat = (text: string | undefined) => !!text && /\b(ferry|ferries|by boat|boat (trip|ride|only|access)|barge|water taxi)\b/i.test(text);

/** Nearest first, but two of a kind in a row only when there's nothing else about as near. */
export function mixed<T extends { min: number; kind: string }>(list: T[]): T[] {
  const left = [...list].sort((a, b) => a.min - b.min), out: T[] = [];
  while (left.length) {
    const last = out[out.length - 1]?.kind, i = left.findIndex((x) => x.kind !== last && x.min <= left[0].min + 6);
    out.push(left.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}

// ───────────────────────────────────────────── the easiest first

/** Minutes on foot, from the distance: an estimate, so said as one. Null when it is more than a short walk. */
export const FOOT_MAX = 20;
export function footMin(metres: number): number | null {
  const m = Math.max(5, Math.ceil((metres * 1.3) / 75 / 5) * 5); // streets aren't straight, and this is an easy pace
  return m <= FOOT_MAX ? m : null;
}
export const walkWords = (min: number) => `About ${min} minutes’ walk`;

/** What somebody reading up on the place wrote down about how easy it is. Only what is plainly said: silence is null, never a yes. */
export interface Ease { free: boolean | null; flat: boolean | null; /** suits wheelchairs, by its page or the map */ wheels: boolean | null; toilets: boolean | null }
const NOT = /\b(no|not|nor|none|never|without|nearest|partly|partially|mostly|except|only|unless|closed|nothing|does not|doesn’t|isn’t|aren’t|check|some|under|may|early|late|until)\b|\bkm\b/i;
const HARD = /\b(steep\w*|stairs?|stairway|ladders?|climb\w*|uphill|scrambl\w*|rough|rocky|slippery|terraces?|muddy)\b|\bsteps\b|\bstepped\b/i;
const FLAT = /\b(flat|step-free)\b/i, WHEELS = /\bwheelchair[- ]accessible\b|\b(suit\w*|made|fits?)\b[^.]*\bwheelchairs?\b/i;
export function easeOf(text: string | null | undefined, tags: { fee?: string; wheelchair?: string } = {}): Ease {
  const said = (text ?? '').split(/[.;]\s*/).map((x) => x.trim()).filter(Boolean);
  const pays = tags.fee === 'yes' || said.some((x) => (/\b(entry|entrance|admission|parking) fees?\b|\btickets?\b|[$€£]\s?\d|\d\s?(DH|EGP|IDR|euros?)\b/i.test(x)) && !/^no\b/i.test(x));
  const free = !pays && (tags.fee === 'no' || said.some((x) => /^free( entry| to enter| to visit)?( and parking| all year| every day)?(,|$)/i.test(x) || /^no entry fee$/i.test(x)));
  const hard = said.some((x) => HARD.test(x.replace(/step-free/gi, '')) && !/^no (steps|stairs)$/i.test(x));
  const flat = !hard && said.some((x) => FLAT.test(x) && !NOT.test(x)), wheels = !hard && (tags.wheelchair === 'yes' || said.some((x) => WHEELS.test(x) && !NOT.test(x)));
  const loo = said.filter((x) => /\btoilets?\b/i.test(x));
  const none = loo.some((x) => /\bno\b[^.]*\btoilets?\b/i.test(x)), toilets = !none && loo.some((x) => !NOT.test(x));
  return { free: pays ? false : free || null, flat: hard ? false : flat || null, wheels: hard ? false : wheels || null, toilets: none ? false : toilets || null };
}

/** "Open daily 9 am to 5 pm", as the map writes it. Null for anything with a season or a day of its own: that isn't guessed at. */
export function hoursSaid(text: string | null | undefined): string | null {
  for (const x of (text ?? '').split(/[.;]\s+/)) {
    const m = /^open (?:daily|every day),?(?: from)? (\d{1,2})(?::(\d\d))? ?(am|pm) to (\d{1,2})(?::(\d\d))? ?(am|pm)(?:, last [^,]*)?$/i.exec(x.trim().replace(/\.$/, ''));
    if (!m) continue;
    const at = (h: string, min: string | undefined, half: string) => `${String((+h % 12) + (/pm/i.test(half) ? 12 : 0)).padStart(2, '0')}:${min ?? '00'}`;
    return `${at(m[1], m[2], m[3])}-${at(m[4], m[5], m[6])}`;
  }
  return null;
}

/** How much a place asks of somebody, in something like minutes. Built only from the place, the clock and the distance: never from who is asking. */
export function effort(x: { foot: number | null; min: number; ease: Ease; walk: number; /** open for certain */ open: boolean; /** outdoors, and it will be dark */ dark: boolean; /** indoors, with hours nobody has given */ unsure?: boolean }): number {
  return (x.foot ?? 20 + x.min * 3) + Math.min(40, x.walk * 0.5)
    + (x.ease.free === false ? 40 : x.ease.free ? -4 : 0) + (x.ease.flat === false ? 25 : x.ease.flat || x.ease.wheels ? -6 : 0)
    + (x.ease.toilets ? -6 : 0) + (x.open ? -4 : 0) + (x.unsure ? 12 : 0) + (x.dark ? 60 : 0);
}
