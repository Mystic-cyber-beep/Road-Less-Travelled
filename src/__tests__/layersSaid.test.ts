jest.mock('@maplibre/maplibre-react-native', () => ({ Layer: 'Layer', Images: 'Images', GeoJSONSource: 'GeoJSONSource' }));
jest.mock('react', () => ({ ...jest.requireActual('react'), useMemo: (f: () => unknown) => f() }));
import { OwnRoads } from '../components/OwnRoads';
import { contrast, lookOf } from '../core/posterMap';
import { GOLD, GOLD_DAY, duskOf } from '../core/litMap';
import { WANDER } from '../theme';

/**
 * A phone changes only what a layer is told; it never puts back what is no longer mentioned (both MLRNLayer.kt and MLRNLayer.m go through
 * the settings given, and leave the rest). The web map is the same. So every layer that stays while the look changes says the same settings each time.
 */
const ways = [false, 'mine', 'whose', 'day'].flatMap((x) => [true, false].flatMap((wander) => [null, lookOf('gulf'), lookOf('dark'), duskOf(lookOf('gulf'))].map((look) => ({ lit: x === 'day' ? false : x, day: x === 'day', wander, look }))));
const layers = (w: any) => ((OwnRoads as any).type({ data: '', road: '#112233', edge: '#000000', land: '#ffffff', bold: 1, ...w }).props.children as any[]).map((c) => c.props);

test('their roads: every setting is said in every look, so none hidden once (in Wander) stays hidden', () => {
  const first = layers(ways[0]);
  for (const w of ways) layers(w).forEach((l, i) => {
    expect(l.id).toBe(first[i].id); expect(l.beforeId).toBe(first[i].beforeId); expect(!l.filter).toBe(!first[i].filter);
    expect(Object.keys(l.layout).sort()).toEqual(['line-cap', 'line-join', 'visibility']);
    expect(Object.keys(l.paint).sort()).toEqual(Object.keys(first[i].paint).sort());
    expect(JSON.stringify([l.paint, l.layout], (_, v) => (v === undefined ? 'MISSING' : v))).not.toMatch(/MISSING|null/);
  });
});
test('on the lit map their roads are as golden in Wander as out of it, and the everyday map is no different, by day or by night', () => {
  const on = (o: any) => layers({ lit: 'mine', wander: false, look: duskOf(lookOf('gulf')), ...o });
  expect(on({ wander: true })).toEqual(on({}));
  expect(on({}).map((l) => l.layout.visibility)).toEqual(Array(5).fill('visible'));
  for (const wander of [false, true]) { expect(on({ look: null, wander })).toEqual(on({})); expect(on({ lit: false, day: 'gold', look: null, wander })).toEqual(on({ lit: false, day: 'gold', look: lookOf('gulf') })); }
  expect(on({ lit: false, day: 'gold', look: null })[2].paint['line-color']).toBe(GOLD_DAY.road);
  const map = require('fs').readFileSync(require('path').join(__dirname, '../components/ExploreMap.tsx'), 'utf8'); // and it is asked for there, lamps too
  expect(map).toMatch(/litMap = ownMap && \(poster \? !!poster\.lit : ink\.night\)/); expect(map).toMatch(/goldDay = ownMap && !litMap;/); expect(map).toMatch(/ownLamps = ownMap && mine && !opening && p\.showExplored !== false && !p\.rangeLines;/);
});
test('the main map by day: roads of other days are one soft line, always quieter than the trip being recorded, with no edge from far off', () => {
  const on = (o: any) => layers({ lit: false, day: true, wander: false, look: lookOf('gulf'), bold: 2, ...o }), [glow, halo, casing, line, core] = on({});
  expect([glow, halo, casing, line, core].map((l) => l.layout.visibility)).toEqual(['visible', 'none', 'visible', 'visible', 'none']);
  const wide = (e: any[], zoom: number) => { const i = e.findIndex((v, k) => k >= 3 && k % 2 === 1 && v >= zoom); return e[i + 1]; };
  const trail = (require('fs').readFileSync(require('path').join(__dirname, '../components/MapPeople.tsx'), 'utf8').match(/const WIDE = \[([^\]]+)\]/)![1] as string).split(',').map(Number);
  for (const zoom of [6, 10, 14, 16]) expect(wide(line.paint['line-width'], zoom) * 1.3).toBeLessThan(trail[trail.indexOf(zoom) + 1]);
  expect(casing.paint['line-opacity'].slice(3)).toEqual([13, 0, 15, 0.45]);
  const own = line.paint['line-color']; expect(contrast(own[own.indexOf('#FF5A5F') + 1], lookOf('gulf').land)).toBeLessThan(contrast(lookOf('gulf').travel.driving, lookOf('gulf').land));
  expect(on({ wander: true }).map((l) => l.layout.visibility)).toEqual(['none', 'none', 'visible', 'visible', 'none']);
  expect(on({ wander: true })[2].paint['line-color']).toBe('#ffffff'); // the land's own, so no pink beside them
});
test('a road never driven can’t be taken for a golden one, also by eyes that don’t tell red from green', () => {
  const rgb = (h: string) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const lab = ([r, g, b]: number[]) => { const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
  const eyes = [(c: number[]) => c, ([r, g, b]: number[]) => [0.367 * r + 0.861 * g - 0.228 * b, 0.28 * r + 0.673 * g + 0.047 * b, -0.012 * r + 0.043 * g + 0.969 * b], ([r, g, b]: number[]) => [0.152 * r + 1.053 * g - 0.205 * b, 0.115 * r + 0.786 * g + 0.099 * b, -0.004 * r - 0.048 * g + 1.052 * b]];
  const apart = (a: string, b: string) => Math.min(...eyes.map((e) => Math.hypot(...lab(e(rgb(a)).map((v) => Math.min(1, Math.max(0, v)))).map((v, i) => v - lab(e(rgb(b)).map((w) => Math.min(1, Math.max(0, w))))[i]))));
  expect(apart('#E8902A', GOLD.road)).toBeLessThan(25); // the amber it was
  expect(apart(WANDER.night, GOLD.road)).toBeGreaterThan(50);
});
