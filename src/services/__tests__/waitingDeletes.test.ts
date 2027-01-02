/**
 * What was deleted here and only not told to the backup yet: it is told for the account it was deleted under and no
 * other, and never takes anything a trip that is still there needs. The app's real sync code against a local PostgreSQL
 * with the real rules (test/fake-supabase.ts); made-up people and roads. Needs RLT_PG_HOST; skipped otherwise.
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any, realFetch = g.fetch;

d('deletions waiting for the backup', () => {
  let fake: FakeSupabase, offline = false, n = 0;
  const storage = require('@react-native-async-storage/async-storage/jest/async-storage-mock').default ?? require('@react-native-async-storage/async-storage/jest/async-storage-mock');
  const app = () => { jest.resetModules(); return {
    cloud: require('../cloud') as typeof import('../cloud'), sync: require('../sync') as typeof import('../sync'), trips: require('../processing') as typeof import('../processing'),
    exp: require('../dataExport') as typeof import('../dataExport'), imp: require('../dataImport') as typeof import('../dataImport'), photos: require('../tripPhotos') as typeof import('../tripPhotos'),
    journal: require('../journal') as typeof import('../journal'), disc: require('../discoveries') as typeof import('../discoveries'), store: (require('../../state/store') as typeof import('../../state/store')).store, db: require('../../data/db') as typeof import('../../data/db') }; };
  type P = ReturnType<typeof app>;
  /** a new phone, or the app installed again */
  const phone = async (): Promise<P> => {
    require('expo-sqlite').__resetAll(); await storage.clear?.(); const p = app();
    p.store.set({ me: { ...p.store.get().me, name: 'Test' }, onboarded: true });
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
    return p;
  };
  /** two phones at once: each has its own storage */
  const pocket = async () => { const dbs = new Map(g.__sqliteDbs), keys = await storage.getAllKeys(), kept = await Promise.all(keys.map(async (k: string) => [k, await storage.getItem(k)])); return async () => { g.__sqliteDbs.clear(); dbs.forEach((v, k) => g.__sqliteDbs.set(k, v)); await storage.clear?.(); for (const [k, v] of kept as any) await storage.setItem(k, v); }; };
  const run = async (p: P, sql: string, ...a: any[]) => (await p.db.getDb()).runAsync(sql, ...a);
  const count = async (p: P, sql: string, ...a: any[]) => (await (await p.db.getDb()).getFirstAsync<{ n: number }>(sql, ...a))!.n;
  const server = async (sql: string, ...a: unknown[]) => Number((await fake.pool.query(sql, a)).rows[0].n);
  const lit = (p: P, like: string) => count(p, 'SELECT COUNT(*) n FROM explored WHERE user_id = ? AND piece_id LIKE ?', p.store.get().me.id, `${like}%`);
  const kept = (like: string, uid: string) => server('select count(*) n from public.explored_pieces where user_id = $1 and piece_id like $2', uid, `${like}%`);
  const waiting = (p: P) => count(p, 'SELECT COUNT(*) n FROM pending_deletes');
  const drive = async (p: P, ids: string[]) => {
    const id = p.db.uuid(), t = Date.UTC(2026, 11, 20) + n++ * 1000, me = p.store.get().me.id;
    await run(p, "INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, title, updated_at, synced) VALUES (?, ?, ?, ?, 'complete', 'driver', 'T', ?, 0)", id, me, t, t + 1, t);
    for (const pid of ids) {
      await run(p, "INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, first_at, last_at, first_journey, synced) VALUES (?, ?, 7, 0, 138.6, -34.9, 138.61, -34.9, 50, 'Main Road', 'residential', ?, ?, ?, 0) ON CONFLICT(user_id, piece_id) DO UPDATE SET times = times + 1, synced = 0", me, pid, t, t, id);
      await run(p, 'INSERT INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', id, pid);
    }
    return id;
  };
  const roads = (k: string) => [`${k}-1`, `${k}-2`, `${k}-3`];
  const mail = (k: string) => `${k}@example.com`, pass = 'correct-horse-1';

  beforeAll(async () => {
    fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true });
    g.fetch = async (url: any, o: any) => { if (offline) throw new Error('Network request failed'); return realFetch(url, o); };
  });
  afterAll(async () => { g.fetch = realFetch; await fake?.close(); });
  beforeEach(() => { offline = false; });

  test('a road driven and deleted before signing in to an account with another trip on it stays lit, here and in the backup', async () => {
    const one = await phone(); await one.cloud.signUp(mail('a1'), pass); await drive(one, roads('a')); await one.sync.fullSync();
    const uid = one.store.get().me.id; expect(await kept('a', uid)).toBe(3);
    const two = await phone(), mine = await drive(two, [...roads('a'), 'a-only']); await two.trips.deleteJourney(mine); expect(await waiting(two)).toBeGreaterThan(0);
    await two.cloud.signIn(mail('a1'), pass);
    expect([await lit(two, 'a'), await kept('a', uid)]).toEqual([3, 3]); expect(await waiting(two)).toBe(0);
  });

  test('deletions waiting when one account signs out never touch the next one’s, and are told when the first is back', async () => {
    const other = await phone(); await other.cloud.signUp(mail('b2'), pass); await drive(other, roads('b')); await other.sync.fullSync(); const second = other.store.get().me.id;
    const p = await phone(); await p.cloud.signUp(mail('b1'), pass); const first = p.store.get().me.id, t = await drive(p, roads('b')); await p.sync.fullSync(); expect(await kept('b', first)).toBe(3);
    offline = true; await p.trips.deleteJourney(t); await p.sync.fullSync(); offline = false; await p.cloud.signOut();
    // the trip of the second account's that is here is not even needed for it: none of these is theirs to delete
    await run(p, 'UPDATE pending_deletes SET id = id'); await p.cloud.signIn(mail('b2'), pass);
    expect([await lit(p, 'b'), await kept('b', second), await kept('b', first)]).toEqual([3, 3, 3]); expect(await waiting(p)).toBe(4);
    // both have the same roads waiting: neither forgets the other's
    const theirs = (await (await p.db.getDb()).getFirstAsync<{ id: string }>('SELECT id FROM journeys WHERE user_id = ?', second))!.id;
    offline = true; await p.trips.deleteJourney(theirs); await p.sync.fullSync(); offline = false; expect(await waiting(p)).toBe(5);
    await p.sync.fullSync(); expect([await kept('b', second), await kept('b', first), await waiting(p)]).toEqual([0, 3, 4]);
    await p.cloud.signOut(); await p.cloud.signIn(mail('b1'), pass);
    expect([await kept('b', first), await lit(p, 'b'), await waiting(p)]).toEqual([0, 0, 0]); expect(await server('select count(*) n from public.journeys where id = $1', t)).toBe(0);
  });

  test('a deletion nobody is known to own is held: never sent', async () => {
    const p = await phone(); await p.cloud.signUp(mail('c1'), pass); const uid = p.store.get().me.id; await drive(p, roads('c')); await p.sync.fullSync();
    await run(p, "INSERT INTO pending_deletes (kind, id) VALUES ('piece', 'c-1')"); await run(p, 'DELETE FROM journeys'); await run(p, 'DELETE FROM explored'); // as if only the server needed it
    await p.sync.fullSync(); expect([await kept('c', uid), await waiting(p)]).toEqual([3, 1]);
  });

  test('a road driven again while its deletion waits is never taken from the backup, also when a sync stops half-way', async () => {
    const p = await phone(); await p.cloud.signUp(mail('d1'), pass); const uid = p.store.get().me.id, t = await drive(p, roads('d')); await p.sync.fullSync();
    offline = true; await p.trips.deleteJourney(t); await p.sync.fullSync(); offline = false; await drive(p, roads('d'));
    await run(p, 'UPDATE explored SET synced = 1'); // sent already, and the deletion only now
    await p.sync.fullSync(); expect([await lit(p, 'd'), await kept('d', uid), await waiting(p)]).toEqual([3, 3, 0]);
  });

  test('a trip deleted on one phone leaves the roads another phone’s trip has in the backup', async () => {
    const a = await phone(); await a.cloud.signUp(mail('e1'), pass); const uid = a.store.get().me.id, t = await drive(a, [...roads('e'), 'e-mine']); await a.sync.fullSync(); const back = await pocket();
    const b = await phone(); await b.cloud.signIn(mail('e1'), pass); await drive(b, roads('e')); await b.sync.fullSync();
    await back(); await a.trips.deleteJourney(t); await a.sync.fullSync();
    expect((await fake.pool.query('select piece_id from public.explored_pieces where user_id = $1 order by 1', [uid])).rows.map((r) => r.piece_id)).toEqual(roads('e')); expect(await waiting(a)).toBe(0);
  });

  test('a trip deleted and put back from a file keeps its photos in the backup; one removed from it goes', async () => {
    const F = require('expo-file-system/legacy'), p = await phone(); await p.cloud.signUp(mail('f1'), pass); const uid = p.store.get().me.id, t = await drive(p, roads('f'));
    await F.makeDirectoryAsync(`${F.documentDirectory}photos/`, { intermediates: true }); const at = ['f1.jpg', 'f2.jpg'].map((x) => `${F.documentDirectory}photos/${x}`); for (const x of at) await F.writeAsStringAsync(x, require('fs').readFileSync(require('path').join(__dirname, '../../../test/fixtures/photos/says-where.jpg')).toString('base64'), { encoding: 'base64' }); // a real picture: anything else isn't sent (services/photoSafety.ts)
    await run(p, 'UPDATE journeys SET photos = ? WHERE id = ?', JSON.stringify(at.map((local) => ({ local }))), t); await p.sync.fullSync();
    const there = () => server('select count(*) n from storage.objects where name like $1', `${uid}/%`); expect(await there()).toBe(2);
    const file = JSON.stringify((await p.exp.exportData()).data);
    offline = true; await p.trips.deleteJourney(t); await p.sync.fullSync(); await p.imp.importBackup(p.imp.parseBackup(file)); offline = false;
    await p.sync.fullSync(); expect([await there(), await kept('f', uid), await server('select count(*) n from public.journeys where id = $1', t)]).toEqual([2, 3, 1]);
    await p.photos.removeTripPhoto(t, (await p.photos.tripPhotos(t))[0]); await p.sync.fullSync(); expect(await there()).toBe(1);
    await p.trips.deleteJourney(t); await p.sync.fullSync(); expect([await there(), await waiting(p)]).toEqual([0, 0]);
  });

  test('a trip’s photos go to the backup at an ordinary sync, without where they were taken; a file that isn’t a picture stays here, and that is said', async () => {
    const fs = require('fs'), { withoutDetails } = require('../../core/photoMeta') as typeof import('../../core/photoMeta'), F = require('expo-file-system/legacy'), p = await phone(); await p.cloud.signUp(mail('p1w'), pass);
    const camera: Buffer = fs.readFileSync(require('path').join(__dirname, '../../../test/fixtures/photos/says-where.jpg')), own = Buffer.from(withoutDetails(camera)!), uid = p.store.get().me.id, t = await drive(p, roads('p'));
    const put = async (name: string, b: Buffer) => { const at = `${F.documentDirectory}photos/${name}`; await F.writeAsStringAsync(at, b.toString('base64'), { encoding: 'base64' }); return at; };
    // straight from a camera; as the app keeps them; and three empty bytes
    const at = [await put('p-camera.jpg', camera), await put('p-own.jpg', own), await put('p-broken.jpg', Buffer.alloc(3))];
    await run(p, 'UPDATE journeys SET photos = ? WHERE id = ?', JSON.stringify(at.map((local) => ({ local }))), t); await p.sync.fullSync();
    expect((await fake.pool.query('select name from storage.objects where name like $1 order by name', [`${uid}/%`])).rows.map((r: any) => r.name)).toEqual(['p-camera.jpg', 'p-own.jpg'].map((x) => `${uid}/trip-${t}/${x}`));
    for (const x of ['p-camera.jpg', 'p-own.jpg']) expect(Buffer.from(await (await realFetch((await p.sync.photoUrl(`${uid}/trip-${t}/${x}`))!)).arrayBuffer()).equals(own)).toBe(true);
    expect(p.store.get().cloud.backup).toMatchObject({ photos: 3, stuck: 1, waiting: 0 }); expect(await p.photos.tripPhotos(t)).toHaveLength(3); // nothing is lost here
    expect(fs.readFileSync(at[0].replace('file://', '')).equals(camera)).toBe(true);
  });

  test('a place deleted with no reception doesn’t come back at the next sign-in, half of it gone', async () => {
    const p = await phone(); await p.cloud.signUp(mail('g1'), pass);
    const id = await p.disc.saveDiscovery({ title: 'Falls', note: null as any, category: 'waterfall', lat: -34.9, lon: 138.7, visited_at: 1, photos: [], shared: true, wish: false } as any); await p.sync.fullSync();
    offline = true; await p.disc.deleteDiscovery(id); await p.sync.fullSync(); offline = false; await p.cloud.signOut(); await p.cloud.signIn(mail('g1'), pass);
    expect([await count(p, 'SELECT COUNT(*) n FROM discoveries'), await server('select count(*) n from public.discoveries where id = $1', id), await waiting(p)]).toEqual([0, 0, 0]);
  });

  test('towns and badges are never on the list: deleting a trip leaves them', async () => {
    const p = await phone(); await p.cloud.signUp(mail('h1'), pass); const uid = p.store.get().me.id, t = await drive(p, roads('h'));
    await run(p, "INSERT INTO place_visits (user_id, place, state, first_at) VALUES (?, 'Hahndorf|SA', 'SA', 1)", uid); await p.db.kvSet(`achievements:${uid}`, { first_drive: 1 }); await p.sync.fullSync();
    await p.trips.deleteJourney(t); await p.sync.fullSync();
    expect([await count(p, 'SELECT COUNT(*) n FROM place_visits'), await server('select count(*) n from public.place_visits where user_id = $1', uid)]).toEqual([1, 1]); expect(await p.db.kvGet(`achievements:${uid}`, null)).toEqual({ first_drive: 1 });
  });

  describe('Delete all journeys', () => {
    const inBackup = async (uid: string) => (await fake.pool.query('select title from public.journeys where user_id = $1 order by title', [uid])).rows.map((r) => r.title);
    const named = async (p: P, title: string, ids: string[]) => { const t = await drive(p, ids); await run(p, 'UPDATE journeys SET title = ? WHERE id = ?', title, t); return t; };

    test('takes the trips their other phones have sent too, with their roads and photos; places and other people’s stay', async () => {
      const other = await phone(); await other.cloud.signUp(mail('p0'), pass); await named(other, 'theirs', roads('p')); await other.sync.fullSync(); const them = other.store.get().me.id;
      const a = await phone(); await a.cloud.signUp(mail('p1'), pass); const uid = a.store.get().me.id; await named(a, 'one', roads('p')); await a.sync.fullSync(); const back = await pocket();
      const b = await phone(); await b.cloud.signIn(mail('p1'), pass); const two = await named(b, 'two', ['p-two']); await b.disc.saveDiscovery({ title: 'Falls', note: null as any, category: 'waterfall', lat: 0, lon: 0, visited_at: 1, photos: [], shared: true, wish: false } as any); await b.sync.fullSync();
      const F = require('expo-file-system/legacy'), at = `${F.documentDirectory}photos/p.jpg`; await F.makeDirectoryAsync(`${F.documentDirectory}photos/`, { intermediates: true }); await F.writeAsStringAsync(at, require('fs').readFileSync(require('path').join(__dirname, '../../../test/fixtures/photos/says-where.jpg')).toString('base64'), { encoding: 'base64' }); await b.photos.addTripPhotos(two, [at]); await b.sync.fullSync();
      expect([await inBackup(uid), await server('select count(*) n from storage.objects where name like $1', `${uid}/%`)]).toEqual([['one', 'two'], 1]);
      await back(); expect(await a.exp.deleteAllJourneys()).toEqual({ reached: true }); await a.sync.fullSync();
      expect([await inBackup(uid), await kept('p', uid), await waiting(a), await server('select count(*) n from storage.objects where name like $1', `${uid}/%`)]).toEqual([[], 0, 0, 0]);
      expect([await server('select count(*) n from public.discoveries where user_id = $1', uid), await inBackup(them), await kept('p', them)]).toEqual([1, ['theirs'], 3]);
    });

    test('waiting for days with a wrong clock: nothing recorded, changed or put back since is taken, from any phone', async () => {
      const a = await phone(); await a.cloud.signUp(mail('q1'), pass); const uid = a.store.get().me.id; await named(a, 'old here', roads('q')); await a.sync.fullSync(); const phoneA = await pocket();
      const b = await phone(); await b.cloud.signIn(mail('q1'), pass); await named(b, 'old there', ['q-1', 'q-there']); const changed = await named(b, 'changed later', ['q-changed']); await b.sync.fullSync(); const phoneB = await pocket();
      await phoneA(); await a.sync.fullSync(); const real = Date.now; Date.now = () => real() + 400 * 86400_000; // this phone's clock is a year ahead
      offline = true; const cloud = a.store.get().cloud; a.store.set({ cloud: { ...cloud, signedIn: false } }); expect(await a.exp.deleteAllJourneys()).toEqual({ reached: false }); Date.now = real; a.store.set({ cloud }); await named(a, 'new here', ['q-2']); await a.sync.fullSync(); const later = await pocket();
      offline = false; await phoneB(); await named(b, 'new there', ['q-there', 'q-new']); await b.journal.setJourneyNote(changed, 'lovely'); await b.sync.fullSync();
      await later(); await a.sync.fullSync(); await a.sync.fullSync();
      expect(await inBackup(uid)).toEqual(['changed later', 'new here', 'new there']); expect((await fake.pool.query('select piece_id from public.explored_pieces where user_id = $1 order by 1', [uid])).rows.map((r) => r.piece_id)).toEqual(['q-2', 'q-changed', 'q-new', 'q-there']);
      expect([await waiting(a), await lit(a, 'q')]).toEqual([0, 1]);
    });

    test('signed in on another phone before this one is online again: what the backup had goes all the same, what comes after stays', async () => {
      const a = await phone(); await a.cloud.signUp(mail('r1'), pass); const uid = a.store.get().me.id; await named(a, 'one', roads('r')); await a.sync.fullSync();
      offline = true; await a.exp.deleteAllJourneys(); await a.sync.fullSync(); offline = false; const phoneA = await pocket();
      const c = await phone(); await c.cloud.signIn(mail('r1'), pass); expect(await lit(c, 'r')).toBe(3); await named(c, 'after', ['r-1', 'r-after']); await c.sync.fullSync(); const phoneC = await pocket();
      await phoneA(); await a.sync.fullSync(); expect([await inBackup(uid), await kept('r', uid), await waiting(a)]).toEqual([['after'], 2, 0]);
      await phoneC(); await c.sync.fullSync(); expect([await inBackup(uid), await count(c, 'SELECT COUNT(*) n FROM journeys')]).toEqual([['after'], 2]); // the copy on that phone stays there, as it says
    });

    test('pressed with no reception just after signing in: all of it goes, on a new phone and on the same one', async () => {
      for (const same of [true, false]) {
        const me = mail(same ? 'r2' : 'r5'); let p = await phone(); await p.cloud.signUp(me, pass); const uid = p.store.get().me.id; await named(p, 'mine', ['r-x']); await named(p, 'more', ['r-y']); await p.sync.fullSync();
        if (same) await p.cloud.signOut(); else p = await phone();
        await p.cloud.signIn(me, pass); expect(await inBackup(uid)).toHaveLength(2);
        offline = true; await p.exp.deleteAllJourneys(); await p.sync.fullSync(); offline = false; await p.sync.fullSync(); expect([same, await inBackup(uid), await kept('r', uid), await waiting(p)]).toEqual([same, [], 0, 0]);
        await p.cloud.signOut(); await p.cloud.signIn(me, pass); expect([await count(p, 'SELECT COUNT(*) n FROM journeys'), await inBackup(uid)]).toEqual([0, []]);
      }
    });

    test('a trip being sent just as it is pressed goes too', async () => {
      const a = await phone(); await a.cloud.signUp(mail('r3'), pass); const uid = a.store.get().me.id; await named(a, 'old', roads('r')); await a.sync.fullSync(); await named(a, 'being sent', ['r-new']);
      const pt = require('../tripPhotos'), real = pt.forgetTripPhotos; let done = false; pt.forgetTripPhotos = async (id: string) => { if (!done) { done = true; await a.sync.fullSync(); } return real(id); };
      try { await a.exp.deleteAllJourneys(); } finally { pt.forgetTripPhotos = real; } expect(done).toBe(true);
      await a.sync.fullSync(); await a.sync.fullSync(); expect([await inBackup(uid), await kept('r', uid), await waiting(a)]).toEqual([[], 0, 0]);
    });

    test('closed just as the backup has deleted them: their photos go too; those of a trip that stayed are kept', async () => {
      const F = require('expo-file-system/legacy'), a = await phone(); await a.cloud.signUp(mail('r4'), pass); const uid = a.store.get().me.id; await named(a, 'here', ['r-1']); await a.sync.fullSync(); const phoneA = await pocket();
      const b = await phone(); await b.cloud.signIn(mail('r4'), pass); const photos = () => server('select count(*) n from storage.objects where name like $1', `${uid}/%`), stays = await named(b, 'changed', ['r-2']), goes = await named(b, 'goes', ['r-3']);
      for (const [t, x] of [[stays, 's'], [goes, 'g']]) { const at = `${F.documentDirectory}photos/${x}.jpg`; await F.writeAsStringAsync(at, require('fs').readFileSync(require('path').join(__dirname, '../../../test/fixtures/photos/says-where.jpg')).toString('base64'), { encoding: 'base64' }); await b.photos.addTripPhotos(t, [at]); } await b.sync.fullSync(); const phoneB = await pocket(); expect(await photos()).toBe(2);
      await phoneA(); await a.sync.fullSync(); offline = true; await a.exp.deleteAllJourneys(); await a.sync.fullSync(); offline = false; const f0 = g.fetch; let cut = 0;
      g.fetch = async (u: any, o: any) => { const it = (/\/journeys\?/.test(String(u?.url ?? u)) && o?.method === 'DELETE') || /rpc\/kept_forget/.test(String(u?.url ?? u)) /* config/release.ts KEEP_ONLINE */; if (it && !cut) { await fake.pool.query("update public.journeys set note = 'x', updated_at = now() where id = $1", [stays]); } const r = await f0(u, o); if (it && !cut++) throw new Error('Network request failed'); return r; }; // changed on another phone at that very moment, and the answer is lost
      await a.sync.fullSync(); g.fetch = f0; expect(cut).toBeGreaterThan(0); await a.sync.fullSync(); await a.sync.fullSync();
      expect([await inBackup(uid), await photos(), await waiting(a)]).toEqual([['changed'], 1, 0]); void phoneB;
    });

    test('how much waits is known before signing out', async () => {
      const p = await phone(); await p.cloud.signUp(mail('s1'), pass); const t = await drive(p, roads('s')); await p.sync.fullSync(); expect(await p.sync.deletionsWaiting()).toBe(0);
      offline = true; await p.trips.deleteJourney(t); await p.sync.fullSync(); expect(await p.sync.deletionsWaiting()).toBe(4); offline = false; await p.sync.fullSync(); expect(await p.sync.deletionsWaiting()).toBe(0);
    });
  });
});
