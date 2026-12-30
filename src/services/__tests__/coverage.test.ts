/**
 * What someone gets where we have places, and where we have none, with no reception: the bundled data
 * only. Town centres are used as starting points. Nothing here checks a live map search.
 */
jest.mock('../planner', () => ({ placesFor: async () => ({ places: [], offline: true }), exploredNear: async () => 0 }));
jest.mock('../exploreActions', () => ({ getHere: async () => null }));

import { LonLat, haversine } from '../../core/geo';
import { DEFAULT_PREFS, withBudget } from '../../core/outings';
import { buildRegionIndex, regionFromAddress, scopeCrumbs, scopeFromKey } from '../../core/postRegions';
import { setUnits } from '../../core/units';
import { zoneOf } from '../../core/sun';
import { SCENIC_DRIVES } from '../../data/scenicDrives';
import { asFeedPlace } from '../feedPlaces';
import { gemsNear } from '../gemFinder';
import { planOutings } from '../outings';

const none = { ids: new Set<string>(), visited: [] as LonLat[] };
const ADELAIDE: LonLat = [138.6007, -34.9285];
const STIRLING: LonLat = [138.716, -35.0042];
const plan = (lonlat: LonLat, minutes: number, interests: any[] = []) =>
  planOutings({ ...withBudget(DEFAULT_PREFS, minutes), interests, newRoads: false }, () => {}, 0, { start: { lonlat, name: 'Start', kind: 'place' } });

afterEach(() => setUnits('auto'));

describe('Adelaide and the Hills: real places, offline', () => {
  test('a one-hour outing from the city', async () => {
    const { gems } = await gemsNear(ADELAIDE, 60, none);
    expect(gems.length).toBeGreaterThan(0);
    for (const g of gems) { expect(g.place.name).toBeTruthy(); expect(haversine(ADELAIDE, g.place.lonlat)).toBeLessThan(40_000); }
  });
  test('an Adelaide Hills drive, from the finder and from the planner', async () => {
    const hills = SCENIC_DRIVES.filter((d) => d.region === 'Adelaide Hills');
    expect(hills.length).toBeGreaterThan(3);
    const near = await gemsNear(STIRLING, 120, none);
    expect(near.gems.some((g) => g.place.kind === 'scenic')).toBe(true);
    const p = await plan(STIRLING, 180, ['scenic']);
    expect(p.outings.flatMap((o) => o.stops).some((s) => s.place.kind === 'scenic')).toBe(true);
  });
});

const NOWHERE: [string, LonLat, { countryCode: string; country: string; state: string; town: string }, string[]][] = [
  ['Nantucket', [-70.0995, 41.2835], { countryCode: 'us', country: 'United States', state: 'Massachusetts', town: 'Nantucket' }, ['United States', 'Massachusetts']],
  ['Marrakech', [-7.9811, 31.6295], { countryCode: 'ma', country: 'Morocco', state: 'Marrakech-Safi', town: 'Marrakech' }, ['Morocco', 'Marrakech-Safi']],
  ['Cairo', [31.2357, 30.0444], { countryCode: 'eg', country: 'Egypt', state: 'Cairo', town: 'Cairo' }, ['Egypt', 'Cairo']],
  ['Dubbo', [148.6011, -32.2427], { countryCode: 'au', country: 'Australia', state: 'New South Wales', town: 'Dubbo' }, ['Australia', 'New South Wales']],
];

describe.each(NOWHERE)('%s: nothing checked there yet', (name, at, address, crumbs) => {
  test('the finder is empty and names nothing it left out', async () => {
    expect(await gemsNear(at, 240, none)).toMatchObject({ gems: [], longer: [], unverifiedNearby: 0, been: 0 });
  });
  test('the planner says no checked places are known, and invents none', async () => {
    const p = await plan(at, 240);
    expect(p.outings).toEqual([]);
    expect(p.alternative).toBeUndefined();
    expect(p.widen[0]).toMatch(/^No checked places worth the trip are known within about \d+ (km|mi) of here yet/);
    expect(p.widen.join(' ')).not.toMatch(/Allow more time/);
  });
  test('the place can still be found and chosen in the feed, under the right country', () => {
    const f = asFeedPlace({ name, lonlat: at, kind: 'town', key: 'place', address } as any)!;
    expect(f).toMatchObject({ name, level: 'place', country: address.countryCode.toUpperCase() });
    const region = regionFromAddress(address)!;
    const idx = buildRegionIndex([{ region, place: { lonlat: at } }]);
    expect(scopeCrumbs(scopeFromKey([...idx.nodes.values()].find((n) => n.level === 'admin')!.key), idx.nodes)).toEqual(crumbs);
  });
});

test('distances in a plan follow the person’s units', async () => {
  const words = async () => { const p = await plan(STIRLING, 180, ['scenic']); return p.outings.flatMap((o) => o.stops).filter((s) => s.place.kind === 'scenic').flatMap((s) => s.why).join(' '); };
  setUnits('mi'); expect(await words()).toMatch(/About \d+ mi of road/);
  setUnits('km'); expect(await words()).toMatch(/About \d+ km of road/);
  setUnits('mi'); expect((await plan(NOWHERE[0][1], 240)).widen[0]).toContain('93 mi');
});

test('every scenic drive’s sunrise uses the clock where the drive is', () => {
  const zones = Object.fromEntries(SCENIC_DRIVES.map((d) => [d.id, zoneOf(d.country ?? 'AU', d.to)]));
  expect(Object.values(zones).every(Boolean)).toBe(true);
  const of = (region: RegExp) => [...new Set(SCENIC_DRIVES.filter((d) => region.test(d.region ?? '')).map((d) => zones[d.id]))];
  expect(of(/NSW/)).toEqual(['Australia/Sydney']);
  expect(of(/Victoria/)).toEqual(['Australia/Melbourne']);
  expect(of(/Tasmania/)).toEqual(['Australia/Hobart']);
  expect(of(/Western Australia/)).toEqual(['Australia/Perth']);
  expect(of(/Italy/)).toEqual(['Europe/Rome']);
  expect(of(/Croatia/)).toEqual(['Europe/Zagreb']);
  expect(of(/Adelaide Hills|Fleurieu/)).toEqual(['Australia/Adelaide']);
  expect(zoneOf('EG', [31.2, 30])).toBeUndefined(); // unknown: no time is shown
});
