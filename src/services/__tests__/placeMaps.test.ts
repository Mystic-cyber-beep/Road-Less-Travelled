jest.mock('@maplibre/maplibre-react-native', () => ({ StaticMapImageManager: { createImage: jest.fn() } }));
const files = new Set<string>();
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file:///cache/', getInfoAsync: async (f: string) => ({ exists: files.has(f) }), makeDirectoryAsync: async () => {}, moveAsync: async ({ to }: { to: string }) => { files.add(to); } }));
import { StaticMapImageManager } from '@maplibre/maplibre-react-native';
import { decodePolyline } from '../../core/geo';
import { DIRT_ROADS } from '../../data/dirtRoads';
import { longest } from './ownTime';
import { SPOT_LOOKS, SpotLook, drawNext, routeKey, routeMap, frameMap, placeMap, spotLook, spotStyle } from '../placeMaps';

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

test('the ones a page is coming to are drawn first, in order, and none of it holds the app up', async () => {
  make.mockReset(); const order: string[] = [], roads = DIRT_ROADS.map((d) => ({ id: `soon-${d.id}`, line: decodePolyline(d.line) }));
  make.mockImplementation(async (o: { mapStyle: string }) => { order.push(JSON.stringify(JSON.parse(o.mapStyle).sources.way.data.geometry.coordinates[0][0])); await new Promise((r) => setTimeout(r, 2)); return 'file:///tmp/x.png'; });
  const all = roads.map((r) => routeMap(r.id, async () => [r.line], ink)), took = longest(() => Promise.all(all));
  await new Promise((r) => setTimeout(r, 5)); drawNext(roads.slice(9, 12).map((r) => routeKey(r.id, ink)));
  expect((await took).most).toBeLessThan(50); expect(order).toHaveLength(roads.length);
  const at = roads.map((r) => order.indexOf(JSON.stringify(r.line[0]))); expect(at[10]).toBe(at[9] + 1); expect(at[11]).toBe(at[9] + 2); expect(at[9]).toBeLessThan(9); expect(at[17]).toBe(17);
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
  expect([spotLook('gulf'), spotLook('afterdark'), spotLook('earth'), spotLook('forest')]).toEqual(['gulf', 'dark', 'red', 'gulf']);
});
