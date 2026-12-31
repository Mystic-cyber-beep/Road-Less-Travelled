/**
 * Profile → Appearance colour palettes: Gulf is what new people see, Forest what an upgrade keeps, every
 * palette is readable in light and dark, and the choice is saved like the light/dark preference.
 */
import { PURPOSE_COLOR_CHOICES, PURPOSE_COLOR_NAMES } from '../core/purpose';
import { ALWAYS_DARK, EMOJI_NAMES, NEW_PALETTE, PALETTES, PROFILE_EMOJI, ROAD_COLORS, colorName, themeFor } from '../theme';

import { PAPER } from '../core/bigType';

jest.mock('@react-native-community/netinfo', () => ({
  fetch: async () => ({ isConnected: true, isInternetReachable: true }),
  addEventListener: () => () => {},
}));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

function lum(hex: string) {
  const n = hex.replace('#', '').slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('colour palettes', () => {
  test('Gulf comes first; Forest is what anything unknown falls back to, and exactly the original brand tokens', () => {
    expect([PALETTES[0].id, NEW_PALETTE]).toEqual(['gulf', 'gulf']);
    for (const dark of [false, true]) {
      expect(themeFor('forest', dark)).toEqual(themeFor(undefined, dark));
      expect(themeFor('no-such-palette', dark)).toEqual(themeFor('forest', dark));
    }
    expect(themeFor('forest', false).header).toBe('#173B31');
    expect(themeFor('forest', false).cta).toBe('#D68A35');
  });

  test.each(PALETTES.flatMap((p) => (ALWAYS_DARK.includes(p.id) ? [[p.id, true]] : [[p.id, false], [p.id, true]]) as [string, boolean][]))('%s (dark %s) keeps text readable', (id, dark) => {
    const t = themeFor(id, dark);
    expect(contrast(t.text, t.bg)).toBeGreaterThanOrEqual(7);
    expect(contrast(t.text, t.card)).toBeGreaterThanOrEqual(7);
    expect(contrast(t.muted, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.muted, t.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.tabInactive, t.card)).toBeGreaterThanOrEqual(4.5);
    // the brighter four (30 Dec) have a bright header band: normal reading contrast, not the extra-strong one
    const strong = ['forest', 'coastal', 'outback', 'sunset'].includes(id) ? 7 : 4.5;
    expect(contrast(t.headerText, t.header)).toBeGreaterThanOrEqual(strong);
    expect(contrast(t.headerMuted, t.header)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.primaryText, t.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.ctaText, t.cta)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.accentText, t.bg)).toBeGreaterThanOrEqual(4.5);
    for (const on of [t.card, t.cardAlt]) for (const c of [t.accentText, t.primary]) expect(contrast(c, on)).toBeGreaterThanOrEqual(4.5);
    for (const c of [t.primary, t.danger]) expect(contrast(c, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.danger, t.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark ? '#1B1206' : '#FFFFFF', t.danger)).toBeGreaterThanOrEqual(4.5); // the words on a red button
    expect(contrast(t.tabOnText, t.tabOn)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.tabOn, t.card)).toBeGreaterThanOrEqual(1.9); // the chosen tab stands out from the bar
    // the tabs, on their plain strip, and the light button on a coloured band
    for (const c of [t.text, t.muted]) expect(contrast(c, dark ? t.bg : t.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(PAPER.bg, t.header)).toBeGreaterThanOrEqual(3);
    // the main button on a band (Pause in a replay): what is on it, the line round it, and never the band's own colour
    expect(contrast(t.onBandText, t.onBand)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.headerText, t.header)).toBeGreaterThanOrEqual(3);
    const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), [x, y] = [rgb(t.onBand), rgb(t.header)];
    expect(Math.hypot(...x.map((v, i) => v - y[i]))).toBeGreaterThan(90);
  });

  test('the three bold looks joined on 30 Dec: a saved choice still means the same colours', () => {
    expect(PALETTES.map((p) => p.id)).toEqual(expect.arrayContaining(['forest', 'coastal', 'outback', 'sunset', 'rainforest', 'reef', 'redearth', 'goldenhour', 'earth', 'gulf', 'afterdark']));
    expect(new Set(PALETTES.map((p) => p.name)).size).toBe(PALETTES.length);
    expect(themeFor('redearth', false).header).toBe('#C2441C'); // chosen as “Red Earth” before; shown as Ochre now
  });

  test('a palette changes only brand tokens: recording red and danger stay the same everywhere', () => {
    for (const p of PALETTES) for (const dark of [false, true]) {
      const isDark = dark || ALWAYS_DARK.includes(p.id);
      expect(themeFor(p.id, dark).record).toBe(themeFor('forest', isDark).record);
      expect(themeFor(p.id, dark).danger).toBe(themeFor('forest', isDark).danger);
      expect(themeFor(p.id, dark).dark).toBe(isDark);
    }
  });
});

test('buttons on a coloured band use the colours meant for it, and the distance while recording is never broken in two', () => {
  const src = (f: string): string => require('fs').readFileSync(require('path').join(__dirname, '../app', f), 'utf8');
  expect(src('trip/play.tsx')).not.toMatch(/t\.cta\b|t\.ctaText/);
  expect(src('trip/play.tsx').match(/backgroundColor: t\.onBand, borderWidth: 3, borderColor: t\.headerText/g)).toHaveLength(2);
  expect(src('new-street.tsx')).toMatch(/backgroundColor: t\.onBand, borderWidth: 2, borderColor: t\.headerText/);
  // the loop on Find a new street, its key and the arrows on it: red on red couldn't be seen at all
  for (const f of ['../components/StreetPicture.tsx', 'closer.tsx']) expect(src(f)).not.toMatch(/t\.cta\b|t\.ctaText|kind="cta"/);
  expect(src('new-street.tsx')).toMatch(/color=\{t\.onBand\} text="The loop"/);
  expect(src('(tabs)/index.tsx')).toMatch(/variant="stat"[^>]*numberOfLines=\{1\}[^>]*>\{fmtKm\(distance\)\}/);
});

test('every colour and picture you can choose has its own spoken name, never a code', () => {
  for (const names of [ROAD_COLORS.map(colorName), PURPOSE_COLOR_CHOICES.map((c) => PURPOSE_COLOR_NAMES[c]), PROFILE_EMOJI.map((e) => EMOJI_NAMES[e])]) {
    expect(names.every((n) => n && !/#|another/.test(n))).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  }
});

describe('saving the choice', () => {
  let m: { boot: typeof import('../services/bootstrap'); store: typeof import('../state/store'); db: typeof import('../data/db') };
  beforeAll(() => {
    jest.resetModules();
    require('expo-sqlite').__resetAll();
    m = { boot: require('../services/bootstrap'), store: require('../state/store'), db: require('../data/db') };
  });

  test('nothing chosen yet (an upgrade) reads as Forest; a choice is kept and can be changed back', async () => {
    expect(await m.db.kvGet('palette', 'forest')).toBe('forest');
    expect(m.store.store.get().palette).toBe('forest');
    await m.boot.savePrefs({ palette: 'coastal' });
    expect(m.store.store.get().palette).toBe('coastal');
    expect(await m.db.kvGet('palette', 'forest')).toBe('coastal');
    await m.boot.savePrefs({ palette: 'forest' });
    expect(await m.db.kvGet('palette', 'forest')).toBe('forest');
    expect(await m.db.kvGet('theme', 'system')).toBe('system'); // light/dark untouched
  });
});

describe('which colours you open the app to', () => {
  const start = async (onboarded: boolean, saved?: string) => {
    jest.resetModules();
    require('expo-sqlite').__resetAll();
    const db = require('../data/db') as typeof import('../data/db');
    if (saved) await db.kvSet('palette', saved);
    return { palette: await (require('../services/bootstrap') as typeof import('../services/bootstrap')).startingPalette(onboarded), db };
  };
  test('somebody new: Gulf, and it stays when they finish the first pages', async () => {
    const { palette, db } = await start(false);
    expect(palette).toBe('gulf');
    expect(await db.kvGet('palette', null)).toBe('gulf');
  });
  test('somebody who already has the app keeps what they have, chosen or not', async () => {
    expect((await start(true)).palette).toBe('forest');
    expect((await start(true, 'sunset')).palette).toBe('sunset');
  });
});

test("a kind of place, and how a road goes, can be read on every page and card, by day and by night", () => {
  const { PALETTES, themeFor } = require('../theme'), { PLACE_KINDS } = require('../core/places'), { contrast, readable } = require('../core/posterMap'), { CATEGORIES } = require('../services/discoveries');
  const colours = ['#4E7D5B', ...[...Object.values<any>(PLACE_KINDS), ...CATEGORIES].map((k: any) => k.color)];
  for (const { id } of PALETTES) for (const dark of [false, true]) {
    const t = themeFor(id, dark), on = [t.card, t.bg];
    for (const c of colours) { expect(contrast(readable(c, [t.bg]), t.bg)).toBeGreaterThanOrEqual(4.5); for (const g of on) expect(contrast(readable(c, on), g)).toBeGreaterThanOrEqual(4.5); }
  }
});
