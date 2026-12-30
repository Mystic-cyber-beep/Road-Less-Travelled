import { bearingDiff } from '../geo';
import { guideCam, justDone, placeOn } from '../guideCam';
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

describe('read at a glance, whichever poster it is', () => {
  const { LOOKS, contrast, mix, grounds } = require('../posterMap') as typeof import('../posterMap');
  const { glanceLook, wayStandsOut } = require('../guideCam') as typeof import('../guideCam');
  test.each(LOOKS.map((l) => [l.name, l] as const))('%s: the words on the sky, and the way on the ground', (_, l) => {
    const g = glanceLook(l), at = (k: number) => (k < 0.55 ? mix(g.sky[0], g.sky[1], k / 0.55) : mix(g.sky[1], g.sky[2], (k - 0.55) / 0.45));
    for (let k = 0; k <= 0.9; k += 0.05) expect(contrast(g.skyText, at(k))).toBeGreaterThanOrEqual(4.4);
    expect(wayStandsOut(g)).toBe(true); expect(wayStandsOut(g, true)).toBe(true); expect(grounds(g)).toEqual(grounds(l));
  });
  test('only Red Earth is changed, and only its sky', () => {
    expect(LOOKS.filter((l) => glanceLook(l) !== l).map((l) => l.id)).toEqual(['red']);
    const red = LOOKS.find((l) => l.id === 'red')!; expect({ ...glanceLook(red), sky: 0 }).toEqual({ ...red, sky: 0 });
  });
});
