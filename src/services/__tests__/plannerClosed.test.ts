/** The planner never offers a place that is shut (data/closures.json), wherever the place came from. */
jest.mock('../exploreActions', () => ({ getHere: async () => null }));
const mockPlaces: { places: any[]; offline: boolean } = { places: [], offline: true };
jest.mock('../planner', () => ({ placesFor: async () => mockPlaces, exploredNear: async () => 0 }));

import { DEFAULT_PREFS, Interest, withBudget } from '../../core/outings';
import { closureFor } from '../closures';
import { asPlace, catalogue } from '../catalogue';
import { planOutings } from '../outings';

const DELAMERE = { lonlat: [138.21, -35.57] as [number, number], name: 'Delamere' };

test('the places it could pick from near Delamere really do include closed ones', () => {
  expect(catalogue().places.map(asPlace).filter((p) => closureFor(p)).length).toBeGreaterThan(0);
});

test.each([[['bush']], [['coast']], [[]], [['water', 'views', 'hills']]] as [Interest[]][])('no closed place in a day near Deep Creek: %j', async (interests) => {
  // one more from the live map, inside the closed area and under an id nobody has listed
  mockPlaces.places = [{ id: 'osm:n1', kind: 'waterfall', name: 'Made-up Falls', lonlat: [138.22, -35.63], info: { description: 'A tall waterfall.' }, wikidata: 'Q1', wikipedia: 'en:Made-up Falls' }];
  for (const minutes of [120, 240, 480]) for (const surprise of [false, true]) for (const seed of [0, 1, 2]) {
    const r = await planOutings({ ...withBudget(DEFAULT_PREFS, minutes), interests, surprise }, () => {}, seed, { start: DELAMERE } as any);
    for (const o of r.outings) for (const s of o.stops) expect([s.place.name, closureFor(s.place)?.id]).toEqual([s.place.name, undefined]);
  }
});
