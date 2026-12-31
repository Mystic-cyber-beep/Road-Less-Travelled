/**
 * End-to-end tests of the real recording → processing → statistics → deletion pipeline,
 * running the app's own service code against a real SQLite database. Only the phone's
 * native pieces (GPS, background task runner) and the network are simulated.
 */
import { drive, way } from '../../core/__tests__/helpers';
import { GpsPoint } from '../../core/matcher';
import { Way } from '../../core/roads';

jest.setTimeout(60_000);

const g = globalThis as any;

// Synthetic suburb: Main Rd with a parallel Back Rd 25 m north, joined by cross streets at the ends.
const WAYS: Way[] = [
  way(101, [[0, 0], [1500, 0]], { nodes: [1, 2], nm: 'Main Road' }),
  way(102, [[0, 25], [1500, 25]], { nodes: [3, 4], nm: 'Back Road' }),
  way(103, [[0, 0], [0, 25]], { nodes: [1, 3], nm: 'West Lane' }),
  way(104, [[1500, 0], [1500, 25]], { nodes: [2, 4], nm: 'East Lane' }),
];
const overpassJson = {
  elements: WAYS.map((w) => ({
    type: 'way', id: w.id, nodes: w.n, tags: { highway: 'residential', name: w.nm },
    geometry: w.c.map(([lon, lat]) => ({ lon, lat })),
  })),
};

let online = true;
let overpassCalls = 0;
g.fetch = jest.fn(async (url: string) => {
  if (!online) throw new Error('Network request failed');
  if (url.includes('overpass') || url.includes('interpreter')) {
    overpassCalls++;
    return { ok: true, status: 200, json: async () => overpassJson };
  }
  if (url.includes('nominatim')) return { ok: true, status: 200, json: async () => ({ address: { suburb: 'Hahndorf', state: 'South Australia' } }) };
  return { ok: false, status: 404, json: async () => ({}) };
});

const toLocations = (pts: GpsPoint[]) =>
  pts.map((p) => ({ timestamp: p.t, coords: { latitude: p.lat, longitude: p.lon, accuracy: p.acc ?? 5, speed: p.speed ?? 14, heading: null } }));

async function deliver(pts: GpsPoint[]) {
  const task = g.__tasks.get('rlt-location-recording');
  // the OS delivers fixes in batches
  for (let i = 0; i < pts.length; i += 10) await task({ data: { locations: toLocations(pts.slice(i, i + 10)) }, error: null });
}

function load() {
  // fresh module instances = an app restart; the SQLite file (shim) persists across it
  jest.resetModules();
  return {
    tracking: require('../tracking') as typeof import('../tracking'),
    processing: require('../processing') as typeof import('../processing'),
    stats: require('../stats') as typeof import('../stats'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
  };
}

const km = (m: number) => m / 1000;

describe('recording a drive in the background', () => {
  let m: ReturnType<typeof load>;
  beforeAll(() => {
    require('expo-sqlite').__resetAll();
    m = load();
  });

  test('starts a foreground location service with a persistent notification', async () => {
    // backed out while the phone was still answering: nothing is created
    expect(await m.tracking.startJourney('driver', 'drive', () => false)).toEqual({ ok: false });
    expect(m.store.store.get().recording).toBeNull();
    const r = await m.tracking.startJourney('driver');
    expect(r.ok).toBe(true);
    expect(g.__loc.started).toBe(true);
    const opts = g.__loc.options;
    expect(opts.foregroundService.notificationTitle).toMatch(/Recording/);
    expect(opts.foregroundService.killServiceOnDestroy).toBe(false);
    expect(opts.pausesUpdatesAutomatically).toBe(false);
    expect(m.store.store.get().recording?.state).toBe('recording');
  });

  test('starts by hand without "Allow all the time", and says what that risks', async () => {
    await m.tracking.discardJourney();
    g.__loc.background = false;
    const r = await m.tracking.startJourney('driver');
    g.__loc.background = true;
    expect(r.ok).toBe(true);
    expect(m.store.store.get().toast?.text).toMatch(/Allow all the time/);
    await m.tracking.discardJourney();
  });

  test('background fixes are stored; paused fixes are ignored; resume starts a new segment', async () => {
    await m.tracking.startJourney('driver');
    const jid = m.store.store.get().recording!.journeyId;
    await deliver(drive([[50, 0], [700, 0]], { noise: 5, seed: 1 }));
    await m.tracking.pauseJourney();
    expect(g.__loc.started).toBe(false);
    await deliver(drive([[700, 0], [900, 0]], { seed: 2, t0: 1_700_000_100_000 })); // while paused
    await m.tracking.resumeJourney();
    await deliver(drive([[900, 0], [1450, 0]], { noise: 5, seed: 3, t0: 1_700_000_200_000 }));
    const db = await m.db.getDb();
    const segs = await db.getAllAsync<{ seg: number; n: number }>('SELECT seg, COUNT(*) AS n FROM points WHERE journey_id = ? GROUP BY seg', jid);
    expect(segs.map((s) => s.seg)).toEqual([0, 1]);
    const paused = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM points WHERE journey_id = ? AND t BETWEEN 1700000100000 AND 1700000150000', jid);
    expect(paused!.n).toBe(0);
  });

  test('survives the app being killed mid-drive (state restored, service restarted)', async () => {
    const before = m.store.store.get().recording!;
    g.__loc.started = false; // the OS stopped the service along with the process
    m = load();
    await m.tracking.restoreRecording();
    expect(m.store.store.get().recording?.journeyId).toBe(before.journeyId);
    expect(g.__loc.started).toBe(true);
    // the background task (re-registered on start-up) still writes to the same journey
    await deliver(drive([[1450, 0], [1490, 0]], { seed: 4, t0: 1_700_000_400_000 }));
    const db = await m.db.getDb();
    const n = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM points WHERE journey_id = ? AND t >= 1700000400000', before.journeyId);
    expect(n!.n).toBeGreaterThan(0);
  });

  test('finishing without reception saves the journey as pending, then colours roads once back online', async () => {
    const jid = await m.tracking.finishJourney();
    expect(jid).toBeTruthy();
    expect(g.__loc.started).toBe(false);
    online = false;
    expect(await m.processing.processJourney(jid!, { quiet: true })).toBe('pending');
    const db = await m.db.getDb();
    expect((await db.getFirstAsync<any>('SELECT status, distance_m FROM journeys WHERE id = ?', jid))).toMatchObject({ status: 'pending' });
    expect((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored'))!.n).toBe(0);

    online = true;
    await m.processing.processPending();
    const j = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', jid);
    expect({ status: j.status, error: j.error }).toEqual({ status: 'complete', error: null });
    // the gap while paused (700–900 m) is not counted as driven
    expect(km(j.distance_m)).toBeGreaterThan(1.1);
    expect(km(j.distance_m)).toBeLessThan(1.35);
    expect(km(j.new_m)).toBeGreaterThan(1.0);
    expect(j.title).toMatch(/Hahndorf/);
  });

  test('only the driven road is coloured — never the parallel road 25 m away', async () => {
    const db = await m.db.getDb();
    const byRoad = await db.getAllAsync<{ name: string; m: number }>('SELECT name, SUM(len) AS m FROM explored GROUP BY name');
    const main = byRoad.find((r) => r.name === 'Main Road');
    expect(main!.m).toBeGreaterThan(1000);
    expect(byRoad.find((r) => r.name === 'Back Road')).toBeUndefined();
    // and the paused stretch (700–900 m) was not explored
    const pausedPieces = await db.getAllAsync<any>('SELECT * FROM explored WHERE name = ? AND seq > 0', 'Main Road');
    expect(pausedPieces.length).toBeGreaterThan(0);
  });

  test('driving the same road again adds driven km but not unique km', async () => {
    const before = await m.stats.personStats(m.store.store.get().me.id);
    await m.tracking.startJourney('passenger');
    await deliver(drive([[100, 0], [1400, 0]], { noise: 5, seed: 9, t0: 1_700_100_000_000 }));
    const jid = (await m.tracking.finishJourney())!;
    await m.processing.processJourney(jid, { quiet: true });
    const db = await m.db.getDb();
    const j = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', jid);
    // only the 200 m that was paused on the first drive is new; the rest is familiar road
    expect(km(j.new_m)).toBeGreaterThan(0.12);
    expect(km(j.new_m)).toBeLessThan(0.3);
    expect(km(j.repeat_m)).toBeGreaterThan(1.0);
    const after = await m.stats.personStats(m.store.store.get().me.id);
    expect(after.uniqueKm - before.uniqueKm).toBeCloseTo(km(j.new_m), 2);
    expect(after.drivenKm - before.drivenKm).toBeGreaterThan(1.1);
    expect(after.journeys).toBe(before.journeys + 1);
    const times = await db.getFirstAsync<{ t: number }>("SELECT MAX(times) AS t FROM explored WHERE name = 'Main Road'");
    expect(times!.t).toBe(2);
  });

  test('re-processing a journey is idempotent', async () => {
    const db = await m.db.getDb();
    const jid = (await db.getFirstAsync<{ id: string }>('SELECT id FROM journeys ORDER BY started_at LIMIT 1'))!.id;
    const before = await db.getFirstAsync<any>('SELECT new_m, repeat_m FROM journeys WHERE id = ?', jid);
    const count = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored'))!.n;
    await m.processing.processJourney(jid, { quiet: true });
    expect(await db.getFirstAsync<any>('SELECT new_m, repeat_m FROM journeys WHERE id = ?', jid)).toEqual(before);
    expect((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored'))!.n).toBe(count);
  });

  test('road data is cached: processing again needs no network', async () => {
    const calls = overpassCalls;
    online = false;
    const db = await m.db.getDb();
    const jid = (await db.getFirstAsync<{ id: string }>('SELECT id FROM journeys ORDER BY started_at DESC LIMIT 1'))!.id;
    expect(await m.processing.processJourney(jid, { quiet: true })).toBe('complete');
    expect(overpassCalls).toBe(calls);
    online = true;
  });

  test('achievements unlock from real data', async () => {
    const got = await m.stats.checkAchievements(false);
    expect(got.first_drive).toBeTruthy();
    expect(got.unique_km_10).toBeUndefined();
  });

  test('trips that share a road: Home, the widget, Journeys, the Passport and the page of everything say one figure, also once one of them is deleted', async () => {
    const db = await m.db.getDb(), me = m.store.store.get().me.id, { newMetres, newRoadWords } = require('../../core/newRoad') as typeof import('../../core/newRoad'), { lifeSummary, periodRange } = require('../../core/lifeMapped') as typeof import('../../core/lifeMapped');
    const rows = () => db.getAllAsync<any>('SELECT * FROM journeys WHERE user_id = ?', me);
    const all = async () => { const all_ = await m.stats.newRoadM(me), w = await (require('../widgets') as typeof import('../widgets')).widgetProps(null); return { all: all_, words: new Set([newRoadWords(all_), newRoadWords((await m.stats.personStats(me)).uniqueKm * 1000), newRoadWords((await m.stats.familyStats([me])).uniqueKm * 1000), newRoadWords(lifeSummary(await rows(), periodRange('all'), all_).newKm * 1000), (w as any).explored]) }; };
    const js = await rows(), sum = (l: any[]) => l.reduce((n, j) => n + newMetres(j), 0), before = await all();
    expect(js).toHaveLength(2); expect(js.every((j) => j.repeat_m > 0 || j.new_m > 1000)).toBe(true); expect(before.words.size).toBe(1);
    expect(Math.abs(before.all - sum(js))).toBeLessThan(1); // the trips' own figures come to the same
    // without the first of them (put back afterwards): the road the second one shares stays lit, and stays theirs
    const kept = await db.getAllAsync<any>('SELECT * FROM explored'), pieces = await db.getAllAsync<any>('SELECT * FROM journey_pieces'), points = await db.getAllAsync<any>('SELECT * FROM points'), first = [...js].sort((a, b) => a.started_at - b.started_at)[0];
    await m.processing.deleteJourney(first.id); const after = await all(); expect(after.words.size).toBe(1); expect(after.all).toBeGreaterThan(1000); expect(sum(await rows())).toBeLessThan(400);
    await db.runAsync('DELETE FROM explored'); await db.runAsync('DELETE FROM points'); await db.runAsync('DELETE FROM pending_deletes'); await db.runAsync('DELETE FROM journey_pieces');
    for (const [table, list] of [['journeys', [first]], ['explored', kept], ['journey_pieces', pieces], ['points', points]] as const) for (const x of list) await db.runAsync(`INSERT INTO ${table} (${Object.keys(x).join(', ')}) VALUES (${Object.keys(x).map(() => '?').join(', ')})`, ...(Object.values(x) as any[]));
  });

  test('deleting journeys removes only roads no other journey explored', async () => {
    const db = await m.db.getDb();
    const js = await db.getAllAsync<{ id: string }>('SELECT id FROM journeys ORDER BY started_at');
    const total = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored'))!.n;
    await m.processing.deleteJourney(js[0].id);
    const left = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored'))!.n;
    expect(left).toBeGreaterThan(total * 0.8); // the second drive covered almost the same road
    expect(left).toBeLessThanOrEqual(total);
    await m.processing.deleteJourney(js[1].id);
    expect((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored'))!.n).toBe(0);
    expect((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM points'))!.n).toBe(0);
    const pend = await db.getAllAsync<{ kind: string }>('SELECT kind FROM pending_deletes');
    expect(pend.filter((p) => p.kind === 'journey').length).toBe(2);
    expect(pend.filter((p) => p.kind === 'piece').length).toBe(total);
  });
});

describe('walking', () => {
  let m: ReturnType<typeof load>;
  beforeAll(() => {
    require('expo-sqlite').__resetAll();
    m = load();
  });

  test('a walk records with its own notification, is kept apart from driving and colours no roads', async () => {
    const r = await m.tracking.startJourney('passenger', 'walk');
    expect(r.ok).toBe(true);
    expect(g.__loc.options.foregroundService.notificationTitle).toBe('Recording your walk');
    const rec = m.store.store.get().recording!;
    expect(rec.activity).toBe('walk');
    // walking pace along Main Road
    await deliver(drive([[0, 0], [1200, 0]], { speed: 1.4, dt: 3, noise: 4, seed: 9 }));
    const id = await m.tracking.finishJourney();
    expect(await m.processing.processJourney(id!)).toBe('complete');
    const db = await m.db.getDb();
    const j = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', id);
    expect(j.activity).toBe('walk');
    expect(j.status).toBe('complete');
    expect(j.distance_m).toBeGreaterThan(1000);
    expect(j.distance_m).toBeLessThan(1400);
    expect(j.new_m).toBe(0);
    expect(j.steps).toBeNull(); // step counting not switched on: never estimated
    expect(j.title).toMatch(/walk/);
    expect((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored'))!.n).toBe(0);
    expect((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM place_visits'))!.n).toBe(0);
    const ps = await m.stats.personStats(m.store.store.get().me.id);
    expect(ps.journeys).toBe(0);
    expect(ps.drivenKm).toBe(0);
  });

  test('an automatic drive check never starts while a walk is recording', async () => {
    await m.tracking.startJourney('passenger', 'walk');
    expect(await m.tracking.startAutoCheck({ phase: 'checking' } as any, 'driver')).toBe('busy');
    expect(m.store.store.get().recording?.activity).toBe('walk');
    await m.tracking.discardJourney();
  });
});

describe('accounts are kept separate', () => {
  test('stats only count each person’s own roads; family totals count shared roads once', async () => {
    require('expo-sqlite').__resetAll();
    const m = load();
    const db = await m.db.getDb();
    const ins = (user: string, piece: string, len: number, name: string) =>
      db.runAsync(
        'INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at) VALUES (?, ?, 1, 0, 138.6, -34.9, 138.601, -34.9, ?, ?, ?, 0, 1, 1)',
        user, piece, len, name, 'residential',
      );
    await ins('kara', 'a', 1000, 'Main Road');
    await ins('kara', 'b', 500, 'Main Road');
    await ins('savannah', 'b', 500, 'Main Road'); // same road piece as Kara
    await ins('savannah', 'c', 2000, 'Hill Road');
    await ins('dakota', 'd', 700, 'Creek Road');
    expect((await m.stats.personStats('kara')).uniqueKm).toBeCloseTo(1.5);
    expect((await m.stats.personStats('savannah')).uniqueKm).toBeCloseTo(2.5);
    expect((await m.stats.personStats('dakota')).uniqueKm).toBeCloseTo(0.7);
    const fam = await m.stats.familyStats(['kara', 'savannah', 'dakota']);
    expect(fam.uniqueKm).toBeCloseTo(4.2); // piece b counted once
    expect(fam.sharedRoads).toBe(1); // Main Road explored by Kara and Savannah
    expect(await m.stats.exploredIdSet(['dakota'])).toEqual(new Set(['d']));
    // Passport: never more new road than was driven, once the trips are here to say how far that was
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, activity, updated_at) VALUES ('t', 'kara', 1000, 200000, 'complete', 'driver', 1420, 'drive', 1)");
    expect(await m.stats.personStats('kara')).toMatchObject({ uniqueKm: 1.42, drivenKm: 1.42 });
    expect((await m.stats.familyStats(['kara', 'savannah', 'dakota'])).uniqueKm).toBeCloseTo(4.12); // the family's says the same of her
    expect((await m.stats.familyStats(['kara'])).uniqueKm).toBeCloseTo(1.42);
    // two trips at the same moments are driven once, but the roads each of them lit all count
    await db.runAsync("UPDATE journeys SET distance_m = 1000, new_m = 1000 WHERE id = 't'"); await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, activity, updated_at) VALUES ('u', 'kara', 2000, 200000, 'complete', 'driver', 500, 500, 'drive', 1)");
    const both = await m.stats.personStats('kara'); expect(both.uniqueKm).toBeCloseTo(1.5); expect(both.drivenKm).toBeLessThan(1.1);
    expect((await m.stats.familyStats(['kara', 'savannah'])).uniqueKm).toBeCloseTo(3.5);
  });

  test('settings and profile persist across app restarts', async () => {
    let m = load();
    await m.db.kvSet('me', { id: 'local', name: 'Dakota', color: '#8338EC', emoji: '🦋', shareHistory: false });
    m = load();
    expect(await m.db.kvGet<any>('me', null)).toMatchObject({ name: 'Dakota', color: '#8338EC', shareHistory: false });
  });
});
