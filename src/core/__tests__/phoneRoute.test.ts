import { Way, compactWay, isEligible } from '../roads';
import { Rules, WayGraph, footWay, noRules, readRules } from '../wayGraph';
import { turnWords } from '../navigation';
import { exitsAgain, kerbNear, nextJunction, phoneWay } from '../phoneRoute';
import { packSquare, unpackSquare } from '../roadSquares';
import { haversine } from '../geo';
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
      .toEqual({ turns: [{ from: 1, via: 2, to: 3, side: 'l' }, { from: 1, via: 2, to: 3, only: true, side: 's' }, { from: 1, via: 2, to: 3, side: 'r' }], round: [8], long: [{ from: 1, through: [7], to: 3 }] });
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

describe('faults found on real Adelaide roads (realTrips.test)', () => {
  const street = (id: number, pts: [number, number][], nodes: number[], nm?: string, o: Partial<Way> & { h?: string } = {}): Way => ({ ...way(id, pts, { nodes, ...(nm ? { nm } : {}), ...(o.h ? { h: o.h } : {}) }), ...o } as Way);
  const roadsOf = (g: WayGraph, a: [number, number], b: [number, number], o: Parameters<typeof phoneWay>[3] = {}) => phoneWay(g, m(...a), m(...b), o)?.steps.map((s) => s.road).filter(Boolean);

  test('“no U-turn” on a road that runs on through the junction doesn’t stop anyone going straight on', () => {
    const g = net([street(1, [[0, 0], [0, 300], [0, 600]], [1, 2, 3], 'Pretend Street'), street(2, [[0, 300], [300, 300]], [2, 4], 'Invented Avenue')], { turns: [{ from: 1, via: 2, to: 1 }] });
    expect(phoneWay(g, m(0, 10), m(0, 590))!.distance).toBeCloseTo(580, -1);
  });
  test('“no right turn” onto a road that goes both ways from there leaves the left turn alone', () => {
    const ends = (g: WayGraph, x: number) => haversine(phoneWay(g, m(0, 10), m(x, 300))!.line.slice(-1)[0], m(x, 300)) < 5;
    const ways = [street(1, [[0, 0], [0, 300]], [1, 2], 'Pretend Street'), street(2, [[-300, 300], [0, 300], [300, 300]], [4, 2, 5], 'Invented Avenue')], ban = { turns: [{ from: 1, via: 2, to: 2, side: 'r' as const }] };
    expect(phoneWay(net(ways, ban), m(0, 10), m(-290, 300))!.distance).toBeCloseTo(580, -1); expect(ends(net(ways, ban), 290)).toBe(false);
    const only = { turns: [{ from: 1, via: 2, to: 2, side: 'l' as const, only: true }] };
    expect(ends(net(ways, only), 290)).toBe(false); expect(ends(net(ways, only), -290)).toBe(true);
  });
  const divided = (o: Partial<Way> = {}) => [
    street(1, [[0, 0], [0, 500]], [1, 2], 'Wide Road', { h: 'primary', ow: 1, ...o }), street(2, [[0, 500], [0, 1000]], [2, 3], 'Wide Road', { h: 'primary', ow: 1, ...o }),
    street(3, [[14, 1000], [14, 500]], [4, 5], 'Wide Road', { h: 'primary', ow: 1, ...o }), street(4, [[14, 500], [14, 0]], [5, 6], 'Wide Road', { h: 'primary', ow: 1, ...o }),
    street(5, [[0, 500], [14, 500]], [2, 5]), street(6, [[0, 1000], [14, 1000]], [3, 4]), street(9, [[14, 0], [80, 0]], [6, 20], 'Side Street'),
  ];
  test('a ban that runs across the gap in a divided road is kept', () => {
    expect(phoneWay(net(divided()), m(-2, 100), m(60, 0), { heading: 0 })!.distance).toBeLessThan(1100);
    expect(phoneWay(net(divided(), { long: [{ from: 1, through: [5], to: 4 }] }), m(-2, 100), m(60, 0), { heading: 0 })!.distance).toBeGreaterThan(1700);
  });
  test('a bollard or a locked gate is the end of the road for a car; an ordinary gate is said', () => {
    const node = (id: number, tags: any) => ({ type: 'node', id, tags });
    const r = readRules({ elements: [node(2, { barrier: 'bollard' }), node(3, { barrier: 'gate' }), node(4, { barrier: 'gate', locked: 'yes' }), node(5, { barrier: 'gate', motor_vehicle: 'yes' }), node(6, { barrier: 'lift_gate', access: 'private' }), node(7, { barrier: 'kerb' })] });
    expect(r).toMatchObject({ shut: [2, 4, 6], gates: [3] });
    const ways = [street(1, [[0, 0], [0, 200], [0, 400]], [1, 2, 9], 'Pretend Street'), street(2, [[0, 0], [300, 0], [300, 400], [0, 400]], [1, 10, 11, 9], 'Long Way')];
    expect(phoneWay(net(ways), m(0, 20), m(0, 380))!.distance).toBeCloseTo(360, -1); expect(phoneWay(net(ways, { shut: [2] }), m(0, 20), m(0, 380))!.distance).toBeGreaterThan(1000);
    expect(phoneWay(net([ways[0]], { gates: [2] }), m(0, 20), m(0, 380))).toMatchObject({ gate: true });
  });
  test('bus-only and residents-only roads are not for the public to drive; an ordinary road with a word for buses is', () => {
    const of = (tags: any) => compactWay({ id: 1, nodes: [1, 2], geometry: [m(0, 0), m(0, 300)], tags: { highway: 'residential', name: 'Pretend Street', ...tags } })!, goes = (w: Way) => phoneWay(net([w, street(2, [[0, 0], [300, 0], [300, 300], [0, 300]], [1, 3, 4, 2], 'Long Way')]), m(-5, 1), m(-5, 299))!.distance < 400;
    for (const v of ['psv', 'bus', 'residents', 'foot', 'bicycle']) { expect(of({ motor_vehicle: v }).x).toBe('b'); expect(goes(of({ motor_vehicle: v }))).toBe(false); expect(isEligible({ highway: 'residential', motor_vehicle: v })).toBe(true); } // exploring counts it, as ever
    for (const t of [{ bus: 'yes' }, { access: 'bus', motorcar: 'yes' }, {}]) { expect(of(t).x).toBeUndefined(); expect(goes(of(t))).toBe(true); }
  });
  const fast = () => [
    street(1, [[0, 0], [0, 500]], [1, 2], 'M9', { h: 'motorway', ow: 1, ms: 110 }), street(2, [[0, 500], [0, 4000]], [2, 3], 'M9', { h: 'motorway', ow: 1, ms: 110 }), street(3, [[30, 4000], [30, 0]], [4, 5], 'M9', { h: 'motorway', ow: 1, ms: 110 }),
    street(4, [[0, 500], [-12, 700], [-60, 900]], [2, 6, 7], undefined, { h: 'motorway_link', ow: 1 }), street(5, [[-60, 900], [-60, 4000], [0, 4000]], [7, 8, 3], 'Far Road', { h: 'secondary' }), street(6, [[0, 4000], [30, 4000]], [3, 4], 'Far Road', { h: 'secondary' }), street(7, [[30, 0], [300, 0]], [5, 9], 'Near Road'),
  ];
  test('a missed exit: on along the motorway, never “turn around”, and never as if the car were on the ramp', () => {
    const w = phoneWay(net(fast()), m(-1, 850), m(-60, 1000), { heading: 0 })!;
    expect(w.steps.some((s) => s.turn === 'u-turn')).toBe(false); expect(w.steps[0].road).toBe('M9'); expect(w.distance).toBeGreaterThan(6000);
    // and when the other side of it would be much shorter
    const back = phoneWay(net(fast()), m(2, 1000), m(250, 0), { heading: 0 })!; expect(back.steps[0].turn).toBe('start'); expect(back.distance).toBeGreaterThan(6000);
  });
  test('after a wrong turn, round the block rather than “turn around”; never on a big road while there is a way ahead', () => {
    const block = (h: string) => net([street(1, [[0, 0], [0, 900]], [1, 2], 'Pretend Street', { h }), street(2, [[0, 900], [700, 900], [700, 0], [0, 0]], [2, 3, 4, 1], 'Loop Road'), street(3, [[0, 0], [0, -300]], [1, 5], 'South Street')]);
    expect(phoneWay(block('residential'), m(0, 200), m(0, -200), { heading: 0 })!.steps[0].turn).toBe('start');
    const far = (h: string) => net([street(1, [[0, 0], [0, 9000]], [1, 2], 'Pretend Road', { h, ms: 100 }), street(2, [[0, 9000], [9000, 9000], [9000, 0], [0, 0]], [2, 3, 4, 1], 'Loop Road', { h: 'secondary' }), street(3, [[0, 0], [0, -300]], [1, 5], 'South Street')]);
    expect(phoneWay(far('trunk'), m(0, 200), m(0, -200), { heading: 0 })!.steps[0].turn).toBe('start');
  });
  // the real shapes of two junctions in Adelaide, in metres, where “turn left” was said and the road went right
  test('onto the near side of a divided road and straight across its gap to the far side is one right turn', () => {
    const big = (id: number, pts: [number, number][], n: number[]) => street(id, pts, n, 'Cross Road', { h: 'trunk', ow: 1 }), gap = (id: number, pts: [number, number][], n: number[], h: string) => street(id, pts, n, 'Birksgate Drive', { h, ow: 1 });
    const g = net([street(1, [[-19, 148], [-4, 88], [0, 0]], [1, 2, 3]), big(2, [[-118, -11], [-38, -2], [0, 0], [4, 0], [10, 1], [53, 4], [400, 15]], [20, 21, 3, 4, 5, 6, 22]), big(3, [[400, 0], [54, -5], [11, -8], [5, -9], [-38, -11], [-118, -11], [-400, -15]], [23, 24, 7, 8, 25, 26, 27]),
      gap(4, [[10, 1], [11, -8]], [5, 7], 'residential'), gap(5, [[5, -9], [4, 0]], [8, 4], 'trunk_link'), gap(6, [[10, -82], [7, -24], [5, -9]], [30, 31, 8], 'residential')]);
    expect(words(g, [-19, 148], [-390, -15])!.slice(1, -1)).toEqual([expect.stringMatching(/Turn right onto Cross Road/)]);
  });
  test('round the end of a median and then left: both are said, and neither is “turn right”', () => {
    const big = (id: number, pts: [number, number][], n: number[], h = 'primary', nm: string | undefined = 'Lonsdale Road') => street(id, pts, n, nm, { h, ow: 1 }), side = (id: number, pts: [number, number][], n: number[]) => street(id, pts, n, 'Meyer Road', { ow: 1 });
    const g = net([big(1, [[49, -81], [43, -36], [37, -1], [35, 7], [27, 45], [21, 66], [5, 117], [-40, 260]], [1, 2, 3, 4, 5, 6, 7, 8]), big(2, [[49, -81], [31, -29], [22, -18], [6, -9]], [1, 10, 11, 12], 'primary_link', undefined), side(3, [[37, -1], [26, -8], [6, -9], [-19, -6]], [3, 13, 12, 14]), side(4, [[-19, -6], [0, 0], [14, 2], [37, -1]], [14, 15, 16, 3]),
      big(5, [[0, 0], [14, 7], [21, 12], [25, 25], [21, 66]], [15, 17, 18, 19, 6], 'primary_link', undefined), street(6, [[-400, -10], [-19, -6]], [20, 14], 'Meyer Road'), big(7, [[60, -160], [49, -81]], [21, 1])]);
    const w = phoneWay(g, m(22, -18), m(-35, 245), { heading: 290 })!;
    expect(w.steps.slice(1, -1).map((s) => [s.turn, s.road])).toEqual([['u-turn', 'Meyer Road'], ['left', 'Lonsdale Road']]);
  });
  // the real shape of the west end of Semaphore Road and its real bans: lanes and a gap in the median 26 m past a parked car
  const semaphore = (block: number) => {
    const main = (id: number, pts: [number, number][], n: number[], nm = 'Semaphore Road') => street(id, pts, n, nm, { h: 'secondary', ow: 1, ms: 60 }), sea = (id: number, pts: [number, number][], n: number[], h = 'tertiary') => street(id, pts, n, 'Esplanade', { h, ow: 1, ms: 50 });
    return net([main(1, [[1500, -330], [560, -115], [106, -23], [66, -15], [0, 0]], [50, 40, 1, 2, 3]), main(2, [[0, 0], [-28, 6], [-39, 9]], [3, 4, 5]), main(3, [[-39, 9], [-46, 17]], [5, 6]), main(4, [[-46, 17], [-34, 21]], [6, 7]), main(5, [[-34, 21], [-17, 18], [3, 13]], [7, 8, 9]), main(6, [[3, 13], [35, 5], [68, -1], [555, -100], [1500, -315]], [9, 10, 11, 41, 51]),
      street(7, [[0, 0], [3, 13]], [3, 9], undefined, { h: 'secondary_link' }), sea(8, [[-34, 21], [-39, 9]], [7, 5]), main(9, [[-39, 9], [-44, -5]], [5, 12], 'Esplanade'), sea(10, [[-44, -5], [-64, -57]], [12, 13]), sea(11, [[-64, -57], [-46, 17]], [13, 6]), sea(12, [[-46, 17], [-39, 35], [-27, 61]], [6, 14, 15]), street(13, [[-64, -57], [-82, -block]], [13, 16], 'Esplanade', { h: 'tertiary', ms: 50 }),
      street(14, [[-82, -block], [580, -block - 126]], [16, 17], 'Blackler Street'), street(15, [[580, -block - 126], [560, -115], [555, -100]], [17, 40, 41], 'Turton Street'), street(16, [[1500, -330], [1500, -315]], [50, 51])],
      { turns: [{ from: 3, via: 6, to: 12, only: true, side: 'r' }, { from: 4, via: 7, to: 5, only: true, side: 'r' }, { from: 10, via: 13, to: 11, side: 'u' }, { from: 8, via: 5, to: 9, only: true, side: 's' }] });
  };
  test('setting off on the wrong side of a divided main road: round the block, not across two lanes to turn back 26 m on', () => {
    const w = phoneWay(semaphore(117), m(26, -18), m(1490, -310))!;
    expect(w.steps.slice(0, -1).map((s) => [s.turn, s.road])).toEqual([['start', 'Semaphore Road'], ['left', 'Esplanade'], ['left', 'Blackler Street'], ['left', 'Turton Street'], ['right', 'Semaphore Road']]);
  });
  test('but where round the block is far, turning back at the gap is what is said', () => {
    const w = phoneWay(semaphore(3000), m(26, -18), m(1490, -310))!;
    expect(w.steps[1]).toMatchObject({ turn: 'u-turn', road: 'Semaphore Road' }); expect(w.steps[1].at).toBeLessThan(40);
  });
  // the real shape of Seaview Road beside Henley Square: divided for a hundred metres, with a gap joining the two sides
  test('a gap in the median is no place to set off from, and the other kerb is not forgotten because of it', () => {
    const main = (id: number, pts: [number, number][], n: number[], o: Partial<Way> = {}) => street(id, pts, n, 'Seaview Road', { h: 'secondary', ms: 50, ...o });
    const g = net([main(1, [[-35, 21], [-32, 7], [-17, -55], [-5, -107], [-1, -130]], [1, 2, 3, 4, 5], { ow: 1 }), main(2, [[-1, -130], [-10, -106], [-23, -56], [-33, -14]], [5, 6, 7, 8], { ow: 1 }), main(3, [[-33, -14], [-41, 25]], [8, 9], { ow: 1 }), main(4, [[-41, 25], [-45, 50], [-46, 59]], [9, 10, 11], { ow: 1 }), main(5, [[-46, 59], [-40, 41], [-35, 21]], [11, 12, 1], { ow: 1 }),
      main(6, [[-32, 7], [-33, 2]], [2, 13], { h: 'secondary_link', ow: 1, ms: undefined }), street(7, [[-33, 2], [-33, -14]], [13, 8], undefined, { h: 'secondary_link', ow: 1 }), street(8, [[-41, 25], [-35, 21]], [9, 1], undefined, { h: 'secondary_link', ow: 1 }),
      main(9, [[-46, 59], [-77, 200], [-250, 1300]], [11, 14, 15]), main(10, [[-1, -130], [53, -365]], [5, 16]), street(11, [[53, -365], [174, -358]], [16, 17], 'South Street'), street(12, [[174, -358], [76, -132], [54, 9], [26, 253], [-220, 1300]], [17, 18, 19, 20, 21], 'Military Road'), street(13, [[-220, 1300], [-250, 1300], [-260, 1500]], [21, 15, 22], 'Grange Road')]);
    const w = phoneWay(g, m(0, 0), m(-258, 1490))!;
    expect(w.distance).toBeLessThan(1600); expect(w.line[1][1]).toBeGreaterThan(w.line[0][1]); expect(w.steps.some((x) => x.road === 'South Street' || x.turn === 'u-turn')).toBe(false);
  });
  test('a place beside a divided road is reached on its own side', () => {
    const g = net([...divided(), street(7, [[0, 0], [14, 0]], [1, 6]), street(8, [[14, 1000], [400, 1000], [400, 0], [14, 0]], [4, 7, 8, 6], 'Back Road', { h: 'secondary' })]);
    expect(phoneWay(g, m(399, 400), m(-20, 900))!.line.slice(-1)[0][0]).toBeCloseTo(m(0, 900)[0], 5); // the far side is nearer by road, and 14 m further on foot
  });
  test('the nearest road leads nowhere: the next one a car can reach, and the walk left is honest', () => {
    const g = net([street(1, [[0, 0], [500, 0]], [1, 2], 'Pretend Street'), street(2, [[200, 200], [300, 200]], [3, 4], 'Cut Off Lane')]);
    expect(phoneWay(g, m(5, 0), m(250, 195))).toMatchObject({ distance: expect.closeTo(245, -1) });
  });
  test('a street people live on is no short cut past a main road', () => {
    const g = net([street(1, [[0, 0], [1000, 420], [2000, 0]], [1, 2, 3], 'Main Road', { h: 'secondary', ms: 60 }), street(2, [[0, 0], [2000, 0]], [1, 3], 'Quiet Street', { h: 'residential', ms: 60 }), street(3, [[-100, 0], [0, 0]], [9, 1], 'Main Road', { h: 'secondary', ms: 60 }), street(4, [[2000, 0], [2100, 0]], [3, 10], 'Main Road', { h: 'secondary', ms: 60 })]);
    expect(roadsOf(g, [-90, 0], [2090, 0])).not.toContain('Quiet Street');
  });
  test('a slip lane that cuts the corner is a turn, not “keep left”', () => {
    const g = net([street(1, [[0, 0], [0, 200]], [1, 2], 'First Road', { h: 'primary' }), street(2, [[0, 200], [0, 500]], [2, 3], 'First Road', { h: 'primary' }), street(3, [[0, 200], [-10, 240], [-40, 260]], [2, 4, 5], undefined, { h: 'primary_link', ow: 1 }), street(4, [[0, 260], [-40, 260]], [6, 5], 'Second Road', { h: 'secondary', ow: 1 }), street(5, [[-40, 260], [-400, 260]], [5, 7], 'Second Road', { h: 'secondary', ow: 1 })]);
    expect(words(g, [0, 10], [-390, 260])!.slice(1, -1)).toEqual([expect.stringMatching(/Turn left onto Second Road/)]);
  });
  test('a corner is said where the only other road is one nobody may drive into', () => {
    const g = net([street(1, [[0, 0], [0, 300]], [1, 2], 'Ring Road'), street(2, [[0, 300], [300, 300]], [2, 3], 'Ring Road'), street(3, [[0, 600], [0, 300]], [4, 2], 'Ring Road', { ow: 1 })]);
    expect(words(g, [0, 10], [290, 300])![1]).toMatch(/Turn right onto Ring Road/);
  });
  test('the ways out of a roundabout are counted from every road, or not at all', () => {
    const ring = { ...way(2, [[0, -20], [-20, 0], [0, 20], [20, 0], [0, -20]], { nodes: [10, 11, 12, 13, 10], h: 'primary' }), ow: 1 as const, rb: 1 as const };
    const big = [street(1, [[0, -300], [0, -20]], [1, 10], 'Main Road', { h: 'primary' }), ring, street(4, [[0, 20], [0, 300]], [12, 3], 'Main Road', { h: 'primary' })], small = street(3, [[-20, 0], [-300, 0]], [11, 2], 'Small Road');
    const w = phoneWay(net(big), m(0, -290), m(0, 290))!; expect(w.steps[1].exit).toBe(1); // all a map of main roads can know
    expect(exitsAgain(w.steps, w.rings, () => [...big, small])[1].exit).toBe(2);
    expect(turnWords(exitsAgain(w.steps, w.rings, () => null)[1])).toBe('At the roundabout, take the exit onto Main Road');
  });
  test('bans, bollards and gates survive being packed into a square', () => {
    const rules: Rules = { turns: [{ from: 1, via: 2, to: 3, side: 'r' }, { from: 1, via: 2, to: 4, only: true }], round: [], long: [{ from: 1, through: [7, 8], to: 3, only: true }], shut: [2], gates: [1] };
    expect(unpackSquare('full', '1_1', packSquare('full', '1_1', '2027-01-02', { ways: [street(1, [[0, 0], [0, 9]], [1, 2])], rules })).rules).toEqual(rules);
  });
});
