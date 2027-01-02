/** The main map at dusk, lit in gold where they have been: easy to read at every strength, and nothing in it a phone's map would refuse. */
jest.mock('@maplibre/maplibre-react-native', () => ({ Images: 'Images', Layer: 'Layer', GeoJSONSource: 'GeoJSONSource', OfflineManager: {} }));
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true }), addEventListener: () => () => {} }));
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { goldDayPaint, litPaint } from '../../components/OwnRoads';
import { DASH, DASHES, DASHES_EDGE, GOLD, PRINTS, RANGE, STRENGTHS, duskOf, painted, poolPaint, trackPaint } from '../litMap';
import { LAMPS_IN } from '../mapLamps';
import { LOOKS, namesBeside } from '../posterMap';
import { tripLine } from '../tripLine';

const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const apart = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const all = LOOKS.flatMap((l) => Object.entries(STRENGTHS).map(([s, k]) => [`${l.id} ${s}`, duskOf(l, k)] as const));

test.each(all)('%s: streets stand out from the land, names can be read, and gold is brighter than the land', (_, l) => {
  expect(apart(l.minor, l.land)).toBeGreaterThan(1.6); expect(lum(l.minor)).toBeGreaterThan(lum(l.land));
  expect(apart(l.text, l.land)).toBeGreaterThan(4.5); expect(apart(l.text, l.urban)).toBeGreaterThan(4.5);
  expect(lum(GOLD.road)).toBeGreaterThan(lum(l.land) * 1.4); expect(lum(l.land)).toBeGreaterThan(0.01); // dusk, never black
});
test('each strength is darker than the one before, and one number between two is between them', () => {
  for (const l of LOOKS.filter((x) => lum(x.land) > 0.2)) { const at = [0, STRENGTHS.A, 0.5, STRENGTHS.B, 0.85, 1].map((k) => lum(duskOf(l, k).land)); expect([l.id, at]).toEqual([l.id, [...at].sort((a, b) => b - a)]); }
});

const line = (id: string, paint: any, layout = {}) => ({ id, type: 'line', source: 's', paint, layout });
const check = (layers: any[]) => (validateStyleMin({ version: 8, glyphs: 'https://x/{fontstack}/{range}', sources: { s: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers } as any) as any[]).map((e) => e.message);
test('the map takes every rule of it', () => {
  const t = [false, true].flatMap((walk) => Object.entries(trackPaint('#FF006E', walk)).map(([k, p]) => line(`t${walk}${k}`, p)));
  const r = [false, true].flatMap((whose) => [1, 1.7].flatMap((k) => Object.entries(litPaint(['get', 'color'], k, whose)).map(([n, p]) => line(`r${whose}${k}${n}`, p))));
  for (const whose of [false, true]) r.push(...Object.entries(goldDayPaint(['get', 'color'], whose)).map(([n, p]) => line(`g${whose}${n}`, p)));
  const pools = [LAMPS_IN, 14].map((from) => ({ id: `p${from}`, type: 'circle', source: 's', paint: poolPaint(from) }));
  expect(check([...t, ...r, ...Object.entries(RANGE).map(([k, p]: any) => line(`d${k}`, { 'line-color': ['get', 'color'], ...p })), ...pools, { id: 'steps', type: 'symbol', source: 's', ...PRINTS }])).toEqual([]);
  for (const l of LOOKS) expect(validateStyleMin(JSON.parse(namesBeside(duskOf(l))))).toEqual([]);
});
test('dashes lie on the ground: twice the size with every step closer, and their dark edge starts and ends with them', () => {
  const [, , , z0, w0, z1, w1] = painted(DASH.width); expect(w1 / w0).toBeCloseTo(2 ** (z1 - z0), 6); expect(w0 * 2 ** (16 - z0)).toBeCloseTo(DASH.width, 6);
  DASHES.forEach((d, i) => expect(DASHES_EDGE[i] * DASH.edge).toBeCloseTo(d, 6));
});
test('footprints along a walk being recorded, dashes along a drive, never both; the lines say the prints’ picture themselves', () => {
  expect(trackPaint('#123456', true).dashes['line-opacity']).toBe(0); expect(trackPaint('#123456', false).dashes['line-color']).toBe('#123456');
  const d = tripLine().draw('a', Array.from({ length: 400 }, (_, i) => [138 + i * 1e-4, -35] as [number, number]), 20, 0);
  for (const t of [d.older, d.newest]) expect(JSON.parse(t).features[0].properties).toEqual({ icon: 'rlt-m-prints', o: 1 });
});
