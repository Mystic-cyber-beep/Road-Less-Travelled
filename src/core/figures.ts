/**
 * Rows of big figures ("215 km", "22", "3 h 41 min"): side by side while every one fits whole, else the next goes on a line of
 * its own. A figure is never cut short or broken in two. Widths are those of the lettering itself (assets/fonts/Overpass_900Black.ttf).
 */
const W: Record<string, number> = { 0: 0.668, 1: 0.418, 2: 0.611, 3: 0.598, 4: 0.657, 5: 0.604, 6: 0.626, 7: 0.546, 8: 0.641, 9: 0.626, '.': 0.255, ',': 0.265, ' ': 0.26, '\u00a0': 0.26, '\u202f': 0.26, k: 0.578, m: 0.895, i: 0.302, h: 0.611, n: 0.611, C: 0.633, l: 0.310, o: 0.572, s: 0.508, e: 0.570, d: 0.587, '—': 0.8, '–': 0.7, '%': 0.95 };
/** Width of a figure at size 1; anything it doesn't know counts as wide. */
export const figureWidth = (s: string) => [...s].reduce((n, c) => n + (W[c] ?? (c < '\u0250' ? 0.8 : 1)), 0);

export const FIGURE_CAP = 1.25; // how much the phone's text size may enlarge a figure
const BIG = 34, SMALLEST = 20, SPARE = 3;
/** The biggest a figure can be in this much room (before the phone's text size is added). */
export const figureSize = (value: string, room: number, scale: number, max = BIG) => Math.min(max, Math.floor((room - SPARE) / figureWidth(value) / scale));

/** Which figures share a line, and how big each is. `fontScale`: the phone's text size setting. */
export function figureRows(items: { value: string; label: string }[], width: number, gap: number, fontScale: number, max = BIG): { i: number; size: number }[][] {
  const scale = Math.min(fontScale, FIGURE_CAP), small = 14 * 0.53 * Math.min(fontScale, 2);
  const least = Math.min(SMALLEST, max);
  const fits = (is: number[]) => {
    const room = (width - gap * (is.length - 1)) / is.length;
    return is.every((i) => figureSize(items[i].value, room, scale, max) >= least && Math.max(...items[i].label.split(/\s+/).map((w) => w.length)) * small <= room);
  };
  const rows: number[][] = [];
  items.forEach((_, i) => { const last = rows[rows.length - 1]; if (last && fits([...last, i])) last.push(i); else rows.push([i]); });
  return rows.map((is) => is.map((i) => ({ i, size: Math.max(12, figureSize(items[i].value, (width - gap * (is.length - 1)) / is.length, scale, max)) })));
}
