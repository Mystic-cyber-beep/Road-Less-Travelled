import { encodePolyline } from '../../core/geo';
import { m } from '../../core/__tests__/helpers';

test('Hidden Gems test flow: pending → approved → reported → withdrawn, all on the phone', async () => {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  const g = require('../gems') as typeof import('../gems');
  const { getDb } = require('../../data/db') as typeof import('../../data/db');
  const { store } = require('../../state/store') as typeof import('../../state/store');
  const fetchSpy = jest.fn();
  (globalThis as any).fetch = fetchSpy;

  // home: three trips from the same street; one work trip to a client
  const db = await getDb();
  const me = store.get().me.id;
  const trip = async (id: string, from: [number, number], to: [number, number], purpose: string | null) =>
    db.runAsync("INSERT INTO journeys (id, user_id, started_at, status, role, distance_m, new_m, route, purpose, updated_at) VALUES (?, ?, ?, 'complete', 'driver', 5000, 0, ?, ?, 0)",
      id, me, Date.now(), JSON.stringify([encodePolyline([m(...from), m(...to)])]), purpose);
  await trip('a', [0, 0], [5000, 0], null);
  await trip('b', [20, 10], [6000, 0], null);
  await trip('c', [5, -15], [7000, 0], null);
  await trip('w', [0, 0], [12000, 3000], 'work');
  const spots = await g.myPrivateSpots();
  expect(spots.length).toBe(2); // home and the client stop; one-off destinations aren't private

  const draft = { title: 'Fern Gully Falls', description: 'A short shady walk to a seasonal waterfall.', category: 'waterfall', lonlat: m(9000, 9000),
    consentAccess: true, consentPublic: true, consentPhotos: true, photos: 0 };
  const gem = await g.submitGem('disc-1', draft, []);
  expect(gem.status).toBe('pending');
  expect(await g.gemsNear(m(9000, 9100), 5)).toEqual([]); // not visible until reviewed

  await g.moderateGem(gem.id, true);
  const near = await g.gemsNear(m(9000, 9100), 5);
  expect(near.map((x) => [x.name, x.kind, x.source])).toEqual([['Fern Gully Falls', 'waterfall', 'community']]);

  await g.reportGem(gem.id, 'private');
  expect(await g.gemsNear(m(9000, 9100), 5)).toEqual([]);
  expect((await g.myGems())[0].status).toBe('hidden');

  await g.withdrawGem(gem.id);
  expect(await g.myGems()).toEqual([]);
  expect(fetchSpy).not.toHaveBeenCalled(); // test mode never touches the network
});
