/** The app keeps its look when the phone goes dark; nobody's own choice changes; the new look is offered once, with a way back. */
import { printLook } from '../../core/posterMap';
import { ALWAYS_DARK, PALETTES, appIsDark, mapsAreDark, themeFor } from '../../theme';
import { offerFor } from '../newLook';

jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const fresh = async (saved: Record<string, unknown> = {}) => {
  jest.resetModules();
  require('expo-sqlite').__resetAll();
  const db = require('../../data/db') as typeof import('../../data/db');
  for (const [k, v] of Object.entries(saved)) await db.kvSet(k, v);
  return { db, boot: require('../bootstrap') as typeof import('../bootstrap'), store: (require('../../state/store') as typeof import('../../state/store')).store, look: require('../newLook') as typeof import('../newLook') };
};

test('never chosen: light on a dark phone, with the map still dark at night', async () => {
  const s = await (await fresh()).boot.startingTheme();
  expect(s).toEqual({ themePref: 'light', nightMap: true });
  expect([appIsDark(s.themePref, true), mapsAreDark(false, true, s.nightMap), mapsAreDark(false, false, s.nightMap)]).toEqual([false, true, false]);
});

test('a choice made before stays exactly as it was, page and map', async () => {
  const at = async (theme: string, phoneDark: boolean) => {
    const { themePref, nightMap } = await (await fresh({ theme })).boot.startingTheme(), app = appIsDark(themePref, phoneDark);
    return [themePref, app, mapsAreDark(app, phoneDark, nightMap)];
  };
  expect([await at('light', true), await at('light', false)]).toEqual([['light', false, false], ['light', false, false]]);
  expect([await at('dark', true), await at('dark', false)]).toEqual([['dark', true, true], ['dark', true, true]]);
  expect([await at('system', true), await at('system', false)]).toEqual([['system', true, true], ['system', false, false]]);
});

test('Always light chosen now keeps the night map, also after the app is opened again', async () => {
  const { boot } = await fresh();
  await boot.savePrefs({ themePref: 'light' });
  expect(await boot.startingTheme()).toEqual({ themePref: 'light', nightMap: true });
});

test('dark is the same app: the same band and main button in every colour set, and a print never changes', () => {
  for (const { id } of PALETTES.filter((p) => !ALWAYS_DARK.includes(p.id))) {
    const [a, b] = [themeFor(id, false), themeFor(id, true)];
    expect([id, b.header, b.headerText, b.cta, b.ctaText]).toEqual([id, a.header, a.headerText, a.cta, a.ctaText]);
    // calm: a dark ground has only a hint of colour
    const rgb = [1, 3, 5].map((i) => parseInt(b.bg.slice(i, i + 2), 16));
    expect([id, Math.max(...rgb) - Math.min(...rgb) <= 28]).toEqual([id, true]);
  }
  expect(PALETTES.filter((p) => printLook(p.id) === 'dark').map((p) => p.id)).toEqual(['afterdark']);
});

test('the new look is offered once: a tap changes it, a tap changes it back, and then it never returns', async () => {
  const { db, boot, store, look } = await fresh({ palette: 'goldenhour' });
  await boot.savePrefs({ palette: 'goldenhour' });
  await look.loadOffer();
  const step = async () => look.offerFor(await db.kvGet<any>('look:offer', null), store.get().palette);
  expect(await step()).toEqual({ step: 'try' });
  await look.tryNewLook();
  expect([store.get().palette, await db.kvGet('palette', null), await step()]).toEqual(['gulf', 'gulf', { step: 'back', was: 'goldenhour' }]);
  await look.backToOld();
  expect([store.get().palette, await db.kvGet('palette', null), await step()]).toEqual(['goldenhour', 'goldenhour', null]);
});

test('nobody who already has the new look is asked, and nothing shows before the answer is read', () => {
  for (const id of ['gulf', 'earth', 'afterdark'] as const) expect(offerFor(null, id)).toBeNull();
  expect([offerFor(undefined, 'sunset'), offerFor('done', 'sunset')]).toEqual([null, null]);
});
