import { getDb } from '../../data/db';
import { store } from '../../state/store';
import { beenDays } from '../beenDays';

const DAY = 86_400_000, ticked = 1_790_000_000_000;
const pin = (id: string, lonlat: [number, number], extra: object = {}) => ({ id, visitedAt: ticked, place: { id, kind: 'lookout', name: id, lonlat }, ...extra }) as any;

test('a postmark has a day only when the phone really knows it, and never the day “I’ve been here” was pressed', async () => {
  const db = await getDb(), me = store.get().me.id;
  const road = (id: string, lon: number, lat: number, first: number, last: number, who = me) =>
    db.runAsync('INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES (?, ?, 1, 0, ?, ?, ?, ?, 20, ?, ?)', who, id, lon, lat, lon, lat, first, last);
  await road('a', 10, 50, ticked - 5 * DAY, ticked - 2 * DAY);
  await road('b', 20, 50, ticked - 5 * DAY, ticked + 9 * DAY); // back again since: the day before the tick is the honest one
  await road('c', 30, 50, ticked - 5 * DAY, ticked - 5 * DAY, 'somebody-else');
  await road('d', 40, 50, ticked + DAY, ticked + DAY);
  await db.runAsync("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, shared, wish, created_at, updated_at, synced) VALUES ('m', ?, 'M', 'lookout', 50, 10, 1700000000000, '[]', 0, 0, 1, 1, 1)", me);
  const got = await beenDays([
    pin('road', [10.0002, 50.0002]), pin('back', [20, 50]), pin('theirs', [30, 50]), pin('after', [40, 50]), pin('nothing', [60, 10]),
    pin('memory', [10, 50], { discoveryId: 'm' }), pin('togo', [10, 50], { visitedAt: null }),
  ]);
  expect(got).toEqual({ road: ticked - 2 * DAY, back: ticked - 5 * DAY, memory: 1_700_000_000_000 });
});
