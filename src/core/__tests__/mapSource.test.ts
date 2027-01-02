import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
/** The library's own GeoJSONSource writes all its data out again on every redraw: only MapSource may use it. */
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === '__tests__' ? [] : files(p)) : /\.tsx?$/.test(f) ? [p] : []; });
test('map data goes through MapSource', () => {
  expect(files(join(__dirname, '../..')).filter((f) => !f.endsWith('MapSource.tsx') && /<GeoJSONSource/.test(readFileSync(f, 'utf8')))).toEqual([]);
});
jest.mock('@maplibre/maplibre-react-native', () => ({ GeoJSONSource: () => null, Layer: () => null }));
test('a layer is done over when its look, its filter or its place changes, and not when the same thing is written out again', () => {
  const { SteadyLayer } = require('../../components/MapSource'), same = SteadyLayer.compare as (a: object, b: object) => boolean;
  const one = (o: object = {}) => ({ id: 'a', type: 'line', beforeId: 'names', paint: { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2] }, layout: { visibility: 'visible' }, ...o });
  expect(same(one(), one())).toBe(true);
  for (const o of [{ paint: { 'line-color': '#000', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2] } }, { paint: { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3] } }, { layout: { visibility: 'none' } }, { layout: undefined }, { layout: {} }, { beforeId: 'places' }, { filter: ['==', 1, 1] }]) expect(same(one(), one(o))).toBe(false);
});
