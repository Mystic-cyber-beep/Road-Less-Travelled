import { matchTrack, drivenDistance } from '../matcher';
import { RoadNetwork, piecesOfWay, isEligible, parseOverpass, tileKeyFor, tilesForBBox, tileBBox } from '../roads';
import { decodePolyline, encodePolyline, haversine } from '../geo';
import { drive, way, toM } from './helpers';

function exploredOnWay(net: RoadNetwork, explored: Map<string, number>, wayId: number) {
  let len = 0;
  for (const id of explored.keys()) {
    const p = net.pieces[net.byId.get(id)!];
    if (p.wayId === wayId) len += p.len;
  }
  return len;
}

describe('pieces', () => {
  test('long segments are cut into pieces of at most 50 m', () => {
    const w = way(1, [[0, 0], [1000, 0]]);
    const ps = piecesOfWay(w);
    expect(ps.length).toBe(20);
    ps.forEach((p) => expect(p.len).toBeLessThanOrEqual(50.01));
  });

  test('piece ids are stable when a way is split in two or reversed', () => {
    const nodes = [1, 2, 3, 4];
    const whole = piecesOfWay(way(1, [[0, 0], [120, 0], [240, 0], [300, 0]], { nodes }));
    const a = piecesOfWay(way(2, [[0, 0], [120, 0], [240, 0]], { nodes: [1, 2, 3] }));
    const b = piecesOfWay(way(3, [[240, 0], [300, 0]], { nodes: [3, 4] }));
    const rev = piecesOfWay(way(4, [[300, 0], [240, 0], [120, 0], [0, 0]], { nodes: [4, 3, 2, 1] }));
    const ids = (ps: { id: string }[]) => ps.map((p) => p.id).sort();
    expect(ids([...a, ...b])).toEqual(ids(whole));
    expect(ids(rev)).toEqual(ids(whole));
  });

  test('pieces of connected ways share graph nodes', () => {
    const net = new RoadNetwork([
      way(1, [[0, 0], [100, 0]], { nodes: [1, 2] }),
      way(2, [[100, 0], [100, 100]], { nodes: [2, 3] }),
    ]);
    expect(net.adj.get('n2')!.length).toBe(2);
  });
});

describe('eligibility (legal public access)', () => {
  test.each([
    [{ highway: 'residential' }, true],
    [{ highway: 'track' }, true],
    [{ highway: 'track', access: 'private' }, false],
    [{ highway: 'unclassified', motor_vehicle: 'no' }, false],
    [{ highway: 'tertiary', access: 'no', motorcar: 'yes' }, true],
    [{ highway: 'track', access: 'permit' }, false],
    [{ highway: 'service' }, false],
    [{ highway: 'service', service: 'driveway', name: 'X' }, false],
    [{ highway: 'service', name: 'Lookout Road' }, true],
    [{ highway: 'footway' }, false],
    [{ highway: 'cycleway' }, false],
    [{ highway: 'path' }, false],
    [{ highway: 'residential', access: 'destination' }, true],
    [{ highway: 'residential', area: 'yes' }, false],
    [{ highway: 'primary', construction: 'yes' }, false],
  ])('%j -> %s', (tags, ok) => {
    expect(isEligible(tags as Record<string, string>)).toBe(ok);
  });

  test('parses Overpass output and flags unsealed / 4WD / one-way', () => {
    const ways = parseOverpass({
      elements: [
        { type: 'way', id: 5, nodes: [1, 2], geometry: [{ lat: -34, lon: 138 }, { lat: -34.001, lon: 138 }], tags: { highway: 'track', '4wd_only': 'yes', name: 'Gorge Track' } },
        { type: 'way', id: 6, nodes: [3, 4], geometry: [{ lat: -34, lon: 138 }, { lat: -34.001, lon: 138 }], tags: { highway: 'primary', oneway: 'yes', surface: 'asphalt' } },
        { type: 'way', id: 7, nodes: [3, 4], geometry: [{ lat: -34, lon: 138 }, { lat: -34.001, lon: 138 }], tags: { highway: 'footway' } },
      ],
    });
    expect(ways.map((w) => w.id)).toEqual([5, 6]);
    expect(ways[0]).toMatchObject({ us: 1, fw: 1, nm: 'Gorge Track' });
    expect(ways[1]).toMatchObject({ ow: 1 });
    expect(ways[1].us).toBeUndefined();
  });
});

describe('tiles', () => {
  test('tile keys cover a bbox anywhere in Australia', () => {
    const k = tileKeyFor(138.6, -34.92);
    const b = tileBBox(k);
    expect(138.6).toBeGreaterThanOrEqual(b.minLon);
    expect(138.6).toBeLessThan(b.maxLon);
    expect(-34.92).toBeGreaterThanOrEqual(b.minLat);
    expect(tilesForBBox({ minLon: 150, minLat: -34, maxLon: 150.2, maxLat: -33.9 }).length).toBe(4 * 2);
    expect(tilesForBBox({ minLon: 150.01, minLat: -34, maxLon: 150.02, maxLat: -33.99 }).length).toBe(1);
  });
});

describe('map matching', () => {
  test('marks only the stretch actually driven, not the whole street', () => {
    const net = new RoadNetwork([way(1, [[0, 0], [1000, 0]])]);
    const res = matchTrack(net, drive([[0, 0], [300, 0]], { noise: 4 }));
    const len = exploredOnWay(net, res.explored, 1);
    expect(len).toBeGreaterThan(250);
    expect(len).toBeLessThan(360);
  });

  test('does not mark a parallel road 25 m away', () => {
    const net = new RoadNetwork([
      way(1, [[0, 0], [1500, 0]], { nodes: [1, 2] }),
      way(2, [[0, 25], [1500, 25]], { nodes: [3, 4] }),
      // cross streets connecting them at the ends only
      way(3, [[0, 0], [0, 25]], { nodes: [1, 3] }),
      way(4, [[1500, 0], [1500, 25]], { nodes: [2, 4] }),
    ]);
    for (const seed of [1, 2, 3, 4, 5]) {
      const res = matchTrack(net, drive([[100, 0], [1400, 0]], { noise: 7, seed }));
      expect(exploredOnWay(net, res.explored, 1)).toBeGreaterThan(1150);
      expect(exploredOnWay(net, res.explored, 2)).toBe(0);
    }
  });

  test('follows a turn at an intersection without marking the roads not taken', () => {
    // + shaped intersection at (500,0); drive west->east then turn north
    const net = new RoadNetwork([
      way(1, [[0, 0], [500, 0]], { nodes: [1, 2] }),
      way(2, [[500, 0], [1000, 0]], { nodes: [2, 3] }),
      way(3, [[500, 0], [500, 600]], { nodes: [2, 4] }),
      way(4, [[500, 0], [500, -600]], { nodes: [2, 5] }),
    ]);
    const res = matchTrack(net, drive([[50, 0], [500, 0], [500, 500]], { noise: 5 }));
    expect(exploredOnWay(net, res.explored, 1)).toBeGreaterThan(400);
    expect(exploredOnWay(net, res.explored, 3)).toBeGreaterThan(430);
    expect(exploredOnWay(net, res.explored, 2)).toBe(0);
    expect(exploredOnWay(net, res.explored, 4)).toBe(0);
  });

  test('dual carriageway: only the carriageway in the direction of travel', () => {
    const net = new RoadNetwork([
      way(1, [[0, 0], [2000, 0]], { nodes: [1, 2], ow: 1, h: 'primary' }), // eastbound
      way(2, [[2000, 14], [0, 14]], { nodes: [3, 4], ow: 1, h: 'primary' }), // westbound
    ]);
    const east = matchTrack(net, drive([[100, 7], [1900, 7]], { noise: 6, speed: 25 }));
    expect(exploredOnWay(net, east.explored, 1)).toBeGreaterThan(1600);
    expect(exploredOnWay(net, east.explored, 2)).toBe(0);
    const west = matchTrack(net, drive([[1900, 7], [100, 7]], { noise: 6, speed: 25 }));
    expect(exploredOnWay(net, west.explored, 2)).toBeGreaterThan(1600);
    expect(exploredOnWay(net, west.explored, 1)).toBe(0);
  });

  test('copes with GPS glitches and poor-accuracy fixes', () => {
    const net = new RoadNetwork([way(1, [[0, 0], [2000, 0]], { nodes: [1, 2] }), way(2, [[0, 40], [2000, 40]], { nodes: [3, 4] })]);
    const pts = drive([[0, 0], [2000, 0]], { noise: 5 });
    pts[40] = { ...pts[40], lat: pts[40].lat + 0.01 }; // 1 km jump
    pts[60] = { ...pts[60], acc: 300 };
    const res = matchTrack(net, pts);
    expect(exploredOnWay(net, res.explored, 1)).toBeGreaterThan(1800);
    expect(exploredOnWay(net, res.explored, 2)).toBe(0);
  });

  test('a gap with no roads (off-road / unmapped) splits the track instead of inventing a path', () => {
    const net = new RoadNetwork([
      way(1, [[0, 0], [500, 0]], { nodes: [1, 2] }),
      way(2, [[0, 2000], [500, 2000]], { nodes: [3, 4] }),
      way(3, [[500, 0], [3000, 0], [3000, 2000], [500, 2000]], { nodes: [2, 10, 11, 4] }), // long way round
    ]);
    const pts = [...drive([[0, 0], [500, 0]]), ...drive([[500, 1000], [500, 1001]], { t0: 1_700_000_040_000 }), ...drive([[500, 2000], [0, 2000]], { t0: 1_700_000_100_000 })];
    const res = matchTrack(net, pts);
    expect(exploredOnWay(net, res.explored, 3)).toBe(0);
    expect(exploredOnWay(net, res.explored, 1)).toBeGreaterThan(400);
    expect(exploredOnWay(net, res.explored, 2)).toBeGreaterThan(400);
  });

  test('a grid of streets 80 m apart: drive a zig-zag route and match exactly it', () => {
    // 6x6 grid, node id = 100 + i*10 + j
    const ways = [];
    let id = 1;
    const nid = (i: number, j: number) => 100 + i * 10 + j;
    for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) {
      ways.push(way(id++, [[j * 80, i * 80], [(j + 1) * 80, i * 80]], { nodes: [nid(i, j), nid(i, j + 1)] }));
      ways.push(way(id++, [[i * 80, j * 80], [i * 80, (j + 1) * 80]], { nodes: [nid(j, i), nid(j + 1, i)] }));
    }
    const net = new RoadNetwork(ways);
    const route: [number, number][] = [[0, 0], [160, 0], [160, 160], [320, 160], [320, 400]];
    const res = matchTrack(net, drive(route, { noise: 5, speed: 11 }));
    // every explored piece must lie on the route
    for (const pid of res.explored.keys()) {
      const p = net.pieces[net.byId.get(pid)!];
      const [x, y] = toM([(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2]);
      const onRoute = route.slice(1).some(([x1, y1], k) => {
        const [x0, y0] = route[k];
        return x >= Math.min(x0, x1) - 3 && x <= Math.max(x0, x1) + 3 && y >= Math.min(y0, y1) - 3 && y <= Math.max(y0, y1) + 3;
      });
      expect(onRoute).toBe(true);
    }
    const total = [...res.explored.keys()].reduce((s, pid) => s + net.pieces[net.byId.get(pid)!].len, 0);
    expect(total).toBeGreaterThan(720 * 0.9);
    expect(total).toBeLessThan(720 * 1.08);
  });

  test('driven distance is robust to jitter', () => {
    const pts = drive([[0, 0], [5000, 0]], { noise: 4, speed: 20 });
    const d = drivenDistance(pts);
    expect(d).toBeGreaterThan(4900);
    expect(d).toBeLessThan(5400);
  });
});

describe('polyline', () => {
  test('round trips', () => {
    const c: [number, number][] = [[138.6, -34.92], [138.61234, -34.9311], [140.1, -33.5]];
    const back = decodePolyline(encodePolyline(c));
    back.forEach((p, i) => expect(haversine(p, c[i])).toBeLessThan(1.5));
  });
});
