import * as fs from 'fs';
import * as path from 'path';
import { lampSpots, standsClear } from '../lamp';
import { Seen, footBeside } from '../lampClear';

const root = path.join(__dirname, '../../..'), art = path.join(root, 'assets/lamps'), file = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const size = (f: string) => { const b = fs.readFileSync(path.join(art, f)); return [b.readUInt32BE(16), b.readUInt32BE(20), b.length]; };

test('the lantern has all its pictures, in the sizes they are drawn at, and together they are small', () => {
  const styles = fs.readdirSync(art, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name), frame = /FRAME = (\{.*\});/.exec(file('src/data/lampArt.ts'))![1], F = new Function(`return ${frame}`)() as Record<string, { w: number; over: number; under: number }>;
  expect(styles).toEqual(['heritage']); // one lantern: no spare one goes into the app
  for (const s of styles) { let all = 0; for (const t of ['night', 'day']) {
    for (const on of ['off', 'lit']) { for (const z of Object.keys(F)) { const [w, h, n] = size(`${s}/${z}-${t}-${on}.png`); all += n; expect(Math.abs(w / h - F[z].w / (1 + F[z].over + F[z].under))).toBeLessThan(0.01); } const m = size(`${s}/map-${t}-${on}@3x.png`); all += m[2]; expect(m.slice(0, 2)).toEqual([150, 144]); }
    const on = size(`${s}/map-${t}-on@3x.png`), glow = size(`${s}/glow-${t}@3x.png`); all += on[2] + glow[2]; expect([on.slice(0, 2), glow.slice(0, 2)]).toEqual([[150, 144], [234, 192]]);
  } expect(all).toBeLessThan(260_000); }
});
test('on a picture neither the post nor the head is drawn over the road, where there is a place for that', () => {
  const roads: [number, number][][] = [Array.from({ length: 60 }, (_, i) => [i * 6, 200 + Math.sin(i / 6) * 12]), Array.from({ length: 60 }, (_, i) => [150 + Math.sin(i / 7) * 14, 30 + i * 6])];
  for (const r of roads) { const s = lampSpots(r, { most: 6, apart: 40, off: 11, tall: 28, half: 3 }); expect(s.length).toBeGreaterThan(3); for (const l of s) expect(standsClear(l.x, l.y, 28, 3, [r])).toBe(true); }
  expect(standsClear(50, 110, 30, 3, [[[0, 100], [100, 100]]])).toBe(false); expect(standsClear(50, 90, 30, 3, [[[0, 100], [100, 100]]])).toBe(true);
});
test('where a trip lights up: on the near side of a road running across, it goes to the far side', () => {
  const run: Seen[] = Array.from({ length: 40 }, (_, i) => ({ x: i * 8, y: 300, d: 1, m: i * 8 })); // the near side would have its post over the road
  for (const side of [1, -1] as const) expect(footBeside([run], run[20], 24, side, 62)!.y).toBeLessThan(300);
});
test('Home carries the R, the name and Life, mapped., under the photo and never on it', () => {
  const home = file('src/components/home/Home.tsx'), photo = home.slice(home.indexOf('function Photo('), home.indexOf('function Words('));
  expect(home).toMatch(/testID="home-brand"><BrandLockup line tagline/); expect(photo).not.toMatch(/Brand|<T/); expect(home.indexOf('home-brand')).toBeGreaterThan(home.indexOf('<Words photo')); expect(file('src/components/brand.tsx')).toContain('LIFE, MAPPED.');
});
