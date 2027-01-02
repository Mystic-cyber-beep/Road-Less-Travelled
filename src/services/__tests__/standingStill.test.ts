/**
 * An iPhone asked for positions with no smallest move (0) says nothing while it stands still: then a red light sounds like a lost
 * signal, and a recording has a hole in it. Measured on the practice iPhone, run 115: 41 seconds.
 */
import { readFileSync } from 'node:fs';
import { m } from '../../core/__tests__/helpers';
import { newNav, planOf, stepNav, trueHeading, trueSpeed, NavFix } from '../../core/navigation';

const src = (f: string) => readFileSync(`${__dirname}/../../${f}`, 'utf8');
const fix = (t: number, x: number, y: number, speed: number | null = null): NavFix => ({ t: t * 1000, lonlat: m(x, y), acc: 5, speed, heading: null });

test.each([['ios', -1], ['android', 0]] as const)('%s: everything that guides or records goes on hearing at a red light', async (os, every) => {
  jest.resetModules(); require('react-native').Platform.OS = os;
  const L = require('expo-location'), watched: any[] = [], started: any[] = [];
  L.watchPositionAsync = async (o: any) => { watched.push(o); return { remove() {} }; };
  L.startLocationUpdatesAsync = async (_: string, o: any) => { started.push(o); };
  const guide = require('../guidance') as typeof import('../guidance'), tracking = require('../tracking') as typeof import('../tracking');
  guide.startGuidance({ name: 'Made-up Falls', to: m(0, 1000) }, { line: [m(0, 0), m(0, 1000)], distance: 1000, duration: 90, steps: [], notices: [] } as any, { by: null }); guide.endGuidance();
  for (const mode of ['manual', 'auto', 'checking', 'walk'] as const) await tracking.startUpdates('driver', mode);
  expect(watched.map((o) => o.distanceInterval)).toEqual([every]); expect(started.map((o) => o.distanceInterval)).toEqual([every, every, every, every]);
});

test('a phone that doesn’t say how fast it goes: told from where it has been, and a wrong turn is noticed as soon', () => {
  expect(trueSpeed([fix(0, 0, 0), fix(1, 0, 18)], fix(2, 0, 36))).toBeCloseTo(18, 0);
  expect(trueSpeed([fix(0, 0, 0)], fix(3, 0, 36, 2))).toBe(2); // the phone's own, when it has one
  expect(trueSpeed([fix(0, 0, 0), fix(3, 2, 1)], fix(6, 0, 3))).toBeNull(); // standing: only the reading being out
  expect(trueSpeed([fix(0, 0, 0)], fix(9, 0, 99))).toBeNull(); expect(trueSpeed([{ ...fix(0, 0, 0), acc: 40 }], fix(3, 0, 60))).toBeNull();
  const plan = planOf({ line: [m(0, 0), m(0, 1000), m(1000, 1000)], distance: 2000, duration: 150, steps: [{ turn: 'start', at: 0 }, { turn: 'right', at: 1000 }, { turn: 'arrive', at: 2000 }], notices: [], by: 'x', credit: 'x', at: 0 } as any, m(1000, 1000));
  // straight on past the corner, at 18 metres a second, heard every other second as in run 115
  const noticed = (speed: boolean) => { let s = newNav(); const trail: NavFix[] = []; for (let t = 0; t < 90; t += 2) { const x = fix(t, 0, t * 18); s = stepNav(plan, s, { ...x, heading: trueHeading(trail, x), speed: speed ? trueSpeed(trail, x) : null }); trail.push(x); if (s.phase === 'off') return t - 1000 / 18; } return Infinity; };
  expect(noticed(true)).toBeLessThan(7); expect(noticed(false)).toBeGreaterThan(noticed(true));
});

test('a way starts from where the phone is now, not from where it was a minute ago', async () => {
  jest.resetModules(); const L = require('expo-location'), at = (x: number, age: number) => ({ timestamp: Date.now() - age, coords: { longitude: x, latitude: -35, accuracy: 10 } });
  let asked: any = null;
  L.getLastKnownPositionAsync = async (o: any) => (o?.maxAge >= 90_000 ? at(138, 90_000) : null); L.getCurrentPositionAsync = async (o: any) => { asked = o; return at(139, 0); };
  const { getHere } = require('../exploreActions') as typeof import('../exploreActions');
  expect(await getHere()).toEqual([138, -35]); expect(asked).toBeNull();
  expect(await getHere({ fresh: true })).toEqual([139, -35]); expect(asked.accuracy).toBe(L.Accuracy.High);
  expect(src('app/nav/preview.tsx')).toContain('getHere({ fresh: true })');
});

test('the stop on the way is read out too, and the street lights are there with less movement asked for', () => {
  expect(src('app/nav/preview.tsx')).toMatch(/accessibilityLabel=\{`From where you are now, to \$\{trip\.name\}\$\{byWay \? `, by way of /);
  const map = src('components/GuideMap.tsx'); expect(map).toContain('{live && !whole ? <MapLamps'); expect(map).not.toMatch(/chase \? <MapLamps/);
});
