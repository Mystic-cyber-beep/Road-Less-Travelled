import type { LonLat } from '../core/geo';
import { aboutMinutes } from '../core/live';
import { fmtKm } from '../theme';
import { GalleryPhoto, fileKey } from './placeGallery';

/** "26 km away". Never a guess: nothing when the phone doesn't know where it is. */
export const away = (m: number | null) => (m == null ? '' : m < 400 ? 'Right here' : `${fmtKm(m, m < 10_000 ? 1 : 0)} away`.replace(/ /g, '\u00a0'));
/** How long it takes to get there, always said as a guess; a distance once driving there isn't an afternoon's idea. */
export function goWords(m: number | null, /** where it is: some countries' roads are slower */ at?: LonLat): string {
  if (m == null) return '';
  if (m < 400) return 'right here';
  if (m > 600_000) return away(m);
  const n = Math.max(5, Math.ceil(aboutMinutes(m, at) / 5) * 5);
  return (n < 60 ? `about ${n} min` : `about ${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60}` : ''}`).replace(/ /g, '\u00a0');
}

/** The shape the photo was taken in (width over height). Kept once it is known, so a post doesn't change size twice. */
const SHAPES = (require('../data/feedLooks.json') as { shape: Record<string, number> }).shape, seen = new Map<string, number>();
export const learnShape = (g: GalleryPhoto, r: number) => { const news = Math.abs(shapeOf(g) - r) > 0.02; if (news) seen.set(g.key, r); return news; };
export const shapeOf = (g?: GalleryPhoto) => (g ? seen.get(g.key) ?? g.ratio ?? SHAPES[fileKey(g.key)] ?? 4 / 3 : 4 / 3);
type Pictured = { photos: GalleryPhoto[] };
/** Two photos sharing a row at one height, each in its own shape. */
export function sideBySide(a: Pictured, b: Pictured, w: number, gap = 3): { w: number; h: number }[] {
  const [x, y] = [a, b].map((s) => shapeOf(s.photos[0])), h = (w - gap) / (x + y);
  return [{ w: Math.floor(x * h), h: Math.round(h) }, { w: Math.floor(y * h), h: Math.round(h) }];
}
