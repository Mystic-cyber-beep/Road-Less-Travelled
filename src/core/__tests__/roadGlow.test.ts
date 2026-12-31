import { DEFAULT_ME } from '../../state/store';
import { LOOKS, TOWN_NAMES, UNPICKED, contrast, posterStyle, roadColor, townSize } from '../posterMap';
import { RoadRow, hotness, roadText } from '../roadText';

const DAY = 86_400_000, row = (way_id: number, seq: number, last_at: number): RoadRow => ({ user_id: 'me', way_id, seq, piece_id: `${way_id}:${seq}`, lon1: seq, lat1: 0, lon2: seq + 1, lat2: 0, last_at });

test('the newest days out glow most, counted from the newest road and not from today', () => {
  const newest = 200 * DAY;
  expect([newest, newest - 6 * DAY, newest - 20 * DAY, newest - 90 * DAY].map((t) => hotness(t, newest))).toEqual([2, 2, 1, 0]);
  expect(hotness(undefined, newest)).toBe(0);
});
test('a road only half of which is new is two lines, and nothing of it is lost', () => {
  const out = roadText();
  out.add([row(1, 0, 10), row(1, 1, 10), row(1, 2, 99), row(1, 3, 99)], (r) => ({ color: '#111111', slot: 0, user: 'me', ...(r.last_at === 99 ? { hot: 2 as const } : {}) }));
  const f = JSON.parse(out.done()).features;
  expect(f.map((x: any) => [x.properties.hot ?? 0, x.geometry.coordinates.length]).sort()).toEqual([[0, 3], [2, 3]]);
});
test('the colour everyone starts with is the look\u2019s own; one somebody chose stays theirs by day', () => {
  expect(DEFAULT_ME.color.toUpperCase()).toBe(UNPICKED);
  for (const l of LOOKS) { expect(roadColor(l, UNPICKED)).toBe(l.travel.driving); expect(contrast(l.travel.driving, l.land)).toBeGreaterThan(3); }
  expect(roadColor(LOOKS.find((l) => l.id === 'gulf')!, '#FF006E')).toBe('#FF006E');
});
test('town names are measured as the map draws them', () => {
  const layers = (typeof posterStyle('gulf') === 'string' ? JSON.parse(posterStyle('gulf') as any) : posterStyle('gulf') as any).layers;
  for (const n of TOWN_NAMES) {
    const size = layers.find((l: any) => l.id === n.layer).layout['text-size'];
    expect(size.slice(3)).toEqual([...n.at]);
  }
  expect(townSize('city', 8)).toBe(21); expect(townSize('town', 8.25)).toBeCloseTo(14.25); expect(townSize('village', 20)).toBe(17);
});
