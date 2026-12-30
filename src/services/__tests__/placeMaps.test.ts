jest.mock('@maplibre/maplibre-react-native', () => ({ StaticMapImageManager: { createImage: jest.fn() } }));
const files = new Set<string>();
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file:///cache/', getInfoAsync: async (f: string) => ({ exists: files.has(f) }), makeDirectoryAsync: async () => {}, moveAsync: async ({ to }: { to: string }) => { files.add(to); } }));
import { StaticMapImageManager } from '@maplibre/maplibre-react-native';
import { SPOT_LOOKS, SpotLook, frameMap, placeMap, spotLook, spotStyle } from '../placeMaps';

const make = StaticMapImageManager.createImage as jest.Mock;
const ink: SpotLook = 'gulf';

test('one map is drawn at a time, each place once, and then it is a kept picture', async () => {
  let now = 0, most = 0;
  make.mockImplementation(async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return 'file:///tmp/x.png'; });
  const at: [number, number][] = [[138.6, -34.9], [138.7, -34.9], [138.6, -34.9], [138.8, -35]];
  const got = await Promise.all(at.map((p) => placeMap(p, ink)));
  expect([most, make.mock.calls.length]).toEqual([1, 3]);
  expect(got[0]).toBe(got[2]);
  expect(got.every((x) => x?.startsWith('file:///cache/place-maps/'))).toBe(true);
  await placeMap(at[0], ink);
  expect(make).toHaveBeenCalledTimes(3);
});

test('the map of the plan somebody opened is next, however long the list behind it', async () => {
  make.mockReset(); const order: number[] = [];
  make.mockImplementation(async (o: { zoom: number }) => { order.push(o.zoom); await new Promise((r) => setTimeout(r, 2)); return 'file:///tmp/x.png'; });
  await Promise.all([placeMap([10, 1], ink), placeMap([11, 1], ink), placeMap([12, 1], ink), frameMap({ center: [10, 1], zoom: 9 }, 300, 200, ink)]);
  expect(order).toEqual([12.6, 9, 12.6, 12.6]);
});

test('no reception: nothing is shown as a map, and the rest of the wall doesn’t wait its turn to find out', async () => {
  make.mockReset(); make.mockRejectedValue(new Error('offline'));
  expect(await Promise.all([placeMap([1, 1], ink), placeMap([2, 2], ink), placeMap([3, 3], ink)])).toEqual([null, null, null]);
  expect(make).toHaveBeenCalledTimes(1);
});

test('in every look, water and roads stand apart from the land, and there are no words', () => {
  const far = (a: string, b: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));
  for (const look of Object.keys(SPOT_LOOKS) as SpotLook[]) {
    const c = SPOT_LOOKS[look];
    expect([look, far(c.land, c.sea) > 40, far(c.land, c.major) > 90]).toEqual([look, true, true]);
    expect(JSON.parse(spotStyle(look)).layers.some((l: { type: string }) => l.type === 'symbol')).toBe(false);
  }
  expect([spotLook('gulf', false), spotLook('gulf', true), spotLook('earth', false), spotLook('forest', false)]).toEqual(['gulf', 'dark', 'red', 'gulf']);
});
