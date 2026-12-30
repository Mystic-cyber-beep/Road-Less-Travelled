import { StreetLoop, thereAndBack } from '../newStreet';
import { LonLat, haversine } from '../geo';
import { RoadNetwork } from '../roads';
import { Choice, Pick, around, busy, chooseRoad, clearOfStart, darkFor, dayKey, evening, flat, goWords, lookAlong, nice, shareTaken, shortWords, timeWords, wayPoints, winding } from '../unlit';
import { m, way } from './helpers';

const seg = (...p: [number, number][]) => p.slice(1).map((q, i): [LonLat, LonLat] => [m(...p[i]), m(...q)]);
const trip = (o: Partial<StreetLoop> = {}): StreetLoop => ({ line: [m(0, 0), m(500, 0), m(500, 500), m(0, 500), m(0, 0)], meters: 2000, newM: 1000, minutes: 27, names: ['A', 'B'], fresh: [], ...o });
const choice = (name: string, o: Partial<Choice['street']> = {}, c: Partial<Choice> = {}): Choice => ({ trip: trip(), loop: true, street: { name, away: 100, at: m(0, 0), newM: 300, highway: 'residential', parts: seg([0, 0], [100, 0], [200, 0]), ...o }, ...c });
const pick = (o: Partial<Pick> = {}): Pick => ({ day: '2026-12-31', at: 1, mode: 'walk', name: 'Fern Lane', loop: true, here: m(0, 0), line: trip().line, road: seg([500, 0], [500, 250], [500, 500]), meters: 2000, minutes: 27, past: null, dim: [], lit: [], ...o });

describe('which road', () => {
  test('nice beats near: a quiet winding road over a busy straight one next door', () => {
    const bends = seg([0, 0], [50, 0], [90, 30], [120, 80], [170, 100], [230, 90]);
    expect(winding(bends)).toBeGreaterThan(winding(seg([0, 0], [100, 0], [200, 0])));
    const near = choice('Main Road', { away: 5, highway: 'primary' }), far = choice('Fern Lane', { away: 900, parts: bends });
    for (let d = 1; d < 29; d++) expect(chooseRoad([near, far], `2026-02-${d}`, [])!.street.name).toBe('Fern Lane');
    expect(nice(choice('X', {}, { past: 'The old mill' }), 'd')).toBeGreaterThan(nice(choice('X'), 'd'));
  });
  test('a main road is on the way, never the reason to go', () => { expect(busy(choice('Main Road', { highway: 'primary' }))).toBe(true); expect(busy(choice('Fern Lane'))).toBe(false); });
  test('the same answer all day whatever order they come in, and not the same road every day', () => {
    const list = 'ABCDEFGH'.split('').map((n) => choice(n)), on = (d: string, l = list) => chooseRoad(l, d, [])!.street.name;
    expect(on('2026-02-01')).toBe(on('2026-02-01', [...list].reverse()));
    expect(new Set(Array.from({ length: 20 }, (_, i) => on(`2026-02-${i}`))).size).toBeGreaterThan(2);
  });
  test('one offered lately waits, unless it is all there is', () => {
    expect(chooseRoad([choice('A'), choice('B')], 'd', ['A'])!.street.name).toBe('B');
    expect(chooseRoad([choice('A')], 'd', ['A'])!.street.name).toBe('A');
    expect(chooseRoad([], 'd', [])).toBeNull();
  });
  test('few roads and no loop: there and back, by roads that join up and are open', () => {
    const net = (cr: number, ow?: 1) => { const n = new RoadNetwork(); n.addWays([{ ...way(1, [[0, 0], [300, 0]], { nodes: [1, 2], nm: 'Home Road' }), cr: 0 }, { ...way(2, [[300, 0], [300, 200], [340, 400]], { nodes: [2, 3, 4], nm: 'Fern Lane', ow }), cr }]); return n; };
    const known = new Set(net(0).pieces.filter((p) => p.name === 'Home Road').map((p) => p.id)), t = thereAndBack(net(0), m(5, 5), 'Fern Lane', known, 'walk')!;
    expect(t.fresh[0].newM).toBeGreaterThan(390); expect(t.meters).toBeGreaterThan(1300); expect(t.names).toEqual(['Home Road', 'Fern Lane']);
    expect(thereAndBack(net(2), m(5, 5), 'Fern Lane', known, 'walk')).toBeNull(); // the map says keep out
    expect(thereAndBack(net(0, 1), m(5, 5), 'Fern Lane', known, 'drive')).toBeNull(); // one way in, no way home
  });
});

test('dark: a walk that would end after sunset counts, and before dawn is not evening', () => {
  const at = (h: number, min = 0) => Date.UTC(2026, 5, 15, h, min) - 9.5 * 3600_000; // winter in Adelaide: the sun sets about 5.10 pm
  expect(darkFor(pick(), at(14))).toBe(false); expect(darkFor(pick(), at(17))).toBe(true); expect(darkFor(pick(), at(20))).toBe(true);
  const was = new Date(at(20)).getHours();
  if (was === 20) { expect(evening(m(0, 0), at(20))).toBe(true); expect(evening(m(0, 0), at(5))).toBe(false); }
  expect(evening(m(0, 0), at(12))).toBe(false);
  expect(dayKey(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
});

describe('lighting it', () => {
  const road = seg([0, 0], [100, 0], [200, 0], [300, 0]);
  test('going along it lights it, either way and a little off to the side', () => {
    expect(shareTaken(road, [[m(-50, 12), m(150, 9), m(320, 14)]])).toBe(1);
    expect(shareTaken(road, [[m(320, -10), m(-20, -10)]])).toBe(1);
    expect(shareTaken(road, [[m(0, 0), m(120, 0)], [m(120, 0), m(300, 0)]])).toBe(1); // in two goes
  });
  test('a recording that begins a few doors along still lights the road at the front gate', () => {
    const late = [[m(60, 5), m(300, 5)]];
    expect(shareTaken(seg([0, 0], [100, 0], [150, 0]), late, m(0, 0))).toBe(1);
    expect(Math.abs(clearOfStart(seg([0, 0], [150, 0]), m(0, 0)) - 80)).toBeLessThan(8);
    expect(shareTaken(road, [[m(0, 0), m(65, 0)]], m(0, 0))).toBeLessThan(0.15); // only to the end of the drive and back
  });
  test('crossing it, the next street along, part of it, or a gap in a recording does not', () => {
    expect(shareTaken(road, [[m(150, -200), m(150, 200)]])).toBeLessThan(0.1);
    expect(shareTaken(road, [[m(0, 60), m(300, 60)]])).toBe(0);
    expect(shareTaken(road, [[m(0, 0), m(120, 0)]])).toBeLessThan(0.5);
    expect(shareTaken(road, [[m(-900, 0), m(900, 0)]])).toBe(0);
    expect(shareTaken(road, [])).toBe(0);
  });
});

test('words: minutes rounded up, and no promises', () => {
  expect([3, 26, 60, 61].map(timeWords)).toEqual(['5 minutes', '30 minutes', 'an hour', 'an hour and 5 minutes']);
  expect(goWords(pick())).toBe('About 30 minutes on foot, out one way and home another.');
  expect(goWords(pick({ mode: 'drive', loop: false }))).toBe('About 30 minutes by car, there and back.');
});
test('short words for the row on Home', () => { expect(shortWords(pick({ minutes: 17 }))).toBe('20 min on foot'); expect(shortWords(pick({ mode: 'drive', minutes: 61 }))).toBe('an hour and 5 minutes by car'); });
test('directions go by way of the road itself, and never name where they set off', () => {
  const p = pick(), w = wayPoints(p), all = [...w.via, w.to];
  expect(all).toHaveLength(3); expect(all.some((q) => haversine(q, m(500, 250)) < 2)).toBe(true);
  for (const q of all) expect(haversine(q, p.here)).toBeGreaterThan(100);
  expect(wayPoints(pick({ loop: false }))).toEqual({ via: [], to: p.road[1][0] });
});
test('the picture keeps the roads around in metres, theirs apart from the rest, and looks along the unlit one', () => {
  const net = new RoadNetwork(); net.addWays([way(1, [[-300, 0], [300, 0], [300, 300]], { nm: 'A' }), way(2, [[0, -200], [0, 200]], { nm: 'B' }), way(3, [[9000, 0], [9100, 0]], { nm: 'Far' })]);
  const p = pick(), a = around(net, p, new Set(net.pieces.filter((x) => x.name === 'B').map((x) => x.id)));
  expect(a.lit).toHaveLength(1); expect(a.dim).toHaveLength(1);
  expect(a.dim[0]).toHaveLength(6); // straight stretches need only their ends
  const v = lookAlong(p, 390, 300, 600), at = p.road.flat().map((q) => v.at(...flat(p.here, q))!);
  for (const q of at) { expect(q.x).toBeGreaterThan(20); expect(q.x).toBeLessThan(370); expect(q.y).toBeGreaterThan(300); expect(q.y).toBeLessThanOrEqual(601); }
  // it is what the picture is of: from their feet to well up the page
  expect(at[0].y).toBeCloseTo(600, 0); expect(at[0].y - Math.min(...at.map((q) => q.y))).toBeGreaterThan(150);
  expect(v.at(...flat(p.here, m(500, -400)))).toBeNull(); // behind them
});
