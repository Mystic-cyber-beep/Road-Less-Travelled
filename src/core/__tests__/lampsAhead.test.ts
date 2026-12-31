import { squareWays } from '../../data/keenWeek';
import { LonLat, haversine } from '../geo';
import { LIT_KEPT, LampRun, WAITING, addAhead, apartAt, lampsBehind, newRun, roadAhead, stepLamps } from '../lampsAhead';
import { m } from './helpers';

const lit = (r: LampRun) => r.lamps.filter((l) => l.lit).length, off = (r: LampRun) => r.lamps.length - lit(r), W = { walk: true, speed: 1.3 }, D = { walk: false, speed: 14 };
const start = (o = W) => stepLamps(stepLamps(newRun(), m(0, 0), o).run, m(3, 0), o).run;

test('off ahead, each on as it is reached, in order, and the road beyond is asked for in good time', () => {
  let r = addAhead(start(), [m(3, 0), m(1000, 0)], W), asked = 0; const order: number[] = [];
  expect([lit(r), off(r)]).toEqual([0, WAITING]);
  for (let x = 6; x < 290; x += 3) { const s = stepLamps(r, m(x, 2), W); s.run.lamps.forEach((l) => { if (l.lit && !order.includes(l.id)) { order.push(l.id); expect(haversine(l.p, m(x, 0))).toBeLessThan(14); } }); r = s.run; if (s.wants) asked++; }
  expect(order).toEqual([...order].sort((a, b) => a - b)); expect(order.length).toBeGreaterThanOrEqual(3); expect(asked).toBeGreaterThanOrEqual(1); expect(asked).toBeLessThanOrEqual(4);
  // more road found: those waiting don't move
  const waiting = r.lamps.filter((l) => !l.lit), more = addAhead(r, [m(290, 0), m(2000, 0)], W); for (const l of waiting) expect(more.lamps).toContainEqual(l); expect(off(more)).toBe(WAITING);
});
test('a position that changes nothing gives back the very same lamps, so nothing is drawn', () => {
  const r = addAhead(start(), [m(3, 0), m(1000, 0)], W); let same = r;
  for (let x = 4; x < 50; x += 2.5) same = stepLamps(same, m(x, 1), W).run;
  expect(same.lamps).toBe(r.lamps); expect(stepLamps(r, m(3.5, 0), W).run).toBe(r);
});
test('turning off: those ahead go without ever being lit, and it looks again at once', () => {
  let r = addAhead(start(), [m(3, 0), m(1000, 0)], W); r = stepLamps(r, m(10, 20), W).run;
  const s = stepLamps(r, m(10, 60), W); expect(off(s.run)).toBe(0); expect(lit(s.run)).toBe(0); expect(s.wants).toBe(true);
});
test('no road known: lit beside them now and then; few on a fast road; never more than so many', () => {
  let r = newRun(); for (let x = 0; x < 3000; x += 10) r = stepLamps(r, m(x, 0), D).run;
  expect(lit(r)).toBeGreaterThan(15); expect(lit(r)).toBeLessThanOrEqual(3000 / 140); expect(apartAt(false, 30)).toBeGreaterThan(250); expect(apartAt(false, 999)).toBe(500);
  for (let x = 3000; x < 12_000; x += 10) r = stepLamps(r, m(x, 0), D).run; expect(lit(r)).toBe(LIT_KEPT);
  const b = lampsBehind(Array.from({ length: 5000 }, (_, i) => m(i * 12, 0)), D); expect(lit(b)).toBeGreaterThan(20); expect(lit(b)).toBeLessThanOrEqual(LIT_KEPT);
});
test('the road ahead goes straight on over junctions, the way they are heading, never against a one-way street', () => {
  const ways = squareWays(2776, -699), w = ways.find((x) => x.nm === 'Sample Street 12' && x.c[0][0] === x.c[4][0])!, at: LonLat = [w.c[1][0] + 0.00002, w.c[1][1]];
  const north = roadAhead(ways, at, 4, 900)!, len = (l: LonLat[]) => l.reduce((s, p, i) => (i ? s + haversine(l[i - 1], p) : 0), 0);
  expect(len(north)).toBeGreaterThan(850); expect(north[north.length - 1][1]).toBeGreaterThan(at[1]); for (const p of north) expect(p[0]).toBeCloseTo(w.c[0][0], 5);
  const south = roadAhead(ways, at, 178, 300)!; expect(south[south.length - 1][1]).toBeLessThan(at[1]);
  expect(roadAhead(ways, at, 45, 300)).toBeNull(); expect(roadAhead(ways, [at[0] + 0.0009, at[1] + 0.0004], 0, 300)).toBeNull(); expect(roadAhead([], at, 0, 300)).toBeNull();
  const one = ways.map((x) => ({ ...x, ow: 1 as const })); expect(roadAhead(one, at, 178, 300)).toBeNull(); expect(roadAhead(one, at, 178, 300, true)).not.toBeNull();
});
