import { lampParts, lampSpots, lampSvg } from '../lamp';

test('off has no glow; coming on has less than lit; tiny is simpler; it is the same lamp as words', () => {
  const n = (on: number, h = 80) => lampParts({ x: 0, y: 0, h, on }), glow = (on: number) => n(on).filter((p) => p.t === 'circle' && p.r > 20).reduce((s, p) => s + (p as any).o * (p as any).r, 0);
  expect(glow(0)).toBe(0); expect(glow(0.4)).toBeGreaterThan(0); expect(glow(0.4)).toBeLessThan(glow(1));
  expect(n(1, 16).length).toBeLessThan(n(1).length); expect(n(5)).toEqual(n(1));
  const s = lampSvg({ x: 10, y: 90, h: 80, on: 1 }); expect(s).not.toMatch(/NaN|undefined|Gradient/); expect((s.match(/<(path|circle|ellipse)/g) ?? []).length).toBe(n(1).length);
});
test('a few lamps however long the road, beside it and leaning over it, never one on another', () => {
  const road = Array.from({ length: 400 }, (_, i): [number, number] => [i * 5, 100 + Math.sin(i / 9) * 60]), s = lampSpots(road, { most: 6 });
  expect(s).toHaveLength(6); expect(s.map((x) => x.at)).toEqual([...s.map((x) => x.at)].sort((a, b) => a - b));
  for (const x of s) expect(Math.min(...road.map((p) => Math.hypot(p[0] - x.x, p[1] - x.y)))).toBeLessThan(9);
  for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) expect(Math.hypot(s[i].x - s[j].x, s[i].y - s[j].y)).toBeGreaterThan(20);
  // out and back over the same road, a dot, and nothing at all
  const back = lampSpots([[0, 0], [100, 0], [0, 0]], { most: 6 }); for (let i = 0; i < back.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(back[i].x - back[j].x, back[i].y - back[j].y)).toBeGreaterThan(20);
  expect(lampSpots([[5, 5]])).toEqual([]); expect(lampSpots([])).toEqual([]);
  // a road straight up: a lamp on the right leans left, over it
  const up = lampSpots([[50, 200], [50, 0]], { most: 2 }); expect(up).toHaveLength(2); for (const l of up) expect(Math.sign(50 - l.x)).toBe(l.lean);
});
