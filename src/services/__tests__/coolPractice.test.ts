/** The made-up drive of tools/live-test/flows/37-cool-drive.yaml: what that walkthrough presses, counts and drives along is really so, whichever number the phone hides with. */
import { LonLat } from '../../core/geo';

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' })); jest.mock('expo-router', () => ({ useFocusEffect() {} })); jest.mock('../../components/ui', () => ({})); jest.mock('../../theme', () => { const u = jest.requireActual('../../core/units'); return { fmtKm: u.fmtKm ?? ((m: number) => `${m / 1000} km`), fmtShort: u.fmtShort ?? ((m: number) => `${m} m`), useTheme: () => ({}) }; });
jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
jest.setTimeout(120_000);
const realFetch = global.fetch; beforeAll(() => { global.fetch = (async () => { throw new TypeError('Network request failed'); }) as any; }); afterAll(() => { global.fetch = realFetch; });

test.each([1, 2, 3, 4, 5, 6])('two stops, one of them to be shown; shown, it is longer and in fewer pieces; and the turns come as the car goes (phone %i)', async () => {
  require('expo-sqlite').__resetAll(); jest.resetModules();
  const { store } = require('../../state/store'); store.set({ me: { ...store.get().me, id: 'u1', name: 'T' } });
  const c = require('../coolPractice') as typeof import('../coolPractice'), d = require('../sharedDrives') as typeof import('../sharedDrives'), F = require('../../core/followLine') as typeof import('../../core/followLine'), { saysOf } = require('../../components/FollowBar');
  await c.makeCoolDrive(); await c.makeCoolDrive(); // a second try of it
  const before = await d.driveFromTrip('sample-long'), first = before as import('../sharedDrives').Ready; if (!before || 'why' in before) throw new Error(JSON.stringify(before));
  const { driveLength } = require('../../core/sharedDrive');
  expect(first.stops.map((s) => s.canShow)).toEqual([true, false]); expect(first.drive.parts).toHaveLength(3); expect(driveLength(first.drive)).toBeGreaterThan(30_000);
  const r = (await d.driveFromTrip('sample-long', undefined, [first.stops[0].id])) as import('../sharedDrives').Ready;
  expect(r.drive.parts).toHaveLength(2); expect(driveLength(r.drive)).toBeGreaterThan(driveLength(first.drive) + 3000); expect(r.link).toBeTruthy(); expect(r.stops[0].shown).toBe(true);
  // the words the walkthrough looks for, and the ones handed over
  const W = require('../../core/sharedDriveWords') as typeof import('../../core/sharedDriveWords');
  expect(W.driveWords(r.drive)).toMatch(/^[\d,]+ (km|mi), about .*$/); expect(W.startWords(r.drive)).toMatch(/^Starts on /); expect(W.leftWords(first)).toMatch(/^Left out.*in 3 pieces\.$/); expect(W.leftWords(r)).toMatch(/^Left out.*in 2 pieces\.$/); expect(W.partsWords(r.drive)).toMatch(/^It’s in 2 pieces, where something in between was left out\.$/);
  expect(d.messageFor(r)).toMatch(/: [\d,]+ (km|mi) to follow/); expect((d.takeIn(d.messageFor(r)) as { id: string }).id).toBeTruthy();
  // the car
  const w = F.wayOf(r.drive), fix = (p: LonLat, heading: number, speed = 20) => ({ lonlat: p, acc: 8, heading, speed }), { stand: at, ...on } = c.COOL_COURSE;
  let s = F.startFollowing(F.joinAt(w, at, false)); const say = (p: LonLat, h: number | null = null) => { const v = saysOf({ view: F.viewFollow(w, s, p, h), way: w, problem: null, here: p, is: s }); return `${v.big}. ${v.small}`; }, heard = [say(at)];
  const { bearing, haversine } = require('../../core/geo'); let here = at;
  const go = (line: LonLat[]) => { for (const to of line) { const h = bearing(here, to), far = haversine(here, to), from = here; for (let m = 20; m <= far; m += 20) { here = [from[0] + ((to[0] - from[0]) * m) / far, from[1] + ((to[1] - from[1]) * m) / far]; s = F.stepFollow(w, s, fix(here, h)); } } heard.push(say(here, 0).split('.')[0]); };
  go(on.toCorner); go(on.roundIt); go(on.roundNext); go(on.off);
  expect(heard[0]).toMatch(/^Join the drive/); expect(heard.slice(1)).toEqual(['Left onto Ridgeback Road', 'Right onto Wheatfield Road', 'Follow the golden line', 'Off the line']);
  await c.dropCoolDrive(); expect(await d.driveFromTrip('sample-long')).toEqual({ why: expect.stringMatching(/no longer here/) });
});
