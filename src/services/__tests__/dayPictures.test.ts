/** A finished day is something to look forward to: its stops have real photos wherever there are any on the way. */
jest.mock('../planner', () => ({ placesFor: async () => ({ places: [], offline: true }), exploredNear: async () => 0 }));
jest.mock('../exploreActions', () => ({ getHere: async () => [138.4945, -34.92] }));
import { DEFAULT_PREFS, Interest, withBudget } from '../../core/outings';
import { goodPhotos } from '../placeGallery';
import { planOutings } from '../outings';
import { isPublic } from '../stamp';

test('days out from Henley Beach: most stops have a photo worth showing, and every other one has its piece of map', async () => {
  let stops = 0, pictured = 0; const said: string[] = [];
  for (const m of [240, 360, 480]) for (const interests of [[], ['coast'], ['bush']] as Interest[][]) {
    const r = await planOutings({ ...withBudget(DEFAULT_PREFS, m), interests, newRoads: false }, () => {}, 0);
    expect(r.outings.length).toBeGreaterThan(0);
    for (const o of r.outings) {
      said.push(`${m} ${interests} ${o.totalMin}: ${o.stops.map((s) => `${s.main ? '*' : ''}${s.place.name}${goodPhotos(s.place).length ? '+' : '-'}`).join(' > ')}`);
      expect(o.totalMin).toBeLessThanOrEqual(m);
      expect(o.stops.some((s) => /Cape Willoughby|Troubridge|Kangaroo Island/.test(`${s.place.name} ${s.place.context ?? ''}`))).toBe(false); // no road there
      for (const s of o.stops) { stops++; if (goodPhotos(s.place).length) pictured++; else expect(isPublic(s.place)).toBe(true); }
    }
  }
  if (process.env.SAY) require('fs').writeFileSync(process.env.SAY, said.join('\n'));
  expect(pictured / stops).toBeGreaterThan(0.6);
});
