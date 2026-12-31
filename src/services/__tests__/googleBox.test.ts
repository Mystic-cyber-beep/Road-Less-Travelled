/**
 * With Android's "Location Accuracy" off, a position asked for in the ordinary way opens Google's own box over
 * whatever is on the screen, and is refused if that box is turned down or can't be shown (the app isn't open),
 * though the GPS works. Seen on the practice phone: a second after Save, for six seconds. Only a press may open it.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new TypeError('Network request failed'); });
let boxes = 0;
function load() {
  jest.resetModules(); require('expo-sqlite').__resetAll();
  require('react-native').Platform.OS = 'android';
  const L = require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true });
  boxes = 0;
  jest.spyOn(L, 'getLastKnownPositionAsync').mockImplementation(async () => null);
  jest.spyOn(L, 'getCurrentPositionAsync').mockImplementation(async (o: any) => {
    if (o?.mayShowUserSettingsDialog !== false) { boxes++; throw new Error('Location settings are not satisfied'); }
    return { timestamp: Date.now(), coords: { longitude: 138.8, latitude: -34.8, accuracy: 12, speed: 0 } };
  });
  return { auto: require('../autoTrack') as typeof import('../autoTrack'), act: require('../exploreActions') as typeof import('../exploreActions') };
}
test('watching for the next trip never opens it, and still learns where it watches from', async () => {
  const { auto } = load();
  expect((await auto.enableAutoTrack()).ok).toBe(true);
  await auto.armNow();
  expect(boxes).toBe(0);
  expect((await auto.autoLog()).map((x) => x.e)).not.toContain('no-position');
  expect(g.__loc.geofence.regions[0]).toMatchObject({ latitude: -34.8, longitude: 138.8 });
});
test('a page that is only opening never opens it; a press may', async () => {
  const { act } = load();
  expect(await act.getHere({ ask: false })).toEqual([138.8, -34.8]);
  expect(boxes).toBe(0);
  await act.getHere();
  expect(boxes).toBe(1);
});
test('every place that asks for a position says which it is', () => {
  const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === '__tests__' ? [] : files(p)) : /\.tsx?$/.test(f) ? [p] : []; });
  const asks = files(join(__dirname, '../..')).flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => /\.(getCurrentPositionAsync|watchPositionAsync)\(/.test(l)).map((l) => ({ f, l })));
  expect(asks.length).toBeGreaterThan(5);
  expect(asks.filter((x) => !x.l.includes('mayShowUserSettingsDialog'))).toEqual([]);
});
