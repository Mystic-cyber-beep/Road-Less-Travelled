import { Call, Going, Options, callWords, choose, junctionAhead, newGoing, onRoad, shapeShare, shapeWords, step, turnsOf } from '../leftRight';
import { RoadNetwork } from '../roads';
import { drive, m, way } from './helpers';

const none = new Set<string>(), O: Options = { walk: false, dirt: false, random: () => 0.9 };
/** A long road east with side roads north and south at x = 600, all of them going somewhere. */
const cross = (opts: { north?: any; south?: any; main?: any } = {}) => new RoadNetwork([
  way(1, [[0, 0], [600, 0], [2000, 0]], { nm: 'Long Road', nodes: [1, 2, 3], ...opts.main }),
  way(2, [[600, 0], [600, 1500]], { nm: 'North Street', nodes: [2, 4], ...opts.north }),
  way(3, [[600, 0], [600, -1500]], { nm: 'South Street', nodes: [2, 5], ...opts.south }),
]);
const known = (net: RoadNetwork, ...ways: number[]) => new Set(net.pieces.filter((p) => ways.includes(p.wayId)).map((p) => p.id));
function go(net: RoadNetwork | null, path: [number, number][], o: Partial<Options & { calls: boolean }> = {}, explored: Set<string> = none, speed = 14, noise = 3) {
  let g: Going = newGoing(); const calls: { c: Call; x: number }[] = [];
  for (const f of drive(path, { speed, noise })) {
    const r = step(g, { t: f.t, p: [f.lon, f.lat], speed, acc: 6 }, net, explored, { ...O, calls: true, ...o }); g = r.g;
    if (r.said) calls.push({ c: r.said, x: (f.lon - m(0, 0)[0]) / (m(1, 0)[0] - m(0, 0)[0]) });
  }
  return { g, calls };
}

test('it finds the junction ahead and which way each road goes', () => {
  const net = cross(), at = onRoad(net, m(300, 4), 90, false)!;
  const j = junctionAhead(net, at, none, O)!;
  expect(j.away).toBeGreaterThan(280); expect(j.away).toBeLessThan(310);
  expect(j.exits.map((e) => [e.dir, e.name]).sort()).toEqual([['left', 'North Street'], ['right', 'South Street'], ['straight', 'Long Road']]);
  expect(onRoad(net, m(300, 200), 90, false)).toBeNull();
});
test('it leans to the road that is new, and says so once, early', () => {
  const net = cross(), { calls } = go(net, [[0, 0], [1500, 0]], {}, known(net, 1, 3));
  expect(calls).toHaveLength(1);
  expect(calls[0].c.dir).toBe('left');
  expect(callWords(calls[0].c)).toBe('Coming up, left at North Street, if you like.');
  const secs = (600 - calls[0].x) / 14;
  expect(secs).toBeGreaterThanOrEqual(8); expect(secs).toBeLessThanOrEqual(19);
});
test('missing it is fine: nothing more is said, and the drive goes on', () => {
  const net = cross(), { g, calls } = go(net, [[0, 0], [1900, 0]], {}, known(net, 1));
  expect(calls).toHaveLength(1); expect(g.call).toBeNull();
});
test('when all are as good, the people in the car choose', () => {
  const c = choose(junctionAhead(cross(), onRoad(cross(), m(300, 0), 90, false)!, none, O)!.exits, { ...O, random: () => 0.1 })!;
  expect(c.dir).toBe('choose'); expect(callWords(c)).toBe('Coming up: left, right or straight. You choose!');
});
test('never a no-entry road, a dead end, a four-wheel-drive track, a motorway or (unless asked) dirt', () => {
  const dirs = (net: RoadNetwork, o = O) => junctionAhead(net, onRoad(net, m(300, 0), 90, false)!, none, o)!.exits.map((e) => e.dir).sort();
  expect(dirs(cross({ north: { ow: -1 } }))).toEqual(['right', 'straight']);
  expect(dirs(cross({ north: { ow: 1 } }))).toEqual(['left', 'right', 'straight']);
  expect(dirs(cross({ north: { fw: 1, us: 1 } }), { ...O, dirt: true })).toEqual(['right', 'straight']);
  expect(dirs(cross({ north: { h: 'motorway_link' } }))).toEqual(['right', 'straight']);
  expect(dirs(cross({ north: { us: 1 } }))).toEqual(['right', 'straight']);
  expect(dirs(cross({ north: { us: 1 } }), { ...O, dirt: true })).toEqual(['left', 'right', 'straight']);
  const end = new RoadNetwork([way(1, [[0, 0], [600, 0], [2000, 0]], { nodes: [1, 2, 3] }), way(2, [[600, 0], [600, 200]], { nodes: [2, 4] })]);
  expect(junctionAhead(end, onRoad(end, m(300, 0), 90, false)!, none, O)!.exits.map((e) => e.dir)).toEqual(['straight']);
  expect(go(end, [[0, 0], [1500, 0]]).calls).toHaveLength(0); // one way to go is not a choice
});
test('dirt is said to come from the map', () => {
  const net = cross({ north: { us: 1 } }), { calls } = go(net, [[0, 0], [1500, 0]], { dirt: true });
  expect(callWords(calls[0].c)).toBe('Coming up, left at North Street, if you like. It’s a dirt road on the map.');
});
test('quiet at a roundabout, where two roads could both be "left", and off a fast road', () => {
  const ring = new RoadNetwork([
    way(1, [[0, 0], [580, 0]], { nodes: [1, 2] }),
    way(9, [[580, 0], [600, 20], [620, 0], [600, -20], [580, 0]], { nodes: [2, 6, 7, 8, 2], ow: -1 }),
    way(2, [[600, 20], [600, 1500]], { nodes: [6, 4] }), way(3, [[620, 0], [2000, 0]], { nodes: [7, 3] }), way(4, [[600, -20], [600, -1500]], { nodes: [8, 5] }),
  ]);
  expect(go(ring, [[0, 0], [570, 0]]).calls).toHaveLength(0);
  const two = new RoadNetwork([way(1, [[0, 0], [600, 0]], { nodes: [1, 2] }), way(2, [[600, 0], [600, 1500]], { nodes: [2, 4] }), way(3, [[600, 0], [1100, 900], [1100, 1900]], { nodes: [2, 5, 6] }), way(4, [[600, 0], [600, -1500]], { nodes: [2, 7] })]);
  expect(junctionAhead(two, onRoad(two, m(300, 0), 90, false)!, none, O)!.exits.map((e) => e.dir)).toEqual(['right']);
  expect(go(cross({ main: { h: 'trunk' } }), [[0, 0], [1500, 0]]).calls).toHaveLength(0);
});
test('no road map, calls off, a weak position or too fast: it only draws', () => {
  expect(go(null, [[0, 0], [1500, 0]]).calls).toHaveLength(0);
  expect(go(cross(), [[0, 0], [1500, 0]], { calls: false }).calls).toHaveLength(0);
  expect(go(cross(), [[0, 0], [1500, 0]], {}, none, 31).calls).toHaveLength(0);
  let g = newGoing(), n = 0;
  for (const f of drive([[0, 0], [1500, 0]])) { const r = step(g, { t: f.t, p: [f.lon, f.lat], speed: 14, acc: 60 }, cross(), none, { ...O, calls: true }); g = r.g; if (r.said) n++; }
  expect(n).toBe(0);
});
test('calls are well apart: many corners close together don’t make a stream of them', () => {
  const ways = [way(1, Array.from({ length: 21 }, (_, i) => [i * 120, 0] as [number, number]), { nodes: Array.from({ length: 21 }, (_, i) => i + 1) })];
  for (let i = 1; i < 20; i++) ways.push(way(50 + i, [[i * 120, 0], [i * 120, 1200]], { nodes: [i + 1, 100 + i] }));
  const { calls } = go(new RoadNetwork(ways), [[0, 0], [2300, 0]], {}, none, 11);
  expect(calls.length).toBeGreaterThan(1); expect(calls.length).toBeLessThanOrEqual(5);
  for (let i = 1; i < calls.length; i++) expect(calls[i].c.at - calls[i - 1].c.at).toBeGreaterThanOrEqual(45_000);
});
test('new road is added up once, and road already on the map isn’t new', () => {
  const net = cross();
  expect(go(net, [[0, 0], [500, 0], [0, 0]]).g.newM).toBeGreaterThan(440);
  expect(go(net, [[0, 0], [500, 0], [0, 0]]).g.newM).toBeLessThan(620);
  expect(go(net, [[0, 0], [500, 0]], {}, known(net, 1)).g.newM).toBe(0);
  expect(go(net, [[0, 0], [500, 0]], { walk: true }, none, 1.4, 1).g.newM).toBe(0);
});
test('on foot it is said nearer, at walking pace, one-way or not', () => {
  const net = cross({ north: { ow: -1 } }), { calls } = go(net, [[450, 0], [700, 0]], { walk: true }, known(net, 1, 3), 1.4, 1);
  expect(calls).toHaveLength(1); expect(calls[0].c.dir).toBe('left');
  expect(600 - calls[0].x).toBeGreaterThan(10); expect(600 - calls[0].x).toBeLessThan(50);
});
test('the picture’s words: about how many of each, and nothing that says where', () => {
  const t = turnsOf(([[0, 0], [300, 0], [300, 300], [600, 300], [600, 0], [900, 0]] as [number, number][]).map(([x, y]) => m(x, y)));
  expect(t).toEqual({ left: 2, right: 2 });
  expect(shapeWords(t)).toBe('2 lefts, 2 rights.'); expect(shapeWords({ left: 0, right: 0 })).toBe('Straight on, all the way.');
  expect(shapeShare({ left: 1, right: 2 }, 4)).toBe('No plan, just left, right or straight. 1 left, 2 rights. 4 roads I’d never been on.');
});
test('no order, hurry or scolding in anything it can say', () => {
  for (const dir of ['left', 'right', 'straight', 'choose'] as const) expect(callWords({ dir, among: ['left', 'right'], name: 'A', dirt: true })).not.toMatch(/now|turn|must|missed|wrong|hurry|quick/i);
});
