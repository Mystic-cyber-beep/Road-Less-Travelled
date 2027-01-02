/** "Work my roads out again": real trips worked through on made-up roads, then the lit roads lost; and with the real backup rules. */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';
import { m, way } from '../../core/__tests__/helpers';

jest.setTimeout(60_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const PG = process.env.RLT_PG_HOST, g = globalThis as any, realFetch = g.fetch;
const load = () => { jest.resetModules(); return {
  db: require('../../data/db') as typeof import('../../data/db'), again: require('../roadsAgain') as typeof import('../roadsAgain'), P: require('../processing') as typeof import('../processing'), roads: require('../roadData') as typeof import('../roadData'),
  cloud: require('../cloud') as typeof import('../cloud'), sync: require('../sync') as typeof import('../sync'), geo: require('../geocode') as typeof import('../geocode'), store: (require('../../state/store') as typeof import('../../state/store')).store }; };
type P = ReturnType<typeof load>;
let p: P, db: any, n = 0, online = true, served = 0;
const LONG = 3000, ROAD = (first = 1) => Array.from({ length: LONG / 500 }, (_, k) => way(k + first, Array.from({ length: 11 }, (_, i) => [k * 500 + i * 50, 0] as [number, number]), { nodes: Array.from({ length: 11 }, (_, i) => first * 1000 + k * 10 + i), nm: 'Sample Road' }));
const squares = () => p.roads.tilesAlongTrack(Array.from({ length: LONG / 100 + 1 }, (_, i) => m(i * 100, 0)));
let fake: FakeSupabase | null = null;
beforeAll(async () => { if (PG) fake = await startFakeSupabase({ host: PG, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true }); });
afterAll(async () => { g.fetch = realFetch; await fake?.close(); });
beforeEach(async () => {
  require('expo-sqlite').__resetAll(); await require('@react-native-async-storage/async-storage').clear?.(); p = load(); db = await p.db.getDb(); p.geo.pace.ms = 1; online = true; served = 0;
  g.fetch = async (u: any, o: any) => {
    const url = String(u?.url ?? u); if (!online) throw new Error('Network request failed');
    if (fake && url.startsWith(fake.url)) return realFetch(u, o);
    served++; return { ok: true, status: 200, json: async () => ({ elements: [], address: { town: 'Sampleton', state: 'SA' } }), text: async () => '{"elements":[]}' };
  };
  await p.roads.saveTiles(ROAD() as any, squares());
});
/** a finished drive along the road, worked through as they all are */
async function drive(from = 0, to = LONG) {
  const id = `trip${++n}`, t0 = 1_700_000_000_000 + n * 1e7;
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, updated_at) VALUES (?, ?, ?, ?, 'processing', 1)", id, p.store.get().me.id, t0, t0 + ((to - from) / 10) * 1000);
  for (let x = from; x <= to; x += 10) { const q = m(x, 1); await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, 0, ?, ?, ?, 5, 10, 90)', id, t0 + (x - from) * 100, q[1], q[0]); }
  expect(await p.P.processJourney(id, { quiet: true })).toBe('complete'); return id;
}
const all = (sql: string, ...a: any[]) => db.getAllAsync(sql, ...a) as Promise<any[]>;
const lit = () => all('SELECT * FROM explored ORDER BY user_id, piece_id');
const plain = (l: any[]) => l.map(({ synced, guess, ...x }) => x);
const trips = () => all('SELECT id, title, distance_m, new_m, repeat_m, route, places, started_at, ended_at FROM journeys ORDER BY id');

test('roads that were never sent are lit again just as they were; the drives are untouched, and then nothing is offered', async () => {
  await drive(0, 2000); await drive(1000, 3000); await drive(0, 500); expect(await p.again.drivesMissingRoads()).toBe(0);
  const was = await lit(), then = await trips(); expect(was.length).toBeGreaterThan(40); await db.runAsync('UPDATE explored SET synced = 1'); await db.runAsync('DELETE FROM explored');
  expect(await p.again.drivesMissingRoads()).toBe(3); expect(await p.again.workRoadsAgain()).toEqual({ roads: was.length, waiting: 0, lost: 0, stopped: null });
  expect(plain(await lit())).toEqual(plain(was)); expect((await lit()).every((r) => r.synced === 0)).toBe(true); expect(await trips()).toEqual(then); expect(await p.again.drivesMissingRoads()).toBe(0);
});

test('a street only residents or buses may use now: when its squares come again it stays lit and counted, and is still there to light again', async () => {
  const { parseOverpass } = require('../../core/roads') as typeof import('../../core/roads'), stats = require('../stats') as typeof import('../stats'), me = p.store.get().me.id;
  const read = (tags: object) => parseOverpass({ elements: ROAD().map((w: any) => ({ type: 'way', id: w.id, nodes: w.n, geometry: w.c.map(([lon, lat]: number[]) => ({ lon, lat })), tags: { highway: w.h, name: w.nm, ...tags } })) });
  await p.roads.saveTiles(read({}), squares()); p.roads.resetRoadMemory();
  await drive(0, 2000); await drive(1000, 3000); await drive(0, 500);
  const was = await lit(), then = await trips(), counted = await stats.personStats(me), net = async () => (await p.roads.loadNetwork(squares())).pieces.map((x) => x.id).sort(), had = await net(); expect(was.length).toBeGreaterThan(40); expect(had.length).toBeGreaterThan(40);
  for (const tags of [{ motor_vehicle: 'residents' }, { access: 'residents' }, { motor_vehicle: 'psv' }, { access: 'bus' }, { vehicle: 'bicycle' }, { access: 'foot' }]) {
    const came = read(tags);
    expect(came).toHaveLength(ROAD().length); expect(came.every((w) => w.x === 'b')).toBe(true);
    await p.roads.saveTiles(came, squares()); p.roads.resetRoadMemory();
    expect(await lit()).toEqual(was); expect(await trips()).toEqual(then); expect(await stats.personStats(me)).toEqual(counted); expect(await net()).toEqual(had);
  }
  await db.runAsync('DELETE FROM explored'); await p.again.workRoadsAgain(); expect(plain(await lit())).toEqual(plain(was));
});

test('some still lit: only the others are added, and those are left to the letter', async () => {
  await drive(0, 2000); await drive(1000, 3000); await db.runAsync("UPDATE explored SET times = 9, first_at = 5, last_at = 6, synced = 1"); const was = await lit();
  await db.runAsync("DELETE FROM explored WHERE rowid % 2 = 0"); const kept = await lit(); expect(kept.length).toBeLessThan(was.length);
  await p.again.workRoadsAgain(); const now = await lit(), ids = new Set(kept.map((r) => r.piece_id)); expect(now.length).toBe(was.length); expect(now.filter((r) => ids.has(r.piece_id))).toEqual(kept);
});

test('closed at any write, or stopped: what is lit stays, no trip is half done, and it carries on', async () => {
  const ids = [await drive(0, 1000), await drive(1000, 2000), await drive(2000, 3000)], was = plain(await lit()), real = db.runAsync.bind(db); let tried = 0;
  for (let at = 0; ; at++) {
    await db.runAsync('DELETE FROM explored'); let k = 0; db.runAsync = async (...x: any[]) => { if (k++ === at) throw new Error('closed'); return real(...x); };
    const failed = await p.again.workRoadsAgain().then(() => false, () => true); db.runAsync = real; if (!failed) break; tried++;
    const now = new Set((await lit()).map((r) => r.piece_id)); for (const id of ids) { const l = (await all('SELECT piece_id FROM journey_pieces WHERE journey_id = ?', id)).filter((r) => was.find((x) => x.piece_id === r.piece_id)?.first_journey === id); expect([0, l.length]).toContain(l.filter((r) => now.has(r.piece_id)).length); }
    await p.again.workRoadsAgain(); expect(plain(await lit())).toEqual(was);
  }
  expect(tried).toBeGreaterThan(3);
  await db.runAsync('DELETE FROM explored'); expect(await p.again.workRoadsAgain((w) => { if (/drive 2 of 3/.test(w)) p.again.stopRoadsAgain(); })).toMatchObject({ stopped: 'asked' });
  expect(await p.again.drivesMissingRoads()).toBeGreaterThan(0); await p.again.workRoadsAgain(); expect(plain(await lit())).toEqual(was);
});

test('no reception: from a road map on the phone it works all the same; without one the drive waits, and nothing is lost', async () => {
  await drive(); const was = plain(await lit()); await db.runAsync('DELETE FROM explored'); online = false; expect((await p.again.workRoadsAgain()).roads).toBe(was.length); expect(plain(await lit())).toEqual(was);
  await db.runAsync('DELETE FROM explored'); await db.runAsync('DELETE FROM road_tiles'); p.roads.resetRoadMemory(); expect(await p.again.workRoadsAgain()).toMatchObject({ roads: 0, waiting: 1 }); expect(await p.again.drivesMissingRoads()).toBe(1);
  online = true; await p.roads.saveTiles(ROAD() as any, squares()); await p.again.workRoadsAgain(); expect(plain(await lit())).toEqual(was);
});

test('never during a recording: not begun, and one that begins meanwhile stops it before anything more is written', async () => {
  await drive(0, 1000); await drive(1000, 2000); const was = plain(await lit()); await db.runAsync('DELETE FROM explored'); const rec = { journeyId: 'now', state: 'recording', startedAt: 1, seg: 0 } as any;
  p.store.set({ recording: rec }); const db0 = db.runAsync.bind(db); let wrote = 0; const asked = served; db.runAsync = async (...x: any[]) => { wrote++; return (db0 as any)(...x); };
  expect(await p.again.workRoadsAgain()).toEqual({ roads: 0, waiting: 0, lost: 0, stopped: 'recording' }); expect([wrote, served - asked, (await lit()).length]).toEqual([0, 0, 0]);
  p.store.set({ recording: null }); let one = 0; expect(await p.again.workRoadsAgain((w) => { if (/drive 2/.test(w)) { p.store.set({ recording: rec }); one = wrote; } })).toMatchObject({ stopped: 'recording' }); expect(wrote).toBe(one); expect((await lit()).length).toBeLessThan(was.length); expect((await lit()).length).toBeGreaterThan(0);
  db.runAsync = db0; p.store.set({ recording: null }); await p.again.workRoadsAgain(); expect(plain(await lit())).toEqual(was);
});

test('a deleted road stays deleted, also when the map has changed and the drive is matched again', async () => {
  const a = await drive(0, 2000), gone = (await all('SELECT piece_id FROM journey_pieces WHERE journey_id = ? ORDER BY piece_id LIMIT 3', a)).map((r) => r.piece_id), b = await drive(2100, 3000); const theirs = (await all('SELECT piece_id FROM journey_pieces WHERE journey_id = ?', b)).map((r) => r.piece_id);
  await p.P.deleteJourney(b); for (const x of gone) await db.runAsync("INSERT INTO pending_deletes (kind, id, owners) VALUES ('piece', ?, '|local|')", x);
  for (const map of [1, 100]) {
    await db.runAsync('DELETE FROM explored'); if (map > 1) { await db.runAsync('DELETE FROM road_tiles'); p.roads.resetRoadMemory(); const w = ROAD().map((x: any, i) => (i ? { ...x, id: x.id + map } : x)); await p.roads.saveTiles(w as any, squares()); }
    await p.again.workRoadsAgain(); const now = (await lit()).map((r) => r.piece_id); expect(now.length).toBeGreaterThan(10); for (const x of [...gone, ...theirs]) expect(now).not.toContain(x);
    expect(await all("SELECT id FROM pending_deletes WHERE kind = 'piece' AND id = ?", gone[0])).toHaveLength(1);
  }
});

test('a map that no longer has them: found again from where the drive went; with only its line left, said once and not offered again', async () => {
  const id = await drive(0, 2000), then = await trips(), before = (await lit()).length; await db.runAsync('DELETE FROM explored'); await db.runAsync('DELETE FROM road_tiles'); p.roads.resetRoadMemory(); await p.roads.saveTiles(ROAD(500) as any, squares());
  const pts = await all('SELECT * FROM points'); await db.runAsync('DELETE FROM points'); expect(await p.again.workRoadsAgain()).toMatchObject({ roads: 0, lost: 1 }); expect(await p.again.drivesMissingRoads()).toBe(0);
  for (const r of pts) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', r.journey_id, r.seg, r.t, r.lat, r.lon, r.acc, r.speed, r.heading); await p.db.kvSet('roads:left', null);
  expect((await p.again.workRoadsAgain()).roads).toBe(before); expect(await trips()).toEqual(then); expect(await p.again.drivesMissingRoads()).toBe(0);
  await p.P.deleteJourney(id); expect(await lit()).toEqual([]); // they are the trip's: deleting it takes them back
});

(PG ? describe : describe.skip)('with the backup', () => {
  const server = async (uid: string) => (await fake!.pool.query('select piece_id, times, first_at, last_at from public.explored_pieces where user_id = $1 order by piece_id', [uid])).rows;
  const signed = async (k: string) => { await p.cloud.setCloudConfig({ url: fake!.url, anonKey: fake!.anonKey }); await p.cloud.signUp(`${k}@example.com`, 'correct-horse-1'); return p.store.get().me.id; };

  test('what it has comes back with its real dates and counts, the rest from the drives; and somebody else’s here is left alone', async () => {
    const uid = await signed('again1'); await drive(0, 1500); await db.runAsync('UPDATE explored SET times = 40, first_at = 1000000, synced = 0'); await p.sync.fullSync(); const known = await server(uid); expect(known.length).toBeGreaterThan(20);
    online = false; await drive(1500, 3000); await p.sync.fullSync(); online = true; const other = await db.runAsync("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES ('kept:other', 'o', 1, 0, 1, 1, 1, 1, 1, 1, 1)"); expect(other.changes).toBe(1);
    const n0 = (await lit()).length; await db.runAsync('DELETE FROM explored WHERE user_id = ?', uid); const r = await p.again.workRoadsAgain(); expect([r.roads, (await lit()).length]).toEqual([n0 - 1, n0]);
    for (const k of known) expect((await all('SELECT times, first_at FROM explored WHERE piece_id = ?', k.piece_id))[0]).toEqual({ times: 40, first_at: 1000000 });
    await p.sync.fullSync(); const now = await server(uid); expect(now.length).toBe(n0 - 1); for (const k of known) expect(now.find((x) => x.piece_id === k.piece_id)).toEqual(k);
  });

  test('not reached: lit from the phone, and the real dates and counts in it aren’t written over later', async () => {
    const uid = await signed('again2'); await drive(0, 1500); await db.runAsync('UPDATE explored SET times = 40, first_at = 1000000, synced = 0'); await p.sync.fullSync(); const known = await server(uid);
    await db.runAsync('DELETE FROM explored'); online = false; expect((await p.again.workRoadsAgain()).roads).toBe(known.length); await p.sync.fullSync(); online = true; await p.sync.fullSync(); expect(await server(uid)).toEqual(known);
    expect((await all('SELECT DISTINCT times, first_at FROM explored'))).toEqual([{ times: 40, first_at: 1000000 }]);
  });

  const REAL = { times: 40, first_at: 1000000 }, differ = () => all('SELECT DISTINCT times, first_at FROM explored'), real = async (uid: string) => { const l = await server(uid); return [l.length, l.filter((r) => r.times === 40 && +new Date(r.first_at) === 1000000).length]; };
  const known = async (k: string) => { const uid = await signed(k); await drive(0, 1500); await db.runAsync('UPDATE explored SET times = 40, first_at = 1000000, synced = 0'); await p.sync.fullSync(); return { uid, n: (await server(uid)).length }; };

  test('worked out while signed out, then signed in while another backup is asked for: the real ones stay', async () => {
    const { uid, n } = await known('again3'); await p.cloud.signOut(); await db.runAsync('DELETE FROM explored'); expect((await p.again.workRoadsAgain()).roads).toBe(n);
    const f0 = g.fetch; let other: Promise<void> | null = null; g.fetch = async (u: any, o: any) => { if (!other && /profiles\?select/.test(String(u?.url ?? u))) { other = p.sync.fullSync(); await other; } return f0(u, o); }; // a trip finished as they sign in, say: before anything is fetched again
    await p.cloud.signIn('again3@example.com', 'correct-horse-1'); g.fetch = f0; expect(other).toBeTruthy(); await p.sync.fullSync(); await p.sync.fullSync(); expect([await real(uid), await differ()]).toEqual([[n, n], [REAL]]);
  });

  test('poor reception, and a backup already past its restoring: the real ones stay', async () => {
    const { uid, n } = await known('again4'); await db.runAsync('DELETE FROM explored'); const f0 = g.fetch; let open!: () => void; const gate = new Promise<void>((r) => { open = r; }); let other: Promise<void> | null = null, held = 0;
    g.fetch = async (u: any, o: any) => {
      const url = decodeURIComponent(String(u?.url ?? u)), get = (o?.method ?? 'GET') === 'GET';
      if (get && /explored_pieces\?select=\*/.test(url)) { other ??= p.sync.fullSync(); throw new Error('Network request failed'); } // another backup begins as this one's question fails
      if (other && get && /select=private/.test(url)) { held++; await gate; } return f0(u, o);
    };
    await p.again.workRoadsAgain(); expect(held).toBeGreaterThan(0); g.fetch = f0; open(); await other;
    await p.sync.fullSync(); await p.sync.fullSync(); expect([await real(uid), await differ()]).toEqual([[n, n], [REAL]]);
  });

  test('the rule itself: sent straight over them, a worked-out road changes nothing the backup has, takes back what it says, and is counted on from there', async () => {
    const { uid, n } = await known('again5'), before = await server(uid), id = before[3].piece_id; const t = await drive(1600, 2000); await db.runAsync("UPDATE explored SET times = 2, guess = 2, first_at = 5, last_at = 9, synced = 0"); // the restored flag still there: no timing helps
    await db.runAsync("UPDATE explored SET times = 3, last_at = 1900000000000 WHERE piece_id = ?", id); // driven once more since
    await p.sync.fullSync(); const now = await server(uid); expect(now.length).toBeGreaterThan(n);
    for (const b of before) expect(now.find((x) => x.piece_id === b.piece_id)).toEqual(b.piece_id === id ? { ...b, times: 41, last_at: '2030-03-17T17:46:40+00:00' } : b);
    for (const x of now.filter((r) => !before.some((b) => b.piece_id === r.piece_id))) expect([x.times, +new Date(x.first_at)]).toEqual([2, 5]); // new to it: the best that is known
    expect(await all('SELECT 1 FROM explored WHERE guess <> 0 OR synced <> 1')).toEqual([]); expect(await all('SELECT times FROM explored WHERE piece_id = ?', id)).toEqual([{ times: 41 }]); void t;
  });

  test('a reply that is lost, a file made meanwhile, and another account in between: still never over the real ones', async () => {
    const { uid, n } = await known('again6'); await db.runAsync("UPDATE explored SET times = 2, guess = 1, first_at = 5, last_at = 9, synced = 0"); const f0 = g.fetch; let cut = 0;
    g.fetch = async (u: any, o: any) => { const r = await f0(u, o); if (/explored_pieces/.test(String(u?.url ?? u)) && o?.method === 'POST' && !cut++) throw new Error('Network request failed'); return r; }; await p.sync.fullSync(); g.fetch = f0; expect([cut, (await server(uid))[0].times]).toEqual([1, 40]);
    const exp = require('../dataExport') as typeof import('../dataExport'), imp = require('../dataImport') as typeof import('../dataImport'), file = JSON.stringify((await exp.exportData()).data); await db.runAsync('DELETE FROM explored'); await imp.importBackup(imp.parseBackup(file)); expect((await all('SELECT DISTINCT times, guess FROM explored'))).toEqual([{ times: 2, guess: 1 }]);
    online = false; await p.cloud.signOut().catch(() => {}); online = true; await p.cloud.signUp('again7@example.com', 'correct-horse-1'); await p.cloud.signOut(); await p.cloud.signIn('again6@example.com', 'correct-horse-1'); await p.sync.fullSync(); await p.sync.fullSync();
    expect((await server(uid)).map((r) => [r.times, +new Date(r.first_at)])).toEqual(Array(n).fill([41, 1000000]));
  });

  test('a recording that begins while the backup’s roads are being written gets in at once, and nothing more is written', async () => {
    const uid = await signed('again8'); await drive(0, 500); await p.sync.fullSync(); await fake!.pool.query("insert into public.explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, times) select $1, 'many-' || i, i, 0, 138.6, -34.9, 138.6, -34.9, 50, now(), now(), 1 from generate_series(1, 3000) i", [uid]);
    await db.runAsync('DELETE FROM explored'); const run = db.runAsync.bind(db); let k = 0; db.runAsync = async (...x: any[]) => { if (/INSERT INTO explored/.test(x[0]) && ++k === 100) p.store.set({ recording: { journeyId: 'now', state: 'recording', startedAt: 1, seg: 0 } as any }); return run(...x); };
    expect(await p.again.workRoadsAgain()).toMatchObject({ stopped: 'recording' }); expect(k).toBe(500); db.runAsync = run; p.store.set({ recording: null }); await p.sync.fullSync(); expect(await all('SELECT COUNT(*) n FROM explored')).toEqual([{ n: (await server(uid)).length }]);
  });

  test('a file with real counts, over worked-out ones: it keeps its own, whichever knows more counts, and a worked-out file never changes a real road', async () => {
    const { uid, n } = await known('again9'); const imp = require('../dataImport') as typeof import('../dataImport'), exp = require('../dataExport') as typeof import('../dataExport'), file = async (set: string) => { await db.runAsync(`UPDATE explored SET ${set}`); return imp.parseBackup(JSON.stringify((await exp.exportData()).data)); };
    const more = await file('times = 60, first_at = 500000, guess = 0'), less = await file('times = 10, first_at = 2000000, guess = 0'), made = await file('times = 99, first_at = 3, guess = 99');
    for (const [from, want] of [[more, { times: 61, first_at: 500000 }], [less, { times: 41, first_at: 500000 }]] as const) {
      await p.cloud.signOut(); await db.runAsync('UPDATE explored SET times = 3, guess = 2, first_at = 5, synced = 0'); if (from === less) await fake!.pool.query("update public.explored_pieces set times = 40 where user_id = $1", [uid]);
      await imp.importBackup(from); await imp.importBackup(made); await p.cloud.signIn('again9@example.com', 'correct-horse-1'); await p.sync.fullSync(); await p.sync.fullSync();
      const now = await server(uid); expect(now.map((r) => [r.times, +new Date(r.first_at)])).toEqual(Array(n).fill(from === less ? [40, 500000] : [want.times, want.first_at]));
    }
  });

  const asked = (answer: () => Response) => { const f0 = g.fetch; let times = 0; g.fetch = async (u: any, o: any) => (/explored_pieces\?select=private&/.test(String(u?.url ?? u)) ? (times++, answer()) : f0(u, o)); return () => { g.fetch = f0; return times; }; };
  test('one failed question to the backup is “don’t know”: a road only for work isn’t taken from it', async () => {
    const { uid, n } = await known('again10'); await db.runAsync("UPDATE journeys SET purpose = 'work'"); await db.runAsync('UPDATE explored SET times = 2, guess = 2, first_at = 5, synced = 0');
    const back = asked(() => new Response('{"code":"PGRST000","message":"busy"}', { status: 400 })); await p.sync.fullSync(); expect(back()).toBeGreaterThan(0); expect(await real(uid)).toEqual([n, n]); await p.sync.fullSync(); expect([await real(uid), await differ()]).toEqual([[n, n], [REAL]]);
  });
  test('one failed question to the backup: a road no longer only for work isn’t left private there', async () => {
    const { uid, n } = await known('again13'), secret = async () => Number((await fake!.pool.query('select count(*) n from public.explored_pieces where user_id = $1 and private', [uid])).rows[0].n);
    await db.runAsync("UPDATE journeys SET purpose = 'work'"); await db.runAsync('UPDATE explored SET synced = 0'); await p.sync.fullSync(); expect(await secret()).toBe(n);
    await db.runAsync("UPDATE journeys SET purpose = NULL, synced = 0"); await db.runAsync('UPDATE explored SET synced = 0'); const back = asked(() => new Response('{"message":"busy"}', { status: 400 })); await p.sync.fullSync(); expect(back()).toBeGreaterThan(0); await p.sync.fullSync(); expect([await secret(), await real(uid)]).toEqual([0, [n, n]]);
  });
  test('a backup that really can’t keep a road private: what it knows is on the phone before it is taken off, and goes back as it was', async () => {
    const { uid, n } = await known('again11'); await db.runAsync("UPDATE journeys SET purpose = 'work'"); await db.runAsync('UPDATE explored SET times = 2, guess = 2, first_at = 5, synced = 0');
    const back = asked(() => new Response('{"code":"42703","message":"column explored_pieces.private does not exist"}', { status: 400 })), f0 = g.fetch; g.fetch = async (u: any, o: any) => { if (/explored_pieces\?select=\*/.test(decodeURIComponent(String(u?.url ?? u)))) throw new Error('Network request failed'); return f0(u, o); };
    await p.sync.fullSync(); expect(await real(uid)).toEqual([n, n]); g.fetch = f0; await p.sync.fullSync(); expect([await real(uid), await differ()]).toEqual([[0, 0], [REAL]]); back(); await p.sync.fullSync(); expect(await real(uid)).toEqual([n, n]);
  });

  test('closed while the backup’s roads are being written, at signing in again: the rest comes at the next backup', async () => {
    const uid = await signed('again12'); await drive(0, 500); await p.sync.fullSync(); const mine = (await server(uid)).length; await p.cloud.signOut();
    await fake!.pool.query("insert into public.explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, times) select $1, 'other-' || i, i, 0, 138.6, -34.9, 138.6, -34.9, 50, now(), now(), 1 from generate_series(1, 1500) i", [uid]);
    const run = db.runAsync.bind(db); let k = 0; db.runAsync = async (...x: any[]) => { if (/INSERT INTO explored/.test(x[0]) && ++k > 700) throw new Error('closed'); return run(...x); };
    await p.cloud.signIn('again12@example.com', 'correct-horse-1').catch(() => {}); await p.sync.fullSync().catch(() => {}); db.runAsync = run; expect(k).toBeGreaterThan(700); await p.sync.fullSync(); expect(await all('SELECT COUNT(*) n FROM explored')).toEqual([{ n: 1500 + mine }]);
  });

  const first = (l: any[]) => [...new Set(l.map((r) => `${r.times} ${+new Date(r.first_at)} ${+new Date(r.last_at)}`))], AT = (k: number) => 1_700_000_000_000 + k * 1e7;
  test('a road lost from the phone and driven again before a restore: the earlier first date, the later last one and the larger count, on both, also when the answer is lost twice', async () => {
    const { uid, n: roads } = await known('again14'), was = (await server(uid)).map((r) => r.piece_id); await db.runAsync('DELETE FROM explored'); await drive(0, 2000); const last = AT(n) + 200_000; // `restored` still stands: nothing tells the phone they were lost
    const f0 = g.fetch; let cut = 0; g.fetch = async (u: any, o: any) => { const r = await f0(u, o); if (/explored_pieces/.test(String(u?.url ?? u)) && /POST|PATCH/.test(o?.method) && [1, 3].includes(++cut)) throw new Error('Network request failed'); return r; }; // done there, but the phone never hears
    for (let i = 0; i < 4; i++) await p.sync.fullSync(); g.fetch = f0;
    const now = await server(uid), old = now.filter((r) => was.includes(r.piece_id)), fresh = now.filter((r) => !was.includes(r.piece_id)); expect([old.length, first(old), first(fresh)]).toEqual([roads, [`40 1000000 ${last}`], [`1 ${AT(n)} ${last}`]]);
    expect(cut).toBeGreaterThan(3); expect(first(await lit()).sort()).toEqual([`40 1000000 ${last}`, `1 ${AT(n)} ${last}`].sort()); expect(await all('SELECT 1 FROM explored WHERE synced <> 1 OR guess <> 0')).toEqual([]);
    await drive(0, 1500); await p.sync.fullSync(); expect(first((await server(uid)).filter((r) => was.includes(r.piece_id)))).toEqual([`41 1000000 ${AT(n) + 150_000}`]); // known now: counted on from there
  });

  test('two phones at once on a road neither had back: whichever is first, nothing earlier, later or larger is lost', async () => {
    const { uid, n: roads } = await known('again15');
    for (const when of ['before it asks', 'between its question and its answer', 'after the answer']) {
      await fake!.pool.query("update public.explored_pieces set times = 40, first_at = 'epoch'::timestamptz + interval '1000 s', last_at = 'epoch'::timestamptz + interval '2000 s' where user_id = $1", [uid]); await db.runAsync('DELETE FROM explored'); await drive(0, 1500); const last = AT(n) + 150_000;
      const other = () => fake!.pool.query("update public.explored_pieces set times = 45, first_at = 'epoch'::timestamptz + interval '500 s', last_at = '2030-01-01Z' where user_id = $1", [uid]), f0 = g.fetch; let done = 0;
      g.fetch = async (u: any, o: any) => { const url = String(u?.url ?? u), m = o?.method ?? 'GET', it = /explored_pieces/.test(url) && (when === 'before it asks' ? m === 'POST' : m === 'GET' && /in\./.test(decodeURIComponent(url))); if (!it || done++) return f0(u, o); if (when !== 'after the answer') await other(); const r = await f0(u, o); if (when === 'after the answer') await other(); return r; };
      await p.sync.fullSync(); g.fetch = f0; await p.sync.fullSync(); expect([when, done > 0, (await server(uid)).length, first(await server(uid))]).toEqual([when, true, roads, [`45 500000 ${Date.UTC(2030, 0, 1)}`]]); expect(first(await lit())).toEqual([`45 500000 ${Date.UTC(2030, 0, 1)}`]); void last;
    }
    // new to the backup too, and the other phone's first drive arrives as this one's is on its way
    await fake!.pool.query('delete from public.explored_pieces where user_id = $1', [uid]); await db.runAsync('DELETE FROM explored'); await drive(0, 1500); const mine = await lit(), f0 = g.fetch; let done = 0;
    g.fetch = async (u: any, o: any) => { if (/explored_pieces/.test(String(u?.url ?? u)) && o?.method === 'POST' && !done++) await fake!.pool.query("insert into public.explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, times) select $1, x, 1, 0, 138.6, -34.9, 138.6, -34.9, 50, 'epoch'::timestamptz + interval '700 s', 'epoch'::timestamptz + interval '900 s', 3 from unnest($2::text[]) x", [uid, mine.map((r) => r.piece_id)]); return f0(u, o); };
    await p.sync.fullSync(); g.fetch = f0; await p.sync.fullSync(); expect([first(await server(uid)), first(await lit())]).toEqual([[`3 700000 ${AT(n) + 150_000}`], [`3 700000 ${AT(n) + 150_000}`]]);
  });

  test('a file’s roads the phone never had from the backup: the same, never over what is there', async () => {
    const { uid, n: roads } = await known('again16'), exp = require('../dataExport') as typeof import('../dataExport'), imp = require('../dataImport') as typeof import('../dataImport');
    await db.runAsync('UPDATE explored SET times = 7, first_at = 900000'); const file = imp.parseBackup(JSON.stringify((await exp.exportData()).data)); await db.runAsync('DELETE FROM explored'); await imp.importBackup(file); await p.sync.fullSync(); await p.sync.fullSync();
    expect((await server(uid)).map((r) => [r.times, +new Date(r.first_at)])).toEqual(Array(roads).fill([40, 900000]));
  });

  const isPrivate = async (uid: string) => Number((await fake!.pool.query('select count(*) n from public.explored_pieces where user_id = $1 and private', [uid])).rows[0].n);
  test('times with fractions of a millisecond, as an iPhone gives them: a road is confirmed all the same, and the backup ends', async () => {
    const { uid, n: roads } = await known('again17'); await fake!.pool.query("update public.explored_pieces set first_at = 'epoch'::timestamptz + interval '1700000000.123 s', last_at = 'epoch'::timestamptz + interval '1700000050.456 s' where user_id = $1", [uid]);
    await db.runAsync("UPDATE journeys SET purpose = 'work'"); await db.runAsync('UPDATE explored SET guess = -1, synced = 0, times = 1, first_at = 1700000000123.25, last_at = 1700000050456.75');
    const f0 = g.fetch; let k = 0; g.fetch = async (u: any, o: any) => { if (/explored_pieces/.test(String(u?.url ?? u)) && ++k > 60) throw new Error('without end'); return f0(u, o); };
    await p.sync.fullSync(); g.fetch = f0; expect(k).toBeLessThan(20); expect(await all('SELECT 1 FROM explored WHERE synced <> 1 OR guess <> 0')).toEqual([]); expect([await isPrivate(uid), first(await server(uid))]).toEqual([roads, ['40 1700000000123 1700000050456']]);
  });

  test('roads that keep coming back as unsent: the backup gives up for now, says so, and doesn’t call it done', async () => {
    await known('again18'); await db.runAsync('UPDATE explored SET synced = 0'); await db.runAsync("DELETE FROM kv WHERE k = 'lastSync'"); const run = db.runAsync.bind(db); let k = 0;
    db.runAsync = async (...x: any[]) => { const r = await run(...x); if (/UPDATE explored SET/.test(x[0]) && ++k < 3000) await run('UPDATE explored SET synced = 0 WHERE synced = 1'); return r; };
    await p.sync.fullSync(); db.runAsync = run; expect(k).toBeLessThan(200); expect(p.store.get().cloud.error).toMatch(/still waiting/); expect(await all("SELECT 1 FROM kv WHERE k = 'lastSync'")).toEqual([]);
    await p.sync.fullSync(); expect(p.store.get().cloud.error).not.toMatch(/still waiting/); expect(await all('SELECT 1 FROM explored WHERE synced <> 1')).toEqual([]);
  });

  test('two phones that both know a road: the earlier and the later date stay, whichever sends last', async () => {
    const { uid, n: roads } = await known('again19'); await drive(0, 1500); const last = AT(n) + 150_000, f0 = g.fetch; let done = 0;
    g.fetch = async (u: any, o: any) => { if (/explored_pieces/.test(String(u?.url ?? u)) && o?.method !== 'GET' && !done++) await fake!.pool.query("update public.explored_pieces set first_at = 'epoch'::timestamptz + interval '600 s', last_at = '2030-01-01Z' where user_id = $1", [uid]); return f0(u, o); };
    await p.sync.fullSync(); g.fetch = f0; expect([(await server(uid)).length, first(await server(uid)), first(await lit())]).toEqual([roads, [`41 600000 ${Date.UTC(2030, 0, 1)}`], [`41 600000 ${Date.UTC(2030, 0, 1)}`]]);
    await fake!.pool.query("update public.explored_pieces set last_at = 'epoch'::timestamptz + interval '2000 s' where user_id = $1", [uid]); await db.runAsync('UPDATE explored SET last_at = ?, times = 40, synced = 0', last); await p.sync.fullSync(); expect(first(await server(uid))).toEqual([`40 600000 ${last}`]); // a drive deleted here: one fewer, as ever
  });

  test('a backup that can’t keep a road private: one another phone writes between the reading and the taking off stays, and waits', async () => {
    const { uid, n: roads } = await known('again20'); await db.runAsync("UPDATE journeys SET purpose = 'work'"); await db.runAsync('UPDATE explored SET synced = 0'); const one = (await lit())[4].piece_id, f0 = g.fetch; let done = 0, left = -1;
    const back = asked(() => new Response('{"code":"42703","message":"column explored_pieces.private does not exist"}', { status: 400 })), f1 = g.fetch;
    g.fetch = async (u: any, o: any) => { if (/explored_pieces/.test(String(u?.url ?? u)) && o?.method === 'DELETE') { if (!done++) await fake!.pool.query('update public.explored_pieces set times = 77 where user_id = $1 and piece_id = $2', [uid, one]); else if (left < 0) left = (await server(uid)).length; } return f1(u, o); };
    await p.sync.fullSync(); g.fetch = f1; back(); g.fetch = f0; expect([done > 1, left]).toEqual([true, 1]); expect(await all('SELECT times, synced FROM explored WHERE piece_id = ?', one)).toEqual([{ times: 77, synced: 2 }]); expect((await server(uid)).length).toBe(0); expect((await all('SELECT 1 FROM explored WHERE synced = 2')).length).toBe(roads);
  });

  test('roads put aside for another account, worked out there and really driven here: together they count as driven, with the later drive', async () => {
    await known('again21'); const o = require('../../data/otherAccounts') as any, me = p.store.get().me.id; await db.runAsync('UPDATE explored SET guess = -1, times = 1, first_at = 500, last_at = 9000, synced = 0');
    await db.runAsync(`INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, highway, unsealed, first_at, last_at, times, guess, synced) SELECT 'kept:' || user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, highway, unsealed, 400, 800, 2, 2, 0 FROM explored`);
    await o.bringBack(db, me); expect(await all('SELECT DISTINCT user_id = ? AS mine, guess, times, first_at, last_at, synced FROM explored', me)).toEqual([{ mine: 1, guess: -1, times: 2, first_at: 400, last_at: 9000, synced: 0 }]);
  });

  test('a road in the backup that is only for work now: private before anything new is said of it, and shown again only once all is said, wherever the connection drops', async () => {
    const { uid, n: roads } = await known('again22'), f0 = g.fetch, told = async (at: number) => { let k = 0; g.fetch = async (u: any, o: any) => { if (!/explored_pieces/.test(String(u?.url ?? u)) || !o?.method || o.method === 'GET') return f0(u, o); if (k >= at) throw new Error('Network request failed'); k++; return f0(u, o); }; await p.sync.fullSync(); g.fetch = f0; return k; };
    for (const guess of [0, -1]) for (const work of [true, false]) {
      let at = 0, last = -1;
      for (; ; at++) {
        await fake!.pool.query("update public.explored_pieces set private = $2, times = 40, first_at = 'epoch'::timestamptz + interval '1000 s', last_at = 'epoch'::timestamptz + interval '2000 s' where user_id = $1", [uid, !work]);
        await db.runAsync('UPDATE journeys SET purpose = ?', work ? 'work' : null); await db.runAsync('UPDATE explored SET guess = ?, synced = 0, times = 41, first_at = 900000, last_at = 3000000', guess);
        const k = await told(at), now = (await fake!.pool.query('select distinct private, times, first_at, last_at from public.explored_pieces where user_id = $1', [uid])).rows; expect(now.length).toBe(1);
        const news = now[0].times !== 40 || +new Date(now[0].first_at) !== 1000000 || +new Date(now[0].last_at) !== 2000000, whole = now[0].times === 41 && +new Date(now[0].first_at) === 900000 && +new Date(now[0].last_at) === 3000000;
        if (work) expect([guess, at, news && !now[0].private]).toEqual([guess, at, false]); else expect([guess, at, !now[0].private && !whole]).toEqual([guess, at, false]);
        if (k < at || k === last) { expect([whole, now[0].private]).toEqual([true, work]); break; } last = k;
        await p.sync.fullSync(); expect([first(await server(uid)), await isPrivate(uid)]).toEqual([['41 900000 3000000'], work ? roads : 0]); // the next backup puts it right
      }
      expect(at).toBeGreaterThan(4);
    }
  });
});
