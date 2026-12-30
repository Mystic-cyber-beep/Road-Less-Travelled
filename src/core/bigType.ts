/**
 * How big the biggest words on a screen can be: as big as the room allows, without breaking a word in half or
 * running to too many lines. Widths are those of the lettering itself (Overpass 900), rounded up.
 */
const WIDTHS: [string, number][] = [["',.:;’‘", 0.28], ['!Iijl|', 0.36], ['()-1[]frt{} ', 0.44], ['?_s“”', 0.52], ['*/37FJLabcdegkopqvyzé', 0.6], ['#&ABDHKNOQRUVXY', 0.76], ['%Mw', 0.84], ['@Wm', 0.92]];
const table = new Map(WIDTHS.flatMap(([cs, w]) => [...cs].map((c) => [c, w] as const)));
/** Width of the words at size 1 (letters it doesn't know, such as Japanese ones, count as a full square). */
export const wordWidth = (w: string) => [...w].reduce((n, c) => n + (table.get(c) ?? (c < '\u0250' ? 0.66 : 1)) - 0.02, 0);

/** Lines the words take at a size, breaking only between words. */
export function lineCount(text: string, size: number, width: number): number {
  let lines = 1, x = 0;
  for (const w of text.trim().split(/\s+/)) {
    const ww = wordWidth(w) * size;
    if (x && x + 0.26 * size + ww > width) { lines++; x = ww; } else x += (x ? 0.26 * size : 0) + ww;
  }
  return lines;
}

/** `scale`: the phone's text size setting, which makes the words that much bigger again when they are drawn. */
export function bigSize(text: string, width: number, { max = 60, min = 26, lines = 3, scale = 1 }: { max?: number; min?: number; lines?: number; scale?: number } = {}): number {
  const longest = Math.max(...text.trim().split(/\s+/).map(wordWidth), 0.1);
  let size = Math.min(max, Math.floor(width / longest / scale));
  while (size > min && lineCount(text, size * scale, width) > lines) size--;
  return Math.max(size, Math.min(min, max, Math.max(16, Math.floor(width / longest / scale))));
}

/** The light button that sits on a photo or a coloured band, the same in every theme. */
export const PAPER = { bg: '#FFF3DF', ink: '#16211D' } as const;
