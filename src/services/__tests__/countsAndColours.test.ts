/** Figures as people read them: one way of writing a count, and coloured figures that stay readable, day and night. */
import fs from 'fs';
import path from 'path';
import { contrast, readable } from '../../core/posterMap';
import { PURPOSE_COLOR_CHOICES, PURPOSES } from '../../core/purpose';
import { fmtCount } from '../../core/units';
import { WALK_COLOR } from '../../core/walk';
import { PALETTES, themeFor } from '../../theme';
import { atNight } from '../../components/nightPanels';

jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const SRC = path.join(__dirname, '..', '..');
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.name === '__tests__' ? [] : f.isDirectory() ? files(path.join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [path.join(dir, f.name)] : []));

test('a count is written one way everywhere: 10,599', () => {
  expect([0, 7, 999, 1000, 10599].map(fmtCount)).toEqual(['0', '7', '999', '1,000', '10,599']);
  for (const f of files(SRC)) {
    const s = fs.readFileSync(f, 'utf8'), name = path.relative(SRC, f);
    // a date may still say itself with toLocaleString; a number goes through fmtCount
    expect([name, s.split('\n').filter((l) => /\.toLocaleString\(\)/.test(l) || /(steps|count|length)\)?\.toLocaleString\(/i.test(l))]).toEqual([name, []]);
    if (s.includes('<BigStats')) expect([name, /value: (String\(|`\$\{[^}]*(length|total|count)\}`)/i.test(s)]).toEqual([name, false]);
  }
});

test('coloured figures read on their card in every colour set, light and dark', () => {
  for (const { id } of PALETTES) for (const dark of [false, true]) for (const t of [themeFor(id, dark), atNight(themeFor(id, dark))])
    for (const c of [WALK_COLOR, t.primary, ...Object.values(PURPOSES).map((p) => p.color), ...PURPOSE_COLOR_CHOICES])
      expect([id, dark, c, contrast(readable(c, [t.card]), t.card) >= 4.5]).toEqual([id, dark, c, true]);
});

test('a colour that already reads is left exactly as it is', () => {
  expect(readable('#173B31', ['#FFFDF8'])).toBe('#173B31');
  expect(contrast(WALK_COLOR, '#172520')).toBeLessThan(4.5); // why this is needed
});
