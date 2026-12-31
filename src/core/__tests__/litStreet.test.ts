import * as fs from 'fs';
import * as path from 'path';
import { band, footprints, roadPaint, smoothWay, spotOn } from '../litStreet';

const part = (xy: [number, number][], foot: boolean, d = 1) => xy.map(([x, y]) => ({ x, y, d, foot }));
const drive = part([[100, 700], [104, 690], [96, 684], [100, 600], [180, 600], [178, 570], [186, 560], [180, 500]], false), walk = part([[186, 496], [240, 460], [240, 400]], true);
/** Turns between one step and the next, in degrees. */
const sharpest = (r: { x: number; y: number }[]) => Math.max(...r.slice(2).map((c, i) => { const a = r[i], b = r[i + 1], ax = b.x - a.x, ay = b.y - a.y, bx = c.x - b.x, by = c.y - b.y; return (Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180) / Math.PI; }));
/** The way round each piece is drawn: all the same, or one would cut a hole in another. */
const area = (piece: string) => { const p = piece.slice(1, -1).split('L').map((q) => q.split(' ').map(Number)); return p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0); };

test('parked and then on foot is one street, its corners rounded and its two ends where they were; apart, they stay apart', () => {
  const ways = smoothWay([drive, walk], 24, true); expect(ways).toHaveLength(1);
  const w = ways[0]; expect([w[0].x, w[0].y, w[w.length - 1].x, w[w.length - 1].y].map(Math.round)).toEqual([100, 700, 240, 400]);
  expect(sharpest(w.slice(2, -2))).toBeLessThan(25); for (let i = 1; i < w.length; i++) expect(w[i].m).toBeGreaterThan(w[i - 1].m);
  expect(smoothWay([drive, walk], 24, false)).toHaveLength(2); expect(smoothWay([drive, part([[300, 300], [320, 200]], true)], 24, true)).toHaveLength(2);
  expect(smoothWay([part(Array.from({ length: 5000 }, (_, i) => [i % 300, 700 - i / 10]), false)], 24, true)[0].length).toBeLessThan(180); // drawn again at every picture
});
test('round at both ends and at a corner too sharp for it, however far the lights have come, and no piece cuts another', () => {
  const ways = [[[0, 0], [100, 0], [100, 100]].map(([x, y], i) => ({ x, y, d: 1, foot: false, m: i * 100 }))], pieces = (s: string) => s.match(/M[^M]+/g)!;
  const s = band(ways, 0, Infinity, () => 12); expect(s.match(/a12.0/g)).toHaveLength(6); // three discs of two halves
  expect(band(ways, 0, 50, () => 12).match(/a12.0/g)).toHaveLength(4); expect(band(ways, 0, 50, () => 12)).toContain('50.0'); expect(band(ways, 0, 50, () => 12, true)).not.toContain('a');
  for (const p of pieces(s).filter((x) => x.includes('L'))) expect(area(p)).toBeLessThan(0); // against the clock, as sweep 0 is
  expect(s).not.toMatch(/0 1 1 /); expect(s).not.toContain('NaN');
});
test('footprints only where they walked, the road’s dashes only where they drove, smaller further off', () => {
  const ways = smoothWay([drive, walk.map((p) => ({ ...p, d: 0.6 }))], 24, true), parked = ways[0].find((p) => p.foot)!.m, feet = footprints(ways, 24), paint = roadPaint(ways, 24);
  expect(feet.length).toBeGreaterThan(5); expect(paint.length).toBeGreaterThan(5);
  for (const f of feet) expect(f.m).toBeGreaterThan(parked); for (const p of paint) expect(p.m).toBeLessThanOrEqual(parked);
  expect(footprints([ways[0].filter((p) => !p.foot)], 24)).toEqual([]); expect(roadPaint([ways[0].filter((p) => p.foot)], 24)).toEqual([]); expect(roadPaint([ways[0].filter((p) => p.foot)], 24, true).length).toBeGreaterThan(2);
  const far = [Array.from({ length: 60 }, (_, i) => ({ x: 0, y: 600 - i * 8, d: 1 - i / 80, foot: false, m: i * 8 }))], m = roadPaint(far, 24).map((p) => p.m), step = m.slice(1).map((x, i) => x - m[i]); expect(step[0]).toBeGreaterThan(step[step.length - 1] * 1.8);
  for (const p of roadPaint(far, 24)) expect(p.edge).toBeTruthy(); expect(spotOn(far, 9999).y).toBe(600 - 59 * 8);
});
test('the light-up is night in every colour the app has, with one yellow button', () => {
  const read = (f: string) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8'), scene = read('components/UnlitScene.tsx');
  expect(scene).not.toMatch(/useTheme|DAY|gulf/); expect(scene).toContain('s.me.color');
  for (const f of ['app/lit/[id].tsx', 'app/unlit.tsx']) { expect(read(f)).not.toMatch(/morning|dawn|#F3E2BD/i); expect(read(f)).toContain("useStatusBar('light')"); expect(read(f).match(/kind="cta"/g)).toHaveLength(1); }
});
