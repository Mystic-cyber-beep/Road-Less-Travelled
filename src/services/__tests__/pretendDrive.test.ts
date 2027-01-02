/** Run 139: what was the practice run's own doing (one way told three times; a car sent back to the start), and what was the app's (a parked car given new ways). */
import { LonLat } from '../../core/geo';
import { m } from '../../core/__tests__/helpers';
import { phoneWay } from '../../core/phoneRoute';
import { WayGraph } from '../../core/wayGraph';
import { once, onwards } from '../../../tools/live-test/pretendCar';
import { endGuidance, guidance, onFix, startGuidance, subscribeGuidance } from '../guidance';
import { NoRoute } from '../routing';

const settle = () => new Promise((r) => setImmediate(r));
const extra = { notices: [], by: 'x', credit: 'x', at: 0 };
beforeEach(() => { require('expo-location').watchPositionAsync = async () => ({ remove() {} }); });
afterEach(() => endGuidance());

test('a slow answer: the app sends the same again, and the server counts it once', async () => {
  jest.useFakeTimers(); const real = globalThis.fetch, came: any[][] = []; let slow = 2;
  globalThis.fetch = ((_: string, o: any) => { came.push(JSON.parse(o.body)); return slow-- > 0 ? new Promise((_r, no) => o.signal.addEventListener('abort', () => no(new Error('aborted')))) : Promise.resolve({}); }) as any;
  try {
    const { timed } = require('../driveCheck') as typeof import('../driveCheck');
    timed({ download: 1, work: 2, again: false, km: 3 }); await jest.advanceTimersByTimeAsync(10_000);
    timed({ download: 1, work: 2, again: false, km: 3 }); await jest.advanceTimersByTimeAsync(5_000);
    expect(came.flat().length).toBeGreaterThan(2); // the same one more than once, and a second just like it
    const fresh = once<any>(); expect(came.flatMap((x) => fresh(x))).toHaveLength(2);
  } finally { globalThis.fetch = real; jest.useRealTimers(); }
});

/** 2 km north, then east. The app is opened again 468 m along it, and the pretend car goes on. */
const line = [...Array.from({ length: 101 }, (_, i) => m(0, i * 20)), ...Array.from({ length: 50 }, (_, i) => m((i + 1) * 20, 2000))] as LonLat[];
async function goOn(path: LonLat[]) {
  const said: string[] = [], route = { line, distance: 3000, duration: 300, steps: [{ turn: 'start', at: 0 }, { turn: 'right', at: 2000 }, { turn: 'arrive', at: 3000 }], ...extra } as any;
  startGuidance({ name: 'Made-up Falls', to: line[line.length - 1] }, route, { now: 0, by: { name: 'x', onPhone: true, route: async () => { throw new NoRoute('offline'); } } as any });
  const un = subscribeGuidance(() => { const l = guidance()?.line; if (l && said[said.length - 1] !== l) said.push(l); });
  const south = path[0][1] < m(0, 468)[1]; // at 20 m a second, to the first point and on along it
  for (let s = 1; s <= 20; s++) { const y = 468 + (south ? -20 : 20) * s; onFix({ t: s * 1000, lonlat: m(0, y), acc: 5, speed: 20, heading: south ? 180 : 0 }, s * 1000); await settle(); }
  un(); return said;
}
test('carried on with, the car goes on from where it is; sent back to the start, the app is right to say so', async () => {
  const o = onwards(line as any, m(0, 468) as any, 468);
  expect(o.path[0][1]).toBeGreaterThan(m(0, 468)[1]); expect(o.along).toBeCloseTo(460, -1.5);
  expect((await goOn(o.path)).join()).not.toMatch(/off the route/); endGuidance();
  expect((await goOn(line.slice(1))).join()).toMatch(/off the route/); // what run 139 did
  // the server really does so
  expect(require('fs').readFileSync(`${__dirname}/../../../tools/live-test/server.ts`, 'utf8')).toMatch(/for \(const e of fresh\(all\)\)[\s\S]*if \(e\.first\) \{.*nav\.driven \? onwards\(e\.line, mine\.at, nav\.driven\)/);
});

describe('directions left on', () => {
  const N = 20, D = 120, id = (i: number, j: number) => i * 100 + j + 1, a = Array.from({ length: N + 1 }, (_, j) => j);
  const graph = new WayGraph(a.flatMap((i) => [{ id: 1000 + i, n: a.map((j) => id(i, j)), c: a.map((j) => m(i * D, j * D)), h: 'residential', nm: `North ${i}` }, { id: 2000 + i, n: a.map((j) => id(j, i)), c: a.map((j) => m(j * D, i * D)), h: 'residential', nm: `East ${i}` }]) as any, { turns: [], round: [] });
  const END = m(2400, 2400), way = (from: LonLat, heading?: number | null) => ({ ...phoneWay(graph, from, END, { heading })!, ...extra }) as any;
  let asked = 0; const by = { name: 'this phone', onPhone: true, route: async (q: any) => { asked++; return way(q.from, q.heading); } } as any;
  // parked 45 m from the street, the reading swaying some 20 m about it, sometimes with a little speed nobody has
  const sway = (s: number): LonLat => m(600 + 45 + 20 * Math.sin(s / 11), 660 + 20 * Math.cos(s / 17));

  test.each([['from there', false], ['after driving there', true]])('parked off the road for half an hour, %s: not one new way after another', async (_, drove) => {
    asked = 0; let t = 0; startGuidance({ name: 'Made-up Falls', to: END }, way(m(600, drove ? 260 : 660)), { by, now: 0 });
    if (drove) for (let y = 260; y <= 660; y += 12) { t += 1000; onFix({ t, lonlat: m(600, y), acc: 5, speed: 12, heading: 0 }, t); await settle(); }
    for (let s = 0; s < 1800; s++) { t += 1000; onFix({ t, lonlat: sway(s), acc: 10, speed: s % 7 ? 0 : 4, heading: (s * 37) % 360 }, t); await settle(); }
    expect(asked).toBeLessThanOrEqual(drove ? 1 : 0); // one is fair: they did leave the way
  });
  test('driven off the other way from there, they still get a new one soon', async () => {
    asked = 0; let t = 0; startGuidance({ name: 'Made-up Falls', to: END }, way(m(600, 660)), { by, now: 0 });
    for (let s = 0; s < 60; s++) { t += 1000; onFix({ t, lonlat: sway(s), acc: 10, speed: 0, heading: null }, t); await settle(); }
    const from = t; for (let x = 590; x > 300 && !asked; x -= 10) { t += 1000; onFix({ t, lonlat: m(x, 600), acc: 5, speed: 10, heading: 270 }, t); await settle(); }
    expect(asked).toBe(1); expect(t - from).toBeLessThan(20_000);
  });
});
