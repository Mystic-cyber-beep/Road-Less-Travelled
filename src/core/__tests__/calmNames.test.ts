import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { LonLat } from '../geo';
import { FIRST_PLACE, LOOKS, calmNames, posterStyle, wayAround } from '../posterMap';

const K = 1 / 111.32, at = (x: number, y: number): LonLat => [138 + x * K / Math.cos(-35 * Math.PI / 180), -35 + y * K];
/** forty kilometres east, with a bend */
const way: LonLat[] = Array.from({ length: 800 }, (_, i) => at(i * 0.05, i > 400 ? (i - 400) * 0.02 : 0));
const style = (id: any, w = [way]) => JSON.parse(calmNames(posterStyle(id), wayAround(w)));
/** is this place named, seen from this far? */
const named = (s: any, layer: string, p: LonLat, zoom: number, props: object) => {
  const l = s.layers.find((x: any) => x.id === layer), n = 2 ** 14, size = 8192, r = (p[1] * Math.PI) / 180;
  if (zoom < (l.minzoom ?? 0)) return false;
  const X = ((p[0] + 180) / 360) * n, Y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n, id = { z: 14, x: Math.floor(X), y: Math.floor(Y) };
  return featureFilter(l.filter, 'filter').filter({ zoom } as any, { type: 1, properties: props, geometry: [[{ x: Math.round((X - id.x) * size), y: Math.round((Y - id.y) * size) }]] } as any, id as any);
};

test('from far out: cities and towns, and the smaller places only where the road goes through them', () => {
  const s = style('dark');
  for (const zoom of [10.5, 11, 12]) {
    expect(named(s, 'poster-city', at(10, 30), zoom, { class: 'city' })).toBe(true);
    expect(named(s, 'poster-town', at(10, 12), zoom, { class: 'town' })).toBe(true);
    for (const [layer, cls] of [['poster-suburb', 'suburb'], ['poster-village', 'village'], ['poster-hamlet', 'hamlet']]) {
      expect([layer, zoom, named(s, layer, at(10, 0.6), Math.max(zoom, 11), { class: cls })]).toEqual([layer, zoom, true]);
      expect([layer, zoom, named(s, layer, at(10, 6), Math.max(zoom, 11), { class: cls })]).toEqual([layer, zoom, false]);
    }
    for (const id of [FIRST_PLACE, 'poster-peak-name', 'poster-road-number', 'poster-airport-name']) expect([id, named(s, id, at(10, 0), 12, { class: 'primary', rank: 1, iata: 'X', ref: 'A1' })]).toEqual([id, false]);
  }
});
test('close in, every name is as it was', () => {
  const s = style('gulf');
  for (const p of [at(10, 0.6), at(10, 6)]) { expect(named(s, 'poster-suburb', p, 13, { class: 'suburb' })).toBe(true); expect(named(s, 'poster-village', p, 14, { class: 'village' })).toBe(true); }
});
test('a real map style in every look, the same text for the same trip, and nothing but names touched', () => {
  for (const { id } of LOOKS) {
    const s = style(id), was = JSON.parse(posterStyle(id)); expect(validateStyleMin(s)).toEqual([]);
    expect(calmNames(posterStyle(id), wayAround([way]))).toBe(calmNames(posterStyle(id), wayAround([way.map((p): LonLat => [p[0], p[1]])])));
    expect(s.layers.map((l: any) => l.id)).toEqual(was.layers.map((l: any) => l.id)); expect(s.layers.filter((l: any) => l.type !== 'symbol')).toEqual(was.layers.filter((l: any) => l.type !== 'symbol'));
  }
});
test('a very long way, one across the date line, and none at all', () => {
  const long: LonLat[] = Array.from({ length: 20_000 }, (_, i) => at(i * 0.1, 20 * Math.sin(i / 60))); expect(wayAround([long])!.coordinates.length).toBeLessThanOrEqual(200);
  const over: LonLat[] = [[179.8, -17], [179.95, -17], [-179.9, -17], [-179.7, -17]]; for (const poly of wayAround([over])!.coordinates) for (const [x] of poly[0]) expect(Math.abs(x)).toBeLessThanOrEqual(180);
  for (const poly of wayAround([over])!.coordinates) { const xs = poly[0].map((q) => q[0]); expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1); }
  expect(wayAround([])).toBeNull(); const s = JSON.parse(calmNames(posterStyle('dark'), null)); expect(validateStyleMin(s)).toEqual([]); expect(named(s, 'poster-suburb', at(1, 0), 11, { class: 'suburb' })).toBe(false); expect(named(s, 'poster-city', at(1, 0), 11, { class: 'city' })).toBe(true);
});
