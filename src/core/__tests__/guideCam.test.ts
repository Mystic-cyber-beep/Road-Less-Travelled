import { bearingDiff } from '../geo';
import { guideCam, justDone, lampsGone, placeOn } from '../guideCam';
import { newNav, planOf, viewNav } from '../navigation';
import { m, toM } from './helpers';

const line = [m(0, 0), m(0, 1000), m(1000, 1000)], plan = planOf({ line, distance: 2000, duration: 150, steps: [{ turn: 'start', at: 0 }, { turn: 'right', at: 1000 }, { turn: 'arrive', at: 2000 }], notices: [], by: 'x', credit: 'x', at: 0 }, m(1000, 1000));
const cam = (along: number, prev: any = null, speed = 14, walk = false) => { const s = { ...newNav(), phase: 'following' as const, along, fixAt: 0, goodAt: 0 }; return guideCam(plan, s, viewNav(plan, s, 0), { at: placeOn(plan, along), speed, heading: 0 }, prev, 1000, walk, 400); };

test('it looks along the road, turns before the bend, and leans', () => {
  expect(cam(300).bearing).toBeCloseTo(0, 0); expect(cam(300).pitch).toBeGreaterThan(40);
  expect(cam(990).bearing).toBeGreaterThan(20); expect(cam(990).bearing).toBeLessThan(90); expect(bearingDiff(cam(1200).bearing, 90)).toBeLessThan(1);
  expect(Math.abs(cam(1200, cam(900)).bearing - cam(900).bearing)).toBeLessThan(75); // never whips round
});
test('closer when slow and near a turn', () => { expect(cam(900).zoom).toBeGreaterThan(cam(300).zoom); expect(cam(300, null, 1.4, true).zoom).toBeGreaterThan(cam(300).zoom); });
test('the car is drawn on the road, and only the last stretch behind it is redrawn', () => {
  expect(toM(placeOn(plan, 1500))[0] / 500).toBeCloseTo(1, 1); expect(placeOn(plan, 99_999)).toEqual(line[2]);
  expect(justDone(plan, 1200, 500).map((p) => toM(p).map((x) => Math.round(x / 50) * 50))).toEqual([[0, 700], [0, 1000], [200, 1000]]);
});

test('street lights come on behind the car, one at a time, and never ahead, on the road or in front of a turn', () => {
  const at = (along: number, facing = 0) => lampsGone(plan, along, facing, false), ids = (along: number, f = 0) => at(along, f).map((l) => l.id);
  expect(lampsGone(plan, 40, 0, false)).toEqual([]);
  expect(ids(130)).toEqual([1, 2, 3]); expect(ids(160)).toEqual([1, 2, 3, 4]); expect(at(160)[0]).toEqual(at(130)[0]);
  expect(lampsGone(plan, 900, 0, false, 30).length).toBeGreaterThan(2); expect(toM(lampsGone(plan, 900, 0, false, 30)[1].p)[1] - toM(lampsGone(plan, 900, 0, false, 30)[0].p)[1]).toBeCloseTo(140, -1); // further apart on a fast road
  for (let a = 0; a <= 1990; a += 10) {
    const c = a < 1000 ? 0 : 90, me = toM(placeOn(plan, a)), l = at(a, c);
    expect(l.length).toBeLessThanOrEqual(6);
    for (const one of l) { const [x, y] = toM(one.p); expect(one.lit).toBe(true); expect(c ? x : y).toBeLessThan((c ? me[0] : me[1]) + 1); expect(Math.min(Math.abs(x), Math.abs(y - 1000))).toBeGreaterThan(5); }
  }
  // back along the same road: the lamps it passed on the way out are beside the way to go now, so they are left out
  const back = planOf({ ...plan.route, line: [m(0, 0), m(0, 1000), m(12, 1000), m(12, 0)], distance: 2012 }, m(12, 0));
  for (const l of lampsGone(back, 1300, 180, false)) expect(toM(l.p)[1]).toBeGreaterThan(700);
});

describe('read at a glance, whichever poster it is', () => {
  const { LOOKS, contrast, mix, grounds } = require('../posterMap') as typeof import('../posterMap');
  const { glanceLook, wayStandsOut } = require('../guideCam') as typeof import('../guideCam');
  test.each(LOOKS.map((l) => [l.name, l] as const))('%s: the words on the sky, and the way on the ground', (_, l) => {
    const g = glanceLook(l), at = (k: number) => (k < 0.55 ? mix(g.sky[0], g.sky[1], k / 0.55) : mix(g.sky[1], g.sky[2], (k - 0.55) / 0.45));
    for (let k = 0; k <= 0.9; k += 0.05) expect(contrast(g.skyText, at(k))).toBeGreaterThanOrEqual(4.4);
    expect(wayStandsOut(g)).toBe(true); expect(wayStandsOut(g, true)).toBe(true); expect(grounds(g)).toEqual(grounds(l));
  });
  test.each(LOOKS.map((l) => [l.name, l] as const))('%s after sunset, as the main map is from six: the same', (_, day) => {
    const { duskOf, GOLD } = require('../litMap') as typeof import('../litMap'), { wayAhead } = require('../guideCam') as typeof import('../guideCam'), g = glanceLook(duskOf(day)), at = (k: number) => (k < 0.55 ? mix(g.sky[0], g.sky[1], k / 0.55) : mix(g.sky[1], g.sky[2], (k - 0.55) / 0.45));
    for (let k = 0; k <= 0.9; k += 0.05) expect(contrast(g.skyText, at(k))).toBeGreaterThanOrEqual(4.4);
    expect(wayStandsOut(g)).toBe(true); expect(wayStandsOut(g, true)).toBe(true);
    for (const l of [glanceLook(day), g]) expect(wayAhead(l).line).not.toBe(GOLD.road); // gold is only what is behind them
  });
  test('only Red Earth is changed, and only its sky', () => {
    expect(LOOKS.filter((l) => glanceLook(l) !== l).map((l) => l.id)).toEqual(['red']);
    const red = LOOKS.find((l) => l.id === 'red')!; expect({ ...glanceLook(red), sky: 0 }).toEqual({ ...red, sky: 0 });
  });
});
