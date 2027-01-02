import { lampSpots } from '../lamp';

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
