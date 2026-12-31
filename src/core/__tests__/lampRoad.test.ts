import { LonLat, haversine } from '../geo';
import { askRoad, beenDown, towards } from '../lampRoad';

const north: LonLat[] = Array.from({ length: 11 }, (_, i) => [138.6 + (i % 2) * 0.0004, -34.9 + i * 0.004]);

test('lit only by going along it: not by crossing it, and not by being nearby', () => {
  expect(beenDown(north, [])).toBe(false);
  expect(beenDown(north, [north])).toBe(true);
  expect(beenDown(north, [[...north].reverse()])).toBe(true);
  expect(beenDown(north, [north.slice(0, 5)])).toBe(false);
  expect(beenDown(north, [[[138.59, -34.88], [138.6, -34.88], [138.61, -34.88]]])).toBe(false);
  expect(beenDown(north, [north.map(([x, y]): LonLat => [x + 0.001, y])])).toBe(false);
});
test('the road ends at the place', () => {
  expect(towards(north, north[0])[10]).toEqual(north[0]); expect(towards(north, north[10])).toBe(north);
});
test('asked a few bends at a time, it says the same as all at once', () => {
  const long: LonLat[] = Array.from({ length: 60 }, (_, i) => [138.6 + (i % 3) * 0.0003, -34.9 + i * 0.003]);
  for (const n of [10, 30, 34, 40, 60]) {
    const ask = askRoad(long, [long.slice(0, n)]); let stops = 0, r = ask.next(); while (!r.done) { stops++; r = ask.next(); }
    expect(stops).toBeGreaterThan(3); expect(r.value).toBe(n > 36); expect(beenDown(long, [long.slice(0, n)])).toBe(r.value);
  }
});
test('the roads drawn in the feed are whole roads: no jumps, right by the place they are for, and most of its places have one', () => {
  const roads = require('../../data/feedRoads.json') as Record<string, { km: number; line: LonLat[] }>;
  for (const r of Object.values(roads)) {
    expect(r.line.length).toBeGreaterThan(2);
    const km = r.line.reduce((s, p, i) => (i ? s + haversine(r.line[i - 1], p) : 0), 0) / 1000;
    expect(Math.abs(km - r.km)).toBeLessThan(0.06 + r.km * 0.03);
  }
  const at: Record<string, LonLat> = { 'osm:r582138': [138.49987, -35.07326], 'osm:r9095868': [138.49333, -34.92169], 'osm:w29222325': [138.46611, -35.14909], 'osm:w268882815': [138.4997, -35.63584], 'osm:r1345441': [138.73621, -34.83249] };
  for (const [id, p] of Object.entries(at)) expect(Math.min(...roads[id].line.map((q) => haversine(p, q)))).toBeLessThan(850);
});
