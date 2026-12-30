/** Tapping a road: family see who has been there, never when or how often. */
test('dates and counts are shown for yourself only', async () => {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  const db = require('../../data/db') as typeof import('../../data/db');
  const { store } = require('../../state/store') as typeof import('../../state/store');
  const { roadInfoAt } = require('../exploreActions') as typeof import('../exploreActions');
  const me = store.get().me.id;
  store.set({ members: [{ userId: 'a', name: 'Zoe', color: '#111', emoji: null, sharing: true }, { userId: 'b', name: 'Ann', color: '#222', emoji: null, sharing: true }] as any });
  const d = await db.getDb();
  for (const [u, t, n] of [['a', 1000, 9], [me, 5000, 3], ['b', 2000, 1]] as const) {
    await d.runAsync(`INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times) VALUES (?, 'p', 1, 0, 138.6, -34.9, 138.601, -34.9, 90, 'Main Road', 'residential', 0, ?, ?, ?)`, u, t, t, n);
  }
  const info = (await roadInfoAt([138.6005, -34.9], 16))!;
  expect(info.explorers.map((e) => [e.userId, e.own])).toEqual([[me, { firstAt: 5000, times: 3 }], ['b', undefined], ['a', undefined]]); // not in the order they went
  expect(JSON.stringify(info.explorers.slice(1))).not.toMatch(/1000|2000|"?times/);
});
