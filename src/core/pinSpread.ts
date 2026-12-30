export interface Pin { x: number; y: number; size: number }
/**
 * Photos on a map, moved apart so none lies on another: each in turn takes the free place nearest its own spot, clear of the
 * ones before it and of the person in the middle, and inside the box. A line from the photo to the spot says where it really
 * is. The first goes nearest its spot, so put the one that matters most there.
 */
export function spread(pins: Pin[], box: { width: number; height: number }, keep = 26, gap = 6): Pin[] {
  const out: Pin[] = [];
  for (const p of pins) {
    const mx = Math.max(0, (box.width - p.size) / 2), my = Math.max(0, (box.height - p.size) / 2), half = p.size / 2;
    const free = (x: number, y: number) => Math.max(Math.abs(x), Math.abs(y)) >= keep + half && out.every((o) => Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) >= (o.size + p.size) / 2 + gap);
    let best = { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) }, far = free(best.x, best.y) ? 0 : Infinity;
    for (let r = 6; far === Infinity && r < box.width + box.height; r += 6) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI, x = Math.max(-mx, Math.min(mx, p.x + r * Math.cos(a))), y = Math.max(-my, Math.min(my, p.y + r * Math.sin(a))), d = Math.hypot(x - p.x, y - p.y);
      if (d < far && free(x, y)) { best = { x, y }; far = d; }
    }
    out.push({ ...p, ...best });
  }
  return out;
}
