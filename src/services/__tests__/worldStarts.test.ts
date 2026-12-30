/**
 * Someone in Florence, Svolvær, Split, Marrakech or Cairo with an hour or an afternoon, with no
 * reception: "Find somewhere nearby" and the planner, from the bundled places only.
 */
jest.mock('../planner', () => ({ placesFor: async () => ({ places: [], offline: true }), exploredNear: async () => 0 }));
jest.mock('../exploreActions', () => ({ getHere: async () => null }));

import { LonLat, haversine } from '../../core/geo';
import { DEFAULT_PREFS, withBudget } from '../../core/outings';
import { visitNote } from '../catalogue';
import { gemsNear } from '../gemFinder';
import { planOutings } from '../outings';

const none = { ids: new Set<string>(), visited: [] as LonLat[] };
const plan = (lonlat: LonLat, minutes: number) =>
  planOutings({ ...withBudget(DEFAULT_PREFS, minutes), newRoads: false }, () => {}, 0, { start: { lonlat, name: 'Start', kind: 'place' } });

/** start, what an hour offers (Svolvær: nothing within the hour, said plainly), and what three hours must include */
const STARTS: [string, LonLat, RegExp | null, RegExp[]][] = [
  ['Florence', [11.2558, 43.7696], /Piazzale Michelangelo/, [/Fiesole/, /Monte Senario/]],
  ['Svolvær', [14.5686, 68.2343], null, [/Austnesfjorden/, /Torvdalshalsen/]],
  ['Split', [16.4402, 43.5081], /Bačvice/, [/Prva vidilica/]],
  ['Marrakech', [-7.9893, 31.6258], /Dar Si Said/, [/Majorelle/, /Anima Garden/]],
  ['Cairo', [31.2357, 30.0444], /Bab Zuwayla/, [/Coptic Museum/, /Egyptian Civilization/]],
];

describe.each(STARTS)('%s', (_, at, hour, three) => {
  test('find somewhere nearby: everything offered fits, and says how to get in', async () => {
    const one = await gemsNear(at, 60, none), afternoon = await gemsNear(at, 180, none);
    if (hour) expect(one.gems.map((g) => g.place.name).join('; ')).toMatch(hour);
    else { expect(one.gems).toEqual([]); expect(one.longer.length).toBeGreaterThan(0); }
    for (const re of three) expect(afternoon.gems.map((g) => g.place.name).join('; ')).toMatch(re);
    for (const [r, min] of [[one, 60], [afternoon, 180]] as const) for (const g of r.gems) {
      expect(g.fit.totalMin).toBeLessThanOrEqual(min);
      expect(haversine(at, g.place.lonlat)).toBeGreaterThanOrEqual(500);
      expect(g.place.route || g.access).toBeTruthy();
    }
    expect(new Set(afternoon.gems.map((g) => g.place.name)).size).toBe(afternoon.gems.length);
  });
  test('planner: at least one outing for three hours, never over time', async () => {
    const p = await plan(at, 180);
    expect(p.outings.length).toBeGreaterThan(0);
    for (const o of p.outings) {
      expect(o.totalMin).toBeLessThanOrEqual(180);
      expect(o.stops.length).toBeGreaterThan(0);
      for (const s of o.stops) expect(s.place.kind === 'scenic' || visitNote(s.place)).toBeTruthy();
    }
    const short = await plan(at, 60); // an hour: an outing that fits, or the nearest one that would
    for (const o of short.outings) expect(o.totalMin).toBeLessThanOrEqual(60);
    if (!short.outings.length) expect(short.alternative).toBeTruthy();
  });
});
