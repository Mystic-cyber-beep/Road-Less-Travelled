jest.mock('@maplibre/maplibre-react-native', () => ({ Layer: 'Layer', Images: 'Images', GeoJSONSource: 'GeoJSONSource' }));
jest.mock('react', () => ({ ...jest.requireActual('react'), useMemo: (f: () => unknown) => f() }));
import { OwnRoads } from '../components/OwnRoads';
import { lookOf } from '../core/posterMap';
import { duskOf } from '../core/litMap';

/**
 * A phone changes only what a layer is told; it never puts back what is no longer mentioned (both MLRNLayer.kt and MLRNLayer.m go through
 * the settings given, and leave the rest). The web map is the same. So every layer that stays while the look changes says the same settings each time.
 */
const ways = [false, 'mine', 'whose'].flatMap((lit) => [true, false].flatMap((wander) => [null, lookOf('gulf'), duskOf(lookOf('gulf'))].map((look) => ({ lit, wander, look }))));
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
test('back from Wander the gold and its light are shown again', () => {
  const on = (wander: boolean) => layers({ lit: 'mine', wander, look: duskOf(lookOf('gulf')) }).map((l) => l.layout.visibility);
  expect(on(true)).toEqual(['none', 'none', 'visible', 'visible', 'none']);
  expect(on(false)).toEqual(Array(5).fill('visible'));
});
