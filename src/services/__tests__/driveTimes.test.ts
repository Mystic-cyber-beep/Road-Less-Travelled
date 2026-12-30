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

  test('trips stored with paused time as driving or stopped are worked out again once; everything else stays', async () => {
    const db = await m.db.getDb();
    const H = 3_600_000, start = T0 + 24 * H;
    // 10 min driving, 30 min paused (the phone went 20 km meanwhile, or stayed put), 10 min driving
    const add = async (id: string, from: number, away: number, stored: number[], points = true) => {
      await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, route, moving_ms, stopped_ms, est_ms, est_m, synced, updated_at) VALUES (?, 'acct-1', ?, ?, 'complete', 'driver', 16800, '[\"abc\"]', ?, ?, ?, ?, 1, 5)", id, from, from + 3_000_000, ...stored);
      if (!points) return;
      for (let s = 0; s <= 600; s += 5) {
        await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 0, ?, ?, 138.6)', id, from + s * 1000, -34.9 + s * 14 * M);
        await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 1, ?, ?, 138.6)', id, from + (2400 + s) * 1000, -34.9 + (8400 + away + s * 14) * M);
      }
    };
    await add('moved', start, 20_000, [3_000_000, 0, 1_800_000, 20_000]);
    await add('stayed', start + 2 * H, 0, [1_200_000, 1_800_000, 0, 0]);
    await add('restored', start + 4 * H, 0, [2_000_000, 1_000_000, 0, 0], false); // no fixes to work from
    const rest = () => db.getAllAsync('SELECT id, started_at, ended_at, distance_m, route, status, synced, updated_at FROM journeys ORDER BY id');
    const before = await rest(), pts = await db.getAllAsync('SELECT * FROM points');

    expect(await m.dt.recountPausedTimes()).toBe(2);
    const times = (id: string) => db.getFirstAsync<any>('SELECT moving_ms, stopped_ms, est_ms, est_m FROM journeys WHERE id = ?', id);
    for (const id of ['moved', 'stayed']) expect(await times(id)).toEqual({ moving_ms: 1_200_000, stopped_ms: 0, est_ms: 0, est_m: 0 });
    expect(await times('restored')).toEqual({ moving_ms: 2_000_000, stopped_ms: 1_000_000, est_ms: 0, est_m: 0 });
    expect(await rest()).toEqual(before);
    expect(await db.getAllAsync('SELECT * FROM points')).toEqual(pts);
    expect(await m.dt.recountPausedTimes()).toBe(0); // once

    // the day's and the period's totals follow
    const { sumDriveTime } = require('../../core/driveTime');
    const rows = await db.getAllAsync("SELECT * FROM journeys WHERE id IN ('moved', 'stayed')");
    expect(sumDriveTime(rows)).toMatchObject({ movingMs: 2_400_000, estMs: 0 });
    // and so does the time shown on the map for that day
    require('../../state/store').store.set({ me: { ...require('../../state/store').store.get().me, id: 'acct-1' } });
    const map = (a: number, b: number) => require('../mapRange').loadRangeMap({ kind: 'range', label: '', start: a, end: b }, { color: '#000' });
    expect((await map(start - 1, start + 3.5 * H)).ms).toBe(2_400_000);
    expect((await map(start + 1_200_000, start + 2_700_000)).ms).toBe(300_000); // begins during the pause
  });
});
