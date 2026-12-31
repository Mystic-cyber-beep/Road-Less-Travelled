/** The quick sketch of somebody's roads: true, small, and in their own colour. */
import { sketch, sketchText } from '../lightRoads';
import { hotness, roadText, RoadRow } from '../roadText';
import { offRoads } from '../opening';

const DAY = 86_400_000, now = 1_700_000_000_000;
const rows: RoadRow[] = [];
for (let w = 0; w < 400; w++) for (let s = 0; s < 12; s++) rows.push({ user_id: 'me', way_id: w, seq: s, piece_id: `${w}-${s}`, lon1: 138 + w * 0.002 + s * 0.0004, lat1: -35, lon2: 138 + w * 0.002 + (s + 1) * 0.0004, lat2: -35, last_at: now - (w < 5 ? 0 : 200) * DAY });

test('every road is there, in a small part of the size', () => {
  const k = sketch('me'), full = roadText();
  k.add(rows, (r) => hotness(r.last_at, now)); full.add(rows, () => ({ color: '#123456', slot: 0, user: 'me' }));
  const got = k.done(), text = sketchText(got, '#ABCDEF'), fc = JSON.parse(text);
  expect(got.n).toBe(rows.length);
  expect(fc.features.map((f: any) => [f.properties.hot ?? 0, f.properties.color, f.geometry.coordinates.length])).toEqual([[0, '#ABCDEF', 395], [2, '#ABCDEF', 5]]);
  expect(fc.features[0].geometry.coordinates[0]).toEqual([[138.01, -35], [138.0148, -35]]); // straight: only its ends
  expect(text.length).toBeLessThan(full.done().length / 4);
});
test('the other side of a divided road is left out, a gap is not joined, and nothing is nothing', () => {
  const k = sketch('me'), at = (way: number, a: number, b: number, lat = -35): RoadRow => ({ user_id: 'me', way_id: way, seq: 0, piece_id: `${way}`, lon1: a, lat1: lat, lon2: b, lat2: lat });
  k.add([at(1, 138, 138.01), at(2, 138.01, 138, -35.0001), at(3, 138.02, 138.03), at(3, 138.05, 138.06)], () => 0);
  expect(JSON.parse(`[${k.done().lines[0]}]`)).toHaveLength(3);
  expect(JSON.parse(sketchText(sketch('me').done(), '#000')).features).toEqual([]);
});
test('pins counted together keep off their roads', () => {
  const pin = (lon: number) => ({ geometry: { type: 'Point', coordinates: [lon, -35] } });
  expect(offRoads([pin(138.6), pin(141)], [{ lon: 138.65, lat: -35, m: 9000 }], 7)).toEqual([pin(141)]);
});
