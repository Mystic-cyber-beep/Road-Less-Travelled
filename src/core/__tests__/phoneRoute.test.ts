import { RoadNetwork, compactWay } from '../roads';
import { turnWords } from '../navigation';
import { phoneWay } from '../phoneRoute';
import { m, way } from './helpers';

/** Made-up streets, in metres. */
const words = (net: RoadNetwork, a: [number, number], b: [number, number], o: Partial<Parameters<typeof phoneWay>[3]> = {}) =>
  phoneWay(net, m(...a), m(...b), { allowUnsealed: true, ...o })?.steps.map((s) => `${Math.round(s.at / 10) * 10} ${turnWords(s)}`);

const grid = () => new RoadNetwork([
  way(1, [[0, 0], [0, 500], [0, 1000]], { nodes: [1, 2, 3], nm: 'Pretend Street' }),
  way(2, [[-500, 500], [0, 500], [600, 500]], { nodes: [4, 2, 5], nm: 'Invented Avenue' }),
  way(3, [[600, 500], [900, 520], [900, 1000]], { nodes: [5, 6, 7], nm: 'Invented Avenue' }), // it only bends
]);

test('a turn at a crossing, and nothing at a bend', () => {
  expect(words(grid(), [0, 10], [900, 990])).toEqual(['0 Head off on Pretend Street', '490 Turn right onto Invented Avenue', '1870 Arrive']);
  expect(words(grid(), [0, 10], [-490, 500])).toEqual(['0 Head off on Pretend Street', '490 Turn left onto Invented Avenue', '980 Arrive']);
  expect(words(grid(), [0, 10], [0, 990])).toEqual(['0 Head off on Pretend Street', '990 Arrive']); // straight over
  expect(words(grid(), [1, 500], [0, 990])).toEqual(['0 Head off on Pretend Street', '490 Arrive']); // from the corner itself
});

test('the steps are along the line that is drawn', () => {
  const w = phoneWay(grid(), m(0, 10), m(900, 990), { allowUnsealed: true })!;
  expect(w.steps[w.steps.length - 1].at).toBeCloseTo(w.distance, 0);
});

test('a roundabout counts the ways out', () => {
  const net = new RoadNetwork([
    way(1, [[0, -300], [0, -20]], { nodes: [1, 10], nm: 'Pretend Street' }),
    { ...way(2, [[0, -20], [-20, 0], [0, 20], [20, 0], [0, -20]], { nodes: [10, 11, 12, 13, 10], nm: 'Round Place', ow: 1 }), rb: 1 }, // clockwise: keep left
    way(3, [[-20, 0], [-300, 0]], { nodes: [11, 2], nm: 'First Road' }),
    way(4, [[0, 20], [0, 300]], { nodes: [12, 3], nm: 'Second Road' }),
    way(5, [[20, 0], [300, 0]], { nodes: [13, 4], nm: 'Third Road' }),
  ]);
  expect(words(net, [0, -290], [-290, 0])![1]).toBe('270 At the roundabout, take exit 1 onto First Road');
  expect(words(net, [0, -290], [0, 290])![1]).toBe('270 At the roundabout, take exit 2 onto Second Road');
  expect(words(net, [0, -290], [290, 0])![1]).toBe('270 At the roundabout, take exit 3 onto Third Road');
  expect(words(net, [0, -290], [290, 0])).toHaveLength(3);
});

test('a fork says which side; a motorway exit and joining are named', () => {
  const fork = new RoadNetwork([way(1, [[0, 0], [0, 400]], { nodes: [1, 2], nm: 'Pretend Street' }), way(2, [[0, 400], [-150, 800]], { nodes: [2, 3], nm: 'Left Road' }), way(3, [[0, 400], [150, 800]], { nodes: [2, 4], nm: 'Right Road' })]);
  expect(words(fork, [0, 5], [-148, 795])![1]).toBe('400 Keep left onto Left Road');
  expect(words(fork, [0, 5], [148, 795])![1]).toBe('400 Keep right onto Right Road');
  const fast = new RoadNetwork([
    way(1, [[0, 0], [0, 100]], { nodes: [1, 2], h: 'primary', nm: 'Pretend Street' }), way(2, [[0, 100], [30, 400]], { nodes: [2, 3], h: 'motorway_link', ow: 1 }), way(8, [[0, 100], [-300, 100]], { nodes: [2, 9], h: 'primary', nm: 'Pretend Street' }),
    way(3, [[40, 0], [30, 400], [30, 2000], [30, 4000]], { nodes: [4, 3, 5, 6], h: 'motorway', ow: 1, nm: 'M9' }), way(4, [[30, 2000], [0, 2400]], { nodes: [5, 7], h: 'motorway_link', ow: 1 }), way(5, [[0, 2400], [-400, 2400]], { nodes: [7, 8], h: 'primary', nm: 'Far Road' }),
  ]);
  const w = words(fast, [0, 5], [-390, 2400])!;
  expect(w.some((x) => /Merge onto M9/.test(x))).toBe(true); expect(w.some((x) => /Take the exit on the left/.test(x))).toBe(true);
});

test('one way for a car, either way on foot; no motorway on foot', () => {
  const net = new RoadNetwork([way(1, [[0, 0], [400, 0]], { nodes: [1, 2], nm: 'Single Street', ow: 1 }), way(2, [[0, 0], [0, 400], [400, 400], [400, 0]], { nodes: [1, 3, 4, 2], nm: 'Long Way' })]);
  const car = phoneWay(net, m(390, 0), m(10, 0), { allowUnsealed: true })!, foot = phoneWay(net, m(390, 0), m(10, 0), { allowUnsealed: true, walk: true })!;
  expect(foot.distance).toBeCloseTo(380, -1); expect(foot.duration).toBeCloseTo(285, -1);
  expect(car.distance).toBeGreaterThan(1100);
  const fast = new RoadNetwork([way(1, [[0, 0], [400, 0]], { nodes: [1, 2], h: 'motorway' })]);
  expect(phoneWay(fast, m(10, 0), m(390, 0), { allowUnsealed: true, walk: true })).toBeNull();
});

test('a new route doesn’t begin by turning round when there is another way', () => {
  const net = new RoadNetwork([way(1, [[0, 0], [0, 200], [0, 400]], { nodes: [1, 2, 3], nm: 'Pretend Street' }), way(2, [[0, 400], [200, 400], [200, 0], [0, 0]], { nodes: [3, 4, 5, 1], nm: 'Loop Road' })]);
  // driving north, wanting somewhere to the south-east
  const o = { allowUnsealed: true }, south = phoneWay(net, m(0, 190), m(100, 0), o)!, on = phoneWay(net, m(0, 190), m(100, 0), { ...o, heading: 0 })!;
  expect(south.line[1][1]).toBeLessThan(south.line[0][1]); expect(on.line[1][1]).toBeGreaterThan(on.line[0][1]);
  expect(phoneWay(new RoadNetwork([way(9, [[0, 0], [0, 400]], { nodes: [1, 2] })]), m(0, 300), m(0, 50), { ...o, heading: 0 })!.steps[0].turn).toBe('u-turn'); // no other way: it says so
});

test('speed limits are only plain signed numbers, and only for cars', () => {
  const tagged = (maxspeed?: string) => compactWay({ id: 1, nodes: [1, 2], geometry: [m(0, 0), m(0, 300)], tags: { highway: 'residential', ...(maxspeed ? { maxspeed } : {}) } })!;
  expect(['50', '30 mph', 'none', 'AU:urban', '60;80', '0', undefined].map((x) => tagged(x).ms)).toEqual([50, 48, undefined, undefined, undefined, undefined, undefined]);
  const net = new RoadNetwork([tagged('50')]);
  expect(phoneWay(net, m(0, 5), m(0, 290), { allowUnsealed: true })!.limits).toEqual([{ from: 0, to: expect.any(Number), kmh: 50 }]);
  expect(phoneWay(net, m(0, 5), m(0, 290), { allowUnsealed: true, walk: true })!.limits).toEqual([]);
  expect(compactWay({ id: 1, nodes: [1, 2], geometry: [m(0, 0), m(0, 9)], tags: { highway: 'tertiary', junction: 'roundabout' } })).toMatchObject({ rb: 1, ow: 1 });
});
