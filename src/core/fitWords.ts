/** How wide each letter of the big type is (assets/fonts/Overpass_900Black.ttf), from the space to the tilde, in hundredths of its size. */
const WIDE = [26, 32, 47, 72, 61, 84, 73, 27, 39, 39, 56, 63, 26, 42, 26, 54, 67, 42, 61, 60, 66, 60, 63, 55, 64, 63, 26, 26, 63, 63, 63, 51, 85, 74, 71, 63, 73, 64, 58, 68, 74, 30, 56, 74, 57, 81, 72, 72, 64, 72, 71, 62, 62, 73, 70, 85, 73, 71, 63, 40, 54, 40, 63, 50, 53, 58, 59, 57, 59, 57, 38, 59, 61, 30, 30, 58, 31, 90, 61, 57, 59, 59, 44, 51, 40, 61, 59, 77, 62, 59, 57, 39, 32, 39, 63];
/** Another alphabet is drawn in the phone's own letters: taken as square, which none is wider than. */
const wide = (word: string) => [...word].reduce((m, c) => m + (WIDE[c.charCodeAt(0) - 32] ?? (c < '\u0250' ? 74 : 104)) / 100 - 0.02, 0);
/** Lines it takes at this size, or Infinity when one word alone is too wide. */
function linesAt(words: string, size: number, width: number): number {
  let n = 1, x = 0;
  for (const w of words.split(/\s+/).filter(Boolean)) { const m = wide(w) * size; if (m > width) return Infinity; if (x && x + (WIDE[0] / 100) * size + m > width) { n++; x = m; } else x += (x ? (WIDE[0] / 100) * size : 0) + m; }
  return n;
}
/** A line of the big type is this many times as tall as the type. */
export const LINE = 1.12;
/**
 * The largest size at which these words fit in a space, on as many lines as that takes. An iPhone's own shrinking makes long words tiny
 * and leaves the lines as far apart as before, so words that are read at a glance are sized here instead.
 */
export function wordsSize(words: string, width: number, height: number, most = 34, least = 18): number {
  for (let s = most; s > least; s--) if (linesAt(words, s, width * 0.98) * Math.ceil(s * LINE) <= height) return s;
  return least;
}

/** The smallest that shrunken words may be on the screen, in points, whatever the phone's text size. */
export const SMALLEST = 12;
/**
 * The size at which words fit on so many lines, never under what can be read: past that they end in dots. The phone's own shrinking is never
 * used for this. An iPhone also holds the height against it, without bringing the lines any closer, so a box a hair too short took
 * the words down to 4 points (run 122, "Bus north of Ubud"); and it pays no attention to the smallest size it is given.
 */
export function fitSize(words: string, size: number, room: number | null, lines = 1, grown = 1, slim = 1): number {
  if (!room) return size;
  const least = Math.min(size, Math.max(SMALLEST, size * 0.6) / grown);
  for (let s = size; s > least; s -= 0.5) if (linesAt(words, s * grown * slim, room * 0.98) <= lines) return s;
  return least;
}
