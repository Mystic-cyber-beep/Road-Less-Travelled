/**
 * Day or night maps (services/mapStyle.ts): its own setting, safe for people already using the app; the night
 * map can be read; an area saved for offline covers it; and the bars, tabs and cards around it suit every theme.
 */
import { MAP_LIST, mapSource } from '../core/mapTiles';
import fs from 'fs';
import path from 'path';
import { segmentPlan } from '../core/segments';
import { UNDER_NAMES, asMapPref, dayStyle, mapInk, mapIsNight, nightStyle, spareStyle, styleFor } from '../services/mapStyle';
import { litPoster, posterFor } from '../services/posterMap';
import { askStatusBar, wantedFooter, wantedStatusBar } from '../state/statusBar';
import { ALWAYS_DARK, PALETTES, ROAD_COLORS, UNEXPLORED_GREEN, WANDER, themeFor } from '../theme';

jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const { night, day, NIGHT, HOST, QUIET, NUMBERS } = require('../../tools/night-map/build.js');
const liberty = JSON.parse(fs.readFileSync(path.join(__dirname, '../../tools/night-map/liberty.json'), 'utf8'));
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const linear = (hex: string) => rgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
const lum = (hex: string) => { const [r, g, b] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** how different two colours look (CIE Lab distance): about 2 is just noticeable, 25 is plainly another colour */
const lab = (hex: string) => {
  const [r, g, b] = linear(hex), f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089].map(f);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const apart = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
const style = JSON.parse(nightStyle());
const layer = (id: string) => style.layers.find((l: any) => l.id === id);

describe('the setting', () => {
  test('Automatic follows the app; Day and Night stay put whatever the app does', () => {
    expect([mapIsNight('auto', false), mapIsNight('auto', true)]).toEqual([false, true]);
    expect([mapIsNight('day', false), mapIsNight('day', true)]).toEqual([false, false]);
    expect([mapIsNight('night', false), mapIsNight('night', true)]).toEqual([true, true]);
  });

  test('nothing saved, or something unknown, is Automatic; a choice is kept and touches nothing else', async () => {
    for (const v of [undefined, null, 'dusk', 3]) expect(asMapPref(v)).toBe('auto');
    jest.resetModules();
    require('expo-sqlite').__resetAll();
    const boot = require('../services/bootstrap'), { store } = require('../state/store'), db = require('../data/db');
    expect(store.get().mapPref).toBe('auto');
    await boot.savePrefs({ themePref: 'dark' });
    await boot.savePrefs({ mapPref: 'day' });
    expect(store.get()).toMatchObject({ mapPref: 'day', themePref: 'dark', palette: 'forest' });
    expect(await db.kvGet('mapPref', 'auto')).toBe('day');
    expect(await db.kvGet('theme', 'system')).toBe('dark');
  });

  test('a widget shows the chosen map, light phone or dark', () => {
    const { widgetMaps } = require('../services/widgets');
    const m = { light: 'L', dark: 'D', lightSquare: 'LS', darkSquare: 'DS' };
    expect(widgetMaps(m, 'auto')).toEqual({ mapLight: 'L', mapDark: 'D', mapLightSquare: 'LS', mapDarkSquare: 'DS' });
    expect(widgetMaps(m, 'day')).toEqual({ mapLight: 'L', mapDark: 'L', mapLightSquare: 'LS', mapDarkSquare: 'LS' });
    expect(widgetMaps(m, 'night')).toEqual({ mapLight: 'D', mapDark: 'D', mapLightSquare: 'DS', mapDarkSquare: 'DS' });
    expect(widgetMaps(null, 'night').mapDark).toBeNull();
  });

  test('no map in the app picks its own style', () => {
    const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === '__tests__' ? [] : files(path.join(d, e.name))) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []));
    const src = path.join(__dirname, '..');
    const users = files(src).filter((f) => /MAP_STYLE_DAY/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(src, f)).sort();
    expect(users).toEqual(['services/offline.ts', 'theme.ts']);
    for (const f of files(src)) { const s = fs.readFileSync(f, 'utf8'); if (/<Map\s/.test(s)) expect([f, (/useMapStyle\(night \|\| 'sun'\)/.test(s) && /mapStyle=\{mapStyle\}/.test(s)) || (/useMapStyle\(((ownMap && )?'sun'|ownMap|true)?\)/.test(s) && /mapStyle=\{mapStyle\}/.test(s)) || /mapStyle=\{(p\.)?poster\.mapStyle\}/.test(s) || (/calmNames\(x\.mapStyle,/.test(s) && /mapStyle = calmed\(p\.poster\)/.test(s) && /mapStyle=\{mapStyle\}/.test(s)) /* theirs, with fewer names */]).toEqual([f, true]); }
  });
});

/** The app puts the address of the map's pieces in, where the tool leaves the list of them (core/mapTiles.ts). */
const put = (s: any) => ({ ...s, sources: { ...s.sources, openmaptiles: mapSource() } });

describe('the night map', () => {
  test('is what the tool builds from OpenFreeMap’s own style, and is only put into words once', () => {
    expect(style).toEqual(put(night(liberty)));
    expect(nightStyle()).toBe(styleFor(true)); // the same text each time, so the phone never rebuilds it
    expect(JSON.parse(dayStyle())).toEqual(put(day(liberty)));
    expect(dayStyle()).toBe(styleFor(false));
    expect(JSON.parse(dayStyle()).layers.length).toBe(liberty.layers.length - QUIET.length - NUMBERS.length); // only bus stops, small shops and road numbers are left out
    expect([styleFor(false), styleFor(false, true), styleFor(true, true)]).toEqual([dayStyle(), spareStyle(), nightStyle()]);
    // roads still to explore go under the names: the first name layer, with nothing but names after it
    for (const s of [style, liberty, JSON.parse(spareStyle())]) { const i = s.layers.findIndex((l: any) => l.id === UNDER_NAMES); expect(i).toBeGreaterThan(0); expect(s.layers.slice(i).every((l: any) => l.type === 'symbol')).toBe(true); }
  });

  test('no map has road numbers on it, whichever is picked and whatever goes wrong: no shields, and no name made of a road’s number', () => {
    const posters = ['gulf', 'red', 'dark', 'night'].flatMap((id) => [posterFor(id as 'gulf'), litPoster(posterFor(id as 'gulf'))]).map((x) => x.mapStyle);
    const numbered = (text: string) => JSON.parse(text).layers.filter((l: any) => /shield/.test(l.id) || /"ref(_length)?"/.test(JSON.stringify(l))).map((l: any) => l.id);
    expect(numbered(JSON.stringify(liberty))).toEqual(NUMBERS); // this would notice
    for (const s of [dayStyle(), nightStyle(), spareStyle(), ...posters]) expect(numbered(s)).toEqual([]);
    expect(JSON.parse(spareStyle()).sources.openmaptiles).toEqual(JSON.parse(dayStyle()).sources.openmaptiles);
  });

  test('uses exactly the day map’s tiles, lettering and icons, so a saved area covers both', () => {
    const at = (s: any) => JSON.parse(JSON.stringify(s).replaceAll('__TILEJSON_DOMAIN__', HOST));
    expect(style.sources).toEqual({ openmaptiles: mapSource() }); expect(at(liberty.sources.openmaptiles).url).toBe(MAP_LIST); expect(JSON.parse(dayStyle()).sources.openmaptiles).toEqual(mapSource());
    expect([style.glyphs, style.sprite]).toEqual([at(liberty.glyphs), at(liberty.sprite)]);
    const fonts = (s: any) => new Set(s.layers.flatMap((l: any) => l.layout?.['text-font'] ?? []));
    for (const f of fonts(style)) expect(fonts(liberty).has(f)).toBe(true);
    const shape = (s: any) => s.layers.filter((l: any) => l.source !== 'ne2_shaded' && ![...QUIET, ...NUMBERS].includes(l.id)).map((l: any) => [l.id, l.type, l['source-layer'], l.minzoom, l.maxzoom, JSON.stringify(l.filter)]);
    expect(shape(style)).toEqual(shape(liberty)); // the same things at the same zooms: nothing goes missing at night
    expect(JSON.stringify(style)).not.toMatch(/__TILEJSON|fill-pattern/);
  });

  test('every name can be read on whatever is under it', () => {
    for (const l of style.layers.filter((x: any) => x.paint?.['text-color'])) {
      for (const under of [NIGHT.land, NIGHT.building, NIGHT.park, NIGHT.water, l.paint['text-halo-color']])
        expect([l.id, under, contrast(l.paint['text-color'], under) >= 4.5]).toEqual([l.id, under, true]);
      expect(l.paint['text-halo-width']).toBeGreaterThan(1);
    }
  });

  test('roads stand out from land, brighter the bigger they are; water, parks and buildings each look different', () => {
    const c = (id: string) => layer(id).paint['line-color'];
    const order = ['road_minor', 'road_secondary_tertiary', 'road_trunk_primary', 'road_motorway'].map(c);
    for (const land of [NIGHT.land, NIGHT.wood, NIGHT.park]) for (const r of order) expect(contrast(r, land)).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < order.length; i++) expect(lum(order[i])).toBeGreaterThan(lum(order[i - 1]) * 1.15);
    expect(lum(NIGHT.land)).toBeGreaterThan(0.03); // dark slate, never black
    const areas = [NIGHT.land, NIGHT.water, NIGHT.park, NIGHT.building];
    for (const a of areas) for (const b of areas) if (a !== b) expect(apart(a, b)).toBeGreaterThan(9);
    expect(contrast(NIGHT.buildingLine, NIGHT.land)).toBeGreaterThanOrEqual(1.8);
  });

  test('your roads, green for unexplored and Wander’s pink never look like the map’s own roads', () => {
    for (const mine of [...ROAD_COLORS, UNEXPLORED_GREEN, WANDER.night]) {
      for (const r of [NIGHT.minor, NIGHT.secondary, NIGHT.trunk, NIGHT.motorway, NIGHT.land]) expect([mine, r, apart(mine, r) > 25]).toEqual([mine, r, true]);
      expect(contrast(mine, mapInk(true).casing)).toBeGreaterThanOrEqual(3);
    }
    for (const n of [true, false]) { const i = mapInk(n); expect(contrast(i.label, i.halo)).toBeGreaterThanOrEqual(7); }
    expect(contrast(mapInk(true).quiet, NIGHT.land)).toBeGreaterThanOrEqual(4.5);
    expect(mapInk(true).land).toBe(NIGHT.land);
  });
});

describe('around the map, in every theme', () => {
  test.each(PALETTES.flatMap((p) => (ALWAYS_DARK.includes(p.id) ? [[p.id, true]] : [[p.id, false], [p.id, true]]) as [string, boolean][]))('%s (dark %s): bars, tabs and cards', (id, dark) => {
    const t = themeFor(id, dark);
    // the phone's own icons: near-white on every header band, and dark or light on the strip at the bottom
    expect(contrast('#FFFFFF', t.header)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark ? '#FFFFFF' : '#000000', t.bg)).toBeGreaterThanOrEqual(7);
    // the tabs in a rounded track (Discover), and the Wanderer card's words
    expect(contrast(t.tabInactive, dark ? t.bg : t.cardAlt)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.headerMuted, t.header)).toBeGreaterThanOrEqual(4.5);
  });

  test('the phone’s buttons follow the theme unless the screen that is showing says otherwise', () => {
    expect(wantedFooter()).toBeNull();
    const home = askStatusBar('light'), recap = askStatusBar('light', 'light');
    expect(wantedFooter()).toBe('light');
    recap();
    expect([wantedStatusBar(), wantedFooter()]).toEqual(['light', null]);
    home();
    expect(wantedStatusBar()).toBeNull();
  });
});

describe('a row of tabs never cuts a word or hides a tab', () => {
  const discover = ['Nearby', 'Want to go 3', 'Been there 12'], withFeed = ['Nearby', 'Inspiration', 'Want to go 3', 'Been there 12'];
  test('one line where it fits, two even lines where it doesn’t', () => {
    expect(segmentPlan({ words: discover, icons: false, width: 372, scale: 1 }).perRow).toBe(3);
    expect(segmentPlan({ words: discover, icons: false, width: 320, scale: 1 }).perRow).toBe(3);
    expect(segmentPlan({ words: withFeed, icons: false, width: 372, scale: 1 }).perRow).toBe(4);
    expect(segmentPlan({ words: withFeed, icons: false, width: 320, scale: 1 }).perRow).toBe(2);
    expect(segmentPlan({ words: [...withFeed, 'Family'], icons: false, width: 372, scale: 1.4 }).perRow).toBe(3);
  });
  test('icons go before words do', () => {
    const p = segmentPlan({ words: ['Photos', 'Map', 'Itinerary'], icons: true, width: 300, scale: 1.4 });
    expect(p).toMatchObject({ perRow: 3, icons: false });
    expect(segmentPlan({ words: ['Photos', 'Map', 'Itinerary'], icons: true, width: 372, scale: 1 }).icons).toBe(true);
  });
});
