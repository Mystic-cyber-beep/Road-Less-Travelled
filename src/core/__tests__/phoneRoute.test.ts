import { Way, compactWay } from '../roads';
import { Rules, WayGraph, footWay, noRules, readRules } from '../wayGraph';
import { turnWords } from '../navigation';
import { kerbNear, nextJunction, phoneWay } from '../phoneRoute';
import { m, way } from './helpers';

/** Made-up streets, in metres. */
const net = (ways: Way[], rules: Partial<Rules> = {}, walk = false) => new WayGraph(ways, { ...noRules(), ...rules }, { walk });
const words = (g: WayGraph, a: [number, number], b: [number, number], o: Parameters<typeof phoneWay>[3] = {}) =>
  phoneWay(g, m(...a), m(...b), o)?.steps.map((s) => `${Math.round(s.at / 10) * 10} ${turnWords(s)}`);

const grid = () => net([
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
  const w = phoneWay(grid(), m(0, 10), m(900, 990))!;
  expect(w.steps[w.steps.length - 1].at).toBeCloseTo(w.distance, 0);
});

test('a roundabout counts the ways out', () => {
  const g = net([
    way(1, [[0, -300], [0, -20]], { nodes: [1, 10], nm: 'Pretend Street' }),
    { ...way(2, [[0, -20], [-20, 0], [0, 20], [20, 0], [0, -20]], { nodes: [10, 11, 12, 13, 10], nm: 'Round Place', ow: 1 }), rb: 1 }, // clockwise: keep left
    way(3, [[-20, 0], [-300, 0]], { nodes: [11, 2], nm: 'First Road' }),
    way(4, [[0, 20], [0, 300]], { nodes: [12, 3], nm: 'Second Road' }),
    way(5, [[20, 0], [300, 0]], { nodes: [13, 4], nm: 'Third Road' }),
  ]);
  expect(words(g, [0, -290], [-290, 0])![1]).toBe('270 At the roundabout, take exit 1 onto First Road');
  expect(words(g, [0, -290], [0, 290])![1]).toBe('270 At the roundabout, take exit 2 onto Second Road');
  expect(words(g, [0, -290], [290, 0])![1]).toBe('270 At the roundabout, take exit 3 onto Third Road');
  expect(words(g, [0, -290], [290, 0])).toHaveLength(3);
});

test('a fork says which side; a motorway exit and joining are named', () => {
  const fork = net([way(1, [[0, 0], [0, 400]], { nodes: [1, 2], nm: 'Pretend Street' }), way(2, [[0, 400], [-150, 800]], { nodes: [2, 3], nm: 'Left Road' }), way(3, [[0, 400], [150, 800]], { nodes: [2, 4], nm: 'Right Road' })]);
  expect(words(fork, [0, 5], [-148, 795])![1]).toBe('400 Keep left onto Left Road');
  expect(words(fork, [0, 5], [148, 795])![1]).toBe('400 Keep right onto Right Road');
  const fast = net([
    way(1, [[0, 0], [0, 100]], { nodes: [1, 2], h: 'primary', nm: 'Pretend Street' }), way(2, [[0, 100], [30, 400]], { nodes: [2, 3], h: 'motorway_link', ow: 1 }), way(8, [[0, 100], [-300, 100]], { nodes: [2, 9], h: 'primary', nm: 'Pretend Street' }),
    way(3, [[40, 0], [30, 400], [30, 2000], [30, 4000]], { nodes: [4, 3, 5, 6], h: 'motorway', ow: 1, nm: 'M9' }), way(4, [[30, 2000], [0, 2400]], { nodes: [5, 7], h: 'motorway_link', ow: 1 }), way(5, [[0, 2400], [-400, 2400]], { nodes: [7, 8], h: 'primary', nm: 'Far Road' }),
  ]);
  const w = words(fast, [0, 5], [-390, 2400])!;
  expect(w.some((x) => /Merge onto M9/.test(x))).toBe(true); expect(w.some((x) => /Take the exit on the left/.test(x))).toBe(true);
});

test('one way for a car, either way on foot; no motorway on foot', () => {
  const ways = [way(1, [[0, 0], [400, 0]], { nodes: [1, 2], nm: 'Single Street', ow: 1 }), way(2, [[0, 0], [0, 400], [400, 400], [400, 0]], { nodes: [1, 3, 4, 2], nm: 'Long Way' })];
  const car = phoneWay(net(ways), m(390, 0), m(10, 0))!, foot = phoneWay(net(ways, {}, true), m(390, 0), m(10, 0))!;
  expect(foot.distance).toBeCloseTo(380, -1); expect(foot.duration).toBeCloseTo(285, -1);
  expect(car.distance).toBeGreaterThan(1100);
  expect(phoneWay(net([way(1, [[0, 0], [400, 0]], { nodes: [1, 2], h: 'motorway' })], {}, true), m(10, 0), m(390, 0))).toBeNull();
});

test('a new route doesn’t begin by turning round when there is another way', () => {
  const g = net([way(1, [[0, 0], [0, 200], [0, 400]], { nodes: [1, 2, 3], nm: 'Pretend Street' }), way(2, [[0, 400], [200, 400], [200, 0], [0, 0]], { nodes: [3, 4, 5, 1], nm: 'Loop Road' })]);
  // driving north, wanting somewhere to the south-east
  const o = { walk: false }, south = phoneWay(g, m(0, 190), m(100, 0), o)!, on = phoneWay(g, m(0, 190), m(100, 0), { ...o, heading: 0 })!;
  expect(south.line[1][1]).toBeLessThan(south.line[0][1]); expect(on.line[1][1]).toBeGreaterThan(on.line[0][1]);
  expect(phoneWay(net([way(9, [[0, 0], [0, 400]], { nodes: [1, 2] })]), m(0, 300), m(0, 50), { ...o, heading: 0 })!.steps[0].turn).toBe('u-turn'); // no other way: it says so
});

test('speed limits are only plain signed numbers, and only for cars', () => {
  const tagged = (maxspeed?: string) => compactWay({ id: 1, nodes: [1, 2], geometry: [m(0, 0), m(0, 300)], tags: { highway: 'residential', ...(maxspeed ? { maxspeed } : {}) } })!;
  expect(['50', '30 mph', 'none', 'AU:urban', '60;80', '0', undefined].map((x) => tagged(x).ms)).toEqual([50, 48, undefined, undefined, undefined, undefined, undefined]);
  const g = net([tagged('50')]);
  expect(phoneWay(g, m(0, 5), m(0, 290))!.limits).toEqual([{ from: 0, to: expect.any(Number), kmh: 50 }]);
  expect(phoneWay(net([tagged('50')], {}, true), m(0, 5), m(0, 290))!.limits).toEqual([]);
  expect(compactWay({ id: 1, nodes: [1, 2], geometry: [m(0, 0), m(0, 9)], tags: { highway: 'tertiary', junction: 'roundabout' } })).toMatchObject({ rb: 1, ow: 1 });
});

describe('banned turns', () => {
  // Pretend Street north, Invented Avenue across it, and a way round the block to the east
  const ways = () => [way(1, [[0, 0], [0, 300]], { nodes: [1, 2], nm: 'Pretend Street' }), way(2, [[0, 300], [0, 600]], { nodes: [2, 3], nm: 'Pretend Street' }), way(3, [[0, 300], [500, 300]], { nodes: [2, 5], nm: 'Invented Avenue' }), way(4, [[0, 600], [300, 600], [300, 300]], { nodes: [3, 6, 7], nm: 'Loop Road' }), way(5, [[500, 300], [300, 300]], { nodes: [5, 7], nm: 'Invented Lane' })];
  const far = (r: Partial<Rules>, walk = false) => Math.round(phoneWay(net(ways(), r, walk), m(0, 10), m(480, 302))!.distance / 10) * 10;
  test('are never taken; on foot they don’t matter', () => {
    expect(far({})).toBe(770);
    const no = { turns: [{ from: 1, via: 2, to: 3 }] };
    expect(far(no)).toBe(1370); expect(far(no, true)).toBe(770);
    expect(far({ turns: [{ from: 1, via: 2, to: 2, only: true }] })).toBe(1370);
    expect(far({ turns: [{ from: 2, via: 2, to: 3 }] })).toBe(770); // a ban on coming the other way
  });
  test('are read from the map’s own answer', () => {
    const rel = (tags: any, via: any = { type: 'node', ref: 2, role: 'via' }) => ({ type: 'relation', id: 9, tags: { type: 'restriction', ...tags }, members: [{ type: 'way', ref: 1, role: 'from' }, via, { type: 'way', ref: 3, role: 'to' }] });
    expect(readRules({ elements: [rel({ restriction: 'no_left_turn' }), rel({ restriction: 'only_straight_on' }), rel({ restriction: 'no_left_turn', except: 'bicycle;motorcar' }), rel({ restriction: 'no_u_turn' }, { type: 'way', ref: 7, role: 'via' }), rel({ 'restriction:conditional': 'no_right_turn @ (Mo-Fr 07:00-09:00)' }), { type: 'way', id: 8, tags: { junction: 'roundabout' } }] }))
      .toEqual({ turns: [{ from: 1, via: 2, to: 3 }, { from: 1, via: 2, to: 3, only: true }, { from: 1, via: 2, to: 3 }], round: [8] });
  });
});

test('footpaths: open ones are walked, never driven; private ones aren’t used', () => {
  const g = (x: [number, number]) => { const [lon, lat] = m(...x); return { lon, lat }; };
  const path = (tags: any) => footWay({ id: 50, nodes: [1, 3], geometry: [g([0, 0]), g([400, 0])], tags });
  const streets = [way(1, [[0, 0], [0, 400], [400, 400], [400, 0]], { nodes: [1, 2, 4, 3], nm: 'Long Way' })], cut = path({ highway: 'footway' })!;
  const foot = phoneWay(net([...streets, cut], {}, true), m(0, 50), m(400, 50))!;
  expect(foot.distance).toBeCloseTo(500, -1); expect(foot.steps.map((s) => s.road)).toContain('the path');
  expect(phoneWay(net([...streets, cut]), m(0, 50), m(400, 50))!.distance).toBeCloseTo(1100, -1);
  expect([{ highway: 'footway', access: 'private' }, { highway: 'path', foot: 'no' }, { highway: 'cycleway' }, { highway: 'service', service: 'driveway' }].map(path)).toEqual([null, null, null, null]);
  expect(path({ highway: 'service', access: 'private', foot: 'yes' })).not.toBeNull();
});

describe('what someone would like', () => {
  const ways = () => [way(1, [[0, 0], [2000, 0]], { nodes: [1, 2], h: 'tertiary', nm: 'Usual Road' }), way(2, [[0, 0], [1000, 500], [2000, 0]], { nodes: [1, 3, 2], h: 'tertiary', nm: 'New Road' }), way(3, [[0, 0], [1000, -600], [2000, 0]], { nodes: [1, 4, 2], h: 'tertiary', nm: 'Dirt Road', us: 1 }), way(4, [[-300, 0], [0, 0]], { nodes: [8, 1], h: 'tertiary', nm: 'Usual Road' }), way(5, [[2000, 0], [2300, 0]], { nodes: [2, 9], h: 'tertiary', nm: 'Usual Road' })];
  const go = (o: Parameters<typeof phoneWay>[3], cr: number | undefined = 0) => phoneWay(net(ways().map((w) => ({ ...w, cr }))), m(-290, 0), m(2290, 0), o)!;
  const been = (w: Way) => (w.id === 1 || w.id > 3 ? 1 : 0);
  test('roads never been on, or dirt, when it isn’t too much further', () => {
    expect(go({}).unsealed).toBe(0); expect(go({}).distance).toBeCloseTo(2580, -1);
    const fresh = go({ wish: { been, dirt: 'avoid' } }); expect(fresh.steps.some((s) => s.road === 'New Road')).toBe(true); expect(fresh.fresh).toBeGreaterThan(2000);
    expect(go({ wish: { dirt: 'welcome' } }).unsealed).toBeGreaterThan(2000);
    // a road that may be private, or that the map says nothing about, is never sent down for the fun of it
    for (const cr of [2, null as any]) { expect(go({ wish: { dirt: 'welcome' } }, cr).unsealed).toBe(0); expect(go({ wish: { been } }, cr).fresh).toBe(0); }
    expect(go({ wish: { dirt: 'welcome' }, most: -0.9 }).unsealed).toBe(0); // no extra time to give
  });
  test('avoiding dirt still takes it when it’s the only way, and says how much', () => {
    const only = phoneWay(net([way(1, [[0, 0], [900, 0]], { nodes: [1, 2], us: 1 })]), m(5, 0), m(895, 0), { wish: { dirt: 'avoid' } })!;
    expect(only.unsealed).toBeCloseTo(890, -1);
  });
});

describe('for the other teams', () => {
  test('the next choice of road: which ways, called what, new or not', () => {
    const j = nextJunction(grid(), m(2, 100), 5, { been: (w) => (w.id === 1 ? 1 : 0) })!;
    expect(j.away).toBeCloseTo(400, -1); expect(j.road).toBe('Pretend Street');
    expect(j.choices.map((c) => [c.turn, c.road, c.fresh])).toEqual([['left', 'Invented Avenue', 1], ['straight', 'Pretend Street', 0], ['right', 'Invented Avenue', 1]]);
    expect(nextJunction(grid(), m(2, 490), 5, { after: 60 })).toBeNull(); // too late to choose there, and then the road ends
    expect(nextJunction(grid(), m(400, 503), 90)).toBeNull(); // only a bend, then the end
    expect(nextJunction(grid(), m(400, 503), 270)!.choices.map((c) => c.turn)).toEqual(['left', 'straight', 'right']);
    expect(nextJunction(grid(), m(400, 250), 90)).toBeNull(); // not on a road
  });
  test('where a car can stop for someone', () => {
    expect(kerbNear(grid(), m(30, 200))).toMatchObject({ road: 'Pretend Street', away: expect.closeTo(30, 0) });
    expect(kerbNear(grid(), m(5000, 5000))).toBeNull();
  });
});

describe('what is one thing to a driver is said once, or not at all', () => {
  // a small island in the middle of a crossing, drawn as four short one-way pieces with no name and no roundabout tag (Henley Square)
  const island = (east = 'Seaview Road') => net([
    way(1, [[-400, 0], [-12, 0]], { nodes: [1, 2], nm: 'Seaview Road' }), way(2, [[12, 0], [400, 0]], { nodes: [4, 6], nm: east }), way(3, [[0, 12], [0, 400]], { nodes: [3, 7], nm: 'Jetty Street' }), way(4, [[0, -12], [0, -400]], { nodes: [5, 8], nm: 'Jetty Street' }),
    way(5, [[-12, 0], [-9, 9], [0, 12]], { nodes: [2, 11, 3], ow: 1 }), way(6, [[0, 12], [9, 9], [12, 0]], { nodes: [3, 12, 4], ow: 1 }), way(7, [[12, 0], [9, -9], [0, -12]], { nodes: [4, 13, 5], ow: 1 }), way(8, [[0, -12], [-9, -9], [-12, 0]], { nodes: [5, 14, 2], ow: 1 }),
  ]);
  test('straight on past an island: silence on the same road, one word on another', () => {
    expect(words(island(), [-390, 0], [390, 0])).toEqual(['0 Head off on Seaview Road', '780 Arrive'].map((x) => expect.stringMatching(new RegExp(x.replace(/^\d+/, '\\d+')))));
    expect(words(island('Esplanade'), [-390, 0], [390, 0])![1]).toMatch(/Continue on Esplanade/);
  });
  test('a real turn at it is still said, once', () => {
    expect(words(island(), [-390, 0], [0, 390])!.slice(1, -1)).toEqual([expect.stringMatching(/Turn left onto Jetty Street/)]);
    expect(words(island(), [-390, 0], [0, -390])!.slice(1, -1)).toEqual([expect.stringMatching(/Turn right onto Jetty Street/)]);
  });
  test('a staggered crossing is two real corners, and both are said', () => {
    const g = net([way(1, [[0, -400], [0, 0]], { nodes: [1, 2], nm: 'Hill Street' }), way(2, [[-400, 0], [0, 0], [28, 0], [400, 0]], { nodes: [3, 2, 4, 5], nm: 'Main Road' }), way(3, [[28, 0], [28, 400]], { nodes: [4, 6], nm: 'Hill Street' })]);
    expect(words(g, [0, -390], [28, 390])!.slice(1, -1)).toEqual([expect.stringMatching(/Turn right onto Main Road/), expect.stringMatching(/Turn left onto Hill Street/)]);
  });
  test('a kink where a side road happens to join says nothing', () => {
    const g = net([way(1, [[0, -400], [0, 0]], { nodes: [1, 2], nm: 'Creek Road' }), way(2, [[0, 0], [9, 9], [9, 400]], { nodes: [2, 3, 4], nm: 'Creek Road' }), way(3, [[0, 0], [-300, 30]], { nodes: [2, 5], nm: 'Mill Lane' })]);
    expect(words(g, [0, -390], [9, 390])!).toHaveLength(2);
  });
});
