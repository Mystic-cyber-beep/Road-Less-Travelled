import { countCalls, m as metres } from './helpers';
import { walkDistance } from '../walk';
import { STOP, newStopWatch, readStopWatch, stepStopWatch } from '../stopWatch';
import { bounded, lane } from '../bounded';
import { mergeSamePlaces } from '../canonical';
import { haversine } from '../geo';

let seed = 7;
const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const N = () => Math.sqrt(-2 * Math.log(R())) * Math.cos(6.283 * R());
/** GPS around a person sitting still: errors that wander slowly, as real phones' do. */
function drift(n: number, x0: number, t0: number, tau: number, sd: number) {
  let x = 0, y = 0;
  const a = Math.exp(-3 / tau), b = sd * Math.sqrt(1 - a * a);
  return Array.from({ length: n }, (_, i) => { x = a * x + b * N(); y = a * y + b * N(); const [lon, lat] = metres(x0 + x, y); return { lon, lat, t: t0 + i * 3000, acc: 10, speed: 0 }; });
}
const go = (n: number, v: number, t0: number) => Array.from({ length: n }, (_, i) => { const [lon, lat] = metres(i * 3 * v, 0); return { lon, lat, t: t0 + i * 3000, acc: 8, speed: v }; });

test.each([[5, 5], [60, 5], [120, 6]])('ten minutes sitting still adds almost no distance (drift %is, %im)', (tau, sd) => {
  let worst = 0;
  for (let k = 0; k < 20; k++) worst = Math.max(worst, walkDistance(drift(200, 0, 1e12, tau, sd)));
  expect(worst).toBeLessThan(45);
});
test('a real walk, even a slow one, keeps its full distance (within 3%)', () => {
  for (const v of [0.5, 0.9, 1.4]) {
    const d = walkDistance(go(700, v, 1e12)), want = 699 * 3 * v;
    expect(Math.abs(d - want) / want).toBeLessThan(0.03);
  }
});
test('drifting GPS while sitting still is still "stopped"; walking is not', () => {
  const t0 = 1e12;
  const w = stepStopWatch(newStopWatch(t0), go(100, 1.3, t0), true);
  expect(readStopWatch(w, w.lastFixAt, true).state).toBe('moving');
  const s = stepStopWatch(w, drift(170, 386, w.lastFixAt + 3000, 60, 6), true);
  expect(readStopWatch(s, s.lastFixAt, true).state).toBe('end');
  expect(readStopWatch(s, s.lastFixAt, false).state).toBe('end');
});
test('no fixes: not "stopped", and nothing ends before the first one', () => {
  expect(readStopWatch(newStopWatch(0), 5 * 3600_000, true).state).toBe('no-gps');
  const s = stepStopWatch(newStopWatch(1), [{ t: 10, lat: 0, lon: 0, speed: 1, acc: 5 }], true);
  expect(readStopWatch(s, 10 + STOP.silence - 1, true).state).toBe('no-gps');
  expect(readStopWatch(s, 10 + STOP.silence, true).state).toBe('end');
});
test('work that never answers gives way; the next job still runs', async () => {
  const next = lane(30);
  const a = next(() => new Promise(() => {}));
  const b = next(async () => 5);
  expect((await a).state).toBe('late');
  expect(await b).toEqual({ state: 'done', value: 5 });
  expect((await bounded(async () => { throw new Error('x'); }, 50)).state).toBe('failed');
});
test('merging a whole city’s places is quick (it once took a second, every few seconds of a walk)', () => {
  const pl = Array.from({ length: 6000 }, (_, i) => ({ id: `node/${i}`, name: `Place number ${i}`, kind: 'cafe', source: 'osm', info: {}, lonlat: [138.4 + R() * 0.5, -35.1 + R() * 0.5] })) as any;
  let measured = 0;
  const { calls, result } = countCalls(String.prototype, 'normalize', () => mergeSamePlaces(pl, (a, b) => { measured++; return haversine(a, b); }));
  expect(result).toHaveLength(6000);
  // counted, not timed, so a busy computer makes no difference: each name is worked out once, and
  // distances only for places that could be the same (it was 750,000 names and 380,000 distances)
  expect(calls).toBeLessThanOrEqual(12_000);
  expect(measured).toBeLessThan(1000);
});
