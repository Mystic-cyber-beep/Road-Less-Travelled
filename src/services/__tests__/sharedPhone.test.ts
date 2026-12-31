/**
 * One phone, two people, one after the other. What is one person's (data/whose.ts) isn't there for the next, and is all there
 * again when they are back. The app's real code against a local PostgreSQL with the real rules; made-up people and places.
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: { getPacks: async () => [], setProgressEventThrottle() {} } }));
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any, realFetch = g.fetch;

d('what is a person’s stays with their account', () => {
  let fake: FakeSupabase, offline = false, n = 0;
  const storage = require('@react-native-async-storage/async-storage/jest/async-storage-mock').default ?? require('@react-native-async-storage/async-storage/jest/async-storage-mock');
  const app = () => { jest.resetModules(); return {
    cloud: require('../cloud') as typeof import('../cloud'), own: require('../ownPlaces') as typeof import('../ownPlaces'), look: require('../mapLook') as typeof import('../mapLook'), pins: require('../pins') as typeof import('../pins'), outings: require('../outings') as typeof import('../outings'), work: require('../workReport') as typeof import('../workReport'), stories: require('../tripStories') as typeof import('../tripStories'), live: require('../live') as typeof import('../live'), boot: require('../bootstrap') as typeof import('../bootstrap'), map: (require('../../state/mapState') as typeof import('../../state/mapState')).mapState, change: require('../../state/accountChange') as typeof import('../../state/accountChange'), sync: require('../sync') as typeof import('../sync'), trips: require('../processing') as typeof import('../processing'),
    exp: require('../dataExport') as typeof import('../dataExport'), imp: require('../dataImport') as typeof import('../dataImport'), photos: require('../tripPhotos') as typeof import('../tripPhotos'),
    disc: require('../discoveries') as typeof import('../discoveries'), layer: require('../roadLayer') as typeof import('../roadLayer'), stats: require('../stats') as typeof import('../stats'), home: require('../homeMap') as typeof import('../homeMap'), info: require('../exploreActions') as typeof import('../exploreActions'), widgets: require('../widgets') as typeof import('../widgets'), journal: require('../journal') as typeof import('../journal'), store: (require('../../state/store') as typeof import('../../state/store')).store, db: require('../../data/db') as typeof import('../../data/db') }; };
  type P = ReturnType<typeof app>;
  /** a new phone, or the app installed again */
  const phone = async (): Promise<P> => {
    require('expo-sqlite').__resetAll(); await storage.clear?.(); const p = app();
    p.store.set({ me: { ...p.store.get().me, name: 'Test' }, onboarded: true });
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
    return p;
  };
  const run = async (p: P, sql: string, ...a: any[]) => (await p.db.getDb()).runAsync(sql, ...a);
  const count = async (p: P, sql: string, ...a: any[]) => (await (await p.db.getDb()).getFirstAsync<{ n: number }>(sql, ...a))!.n;
  const server = async (sql: string, ...a: unknown[]) => Number((await fake.pool.query(sql, a)).rows[0].n);
  const lit = (p: P, like: string) => count(p, 'SELECT COUNT(*) n FROM explored WHERE user_id = ? AND piece_id LIKE ?', p.store.get().me.id, `${like}%`);
  const kept = (like: string, uid: string) => server('select count(*) n from public.explored_pieces where user_id = $1 and piece_id like $2', uid, `${like}%`);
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


  const { settingsOf, tablesOf } = require('../../data/whose') as typeof import('../../data/whose');
  const PLACE = { id: 'osm:n1', kind: 'lookout', name: 'Rapid Bay', lonlat: [138.18, -35.52], source: 'osm', info: {} } as any;
  /** all that is stored, to the letter; without what only says when the backup was reached */
  const all = async (p: P, which: (k: string) => boolean = () => true) => {
    const db = await p.db.getDb(), out: Record<string, unknown> = {};
    for (const r of await db.getAllAsync<{ k: string; v: string }>('SELECT k, v FROM kv ORDER BY k')) if (which(r.k) && !/^(server:met|restored|lastSync|widget|kept:.*lastSync)/.test(r.k)) out[r.k] = r.v;
    for (const { name } of await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' ORDER BY name")) if (name !== 'kv') out[`table ${name}`] = await db.getAllAsync(`SELECT * FROM ${name} ORDER BY rowid`);
    return out;
  };
  const theirs = (x: Record<string, unknown>) => Object.fromEntries(Object.entries(x).filter(([k]) => settingsOf('account').one.includes(k) || k.startsWith('adventures:leg:') || tablesOf('account').includes(k.slice(6))));
  /** somebody who has used all of it */
  const fill = async (p: P) => {
    await p.boot.saveMe({ name: 'Ada', color: '#123456', emoji: '🐨' }); await p.own.setOwnPlace('home', { lonlat: [138.5123456789012, -34.9], detail: '1 Example Street' });
    const b = await p.pins.createBoard({ name: 'Winter' }); await p.pins.pinTo([b.id], { kind: 'place', place: PLACE }); await p.look.setLook({ drive: '4wd' } as any);
    const t = await drive(p, ['x-1']); await run(p, 'INSERT INTO points (journey_id, seg, t, lat, lon) SELECT id, 0, ended_at, -34.91, 138.51 FROM journeys WHERE id = ?', t);
    await p.work.changePrefs((x) => ({ ...x, name: 'Ada at work', notes: { a: 'private' } })); await p.journal.savePurposePrefs({ workPrivate: false } as any);
    // one of everything else, however it is written
    for (const k of settingsOf('account').one) if (!(await p.db.kvGet(k, null))) await p.db.kvSet(k, k === 'live:kept' ? { mode: 'preview', codes: { s: 'secret' }, sharing: [], showTrail: true, stops: [] } : k === 'pins:wishImported' ? ['w'] : k === 'mapView' ? { center: [138.51, -34.9], zoom: 14 } : k === 'headback' ? { id: 'h', name: 'the jetty', at: 5 } : ['outings:saved', 'adventures:drafts', 'adventures:saved', 'pins:pending', 'contrib:test', 'gems:test', 'live:preview', 'places:reports:v1', 'feed:liked', 'feed:places:recent', 'closer:been', 'gems:nearby:dismissed'].includes(k) ? [] : k === 'community:test:seeded' ? 6 : k.endsWith(':as') ? 'explorer-b' : { posts: [] });
    await p.db.kvSet('adventures:leg:one', 3);
    await p.stories.deleteTrip('none'); await run(p, "INSERT INTO trip_stories (board_id, tz, created_at, updated_at) VALUES (?, 'Australia/Adelaide', 1, 1)", `journey:${t}`); await run(p, "INSERT INTO trip_events (id, board_id, type, ord, source, title, lon, lat, created_at, updated_at) VALUES ('e', ?, 'stop', 0.1, 'manual', 'It''s “home”\nor so', 138.5123456789012, -34.9, 1, 1)", `journey:${t}`);
    await run(p, "INSERT INTO members (user_id, name, color, emoji, sharing) VALUES ('rel', 'Rel', '#fff', NULL, 1)"); p.store.set({ members: [{ userId: 'rel', name: 'Rel', color: '#fff', emoji: null, sharing: true }] });
    await p.pins.refreshPins();
    return t;
  };
  const up = async (p: P, k: string) => { await p.cloud.signUp(mail(k), pass); return p.store.get().me.id; };

  test('the next person starts with nothing of the one before, and it is all there again, to the letter, when they are back', async () => {
    const p = await phone(), a = await up(p, 'a1'); await fill(p); offline = true; const before = await all(p), was = theirs(before); offline = false;
    expect(Object.keys(was).length).toBeGreaterThan(45); await p.db.kvSet('palette', 'earth');
    await p.cloud.signOut(); expect(theirs(await all(p))).toEqual(was); // signed out: nobody else yet
    offline = false; const b = await up(p, 'a2'); const now = await all(p);
    expect(p.store.get().me).toMatchObject({ id: b, name: '', emoji: '🚗' }); expect(await p.own.ownPlaces()).toEqual({}); expect(await p.look.lastTrip()).toBeNull();
    expect((await p.pins.loadPins()).pins).toEqual([]); expect(await p.work.reportPrefs()).toEqual({}); expect(p.look.look()).not.toMatchObject({ drive: '4wd' });
    expect([p.store.get().members, p.store.get().purposePrefs, p.map.zoom, p.live.liveState().codes]).toEqual([[], { workPrivate: true }, 1.2, {}]);
    const left = theirs(now); for (const k of Object.keys(left)) if (k.startsWith('table ')) expect([k, left[k]]).toEqual([k, []]); else if (!/^(me|community:|live:kept|pins:shared|spotlight)/.test(k)) throw new Error(`still there: ${k} ${left[k]}`);
    expect(JSON.stringify(left)).not.toMatch(/Ada|Example Street|secret|jetty|Rapid Bay/); expect(await p.db.kvGet('palette', null)).toBe('earth'); // how the phone looks is the phone's
    expect(JSON.stringify((await p.exp.exportData()).data)).not.toMatch(/Ada|Example Street|private|Rapid Bay/);
    await p.own.setOwnPlace('home', { lonlat: [1, 1], detail: 'Another Road' }); const mine = await p.pins.createBoard({ name: 'Mine' }); await p.boot.saveMe({ name: 'Bea' });
    await p.cloud.signOut(); await p.cloud.signIn(mail('a1'), pass);
    const again = theirs(await all(p)); delete again['table members']; const want = { ...was }; delete want['table members']; // a family is fetched again
    for (const k of ['community:test:v1', 'spotlight:test:v1', 'pins:shared:test:v1', 'community:test:seeded', 'live:kept']) { delete again[k]; delete want[k]; }
    expect(again).toEqual(want); expect(p.store.get().me).toMatchObject({ id: a, name: 'Ada', color: '#123456' }); expect((await p.own.ownPlaces()).home?.detail).toBe('1 Example Street');
    expect((await p.pins.loadPins()).boards.map((x) => x.name)).toContain('Winter'); expect(p.look.look()).toMatchObject({ drive: '4wd' }); expect(p.map.zoom).toBe(14); expect((await p.look.lastTrip())?.end).toEqual([138.51, -34.91]);
    await p.cloud.signOut(); await p.cloud.signIn(mail('a2'), pass); expect([(await p.own.ownPlaces()).home?.detail, (await p.pins.loadPins()).boards.map((x) => x.id), p.store.get().me.name]).toEqual(['Another Road', [mine.id], 'Bea']);
  });

  test('closed at any moment of changing over: everything is still one person’s or the other’s, and it is finished when the app opens', async () => {
    const p = await phone(), a = await up(p, 'b1'); await fill(p); await p.cloud.signOut(); await up(p, 'b2'); await p.own.setOwnPlace('home', { lonlat: [1, 1], detail: 'Another Road' }); await p.cloud.signOut();
    const db = await p.db.getDb(), real = db.runAsync.bind(db); let tried = 0;
    (db as any).runAsync = async () => { throw new Error('closed'); }; await expect(p.cloud.signIn(mail('b1'), pass)).rejects.toThrow('closed'); (db as any).runAsync = real; await p.cloud.initCloud(); // signed in, but nothing moved yet: the next opening does it
    expect([p.store.get().me.id, p.store.get().me.name, (await p.own.ownPlaces()).home?.detail, (await p.pins.loadPins()).boards.map((x) => x.name)]).toEqual([a, 'Ada', '1 Example Street', expect.arrayContaining(['Winter'])]);
    await p.cloud.signOut(); await p.cloud.signIn(mail('b2'), pass); await p.cloud.signOut(); const before = await all(p);
    for (let at = 0; ; at++) {
      let k = 0; (db as any).runAsync = async (...x: any[]) => { if (k++ === at) throw new Error('closed'); return (real as any)(...x); };
      const failed = await p.cloud.signIn(mail('b1'), pass).then(() => false, (e) => /closed/.test(String(e))); (db as any).runAsync = real;
      if (!failed || p.store.get().me.id === a) break;
      tried++; expect(await all(p)).toEqual(before);
    }
    expect(tried).toBeGreaterThan(12);
    expect([p.store.get().me.id, (await p.own.ownPlaces()).home?.detail]).toEqual([a, '1 Example Street']);
  });

  test('one account: what was made before signing in is theirs, and nothing moves, signing in, out and in again', async () => {
    const p = await phone(); await fill(p); await p.db.kvSet('achievements:local', { first: 1 }); const was = theirs(await all(p)); delete was.me;
    const same = async () => { const x = theirs(await all(p)); delete x.me; expect(x).toEqual({ ...was, 'table members': [] }); };
    const a = await up(p, 'c1'); await same(); expect([p.store.get().me.name, await p.db.kvGet(`achievements:${a}`, {}), p.change.accountTimes()]).toEqual(['Ada', { first: 1 }, 0]);
    await p.cloud.signOut(); await p.cloud.signIn(mail('c1'), pass); await same(); expect(p.change.accountTimes()).toBe(0);
    expect(await count(p, "SELECT COUNT(*) n FROM kv WHERE k LIKE 'kept:%'")).toBe(0);
    await p.cloud.signOut(); const b = await up(p, 'c2'); expect(await p.db.kvGet(`achievements:${b}`, {})).toEqual({}); // the first one's badges aren't the next one's too
  });

  test('a trip still to be worked through waits for its owner, and its stops and places are theirs', async () => {
    const p = await phone(), a = await up(p, 'd1'), t = await drive(p, []); await run(p, "UPDATE journeys SET status = 'pending', activity = 'walk' WHERE id = ?", t); await p.cloud.signOut(); await up(p, 'd2');
    await p.trips.processPending(); expect(await p.trips.processJourney(t)).toBe('pending'); expect(await count(p, "SELECT COUNT(*) n FROM journeys WHERE status = 'pending' AND user_id = ?", a)).toBe(1);
    const own = await drive(p, []); await run(p, "UPDATE journeys SET status = 'pending', activity = 'walk' WHERE id = ?", own); await p.trips.processPending(); expect(await count(p, "SELECT COUNT(*) n FROM journeys WHERE status = 'complete' AND id = ?", own)).toBe(1);
    await p.cloud.signOut(); await p.cloud.signIn(mail('d1'), pass); await p.trips.processPending(); expect(await count(p, "SELECT COUNT(*) n FROM journeys WHERE status = 'complete' AND id = ?", t)).toBe(1);
  });

  test('closed while signing in where somebody else was: their own name in the backup isn’t written over', async () => {
    const o = await phone(), b = await up(o, 'e2'); await o.boot.saveMe({ name: 'Bea', color: '#00ff00' }); await o.cloud.pushProfile();
    const p = await phone(); await up(p, 'e1'); await p.boot.saveMe({ name: 'Ada' }); await p.cloud.signOut(); await p.cloud.signIn(mail('e2'), pass);
    await p.db.kvSet('me', { id: b, name: '', color: '#FF5A5F', emoji: '🚗', shareHistory: true }); p.store.set({ me: (await p.db.kvGet('me', null))! }); await p.cloud.pushProfile();
    expect([p.store.get().me.name, (await fake.pool.query('select display_name from public.profiles where id = $1', [b])).rows[0].display_name]).toEqual(['Bea', 'Bea']);
  });
});
