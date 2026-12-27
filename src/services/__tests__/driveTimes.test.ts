/**
 * Driving time is worked out for journeys recorded before it existed, from their own fixes, and
 * nothing else about a journey changes (distance, times, route, points).
 */
const M = 1 / 111_320;
const T0 = 1_800_000_000_000;

describe('driving time for existing journeys', () => {
  let m: { dt: typeof import('../driveTimes'); db: typeof import('../../data/db') };
  beforeAll(() => {
    jest.resetModules();
    require('expo-sqlite').__resetAll();
    m = { dt: require('../driveTimes'), db: require('../../data/db') };
  });

  test('filled in from the fixes, with a parked stop left out; the journey itself is unchanged', async () => {
    const db = await m.db.getDb();
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, route, updated_at) VALUES ('old-1', 'acct-1', ?, ?, 'complete', 'driver', 8400, '[\"abc\"]', ?)", T0, T0 + 1_800_000, T0);
    // 10 min driving, 10 min parked (same spot), 10 min driving: one fix every 5 s
    let y = 0;
    for (let s = 0; s <= 1800; s += 5) {
      const moving = s < 600 || s >= 1200;
      if (moving && s > 0) y += 14 * 5;
      await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 0, ?, ?, ?)', 'old-1', T0 + s * 1000, -34.9 + y * M, 138.6);
    }
    // a journey restored without fixes: its start-to-finish time, all estimated
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, updated_at) VALUES ('old-2', 'acct-1', ?, ?, 'complete', 'driver', 3000, ?)", T0, T0 + 600_000, T0);
    const before = await db.getAllAsync('SELECT id, started_at, ended_at, distance_m, route, status FROM journeys ORDER BY id');
    const nPts = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) n FROM points'))!.n;

    expect(await m.dt.backfillDriveTimes()).toBe(2);
    const a = await db.getFirstAsync<any>("SELECT moving_ms, stopped_ms, est_ms FROM journeys WHERE id = 'old-1'");
    expect(Math.round(a.moving_ms / 60000)).toBe(20);
    expect(Math.round(a.stopped_ms / 60000)).toBe(10);
    expect(a.est_ms).toBe(0);
    const b = await db.getFirstAsync<any>("SELECT moving_ms, est_ms FROM journeys WHERE id = 'old-2'");
    expect(b).toEqual({ moving_ms: 600_000, est_ms: 600_000 });

    expect(await db.getAllAsync('SELECT id, started_at, ended_at, distance_m, route, status FROM journeys ORDER BY id')).toEqual(before);
    expect((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) n FROM points'))!.n).toBe(nPts);
    expect(await m.dt.backfillDriveTimes()).toBe(0); // done once
  });
});
