/** The app keeps its look when the phone goes dark; nobody's own choice changes; the new look is offered once, with a way back. */
import { readFileSync } from 'fs';
import { join } from 'path';
import { atNight } from '../../components/nightPanels';
import { RED_NIGHT, grounds, lateSky, lookOf, posterStyle, printLook, skyLook } from '../../core/posterMap';
import { ALWAYS_DARK, PALETTES, appIsDark, mapsAreDark, themeFor } from '../../theme';
import { offerFor } from '../newLook';

jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null }));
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

test('a big panel at night is the night’s own ground, easy to read, in every colour set', () => {
  for (const { id } of PALETTES.filter((p) => !ALWAYS_DARK.includes(p.id))) {
    const t = themeFor(id, true), n = atNight(t);
    expect([id, contrast(n.header, n.bg) < 1.4, contrast(n.headerText, n.header) >= 7, contrast(n.headerMuted, n.header) >= 4.5]).toEqual([id, true, true, true]);
    expect([n.cta, n.tabOn]).toEqual([t.cta, t.tabOn]);
    // the main button is plain to see on it (the measure of theme.ts), and so are its words
    const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), [x, y] = [rgb(n.onBand), rgb(n.header)];
    expect([id, n.onBand, Math.hypot(...x.map((v, i) => v - y[i])) >= 90, contrast(n.onBandText, n.onBand) >= 4.5]).toEqual([id, t.cta, true, true]);
  }
});

test('dark is the same app: the same band and main button in every colour set, and a print never changes unless it is asked for by night', () => {
  for (const { id } of PALETTES.filter((p) => !ALWAYS_DARK.includes(p.id))) {
    const [a, b] = [themeFor(id, false), themeFor(id, true)];
    expect([id, b.header, b.headerText, b.cta, b.ctaText]).toEqual([id, a.header, a.headerText, a.cta, a.ctaText]);
    // calm: a dark ground has only a hint of colour
    const rgb = [1, 3, 5].map((i) => parseInt(b.bg.slice(i, i + 2), 16));
    expect([id, Math.max(...rgb) - Math.min(...rgb) <= (id === 'gulf' ? 40 : 28) /* deep ocean blue, as the map at night */]).toEqual([id, true]);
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

const light = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
test('night skies on a dark phone, the same as ever on a light one, and small words can be read all the way down', () => {
  for (const { id } of PALETTES) {
    const night = skyLook(id, true);
    expect([id, night.night]).toEqual([id, true]);
    for (const c of night.sky) expect([id, c, contrast(night.skyText, c) >= 4.5]).toEqual([id, c, true]);
    if (id !== 'afterdark') expect(skyLook(id, false)).toBe(lookOf(id === 'earth' ? 'red' : 'gulf'));
  }
});
test('Red Earth has a night of its own; its day, and its postcards, stay exactly red', () => {
  const day = lookOf('red');
  expect([skyLook('earth', false), printLook('earth'), printLook('earth', true)]).toEqual([day, 'red', 'red']);
  expect([day.land, day.sky[2]]).toEqual(['#BF4128', '#F5B183']);
  expect([skyLook('earth', true), lateSky(RED_NIGHT, true)]).toEqual([RED_NIGHT, RED_NIGHT]);
  expect(posterStyle('red', true)).not.toBe(posterStyle('red')); expect(posterStyle('gulf', true)).toBe(posterStyle('gulf'));
  for (const g of grounds(RED_NIGHT)) { // dark ground, and everything on it can be made out
    expect([g, light(g) < 0.06, contrast(RED_NIGHT.text, g) >= 7]).toEqual([g, true, true]);
    for (const c of Object.values(RED_NIGHT.travel)) expect([g, c, contrast(c, g) >= 4.5]).toEqual([g, c, true]);
  }
});
test('drawn pictures and stamps go dark with the app', () => {
  const { NIGHT_INK, PALETTES: DRAWN, nightOf } = require('../../components/art') as typeof import('../../components/art');
  for (const [id, p] of Object.entries(DRAWN)) {
    const n = nightOf(p);
    for (const k of ['sky', 'far', 'near', 'ground'] as const) expect([id, k, light(n[k]) < 0.15]).toEqual([id, k, true]);
    expect([id, contrast(NIGHT_INK[id as keyof typeof NIGHT_INK], '#16211C') >= 7]).toEqual([id, true]);
  }
});
test('a postcard and its stamp keep the look of the trip: they never ask whether the app is dark', () => {
  const read = (f: string) => readFileSync(join(__dirname, '../..', f), 'utf8');
  expect(read('components/PostcardArt.tsx')).toMatch(/stampLook = \(palette: string \| undefined\): StampLook => printLook\(palette\);/);
  for (const f of ['components/TripCardArt.tsx', 'components/PostcardArt.tsx']) expect(read(f)).not.toMatch(/useSpotLook|\.dark\b/);
});
