/**
 * The map in the hills: no map of ours waits for the list of its pieces, the address is kept and looked after without an open map being
 * loaded again, and what doesn't come is asked for again on both phones (patches/@maplibre…).
 */
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: { createPack: jest.fn(async () => ({})), setTileCountLimit: jest.fn(), setProgressEventThrottle: jest.fn(), getPacks: async () => [] }, StaticMapImageManager: { createImage: jest.fn() } }));
let mockSay: (s: { isConnected: boolean }) => void = () => {};
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: (f: any) => { mockSay = f; return () => {}; } } }));
import * as fs from 'fs';
import * as path from 'path';
import { FIRST_ADDRESS, MAP_LIST, isAddress, sameKind, savedBy, setTilesAt, tilesAt } from '../core/mapTiles';
import { LOOKS } from '../core/posterMap';
import { SPOT_LOOKS, spotStyle } from '../core/spotMap';
import { kvGet, kvSet } from '../data/db';
import { dayStyle, nightStyle, spareStyle } from '../services/mapStyle';
import { litPoster, posterFor } from '../services/posterMap';
import { loadTilesAt, lookAtTiles } from '../services/mapTiles';

const root = path.join(__dirname, '../..'), read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8'), DAY = 24 * 3600_000;
const g = globalThis as any, real = g.fetch, dated = (d: string) => `${MAP_LIST}/${d}/{z}/{x}/{y}.pbf`;
let asked: string[] = [], list: any = null, there = 200;
beforeEach(async () => { asked = []; list = { tiles: [dated('20270103_080001_pt')] }; there = 200; await kvSet('map:tiles', null); setTilesAt(FIRST_ADDRESS);
  g.fetch = async (url: string, o: any) => { asked.push(`${o?.method} ${url}`); if (!list) throw new TypeError('Network request failed'); return o?.method === 'HEAD' ? { ok: there === 200, status: there } : { ok: true, status: 200, json: async () => list }; }; });
afterAll(() => { g.fetch = real; });

test('every map and every picture has the address of its pieces in it, and asks for no list first', () => {
  const styles = [dayStyle(), nightStyle(), spareStyle(), ...LOOKS.flatMap((l) => [posterFor(l.id), posterFor(l.id, true)]).flatMap((p) => [p.mapStyle, litPoster(p).mapStyle]), ...(Object.keys(SPOT_LOOKS) as (keyof typeof SPOT_LOOKS)[]).map((l) => spotStyle(l)), read('plugins/car/day.json'), read('plugins/car/night.json')];
  for (const s of styles) {
    const from = JSON.parse(s).sources;
    expect(from.openmaptiles).toMatchObject({ type: 'vector', tiles: [FIRST_ADDRESS], minzoom: 0, maxzoom: 14 });
    expect(Object.values<any>(from).filter((x) => x.url)).toEqual([]);
  }
  // the car's practice "cut" still cuts it
  expect(FIRST_ADDRESS.startsWith(read('plugins/car/RLTCarScene.swift').match(/replacingOccurrences\(of: "([^"]+)"/)![1])).toBe(true);
});
test('the last good address is used from the next opening, and only one that is one', async () => {
  await kvSet('map:tiles', { at: dated('20260101_000000_pt'), looked: 1 }); await loadTilesAt(); expect(tilesAt()).toBe(dated('20260101_000000_pt'));
  for (const at of ['https://elsewhere.org/planet/x/{z}/{x}/{y}.pbf', MAP_LIST, `${MAP_LIST}/x/{z}/{x}.pbf`, 7, null]) { setTilesAt(FIRST_ADDRESS); await kvSet('map:tiles', { at, looked: 1 }); await loadTilesAt(); expect(tilesAt()).toBe(FIRST_ADDRESS); expect(isAddress(at)).toBe(false); }
  const boot = read('src/services/bootstrap.ts'); expect(boot.indexOf('loadTilesAt()')).toBeGreaterThan(0); expect(boot.indexOf('loadTilesAt()')).toBeLessThan(boot.indexOf('loadPoster()'));
});
test('looked at once a day: a newer date changes nothing, so what the phone has kept stays good', async () => {
  expect(sameKind(FIRST_ADDRESS, dated('20270103_080001_pt'))).toBe(true);
  const t = 1_800_000_000_000; await Promise.all([lookAtTiles(t), lookAtTiles(t)]); expect(asked).toEqual([`GET ${MAP_LIST}`, `HEAD ${MAP_LIST}/20261227_080001_pt/0/0/0.pbf`]);
  expect(await kvGet('map:tiles', null)).toEqual({ at: FIRST_ADDRESS, looked: t });
  asked = []; await lookAtTiles(t + DAY - 1); expect(asked).toEqual([]); await lookAtTiles(t + DAY); expect(asked).toHaveLength(2);
});
test('the map really moved, or the old address is gone: the new one from the next opening, never under an open map', async () => {
  const was = posterFor('gulf').mapStyle;
  there = 404; await lookAtTiles(DAY); expect(tilesAt()).toBe(FIRST_ADDRESS); expect(posterFor('gulf').mapStyle).toBe(was); await loadTilesAt(); expect(tilesAt()).toBe(dated('20270103_080001_pt'));
  there = 200; list = { tiles: [`${MAP_LIST}/v2/{z}/{x}/{y}.pbf`] }; await lookAtTiles(3 * DAY); expect((await kvGet<any>('map:tiles', null)).at).toBe(`${MAP_LIST}/v2/{z}/{x}/{y}.pbf`);
});
test('no answer, or a wrong one, leaves it as it was, and it is asked again another time', async () => {
  for (const l of [null, {}, { tiles: ['http://tiles.openfreemap.org/x/{z}/{x}/{y}.pbf'] }]) { list = l; await lookAtTiles(DAY); expect(await kvGet('map:tiles', null)).toBeNull(); }
  list = { tiles: [dated('20270103_080001_pt')] }; there = 503; await lookAtTiles(DAY); expect((await kvGet<any>('map:tiles', null)).at).toBe(FIRST_ADDRESS); // busy isn't gone
});
test('an area saved for offline keeps its pieces under the address the maps ask for', () => {
  const style = savedBy('https://tiles.openfreemap.org/styles/liberty');
  expect(new URL(style).searchParams.get('rlt-tiles')).toBe(FIRST_ADDRESS); expect(read('src/services/offline.ts')).toContain('mapStyle: savedBy(MAP_STYLE_DAY)');
});

describe('on the phone', () => {
  const patch = read('patches/@maplibre+maplibre-react-native+11.5.2.patch');
  const added = (f: string) => { const at = patch.indexOf(`/${f} b/`); expect([f, at > 0]).toEqual([f, true]); const end = patch.indexOf('\ndiff --git', at); return patch.slice(at, end < 0 ? undefined : end).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1)).join('\n'); };
  const kt = added('AskAgain.kt'), start = added('AskAgainStart.kt'), m = added('MLRNAskAgain.m');
  test('what is lost on the way is asked for again: the same waits on both, and a busy server not for ever', () => {
    expect(kt).toContain('LOST = longArrayOf(1, 2, 4, 8, 15, 30)'); expect(m).toContain('waits[] = {1, 2, 4, 8, 15, 30}');
    expect(kt).toContain('BUSY = longArrayOf(3, 10, 30, 60)'); expect(m).toContain('waits[] = {3, 10, 30, 60}');
  });
  test('it is there before any map, and hears when the connection or the app is back', () => {
    expect(added('MLRNMapViewModule.kt')).toContain('AskAgainStart.start(reactApplicationContext)'); expect(start).toContain('HttpRequestUtil.setOkHttpClient(AskAgain.INSTANCE.into(');
    expect(start).toMatch(/onAvailable\(network: Network\) = AskAgain\.INSTANCE\.tryNow\(\)/); expect(start).toMatch(/onHostResume\(\) = AskAgain\.INSTANCE\.inFront\(true\)/);
    expect(m).toMatch(/\+ \(void\)load \{[\s\S]*network\.sessionConfiguration = \[self inFrontOf:/); expect(m).toMatch(/nw_path_status_satisfied\) return;[\s\S]{0,160}postNotificationName:MLRNAskNow/); // from the phone itself, as Android's
    expect(m).toContain('c.waitsForConnectivity = NO;'); // with it a refused request never fails, so it was never asked again (run 155)
    expect(m).toMatch(/#if TARGET_OS_SIMULATOR\n[^\n]*\n#define MLRNSay\(\.\.\.\) NSLog/); expect(m.match(/NSLog/g)).toHaveLength(1); // said on a practice phone only
    expect(m).toContain('UIApplicationWillEnterForegroundNotification');
    expect(added('MLRNTransformRequest.m')).toContain('request.timeoutInterval = 7 * 24 * 3600;'); // or the phone ends it after a minute
  });
  test('a picture nobody waits for any more is given up, so it can’t keep the live map waiting', () => { expect(added('MLRNStaticMapModule.kt')).toMatch(/it\.cancel\(\)[\s\S]*LONGEST/); expect(added('MLRNStaticMapModule.mm')).toContain('[late cancel];'); });
});

test('a picture that couldn’t be drawn is drawn when the connection is back, while somebody looks', async () => {
  const make = require('@maplibre/maplibre-react-native').StaticMapImageManager.createImage as jest.Mock, { placeMap, untilDrawn } = require('../services/placeMaps') as typeof import('../services/placeMaps');
  const soon = () => new Promise((ok) => setTimeout(ok, 30)), look = (lon: number, got: (u: string) => void) => untilDrawn(() => placeMap([lon, -34.9], 'gulf'), got);
  make.mockRejectedValue(new Error('no signal')); const got: string[] = [], left = look(138.7, (u) => got.push(u)), stay = look(138.6, (u) => got.push(u)); await soon();
  expect([got, make.mock.calls.length]).toEqual([[], 1]); // the second isn't even tried: there is no signal
  make.mockResolvedValue('data:image/png;base64,AA'); mockSay({ isConnected: true }); await soon(); expect(make).toHaveBeenCalledTimes(1); // it says how things are as soon as it is asked: no news
  left(); mockSay({ isConnected: false }); mockSay({ isConnected: true }); await soon(); expect(make).toHaveBeenCalledTimes(2); expect(got).toEqual(['data:image/png;base64,AA']); stay();
});
