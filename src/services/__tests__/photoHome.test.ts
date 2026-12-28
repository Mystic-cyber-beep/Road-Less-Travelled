/** An iPhone moves the app's folder on every update: photos saved before must still be found after. */
const dbm = require('../../data/db') as typeof import('../../data/db');
const { followPhotos } = require('../photoHome') as typeof import('../photoHome');
const box = (id: string) => `file:///var/mobile/Containers/Data/Application/${id}/Documents/`;
const row = async (sql: string) => (await (await dbm.getDb()).getFirstAsync<any>(sql));
beforeAll(async () => {
  const db = await dbm.getDb();
  await db.runAsync("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, created_at, updated_at, synced) VALUES ('d', 'local', 'Jetty', 'other', -35, 138, 1, ?, 1, 7, 1)", JSON.stringify([{ local: `${box('AAA')}photos/one.jpg` }, { local: `${box('BBB')}photos/two.jpg`, remote: 'r/two.jpg' }]));
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, status, updated_at, photos, synced) VALUES ('j', 'local', 1, 'complete', 7, ?, 1)", JSON.stringify([{ local: `${box('AAA')}photos/trip.jpg`, at: 5 }]));
  await dbm.kvSet('pins:covers', { p1: { local: `${box('BBB')}photos/cover.jpg` } });
  await dbm.kvSet('other', { link: 'https://example.org/Documents/photos/x.jpg' });
});
test('every saved address follows the folder; nothing else changes and nothing is sent again', async () => {
  expect(await followPhotos(box('CCC'))).toBe(2);
  const d = await row('SELECT photos, updated_at, synced FROM discoveries');
  expect(JSON.parse(d.photos)).toEqual([{ local: `${box('CCC')}photos/one.jpg` }, { local: `${box('CCC')}photos/two.jpg`, remote: 'r/two.jpg' }]);
  expect([d.updated_at, d.synced]).toEqual([7, 1]);
  expect(JSON.parse((await row('SELECT photos FROM journeys')).photos)).toEqual([{ local: `${box('CCC')}photos/trip.jpg`, at: 5 }]);
  expect(await dbm.kvGet('pins:covers', null)).toEqual({ p1: { local: `${box('CCC')}photos/cover.jpg` } });
  expect(await dbm.kvGet('other', null)).toEqual({ link: 'https://example.org/Documents/photos/x.jpg' });
});
test('the next opening does nothing, the next update follows again, Android is left alone', async () => {
  expect(await followPhotos(box('CCC'))).toBe(0);
  expect(await followPhotos('file:///data/user/0/app.roadlesstravelled/files/')).toBe(0);
  expect(await followPhotos(box('DDD'))).toBe(1);
  expect((await row('SELECT photos FROM journeys')).photos).toContain('/DDD/Documents/photos/trip.jpg');
});
