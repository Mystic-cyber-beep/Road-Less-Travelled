import { route, planExploration, googleMapsUrl, chooseWaypoints } from '../router';
import { RoadNetwork } from '../roads';
import { suggestRoads, pickSurprise, mergeToLines, totals, pieceToExplored, coverage } from '../explore';
import { ACHIEVEMENTS, unlocked, StatsSnapshot } from '../achievements';
import { m, way } from './helpers';

/**
 * Two ways from (0,0) to (3000,0):
 *  - direct main road (explored)
 *  - a slightly longer back road via (1500, 600) (unexplored)
 */
function twoRoutes() {
  return new RoadNetwork([
    way(1, [[0, 0], [1500, 0], [3000, 0]], { nodes: [1, 2, 3], h: 'secondary', nm: 'Main Road' }),
    way(2, [[0, 0], [1500, 600], [3000, 0]], { nodes: [1, 4, 3], h: 'unclassified', nm: 'Back Road' }),
    way(3, [[1500, 600], [1500, 2000]], { nodes: [4, 5], h: 'track', fw: 1, nm: 'Ridge Track' }),
  ]);
}

describe('router', () => {
  test('fastest route uses the main road', () => {
    const net = twoRoutes();
    const r = route(net, m(-10, 5), m(3010, 5), new Set(), { unexploredFactor: 1, allowUnsealed: true, allow4wd: false })!;
    expect(r).not.toBeNull();
    expect(r.distance).toBeGreaterThan(2950);
    expect(r.distance).toBeLessThan(3100);
    expect(r.pieces.every((pi) => net.pieces[pi].wayId === 1)).toBe(true);
  });

  test('exploration route prefers the unexplored back road within the detour budget', () => {
    const net = twoRoutes();
    const explored = new Set(net.pieces.filter((p) => p.wayId === 1).map((p) => p.id));
    const plan = planExploration(net, m(0, 0), m(3000, 0), explored, { allowUnsealed: true, allow4wd: false, maxDetour: 0.6 })!;
    expect(plan.explore.unexploredDistance).toBeGreaterThan(3000);
    expect(plan.explore.duration).toBeLessThanOrEqual(plan.fastest.duration * 1.6);
    expect(plan.waypoints.length).toBeGreaterThanOrEqual(1);
    const url = googleMapsUrl(m(3000, 0), { waypoints: plan.waypoints, navigate: true });
    expect(url).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-34\.\d+%2C138\.\d+/);
    expect(url).toContain('waypoints=');
    expect(url).toContain('dir_action=navigate');
  });

  test('respects one-way streets', () => {
    const net = new RoadNetwork([
      way(1, [[0, 0], [1000, 0]], { nodes: [1, 2], ow: 1 }),
      way(2, [[1000, 0], [1000, 500], [0, 500], [0, 0]], { nodes: [2, 3, 4, 1] }),
    ]);
    const back = route(net, m(900, 0), m(100, 0), new Set(), { unexploredFactor: 1, allowUnsealed: true, allow4wd: false })!;
    // must go around the block, not the wrong way down the one-way
    expect(back.distance).toBeGreaterThan(2000);
  });

  test('never routes onto 4WD-only tracks unless allowed', () => {
    const net = twoRoutes();
    const r = route(net, m(0, 0), m(1500, 2000), new Set(), { unexploredFactor: 1, allowUnsealed: true, allow4wd: false });
    expect(r === null || r.pieces.every((pi) => !net.pieces[pi].fourWd)).toBe(true);
    const r2 = route(net, m(0, 0), m(1500, 2000), new Set(), { unexploredFactor: 1, allowUnsealed: true, allow4wd: true })!;
    expect(r2.pieces.some((pi) => net.pieces[pi].fourWd)).toBe(true);
  });

  test('waypoints are capped at 8 for Google Maps', () => {
    const ways = [];
    for (let i = 0; i < 20; i++) ways.push(way(100 + i, [[i * 400, 0], [(i + 1) * 400, 0]], { nodes: [500 + i, 501 + i] }));
    const net = new RoadNetwork(ways);
    const explored = new Set(net.pieces.filter((p, i) => Math.floor(i / 4) % 2 === 0).map((p) => p.id));
    const r = route(net, m(0, 0), m(8000, 0), explored, { unexploredFactor: 1, allowUnsealed: true, allow4wd: false })!;
    expect(chooseWaypoints(net, r, explored).length).toBeLessThanOrEqual(8);
  });
});

describe('surprise me', () => {
  test('suggests a nearby unexplored legal road and skips 4WD tracks by default', () => {
    const net = twoRoutes();
    const explored = new Set(net.pieces.filter((p) => p.wayId === 1).map((p) => p.id));
    const list = suggestRoads(net, m(0, -200), explored, { allowUnsealed: true, allow4wd: false, preferDistance: 2000, maxDistance: 20000 });
    expect(list.map((s) => s.name)).toEqual(['Back Road']);
    const pick = pickSurprise(list, () => 0.1)!;
    expect(pick.unexploredLength).toBeGreaterThan(3000);
    const with4wd = suggestRoads(net, m(0, -200), explored, { allowUnsealed: true, allow4wd: true, preferDistance: 2000, maxDistance: 20000 });
    expect(with4wd.map((s) => s.name).sort()).toEqual(['Back Road', 'Ridge Track']);
  });

  test('connected ways with the same name are one road', () => {
    const net = new RoadNetwork([
      way(1, [[0, 0], [600, 0]], { nodes: [1, 2], nm: 'Old Coach Road' }),
      way(2, [[600, 0], [1200, 0]], { nodes: [2, 3], nm: 'Old Coach Road' }),
    ]);
    const list = suggestRoads(net, m(0, -300), new Set(), { allowUnsealed: true, allow4wd: false, preferDistance: 1000, maxDistance: 5000 });
    expect(list.length).toBe(1);
    expect(list[0].unexploredLength).toBeGreaterThan(1150);
  });

  test('excludes roads already explored', () => {
    const net = twoRoutes();
    const all = new Set(net.pieces.map((p) => p.id));
    expect(suggestRoads(net, m(0, 0), all, { allowUnsealed: true, allow4wd: true, preferDistance: 2000, maxDistance: 20000 })).toEqual([]);
  });
});

describe('stats', () => {
  test('merging pieces into lines and totals', () => {
    const net = twoRoutes();
    const pieces = net.pieces.filter((p) => p.wayId === 1).map(pieceToExplored);
    const lines = mergeToLines(pieces);
    expect(lines.length).toBe(1);
    const t = totals(pieces);
    expect(t.uniqueKm).toBeCloseTo(3, 1);
    expect(t.uniqueRoads).toBe(1);
    // repeating the same pieces doesn't change unique progress
    expect(totals([...pieces, ...pieces].filter((p, i, a) => a.findIndex((q) => q.id === p.id) === i)).uniqueKm).toBeCloseTo(3, 1);
  });

  test('coverage percent of cached network', () => {
    const net = twoRoutes();
    const explored = new Set(net.pieces.filter((p) => p.wayId === 1).map((p) => p.id));
    const c = coverage(net, explored);
    expect(c.percent).toBeGreaterThan(30);
    expect(c.percent).toBeLessThan(50);
  });

  test('achievements unlock from a snapshot', () => {
    const s: StatsSnapshot = { uniqueKm: 120, drivenKm: 400, uniqueRoads: 30, unsealedKm: 2, journeys: 3, longestJourneyKm: 80, nightJourneys: 0, earlyJourneys: 1, places: 6, states: 1, discoveries: 0, discoveryCategories: 0, outback: false, familyMembers: 3, sharedRoads: 0 };
    const u = unlocked(s);
    expect(u.has('unique_km_100')).toBe(true);
    expect(u.has('unique_km_250')).toBe(false);
    expect(u.has('gravel_1')).toBe(true);
    expect(u.has('family')).toBe(true);
    expect(ACHIEVEMENTS.length).toBeGreaterThan(20);
  });
});
