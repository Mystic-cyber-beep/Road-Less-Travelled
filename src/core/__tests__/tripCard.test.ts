import { LonLat, haversine, projectToSegment } from '../geo';
import { awayFromHome } from '../homeArea';
import { HIDE_M, cutOut, figureOf, thin, holes, mayShow, newRoad, often, tripName, worthACard } from '../tripCard';
import { fmtKm } from '../units';
import { HIDE } from './helpers';

// made-up doors on public roads
const HOME: LonLat = [138.6, -34.93], BEACH: LonLat = [138.6, -35.13];
const down = (from: LonLat, m: number, step = 40): LonLat[] => Array.from({ length: Math.round(m / step) + 1 }, (_, i) => [from[0], from[1] - (i * step) / 111_320]);
const near = (ls: LonLat[][], p: LonLat) => Math.min(Infinity, ...ls.flatMap((l) => l.slice(1).map((b, i) => projectToSegment(p, l[i], b).dist))); // to the drawn line, not only its corners

test('the start and the end are never on it, wherever they are', () => {
  for (let i = 0; i < 60; i++) {
    const a: LonLat = [138.5 + i * 0.0137, -34.9 - i * 0.0113], l = down(a, 18_000), out = cutOut([l], holes({ secret: HIDE, ends: [l[0], l[l.length - 1]] }));
    expect(out.length).toBeGreaterThan(0);
    expect(near(out, l[0])).toBeGreaterThan(HIDE_M);
    expect(near(out, l[l.length - 1])).toBeGreaterThan(HIDE_M);
  }
});
test('home is left out of the middle of a trip too, in the middle of a straight road', () => {
  const l = down([138.6, -34.92], 1336, 290), start: LonLat = [138.6, -34.76], long = [...down(start, 17_800), ...l, ...down(l[l.length - 1], 18_000)];
  expect(near(cutOut([long], holes({ secret: HIDE, ends: [start, long[long.length - 1]] })), HOME)).toBeLessThan(60);
  const out = cutOut([long], holes({ secret: HIDE, ends: [start, long[long.length - 1]], own: [HOME] }));
  expect(near(out, HOME)).toBeGreaterThan(HIDE_M);
  expect(out.length).toBe(2);
});
test('somewhere they keep starting from is left out without ever being told it is home', () => {
  expect(often([HOME, BEACH, [138.6005, -34.9303], HOME])).toHaveLength(1);
  expect(often([HOME, BEACH, HOME])).toHaveLength(0);
  const far = down([138.6, -34.8], 30_000), out = cutOut([far], holes({ secret: HIDE, ends: [far[0], far[far.length - 1]], others: [HOME, HOME, HOME] }));
  expect(near(out, HOME)).toBeGreaterThan(HIDE_M);
});
test('the hole isn’t round the door, and is the same one each time', () => {
  const [h] = holes({ secret: HIDE, ends: [HOME] });
  expect(haversine(h.c, HOME)).toBeGreaterThan(100);
  expect(h.r - haversine(h.c, HOME)).toBeGreaterThan(HIDE_M);
  expect(holes({ secret: HIDE, ends: [HOME] })[0]).toEqual(h);
});
test('a short trip has no map at all, and a gap isn’t drawn as a road', () => {
  const l = down(HOME, 1800);
  expect(cutOut([l], holes({ secret: HIDE, ends: [l[0], l[l.length - 1]] }))).toEqual([]);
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
  const hs = holes({ secret: HIDE, ends: [HOME] });
  expect(tripName([{ name: 'Corner park', lonlat: HOME }, { name: 'Port Willunga', lonlat: BEACH }], ['Semaphore', 'Willunga', 'Semaphore'], hs)).toBe('Port Willunga');
  expect(tripName([], ['Semaphore', 'Willunga', 'Semaphore'], hs)).toBe('Willunga');
  expect(tripName([], ['Semaphore', 'Stirling'], hs)).toBeNull();
});
test('it is the shared rule, only wider: nothing on a card that sharing a route would have hidden', () => {
  const l = down([138.6, -34.8], 30_000), out = cutOut([l], holes({ secret: HIDE, ends: [l[0], l[l.length - 1]], own: [HOME] })), others = awayFromHome(l, [HOME], HIDE);
  for (const p of out.flat()) expect(near(others, p)).toBeLessThan(20);
});
test('a plainer line for a post doesn’t cut a corner through home', () => {
  const round = Array.from({ length: 400 }, (_, i): LonLat => { const a = (i / 399) * 3.6; return [HOME[0] + (1700 * Math.cos(a)) / 91_300, HOME[1] + (1700 * Math.sin(a)) / 111_320]; });
  const hs = holes({ secret: HIDE, ends: [], own: [HOME] });
  for (const most of [200, 40, 12, 4]) for (const l of thin(cutOut([round], hs), hs, most)) expect(near([l], HOME)).toBeGreaterThanOrEqual(HIDE_M);
});
test('a figure is no surer than the page', () => {
  const long = { drives: 50, days: 200 };
  expect(figureOf(trip, false, long)).toEqual({ figure: fmtKm(11_240), tail: 'I’d never driven before' });
  for (const b of [{ drives: 5, days: 200 }, { drives: 50, days: 9 }]) expect(figureOf(trip, false, b)!.tail).toBe('of new road');
  expect(figureOf({ ...trip, status: 'pending' }, false, long)).toBeNull();
  expect(figureOf({ ...trip, activity: 'walk', distance_m: 3200, new_m: 0 }, true, long)).toEqual({ figure: fmtKm(3200), tail: 'walked' });
  expect(figureOf({ ...trip, activity: 'walk', distance_m: 40 }, true, long)).toBeNull(); // the page says "too near to measure"
});
