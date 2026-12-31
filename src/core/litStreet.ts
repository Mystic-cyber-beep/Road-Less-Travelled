/** The golden street of a light-up (components/UnlitScene.tsx): its smooth edges, the footprints of a walk and the road paint of a drive. */
export interface OnWay { x: number; y: number; /** how big things look there, 1 at their feet */ d: number; /** how far along the picture */ m: number; /** gone on foot */ foot: boolean }
type Raw = Omit<OnWay, 'm'>;
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(b.x - a.x, b.y - a.y);
const mix = (a: OnWay, b: OnWay, m: number): OnWay => { const f = (m - a.m) / (b.m - a.m || 1); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, d: a.d + (b.d - a.d) * f, m, foot: b.foot }; };

/**
 * The way as a street `wide` across can be drawn: evenly stepped, and its corners rounded to about the street's own width, so that its
 * edges never tear. Where one part begins at the end of the last (parked, then on foot) they are one street, if `join`.
 */
export function smoothWay(parts: Raw[][], wide: number, join: boolean): OnWay[][] {
  const ways: Raw[][] = [];
  for (const p of parts) { if (p.length < 2) continue; const last = ways[ways.length - 1], end = last?.[last.length - 1]; if (join && end && gap(end, p[0]) < wide * end.d * 1.5) last.push(...p); else ways.push([...p]); }
  const long = (r: Raw[]) => r.reduce((s, p, i) => (i ? s + gap(r[i - 1], p) : 0), 0), by = Math.max(4, ways.reduce((s, r) => s + long(r), 0) / 170);
  let from = 0;
  return ways.map((r) => {
    let m = 0; const w = r.map((p, i): OnWay => { if (i) m += gap(r[i - 1], p); return { ...p, m }; }), n = Math.max(2, Math.ceil(m / by));
    let i = 1, even = Array.from({ length: n + 1 }, (_, k) => { const to = (m * k) / n; while (i < w.length - 1 && w[i].m < to) i++; return mix(w[i - 1], w[i], to); });
    for (let pass = 0; pass < 2; pass++) even = even.map((q, k) => {
      const reach = Math.min(k, n - k, Math.round((wide * q.d * 1.1) / (m / n || 1))); // the two ends stay where they are
      let x = 0, y = 0, all = 0;
      for (let j = -reach; j <= reach; j++) { const f = reach + 1 - Math.abs(j); x += even[k + j].x * f; y += even[k + j].y * f; all += f; }
      return { ...q, x: x / all, y: y / all };
    });
    let at = from; const out = even.map((q, k) => { if (k) at += gap(even[k - 1], q); return { ...q, m: at }; });
    from = at;
    return out;
  });
}

const N = (v: number) => v.toFixed(1);
/** Every piece is drawn round the same way, so where they lie over each other none is cut out of another. */
const disc = (q: OnWay, r: number) => `M${N(q.x - r)} ${N(q.y)}a${N(r)} ${N(r)} 0 1 0 ${N(2 * r)} 0a${N(r)} ${N(r)} 0 1 0 ${N(-2 * r)} 0Z`;
/** The street from `from` to `to`, `half(d)` to each side: round at its ends (unless `flat`) and round at any corner too sharp for its width. */
export function band(ways: OnWay[][], from: number, to: number, half: (d: number) => number, flat = false): string {
  let s = '';
  for (const r of ways) {
    const p: OnWay[] = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i - 1], b = r[i];
      if (a && a.m < from && b.m > from) p.push(mix(a, b, from));
      if (b.m >= from && b.m <= to) p.push(b);
      else if (a && a.m < to && b.m > to) p.push(mix(a, b, to));
    }
    const q: OnWay[] = []; // a step too short to have a direction would put a lump in the edge
    p.forEach((x, i) => { if (q.length && gap(q[q.length - 1], x) < 1.5) { if (i < p.length - 1) return; if (q.length > 1) q.pop(); } q.push(x); });
    if (q.length < 2) continue;
    if (!flat) s += disc(q[0], half(q[0].d));
    let L: string[] = [], R: string[] = [];
    const side = (x: OnWay, dx: number, dy: number) => { const n = Math.hypot(dx, dy) || 1, w = half(x.d); L.push(`${N(x.x - (dy / n) * w)} ${N(x.y + (dx / n) * w)}`); R.push(`${N(x.x + (dy / n) * w)} ${N(x.y - (dx / n) * w)}`); };
    const close = () => { s += `M${[...L, ...R.reverse()].join('L')}Z`; L = []; R = []; };
    q.forEach((x, i) => {
      const a = q[i - 1], b = q[i + 1];
      if (!a || !b) { const [e, f] = a ? [a, x] : [x, b]; side(x, f.x - e.x, f.y - e.y); return; }
      const ax = x.x - a.x, ay = x.y - a.y, bx = b.x - x.x, by = b.y - x.y, turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
      if (turn < 0.4 && turn * half(x.d) < Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)) * 0.9) { side(x, b.x - a.x, b.y - a.y); return; }
      side(x, ax, ay); close(); s += disc(x, half(x.d)); side(x, bx, by);
    });
    close();
    if (!flat) s += disc(q[q.length - 1], half(q[q.length - 1].d));
  }
  return s;
}
export function spotOn(ways: OnWay[][], m: number): OnWay {
  let last = ways[0][0];
  for (const r of ways) for (let i = 1; i < r.length; i++) { if (r[i].m >= m) return m <= r[i - 1].m ? r[i - 1] : mix(r[i - 1], r[i], m); last = r[i]; }
  return last;
}

/** One mark on the street: `m` is how far the lights must have come for it to show. */
export interface Mark { m: number; d: string; /** the thin dark edge round it */ edge?: string }
/** Little footprints on the parts gone on foot, left and right, smaller further off. */
export function footprints(ways: OnWay[][], wide: number): Mark[] {
  const out: Mark[] = [];
  for (const r of ways) for (let m = r[0].m + wide * r[0].d * 0.5, n = 0, end = r[r.length - 1].m; m < end && out.length < 260; n++) {
    const p = spotOn([r], m), q = spotOn([r], Math.min(end, m + 2)), g = gap(p, q) || 1, ux = (q.x - p.x) / g, uy = (q.y - p.y) / g, w = wide * p.d, s = n % 2 ? 1 : -1, z = w * 0.13;
    if (p.foot && w > 3) {
      const x = p.x - uy * w * 0.17 * s, y = p.y + ux * w * 0.17 * s, turn = (Math.atan2(ux, -uy) * 180) / Math.PI, ry = z * 1.05, sx = x + ux * z * 0.5, sy = y + uy * z * 0.5, hx = x - ux * z * 1.15, hy = y - uy * z * 1.15, h = z * 0.52;
      const oval = (cx: number, cy: number, rx: number, tall: number) => `M${N(cx - ux * tall)} ${N(cy - uy * tall)}a${N(rx)} ${N(tall)} ${turn.toFixed(0)} 1 0 ${N(2 * ux * tall)} ${N(2 * uy * tall)}a${N(rx)} ${N(tall)} ${turn.toFixed(0)} 1 0 ${N(-2 * ux * tall)} ${N(-2 * uy * tall)}Z`;
      out.push({ m: m + z, d: oval(sx, sy, z * 0.72, ry) + oval(hx, hy, h, h) });
    }
    m += Math.max(3, w * 0.62);
  }
  return out;
}
/** The dashes as the main map has them (its DASH), in widths of the road and of a dash: `long` and `gap` as they are seen, round ends and all. */
export const PAINT = { wide: 0.27, long: 3.4, gap: 2.9, edge: 1.55, /** narrower than this on the screen, only the gold is drawn */ least: 1.5 } as const;
/** A real road's paint down the middle, line, gap, line, smaller further off as the road is. On the parts driven; with `everywhere`, on all of it. */
export function roadPaint(ways: OnWay[][], wide: number, everywhere = false): Mark[] {
  const out: Mark[] = [];
  for (const r of ways) for (let end = r[r.length - 1].m, m = r[0].m + wide * r[0].d * 0.6; m < end && out.length < 260;) {
    const dash = (d: number) => wide * d * PAINT.wide, w = dash(spotOn([r], m).d), to = m + w * PAINT.long, round = w / 2, a = spotOn([r], m), b = spotOn([r], to);
    if (to > end) break;
    if (dash(b.d) >= PAINT.least && (everywhere || (!a.foot && !b.foot))) out.push({ m: to, d: band([r], m + round, to - round, (d) => dash(d) / 2), edge: band([r], m + round, to - round, (d) => (dash(d) / 2) * PAINT.edge) });
    m = to + w * PAINT.gap;
  }
  return out;
}
