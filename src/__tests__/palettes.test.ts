/**
 * Profile → Appearance colour palettes: Forest stays the default (and what an upgrade keeps), every
 * palette is readable in light and dark, and the choice is saved like the light/dark preference.
 */
import { PURPOSE_COLOR_CHOICES, PURPOSE_COLOR_NAMES } from '../core/purpose';
import { EMOJI_NAMES, PALETTES, PROFILE_EMOJI, ROAD_COLORS, colorName, themeFor } from '../theme';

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
  test('Forest is first, the default, and exactly the original brand tokens', () => {
    expect(PALETTES[0].id).toBe('forest');
    for (const dark of [false, true]) {
      expect(themeFor('forest', dark)).toEqual(themeFor(undefined, dark));
      expect(themeFor('no-such-palette', dark)).toEqual(themeFor('forest', dark));
    }
    expect(themeFor('forest', false).header).toBe('#173B31');
    expect(themeFor('forest', false).cta).toBe('#D68A35');
  });

  test.each(PALETTES.flatMap((p) => [[p.id, false], [p.id, true]] as [string, boolean][]))('%s (dark %s) keeps text readable', (id, dark) => {
    const t = themeFor(id, dark);
    expect(contrast(t.text, t.bg)).toBeGreaterThanOrEqual(7);
    expect(contrast(t.text, t.card)).toBeGreaterThanOrEqual(7);
    expect(contrast(t.muted, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.muted, t.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.tabInactive, dark ? t.header : t.card)).toBeGreaterThanOrEqual(4.5);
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
    // the active tab (header colours swapped in dark) stays readable
    expect(contrast(dark ? t.header : t.headerText, dark ? t.headerText : t.header)).toBeGreaterThanOrEqual(strong);
  });

  test('a palette changes only brand tokens: recording red and danger stay the same everywhere', () => {
    for (const p of PALETTES) for (const dark of [false, true]) {
      expect(themeFor(p.id, dark).record).toBe(themeFor('forest', dark).record);
      expect(themeFor(p.id, dark).danger).toBe(themeFor('forest', dark).danger);
      expect(themeFor(p.id, dark).dark).toBe(dark);
    }
  });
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
