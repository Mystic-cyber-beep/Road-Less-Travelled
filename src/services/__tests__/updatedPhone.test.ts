/**
 * A phone that has had the app since 1.0.157 or 1.0.169, updated over the top: which main map its saved settings open. For real: the
 * settings are written as those versions wrote them, the app starts from them, and the map asks for its look just as it always does.
 */
jest.mock('react', () => ({ ...jest.requireActual('react'), useSyncExternalStore: (_: unknown, get: () => unknown) => get(), useState: (v: any) => [typeof v === 'function' ? v() : v, () => {}], useMemo: (f: () => unknown) => f(), useEffect: () => {} }));
let mockPhone = 'light';
jest.mock('react-native', () => ({ ...jest.requireActual('../../../test/shims/react-native'), useColorScheme: () => mockPhone }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {} }, fetch: async () => ({ isConnected: false, isInternetReachable: false }), addEventListener: () => () => {} }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import { duskOf } from '../../core/litMap';
import { lookOf } from '../../core/posterMap';

const ME = { id: 'local', name: 'Sam', color: '#8E44AD', emoji: '🚗', shareHistory: true }; // their own colour, a purple
/** The app started from these saved settings: the main map's look by name, and what else it opens with. */
async function open(saved: Record<string, unknown>, phone: 'light' | 'dark' = 'light') {
  jest.resetModules(); mockPhone = phone;
  require('expo-sqlite').__resetAll();
  const db = require('../../data/db') as typeof import('../../data/db');
  for (const [k, v] of Object.entries({ onboarded: true, me: ME, ...saved })) await db.kvSet(k, v);
  await (require('../bootstrap') as typeof import('../bootstrap')).bootstrap();
  const { store } = require('../../state/store') as typeof import('../../state/store'), poster = require('../posterMap') as typeof import('../posterMap');
  expect(store.get().ready).toBe(true);
  const map = (require('../mapStyle') as typeof import('../mapStyle')).useMapStyle(true), land = map.poster?.look.land;
  return {
    map: !map.poster ? 'everyday' : land === duskOf(lookOf('gulf')).land ? 'after sunset' : land === duskOf(lookOf('red')).land ? 'red dusk' : land === duskOf(lookOf('dark')).land ? 'after dark' : `other ${land}`,
    lit: JSON.stringify(map.ink.road) === '["get","color"]' && !!map.poster, picker: poster.useMapChoice(), wander: await poster.opensWandering(), view: store.get().viewMode.kind, color: store.get().me.color, again: () => poster.opensWandering(), db,
  };
}

const LIGHT = { palette: 'sunset', theme: 'light' };
jest.setTimeout(60_000);
afterAll(() => new Promise((r) => setTimeout(r, 12_500))); // the app's own delayed start-up jobs, or they land in the next file's tests
test('the Sunset colours in a light app, no map ever chosen: the map after sunset, lit, everybody’s roads as they were', async () => {
  for (const phone of ['light', 'dark'] as const) for (const theme of [{}, { theme: 'light' }, { theme: 'light', 'theme:nightMap': true }, { theme: 'system' }, { theme: 'dark' }])
    expect([phone, theme, await open({ palette: 'sunset', ...theme }, phone)]).toMatchObject([phone, theme, { map: 'after sunset', lit: true, picker: 'auto', view: 'me', color: ME.color, wander: false }]);
});
test('every colour set those versions had: the same map, but for the two that have one of their own', async () => {
  for (const palette of ['gulf', 'forest', 'earth', 'afterdark', 'coastal', 'outback', 'sunset', 'rainforest', 'reef', 'redearth', 'goldenhour', undefined])
    expect([palette, (await open(palette ? { palette, theme: 'light' } : {})).map]).toEqual([palette, palette === 'earth' ? 'red dusk' : palette === 'afterdark' ? 'after dark' : 'after sunset']);
});
test('a Day, Night or Automatic saved for the everyday map holds nobody on it; choosing that map does', async () => {
  for (const mapPref of ['auto', 'day', 'night', 'something else']) {
    expect([mapPref, (await open({ ...LIGHT, mapPref })).map]).toEqual([mapPref, 'after sunset']);
    expect([mapPref, (await open({ ...LIGHT, mapPref, 'map:poster': 'plain' })).map]).toEqual([mapPref, 'everyday']);
  }
});
test('a map picked in the layers stays the one they picked, lit', async () => {
  const at = async (v: unknown) => (await open({ ...LIGHT, 'map:poster': v })).map;
  expect([await at('auto'), await at('gulf'), await at('dark'), await at('red'), await at('plain'), await at('from another version')]).toEqual(['after sunset', 'after sunset', 'after dark', 'red dusk', 'everyday', 'after sunset']);
});
test('Wander left on: the first time they see their own roads lit; from then on it opens as they leave it', async () => {
  const a = await open({ ...LIGHT, 'explore:wander': true }); expect([a.map, a.wander]).toEqual(['after sunset', false]);
  expect(await a.db.kvGet('explore:wander', null)).toBe(false);
  await a.db.kvSet('explore:wander', true); expect(await a.again()).toBe(true);
});
test('the rest of the layers change what is on the map, never which map', async () => {
  for (const s of [{ showUnexplored: false }, { showUnexplored: true }, { 'explore:places': false }, { 'explore:cardSmall': true }, { mapView: { center: [138.6, -34.9], zoom: 11 } }, { 'purpose:prefs': { workPrivate: true } }, { settings: { units: 'metric' } }, { 'wanderer:preview': true }, { 'look:offer': { was: 'forest' } }])
    expect([s, await open({ ...LIGHT, ...s })]).toMatchObject([s, { map: 'after sunset', lit: true, view: 'me' }]);
});
