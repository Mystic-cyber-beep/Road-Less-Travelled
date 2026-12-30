import { LonLat, haversine } from '../geo';
import { HIDE_M, cutOut, holes, mayShow, newRoad, often, tripName, worthACard } from '../tripCard';
import { fmtKm } from '../units';

// made-up doors on public roads
const HOME: LonLat = [138.6, -34.93], BEACH: LonLat = [138.6, -35.13];
const down = (from: LonLat, m: number, step = 40): LonLat[] => Array.from({ length: Math.round(m / step) + 1 }, (_, i) => [from[0], from[1] - (i * step) / 111_320]);
const near = (ls: LonLat[][], p: LonLat) => { // along the drawn line, not only at its corners
  let d = Infinity;
  for (const l of ls) for (let i = 1; i < l.length; i++) for (let k = 0; k <= 50; k++) d = Math.min(d, haversine(p, [l[i - 1][0] + ((l[i][0] - l[i - 1][0]) * k) / 50, l[i - 1][1] + ((l[i][1] - l[i - 1][1]) * k) / 50]));
  return d;
};

test('the start and the end are never on it, wherever they are', () => {
  for (let i = 0; i < 60; i++) {
    const a: LonLat = [138.5 + i * 0.0137, -34.9 - i * 0.0113], l = down(a, 9000), out = cutOut([l], holes({ ends: [l[0], l[l.length - 1]] }));
    expect(out.length).toBeGreaterThan(0);
    expect(near(out, l[0])).toBeGreaterThan(HIDE_M);
    expect(near(out, l[l.length - 1])).toBeGreaterThan(HIDE_M);
  }
});
test('home is left out of the middle of a trip too, even between two points far apart', () => {
  const l: LonLat[] = [[138.6, -34.92], [138.6, -34.932]], start: LonLat = [138.6, -34.83], long = [...down(start, 9000), ...l, ...down(l[1], 9000)];
  expect(near(cutOut([long], holes({ ends: [start, long[long.length - 1]] })), HOME)).toBeLessThan(60);
  const out = cutOut([long], holes({ ends: [start, long[long.length - 1]], own: [HOME] }));
  expect(near(out, HOME)).toBeGreaterThan(HIDE_M);
  expect(out.length).toBe(2);
});
test('somewhere they keep starting from is left out without ever being told it is home', () => {
  expect(often([HOME, BEACH, [138.6005, -34.9303], HOME])).toHaveLength(1);
  expect(often([HOME, BEACH, HOME])).toHaveLength(0);
  const far = down([138.6, -34.8], 30_000), out = cutOut([far], holes({ ends: [far[0], far[far.length - 1]], others: [HOME, HOME, HOME] }));
  expect(near(out, HOME)).toBeGreaterThan(HIDE_M);
});
test('the hole isn’t round the door, and is the same one each time', () => {
  const [h] = holes({ ends: [HOME] });
  expect(haversine(h.at, HOME)).toBeGreaterThan(100);
  expect(h.r - haversine(h.at, HOME)).toBeGreaterThan(HIDE_M);
  expect(holes({ ends: [HOME] })[0]).toEqual(h);
});
test('a short trip has no map at all, and a gap isn’t drawn as a road', () => {
  const l = down(HOME, 1800);
  expect(cutOut([l], holes({ ends: [l[0], l[l.length - 1]] }))).toEqual([]);
  const a = down([138.6, -34.7], 3000), b = down([138.7, -34.8], 3000);
  expect(cutOut([[...a, ...b]], [])).toHaveLength(2);
});

const trip = { status: 'complete', activity: 'drive', purpose: null as string | null, distance_m: 62_000, new_m: 11_240, ended_at: 1 };
test('the figure is the trip page’s own, or it isn’t there', () => {
  expect(newRoad(trip)).toBe(fmtKm(Math.min(trip.new_m, trip.distance_m)));
  expect(newRoad({ ...trip, new_m: 70_000 })).toBe(fmtKm(62_000)); // the page never says more new road than was driven
  expect(newRoad({ ...trip, status: 'pending', new_m: 0 })).toBeNull();
  expect(newRoad({ ...trip, status: 'pending' })).toBeNull();
  expect(newRoad({ ...trip, activity: 'walk' })).toBeNull();
  expect(newRoad({ ...trip, new_m: 0 })).toBeNull();
});
test('one for each finished trip worth showing, and never for work', () => {
  expect(worthACard(trip, 0)).toBe(true);
  expect(worthACard({ ...trip, new_m: 0 }, 0)).toBe(false);
  expect(worthACard({ ...trip, new_m: 0 }, 1)).toBe(true);
  expect(worthACard({ ...trip, purpose: 'work' }, 3)).toBe(false);
  expect(mayShow({ ...trip, status: 'recording', ended_at: null })).toBe(false);
});
test('its name never gives away the first or last town', () => {
  const hs = holes({ ends: [HOME] });
  expect(tripName([{ name: 'Corner park', lonlat: HOME }, { name: 'Port Willunga', lonlat: BEACH }], ['Semaphore', 'Willunga', 'Semaphore'], hs)).toBe('Port Willunga');
  expect(tripName([], ['Semaphore', 'Willunga', 'Semaphore'], hs)).toBe('Willunga');
  expect(tripName([], ['Semaphore', 'Stirling'], hs)).toBeNull();
});
