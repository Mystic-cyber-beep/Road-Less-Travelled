import { LonLat } from './geo';

/** "Closer than you think": the words and small rules (services/closer.ts finds the places). */

/** An estimate said as one: rounded up to five minutes, never down. */
export function driveWords(min: number): string {
  const m = Math.max(5, Math.ceil(min / 5) * 5);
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
export function nameSize(name: string, width: number, scale = 1, most = 68): number {
  const word = Math.max(...name.split(/\s+/).map((w) => w.length)), lines = name.length > 30 ? 0.72 : name.length > 20 ? 0.86 : 1;
  return Math.round(Math.max(26, Math.min(most * lines, width / (word * 0.6)) / Math.max(1, Math.min(1.25, scale))));
}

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
