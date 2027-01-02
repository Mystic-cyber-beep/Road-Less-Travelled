/** The night maps on Journeys and Profile: light enough to see where you are, named, and no name ever on a lit road, a lamp or an edge. Made-up roads. */
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import * as fs from 'fs';
import { straight } from '../../core/bySteps';
import { LonLat } from '../../core/geo';
import { DASH, GOLD, duskOf } from '../../core/litMap';
import { PRINT, STREET, printsSteps } from '../../core/stillStreet';
import { NIGHT, RED_NIGHT, contrast, grounds, lookOf, posterStyle, roadColor, skyLook, styleText } from '../../core/posterMap';
import { CLEAR_BOX, MOST_DOTS, NIGHT_NAMES, SAND, SPOT_LOOKS, clearOf, creditBox, roomSteps, spotStyle, stripsOf } from '../../core/spotMap';
import { inSteps } from '../pauses';
import { REST, frameMap, frameOf, namedMap, placeMap } from '../placeMaps';
import { groundStyle } from '../tripFilm';
import { longest } from './ownTime';
import { PALETTES, ROAD_COLORS } from '../../theme';

const mockFiles = new Set<string>(['file:///cache/place-maps/way3_old_dark.png', 'file:///cache/place-maps/plan_day_gulf.png']);
const mockMake = jest.fn(async (_: any) => 'file:///tmp/x.png');
jest.mock('@maplibre/maplibre-react-native', () => ({ StaticMapImageManager: { createImage: (o: any) => mockMake(o) } }), { virtual: true });
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file:///cache/', documentDirectory: 'file:///doc/', getInfoAsync: async (f: string) => ({ exists: mockFiles.has(f) }), makeDirectoryAsync: async () => {}, moveAsync: async ({ to }: { to: string }) => { mockFiles.add(to); },
  readDirectoryAsync: async () => [...mockFiles].map((f) => f.split('/').pop()), deleteAsync: async (f: string) => { mockFiles.delete(f); } }));

const W = 358, H = 291, at: LonLat[] = [[138.48, -34.97], [138.55, -35.06]], f = frameOf(at, W, H, 46);
const line: [number, number][] = Array.from({ length: 300 }, (_, i) => [46 + i * 0.8, 60 + 40 * Math.sin(i / 30)]), lamps = [{ x: 120, y: 200, lean: 1 as const }];
const room = straight(roomSteps(f, W, H, { lines: [line], lamps, lampH: 30, covered: [[W - 136, H - 24, W, H]] }));
const near = (x: number, y: number) => Math.min(...room.clear.map(f.at).map(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y))));

test('streets, water and land are told apart, and the golden street is still the brightest thing', () => {
  const c = SPOT_LOOKS.dark, big = duskOf(lookOf('gulf'));
  expect(big.sand.toUpperCase()).toBe(SAND); expect([big.land, big.wood, big.sea, big.minor].map((x) => x.toUpperCase())).toEqual([c.land, c.wood, c.sea, c.minor]); // the same night as the big map
  expect(contrast(c.minor, c.land)).toBeGreaterThan(2.3); expect(contrast(c.major, c.land)).toBeGreaterThan(3.9);
  expect(contrast(c.land, '#1F4238')).toBeGreaterThan(1.3); // clearly lighter than the night it was
  expect(contrast(c.minor, c.land)).toBeGreaterThan(contrast('#2F5B4E', '#14332B') * 1.2); // clearer than it was
  for (const on of [c.land, c.wood, c.sea, big.park, big.urban]) expect(contrast(GOLD.road, on)).toBeGreaterThan(3.9);
  expect(contrast(GOLD.road, SAND)).toBeGreaterThan(3);
  expect(contrast(GOLD.road, c.land)).toBeGreaterThan(contrast(c.major, c.land));
});
test('every name can be read on all it may lie on', () => {
  const c = SPOT_LOOKS.dark, n = NIGHT_NAMES;
  for (const ink of [n.place, n.road]) { for (const on of [c.land, c.wood, c.sea]) expect(contrast(ink, on)).toBeGreaterThan(4.5); expect(contrast(ink, SAND)).toBeGreaterThan(4); expect(contrast(ink, n.edge)).toBeGreaterThan(7); }
  expect(contrast(n.water, c.sea)).toBeGreaterThan(4.5); expect(contrast(n.water, n.waterEdge)).toBeGreaterThan(4.5);
});
test('watching a trip at dusk, by day too: the golden street stands out from the ground, and a train, a ferry or a flight can be told apart', () => {
  for (const l of [lookOf('gulf'), lookOf('red'), lookOf('dark'), RED_NIGHT].map((x) => duskOf(x))) {
    for (const on of grounds(l)) expect([l.id, on, contrast(GOLD.road, on) >= 2.4]).toEqual([l.id, on, true]);
    expect(validateStyleMin(JSON.parse(styleText(l)))).toEqual([]);
  }
});
test('road paint in anybody’s colour has an edge that can be seen on gold, and so can footprints', () => {
  expect(contrast(GOLD.edge, GOLD.road)).toBeGreaterThan(7); expect(STREET.paint * DASH.edge).toBeLessThan(STREET.road / 2);
  expect(contrast(PRINT, GOLD.road)).toBeGreaterThan(4.5);
  const d = straight(printsSteps([[[0, 0], [400, 0]]])); expect(d.match(/M/g)!.length).toBe(100); expect(straight(printsSteps([[[0, 0], [90_000, 0]]])).match(/M/g)!.length).toBeLessThanOrEqual(522); expect(straight(printsSteps([]))).toBe('');
});
test('it is drawn from a step closer, in strips no bigger than the picture, with no gap between them', () => {
  for (const zoom of [7.01, 8.4, 9.5, 11.38, 11.99, 12, 14]) {
    const p = { ...f, zoom }, { up, strips } = stripsOf(p, W, H);
    expect(strips.length).toBeLessThanOrEqual(6); expect(up).toBeLessThan(2.4);
    let y = 0;
    for (const s of strips) { expect(s.zoom).toBe(Math.ceil(zoom + 0.249)); expect(s.width * s.height).toBeLessThanOrEqual(MOST_DOTS * 1.02); expect(s.left).toBeLessThanOrEqual(0); expect(s.left + s.w).toBeGreaterThanOrEqual(W - 0.001); expect(s.top).toBeLessThanOrEqual(y + 0.001); y = s.top + s.h; expect(s.w * up).toBeCloseTo(s.width, 6); }
    expect(y).toBeGreaterThanOrEqual(H - 0.001);
  }
});
test('no name can stand on the road, on a lamp, over an edge, across a strip, or under the credit', () => {
  const half = CLEAR_BOX / 2;
  for (const [x, y] of line) expect(near(x, y)).toBeLessThan(half);
  for (const [x, y] of [[120, 200], [120, 185], [125.4, 171.8]]) expect(near(x, y)).toBeLessThan(half);
  for (let x = 0; x <= W; x += 5) for (const y of [0, H, ...stripsOf(f, W, H).strips.slice(1).map((s) => s.top)]) expect(near(x, y)).toBeLessThan(half);
  for (let y = 0; y <= H; y += 5) for (const x of [0, W]) expect(near(x, y)).toBeLessThan(half);
  expect(near(W - 60, H - 12)).toBeLessThan(half);
  expect(near(300, 230)).toBeGreaterThan(20); // and there is still room elsewhere
  for (const s of stripsOf(f, W, H).strips) { const on = new Set(clearOf(room.clear, f, s)); for (const p of room.clear) { const y = f.at(p)[1]; if (y >= s.top && y <= s.top + s.h) expect(on.has(p)).toBe(true); } }
});
test('a real map style, whose last word is what is kept clear', () => {
  const s = JSON.parse(spotStyle('dark', { clear: room.clear, big: 1.7 })); expect(validateStyleMin(s)).toEqual([]);
  expect(s.layers.at(-1).id).toBe('clear'); expect(s.layers.at(-1).layout['text-allow-overlap']).toBe(true);
  expect(validateStyleMin(JSON.parse(spotStyle('dark', { clear: [], big: 1, from: -35, to: -34.9 })))).toEqual([]); expect(posterStyle('dark')).toContain('#14332B'); // postcards are as they were
});
test('nothing that can be shared has a name on its map: a name could say where somebody lives', () => {
  for (const s of [spotStyle('dark'), groundStyle('dark')]) expect(JSON.parse(s).layers.some((l: any) => l.type === 'symbol')).toBe(false);
  const src = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === '__tests__' ? [] : e.isDirectory() ? src(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
  expect(src('src').filter((x) => /useNamedMap|namedMap\(/.test(fs.readFileSync(x, 'utf8'))).map((x) => x.split('/').pop()).sort()).toEqual(['DayLit.tsx', 'MyLitMap.tsx', 'placeMaps.ts']);
});
test('drawn strip by strip and once; the ones from before go; of Profile’s only the last few are kept', async () => {
  const n = stripsOf(f, W, H).strips.length, a = await namedMap(f, room, W, H, 1, 'me'); expect(a).toHaveLength(n); expect(mockMake).toHaveBeenCalledTimes(n);
  await namedMap(f, room, W, H, 1, 'me'); expect(mockMake).toHaveBeenCalledTimes(n);
  await new Promise((r) => setTimeout(r, 5));
  expect([...mockFiles].filter((x) => /old_dark|gulf/.test(x))).toEqual(['file:///cache/place-maps/plan_day_gulf.png']);
  for (const id of ['b', 'c', 'd', 'e']) await namedMap(f, { ...room, id }, W, H, 1, 'me');
  expect([...mockFiles].filter((x) => x.includes('/me_'))).toHaveLength(3 * n);
});
test('years of roads: what is kept clear, its style, and a long walk’s footprints never hold the app up', async () => {
  const lines = Array.from({ length: 900 }, (_, i) => Array.from({ length: 250 }, (_, k): [number, number] => [(i * 37 + k * 1.5) % W, (i * 13 + k) % H]));
  await inSteps('measuring a trip', roomSteps(f, W, H, { lines: lines.slice(0, 30), lamps, lampH: 26, covered: [] })); // the first run of anything is slower
  let r: any; const t = await longest(async () => { r = await inSteps('measuring a trip', roomSteps(f, W, H, { lines, lamps, lampH: 26, covered: [[0, 0, W, 40], [0, H - 74, W, H]] })); });
  const s = await longest(async () => { spotStyle('dark', { clear: r.clear, big: 1 }); }), p = await longest(async () => { await inSteps('measuring a trip', printsSteps(lines)); });
  if (process.env.LONG_NOTE) console.log('room', t.most, r.clear.length, 'style', s.most, 'prints', p.most);
  for (const x of [t, s, p]) expect(x.most).toBeLessThan(50);
  expect(r.clear.length).toBeLessThan(1700);
});

test('there is one night: the ground of the map after sunset, on every page, for everyone who hasn’t chosen another', () => {
  const dusk = duskOf(lookOf('gulf'));
  for (const k of ['land', 'urban', 'wood', 'park', 'sand', 'building', 'sea', 'minor', 'major', 'motorway', 'rail', 'border', 'toExplore', 'text', 'waterText', 'edge', 'sun', 'skyText'] as const) expect([k, NIGHT[k].toUpperCase()]).toEqual([k, dusk[k].toUpperCase()]);
  expect(NIGHT.sky.slice(0, 2)).toEqual(dusk.sky.slice(0, 2)); for (const c of NIGHT.sky) expect([c, contrast(NIGHT.skyText, c) >= 4.5]).toEqual([c, true]);
  for (const g of [...grounds(NIGHT), NIGHT.halo]) expect([g, contrast(NIGHT.text, g) >= 4.5]).toEqual([g, true]);
  for (const c of Object.values(NIGHT.travel)) for (const g of [NIGHT.land, NIGHT.urban, NIGHT.wood, NIGHT.park, NIGHT.building]) expect([c, g, contrast(c, g) >= 3.5]).toEqual([c, g, true]);
  // somebody's own colour, a dark one or a yellow one too, can be followed; the edge round it is darker than any ground
  for (const c of ROAD_COLORS) { const seen = roadColor(NIGHT, c); for (const g of [NIGHT.land, NIGHT.urban, NIGHT.wood]) expect([c, g, contrast(seen, g) >= 3]).toEqual([c, g, true]); for (const g of grounds(NIGHT)) expect(contrast(seen, NIGHT.edge)).toBeGreaterThan(contrast(g, NIGHT.edge)); }
  for (const { id } of PALETTES) expect([id, skyLook(id, true) === (id === 'earth' ? RED_NIGHT : id === 'afterdark' ? lookOf('dark') : NIGHT)]).toEqual([id, true]);
});

test('kept pictures with the library’s own credits in them: shown until each has been drawn again, one at a time with a rest between, and then gone', async () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), n = stripsOf(f, W, H).strips.length, dir = 'file:///cache/place-maps/', had = () => [...mockFiles].filter((x) => /old1|_dark8|20\.000_\d\.000_gulf\.png/.test(x)).length;
  // the whole credit takes more room than it did, so the picture has another name; the one from before is still found
  const now = straight(roomSteps(f, W, H, { lines: [line], lamps, lampH: 30, covered: [[W - 136, H - 24, W, H]], credit: creditBox(W, H) })); expect(now.was).toBe(room.id); expect(now.id).not.toBe(room.id);
  mockMake.mockClear(); let going = 0, most = 0;
  mockMake.mockImplementation(async () => { most = Math.max(most, ++going); await wait(5); going--; return 'file:///tmp/x.png'; });
  await namedMap(f, { ...room, id: 'other' }, W, H, 1); const stem = [...mockFiles].find((x) => x.includes('/named_') && x.includes('_other_'))!;
  for (let i = 0; i < n; i++) mockFiles.add(stem.replace('_other_', `_${room.id}_`).replace(/_dark9_\d/, `_dark8_${i}`));
  for (const y of [1, 2, 3]) mockFiles.add(`${dir}20.000_${y}.000_gulf.png`);
  mockMake.mockClear(); expect(had()).toBe(n + 3);
  const a = await namedMap(f, now, W, H, 1); expect(a!.map((s) => /_dark8_\d\.png$/.test(s.uri))).toEqual(Array(n).fill(true));
  expect(await Promise.all([1, 2, 3].map((y) => placeMap([20, y], 'gulf')))).toEqual([1, 2, 3].map((y) => `${dir}20.000_${y}.000_gulf.png`)); expect(mockMake).toHaveBeenCalledTimes(0);
  // somebody opens something new meanwhile: that is drawn at once
  await frameMap({ center: [20, 1], zoom: 9 }, 300, 200, 'gulf'); expect(mockMake).toHaveBeenCalledTimes(1);
  await wait(REST * 1.5); expect(mockMake).toHaveBeenCalledTimes(2); expect(had()).toBe(n + 2); // one
  await wait(REST * 3.3); expect(had()).toBe(0); expect(mockMake).toHaveBeenCalledTimes(1 + 3 + n); expect(most).toBe(1);
  const b = await namedMap(f, now, W, H, 1); expect(b!.every((s) => s.uri.includes('_dark9_'))).toBe(true); expect(await placeMap([20, 2], 'gulf')).toBe(`${dir}20.000_2.000_gulf9.png`);
  expect(mockMake).toHaveBeenCalledTimes(4 + n); expect(mockMake.mock.calls.every(([o]: any) => o.attribution === false && o.logo === false)).toBe(true);
}, 20_000);
test('with no reception the picture from before stays, and nothing is lost', async () => {
  const was = 'file:///cache/place-maps/21.000_1.000_gulf.png'; mockFiles.add(was); mockMake.mockImplementation(async () => { throw new Error('offline'); });
  expect(await placeMap([21, 1], 'gulf')).toBe(was); await new Promise((r) => setTimeout(r, REST * 1.3)); expect(mockFiles.has(was)).toBe(true); expect(await placeMap([21, 1], 'gulf')).toBe(was);
}, 10_000);
