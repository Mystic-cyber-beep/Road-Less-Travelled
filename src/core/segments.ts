/**
 * How a row of tabs is laid out so that every word shows and none is hidden off the side: on one line if it
 * fits (a little tighter, then without icons, if it must), otherwise shared evenly over two lines.
 */
export function segmentPlan(o: { words: string[]; icons: boolean; width: number; scale: number }): { perRow: number; font: number; pad: number; icons: boolean } {
  const n = o.words.length, letters = o.words.reduce((s, w) => s + w.length, 0), room = o.width - 8 - (n - 1) * 4;
  // bold letters are about 0.53 of their size across; a little over is allowed for wider phone fonts
  const wide = (font: number, pad: number, icons: boolean) => letters * font * 0.545 * o.scale + n * (pad * 2 + (icons ? 21 : 0));
  for (const t of [{ font: 14, pad: 12, icons: o.icons }, { font: 14, pad: 7, icons: o.icons }, { font: 14, pad: 7, icons: false }, { font: 13, pad: 6, icons: false }])
    if (wide(t.font, t.pad, t.icons) <= room) return { perRow: n, ...t };
  return { perRow: n > 2 ? Math.ceil(n / 2) : 1, font: 14, pad: 8, icons: o.icons && n <= 4 && o.scale < 1.2 };
}
