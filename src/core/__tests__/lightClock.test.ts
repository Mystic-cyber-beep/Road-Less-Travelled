/** The lights go up the road at their own pace, however unevenly the phone draws: held up, they wait where they were. */
import { lightClock } from '../lightClock';

const run = (gaps: number[], long = 4200) => { const c = lightClock(long); let t = 1000; const seen = [c.at(t)]; for (const g of gaps) seen.push(c.at(t += g)); return { seen, c }; };
const leaps = (x: number[]) => Math.max(...x.slice(1).map((v, i) => v - x[i]));
const every = (ms: number, n: number) => Array(n).fill(ms) as number[];

test('on a quick phone: a moment in the dark, then the whole road in the time it always took', () => {
  const { seen } = run(every(16, 400));
  expect(seen[Math.floor(690 / 16)]).toBe(0); expect(seen[Math.floor(760 / 16)]).toBeGreaterThan(0);
  expect(seen.findIndex((x) => x === 1) * 16).toBeGreaterThan(4850); expect(seen.findIndex((x) => x === 1) * 16).toBeLessThan(4950);
});
test('a phone that is still busy with the trip just saved: the dark waits, and no lamp is missed', () => {
  const { seen } = run([157, 1387, ...every(158, 60)]); // as the practice phone drew it, 31 December
  expect(seen[2]).toBe(0); expect(leaps(seen)).toBeLessThan(0.1); expect(seen[seen.length - 1]).toBe(1);
});
test('held up half way: it carries on from the lamp it was at', () => {
  const { seen, c } = run([...every(16, 170), 1300, ...every(16, 300)]);
  expect(leaps(seen)).toBeLessThan(0.13); expect(seen[seen.length - 1]).toBe(1); expect(c.leap()).toBeCloseTo(leaps(seen), 6);
});
test('however slowly a phone draws, it ends, and never goes back', () => {
  const { seen } = run(every(900, 30)); expect(seen[seen.length - 1]).toBe(1);
  expect(seen.every((x, i) => !i || x >= seen[i - 1])).toBe(true); expect(run([-50, ...every(16, 400)]).seen.pop()).toBe(1);
});
