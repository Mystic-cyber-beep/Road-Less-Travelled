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


  const { LEAVES, settingsOf, tablesOf } = require('../../data/whose') as typeof import('../../data/whose');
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
    await p.boot.saveMe({ name: 'Ada', color: '#123456', emoji: '🐨' }); await p.cloud.pushProfile(); await p.own.setOwnPlace('home', { lonlat: [138.5123456789012, -34.9], detail: '1 Example Street' });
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
    await p.cloud.signOut(); const names = [...LEAVES.one, 'table members'], but = (x: Record<string, unknown>) => Object.fromEntries(Object.entries(x).filter(([k]) => !names.includes(k)));
    expect(but(theirs(await all(p)))).toEqual(but(was)); // signed out: nobody else yet, and only what names their places and people is put away (leftPlaces.test.ts)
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
    (db as any).runAsync = async () => { throw new Error('closed'); }; await expect(p.cloud.signIn(mail('b1'), pass)).rejects.toThrow('closed'); (db as any).runAsync = real; await p.cloud.initCloud(); expect(p.store.get().cloud.signedIn).toBe(false); await p.cloud.signIn(mail('b1'), pass); // nothing moved, so nobody is signed in: once more does it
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
    const p = await phone(); await fill(p); await p.db.kvSet('achievements:local', { first: 1 }); const now = async () => { const x = theirs(await all(p)); delete x.me; for (const t of ['table pins', 'table pin_boards']) x[t] = (x[t] as any[]).map(({ user_id, ...r }) => r); return x; }, was = await now(); // (whose they are is said on them now)
    const same = async () => { const x = await now(); expect(x).toEqual({ ...was, 'table members': [] }); };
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

  const FS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy'), shots = `${FS.documentDirectory}photos/`;
  const photo = async (name: string) => { await FS.writeAsStringAsync(shots + name, 'x'); return JSON.stringify([{ local: shots + name, remote: null }]); };
  const there = async (name: string) => (await FS.getInfoAsync(shots + name)).exists;
  /** the first person: all of it, a photo of each kind, a road and a deletion not sent yet; then somebody else signs in */
  const first = async (p: P, k: string) => {
    const uid = await up(p, k), t = await fill(p); await run(p, 'UPDATE journeys SET photos = ? WHERE id = ?', await photo(`${k}-trip.jpg`), t);
    await run(p, "INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, created_at, updated_at) VALUES (?, ?, 'Spot', 'beach', 1, 1, 1, ?, 1, 1)", `${k}-spot`, uid, await photo(`${k}-spot.jpg`));
    await photo(`${k}-film.mp4`); await run(p, "INSERT INTO trip_media (id, board_id, event_id, ord, kind, file, imported_at) VALUES ('m', ?, 'e', 1, 'video', ?, 1)", `journey:${t}`, `${k}-film.mp4`);
    await photo(`${k}-me.jpg`); await p.db.kvSet('me:picture', { [uid]: { use: 'photo', photo: `${k}-me.jpg` } }); await p.db.kvSet(`startGap:${t}`, 5); await p.db.kvSet(`placeref:${k}-spot`, { id: 'q' });
    offline = true; await drive(p, [`${k}-1`, `${k}-2`]); await run(p, "INSERT INTO pending_deletes (kind, id, owners) VALUES ('piece', ?, ?)", `${k}-gone`, `|${uid}|`); const was = theirs(await all(p)); await p.cloud.signOut(); offline = false;
    return { uid, t, was };
  };
  const names = (k: string) => ['trip.jpg', 'spot.jpg', 'film.mp4', 'me.jpg'].map((x) => `${k}-${x}`);
  const rowsOf = async (p: P, uid: string) => { const db = await p.db.getDb(), o: unknown[] = []; for (const t of ['journeys', 'discoveries']) o.push(await db.getAllAsync(`SELECT * FROM ${t} WHERE user_id = ? ORDER BY id`, uid)); for (const t of ['points', 'journey_pieces']) o.push(await db.getAllAsync(`SELECT * FROM ${t} WHERE journey_id IN (SELECT id FROM journeys WHERE user_id = ?) ORDER BY 1, 2`, uid)); o.push(await db.getAllAsync("SELECT * FROM explored WHERE user_id = ? ORDER BY piece_id", `kept:${uid}`)); return o; };
  const noFamily = (x: Record<string, unknown>) => { const y = { ...x }; for (const k of ['table members', 'community:test:v1', 'spotlight:test:v1', 'pins:shared:test:v1', 'community:test:seeded', 'live:kept', 'me']) delete y[k]; return y; };

  test.each([['the account', true], ['all data, signed out', false]])('deleting %s takes that person’s own, and the other’s is all there when they are back', async (_what, signedIn) => {
    const k = signedIn ? 'f' : 'g', p = await phone(), a = await first(p, `${k}1`), kept0 = await rowsOf(p, a.uid);
    const b = await up(p, `${k}2`), own = await fill(p); await run(p, 'UPDATE journeys SET photos = ? WHERE id = ?', await photo(`${k}2-trip.jpg`), own); const others = await rowsOf(p, a.uid); expect((others[4] as unknown[]).length).toBeGreaterThan(0); expect(others.slice(0, 4)).toEqual(kept0.slice(0, 4));
    await p.db.kvSet('near:b:138,-34', 1); await p.db.kvSet('palette', 'earth'); await run(p, "INSERT INTO pending_deletes (kind, id, owners) VALUES ('piece', 'both', ?)", `|${a.uid}|${b}|`); if (!signedIn) await p.cloud.signOut();
    const auto = require('../autoTrack') as typeof import('../autoTrack'); await auto.enableAutoTrack('drives').catch(() => {}); p.store.set({ autoTrack: { enabled: true, walks: true, pausedUntil: null } as any });
    await p.exp.deleteEverything(); expect(auto.isAutoActive()).toBe(false); expect(p.store.get().autoTrack.enabled).toBe(false); expect(!!p.store.get().autoTrack.walks).toBe(false); /* walks that came along with drives are 'never asked' again, which is off */ expect(await p.db.kvGet('autoTrack', null)).toBeNull(); // nobody is followed who just left
    expect(await server('select count(*) n from auth.users where id = $1', b)).toBe(signedIn ? 0 : 1);
    expect(await rowsOf(p, a.uid)).toEqual(others); expect(await rowsOf(p, b)).toEqual([[], [], [], [], []]); expect(await count(p, "SELECT COUNT(*) n FROM explored WHERE user_id NOT LIKE 'kept:%'")).toBe(0);
    for (const f of names(`${k}1`)) expect([f, await there(f)]).toEqual([f, true]); expect(await there(`${k}2-trip.jpg`)).toBe(false);
    expect(Object.keys(theirs(await all(p))).filter((x) => !x.startsWith('table '))).toEqual([]); expect([await p.db.kvGet('near:b:138,-34', null), await p.db.kvGet('palette', null), await p.db.kvGet(`startGap:${a.t}`, null), await p.db.kvGet(`placeref:${k}1-spot`, null)]).toEqual([null, 'earth', 5, { id: 'q' }]);
    expect(await (await p.db.getDb()).getAllAsync("SELECT k, v FROM kv WHERE k LIKE '%' || ? || '%' OR v LIKE '%' || ? || '%'", b, b)).toEqual([]); expect(await count(p, 'SELECT COUNT(*) n FROM pending_deletes WHERE owners LIKE ?', `%${b}%`)).toBe(0);
    expect(await count(p, "SELECT COUNT(*) n FROM pending_deletes WHERE id IN (?, 'both') AND owners = ?", `${k}1-gone`, `|${a.uid}|`)).toBe(2);
    expect(p.store.get().me.id).toBe('local'); p.db.newStart(); await p.own.setOwnPlace('home', { lonlat: [2, 2], detail: 'Nobody’s' }); // somebody looks round before signing in
    await p.cloud.signIn(mail(`${k}1`), pass); offline = true;
    expect(noFamily(theirs(await all(p)))).toEqual(noFamily(a.was)); expect(p.store.get().me).toMatchObject({ id: a.uid, name: 'Ada' }); expect(await lit(p, `${k}1-`)).toBe(2); expect((await p.own.ownPlaces()).home?.detail).toBe('1 Example Street'); expect(await count(p, "SELECT COUNT(*) n FROM kv WHERE k LIKE 'kept:%' OR v LIKE '%Nobody%'")).toBe(0); // nothing put away where nobody can see it
    offline = false; await p.sync.fullSync(); expect(await kept(`${k}1-`, a.uid)).toBe(2);
  });

  test('a backup still running as everything is deleted writes nothing down after it', async () => {
    const p = await phone(), b = await up(p, 'n1'); await drive(p, ['n1-1']); await p.sync.fullSync(); const f0 = g.fetch; g.fetch = async (u: any, o: any) => { if (/profiles|explored_pieces/.test(String(u?.url ?? u))) await new Promise((r) => setTimeout(r, 400)); return f0(u, o); };
    p.sync.fullSync({ restore: true }).catch(() => {}); await new Promise((r) => setTimeout(r, 100)); await p.cloud.signOut(); await p.exp.deleteEverything(); g.fetch = f0; await new Promise((r) => setTimeout(r, 1500));
    expect(await count(p, "SELECT COUNT(*) n FROM kv WHERE k LIKE '%' || ? || '%'", b)).toBe(0); await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await p.cloud.signIn(mail('n1'), pass); await p.sync.fullSync(); expect(await lit(p, 'n1-')).toBe(1);
  });

  test('closed at any moment of deleting: nothing of the other’s is gone, and doing it again finishes it', async () => {
    const p = await phone(), a = await first(p, 'h1'); await up(p, 'h2'); await fill(p); await p.cloud.signOut();
    // the storage itself, beneath what db.ts gives out: a deletion has it alone (data/deleting.ts)
    const db = Object.getPrototypeOf(await p.db.getDb()), real = db.runAsync.bind(db), others = await rowsOf(p, a.uid), rest = (x: string) => !x.startsWith('auto'), before = await all(p, rest); let tried = 0;
    for (let at = 0; ; at++) {
      let k = 0; (db as any).runAsync = async (...x: any[]) => { if (k++ >= at) throw new Error('closed'); return (real as any)(...x); };
      const failed = await p.exp.deleteEverything().then(() => false, (e) => /closed/.test(String(e))); (db as any).runAsync = real; if (!failed) break;
      tried++; expect(await all(p, rest)).toEqual(before); for (const f of names('h1')) expect(await there(f)).toBe(true);
    }
    expect(tried).toBeGreaterThan(15); expect(await rowsOf(p, a.uid)).toEqual(others);
  });

  test('one account, or a family’s copies only: everything goes, as before', async () => {
    const p = await phone(); await up(p, 'i1'); await fill(p); await run(p, "INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, synced) VALUES ('rel', 'r-1', 1, 0, 1, 1, 1, 1, 1, 0, 0, 1)"); await photo('i1.jpg'); await p.db.kvSet('palette', 'earth');
    const { somebodyElses } = require('../../data/accountThings') as typeof import('../../data/accountThings'); expect(await somebodyElses(await p.db.getDb(), p.store.get().me.id)).toBe(false);
    await p.exp.deleteEverything(); const left = await all(p); expect(Object.keys(left).filter((x) => !x.startsWith('table ') && x !== 'theme')).toEqual([]); expect([left['table explored'], left['table journeys'], await there('i1.jpg')]).toEqual([[], [], false]);
  });

  test('a link to somebody else’s trip, walk or place shows nothing; one’s own is there', async () => {
    const p = await phone(), a = await first(p, 'j1'), small = require('../smallSteps') as typeof import('../smallSteps'); await run(p, "UPDATE journeys SET activity = 'walk' WHERE id = ?", a.t);
    expect([(await p.journal.myJourney(a.t))?.id, (await small.closeUp(a.t))?.id, (await p.disc.getDiscovery('j1-spot'))?.id]).toEqual([a.t, a.t, 'j1-spot']); // signed out: still theirs
    await up(p, 'j2'); expect([await p.journal.myJourney(a.t), await small.closeUp(a.t), await p.disc.getDiscovery('j1-spot')]).toEqual([null, null, null]);
    const own = await drive(p, []); expect((await p.journal.myJourney(own))?.id).toBe(own);
  });

  test('deleting while a trip the other began is still being recorded: theirs is saved, not thrown away', async () => {
    const p = await phone(), a = await up(p, 'k1'), id = p.db.uuid(), at = Date.now() - 60_000; await run(p, "INSERT INTO journeys (id, user_id, started_at, status, role, updated_at) VALUES (?, ?, ?, 'recording', 'driver', ?)", id, a, at, at); await run(p, 'INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 0, ?, 1, 1)', id, at + 5);
    const rec = { journeyId: id, state: 'recording', startedAt: at, seg: 0 }; await p.db.kvSet('recording', rec); p.store.set({ recording: rec as any }); await p.cloud.signOut(); await up(p, 'k2');
    await p.exp.deleteAllJourneys(); expect(p.store.get().recording).toBeNull(); expect(await count(p, "SELECT COUNT(*) n FROM journeys WHERE id = ? AND status = 'processing' AND ended_at IS NOT NULL", id)).toBe(1); expect(await count(p, 'SELECT COUNT(*) n FROM points WHERE journey_id = ?', id)).toBe(1);
  });

  test('only the question for the second person’s name fails as they sign in: the name in their backup isn’t written over', async () => {
    const o = await phone(), b = await up(o, 'l2'); await o.boot.saveMe({ name: 'Bea', color: '#111111' }); await o.cloud.pushProfile(); const p = await phone(); await up(p, 'l1'); await p.cloud.signOut();
    const f0 = g.fetch; g.fetch = async (u: any, x: any) => { if (/profiles\?select/.test(String(u?.url ?? u)) && (x?.method ?? 'GET') === 'GET') throw new Error('Network request failed'); return f0(u, x); };
    p.cloud.PROFILE_WAITS.fill(5); await expect(p.cloud.signIn(mail('l2'), pass)).rejects.toThrow('Nothing was changed'); g.fetch = f0; await p.sync.fullSync(); expect(p.store.get().me.name).toBe('Test'); await p.cloud.signIn(mail('l2'), pass); expect((await fake.pool.query('select display_name, color from public.profiles where id = $1', [b])).rows[0]).toEqual({ display_name: 'Bea', color: '#111111' }); expect(p.store.get().me.name).toBe('Bea');
  });

  test('signing in with another account than the one before says so once; a first sign-in, or the same again, says nothing', async () => {
    const p = await phone(), said = () => { const t = JSON.stringify(p.store.get().toast ?? null); p.store.set({ toast: null } as any); return /What was saved here under another account stays with that account\./.test(t); };
    await up(p, 'm1'); expect(said()).toBe(false); await p.cloud.signOut(); await p.cloud.signIn(mail('m1'), pass); expect(said()).toBe(false); await p.cloud.signOut(); await up(p, 'm2'); expect(said()).toBe(true); await p.cloud.initCloud(); expect(said()).toBe(false);
  });

  test('the new look: what one person has looked at, been shown, approved or marked Work says nothing to the next', async () => {
    const p = await phone(); await up(p, 'q1'); const light = require('../tripLight') as typeof import('../tripLight'), un = require('../unlit') as typeof import('../unlit');
    const w = await drive(p, []); await run(p, "UPDATE journeys SET purpose = 'work' WHERE id = ?", w); const J = require('../journal') as typeof import('../journal'), usesWork = (require('../../core/purpose') as any).usesWork; expect(usesWork(await J.settleWork({}))).toBe(true);
    await p.work.keepAddress('boss@example.com'); p.work.approve({} as any, 'work' as any, 'k'); await p.db.kvSet('social:test:v1', { mine: 1 }); await p.db.kvSet('tripLight', { seen: ['x'] }); await p.db.kvSet('unlit', { no: 'today' });
    await p.cloud.signOut(); await up(p, 'q2'); expect([p.work.approvedReport(), await p.work.addresses(), usesWork(p.store.get().purposePrefs), usesWork(await J.settleWork({}))]).toEqual([null, [], false, false]);
    for (const k of ['social:test:v1', 'tripLight', 'unlit', 'work:addresses', 'home:area', 'feed:seen:v1']) expect([k, await p.db.kvGet(k, null)]).toEqual([k, null]);
    expect(un.shownNow()).toBeNull(); expect(await light.lightDue()).toBeNull();
    await p.cloud.signOut(); await p.cloud.signIn(mail('q1'), pass); expect([await p.work.addresses(), usesWork(p.store.get().purposePrefs), await p.db.kvGet('tripLight', null)]).toEqual([['boss@example.com'], true, { seen: ['x'] }]);
  });

  test('what Discover kept to open with is theirs, also when it was still being saved as somebody else signed in', async () => {
    const p = await phone(), a = await up(p, 'dl1'), D = require('../discoverMap') as typeof import('../discoverMap'), spots = [{ id: 'x', lonlat: [138.18, -35.52], place: PLACE, how: '', why: '' }] as any, HERE = [138.2, -35.5] as [number, number];
    await D.keepSpots(HERE, spots); const was = await p.db.kvGet<any>('discover:last', null); expect(was.spots).toHaveLength(1);
    await p.cloud.signOut(); await up(p, 'dl2'); expect(await p.db.kvGet('discover:last', null)).toBeNull();
    const now = p.store.get().me; p.store.set({ me: { ...now, id: a } }); const late = D.keepSpots([1, 1], spots); p.store.set({ me: now }); await late; // begun as the first person's
    expect(await p.db.kvGet('discover:last', null)).toBeNull(); await p.cloud.signOut(); await p.cloud.signIn(mail('dl1'), pass); expect(await p.db.kvGet('discover:last', null)).toMatchObject({ from: [1, 1] });
  });

  test('typed hours, client names, work hours forms and the work calendar are one person’s: not seen, exported, joined or deleted by the other', async () => {
    const F = require('../../core/workForm') as typeof import('../../core/workForm'), at = (h: number) => Date.UTC(2027, 1, 3, h), NOW = Date.UTC(2027, 1, 5), KEYS = ['work:report', 'work:forms', 'work:calendar'];
    const works = async (p: P, who: string, business: string) => {
      const forms = require('../workForms') as typeof import('../workForms'), cal = require('../workCalendar') as typeof import('../workCalendar'), f = { ...F.newForm('support', `form-${who}-0001`, '2027-02-01'), business };
      await p.work.saveShift({ start: at(0), end: at(6), breakMs: 0 }, NOW); await p.work.saveClient({ who, start: at(1), end: at(3) }, undefined, NOW); await p.work.setTravelWay({ by: 'km' }, who);
      await forms.saveForm(f); await forms.saveAnswers(f.id, { 'text:employee number': `${who}-417` }); await cal.readFrom([`cal-${who}`]); await cal.addToCheck([{ key: `k-${who}`, who, start: at(8), end: at(9) }]);
    };
    const has = (p: P) => Promise.all(KEYS.map((k) => p.db.kvGet<unknown>(k, null)));
    const p = await phone(); await up(p, 'w1'); await works(p, 'QUILL', 'Bluegum'); const first = await has(p); expect(first.every(Boolean)).toBe(true);
    await p.cloud.signOut(); await up(p, 'w2'); expect(await has(p)).toEqual([null, null, null]); expect(JSON.stringify((await p.exp.exportData()).data)).not.toMatch(/QUILL|Bluegum/);
    await works(p, 'WREN', 'Ridge'); const second = await has(p); expect(JSON.stringify(second)).not.toMatch(/QUILL|Bluegum/); expect((await p.work.reportPrefs()).clientNumbers).toMatchObject({ of: { WREN: 1 }, to: 1 });
    const file = JSON.parse(JSON.stringify((await p.exp.exportData()).data)); expect(JSON.stringify(file)).toMatch(/WREN-417/); expect(JSON.stringify(file)).not.toMatch(/QUILL|Bluegum|cal-WREN/); // the calendar's own ids are in no file
    const D = p.work.DIR, X = require('expo-file-system/legacy'), copy = async () => { await X.makeDirectoryAsync(D, { intermediates: true }); await X.writeAsStringAsync(`${D}WREN.csv`, 'WREN'); }; await copy(); p.work.approve({} as any, 'week' as any, 'k');
    // the second one deletes everything of theirs: the first one's is untouched, and theirs is nowhere
    await p.exp.deleteEverything(); p.db.newStart(); expect(await has(p)).toEqual([null, null, null]); const db = await p.db.getDb(), left = JSON.stringify(await db.getAllAsync('SELECT * FROM kv')); expect(left).not.toMatch(/WREN|Ridge/); expect(left).toMatch(/QUILL/);
    expect([(await X.getInfoAsync(D)).exists, p.work.approvedReport()]).toEqual([false, null]); for (const f of [p.work.forgetWorkHours, p.exp.deleteAllJourneys]) { await copy(); await f(); expect((await X.getInfoAsync(D)).exists).toBe(false); } // nor in the last copy made for sharing
    expect(JSON.stringify(await db.getAllAsync('SELECT * FROM kv'))).toMatch(/QUILL/); // also with only the hours, or only the trips, deleted
    // made since by nobody signed in, then the first is back: both are there, each client with a number of their own
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await works(p, 'HERON', 'Harbour'); await p.work.changePrefs((x) => ({ ...x, initials: true })); await p.cloud.signIn(mail('w1'), pass);
    const r = await p.work.reportPrefs(), k = await (require('../workForms') as typeof import('../workForms')).keptForms(), C = require('../../core/workReport') as typeof import('../../core/workReport');
    expect(r.clients!.map((c) => c.who).sort()).toEqual(['HERON', 'QUILL']); expect(r.shifts).toHaveLength(1); expect(r.initials).toBeUndefined(); expect([...C.clientNumbers(r)]).toEqual([['QUILL', 'Client 1'], ['HERON', 'Client 2']]);
    expect(k.forms.map((x) => x.form.business).sort()).toEqual(['Bluegum', 'Harbour']); expect(Object.values(k.answers).map((x) => x['text:employee number']).sort()).toEqual(['HERON-417', 'QUILL-417']);
    // the second one's file, opened by its owner on a phone of their own, brings it all back
    const q = await phone(); await q.imp.importBackup(file); const back = await q.work.reportPrefs(); expect([back.clients!.map((c) => c.who), back.shifts!.length, back.clientNumbers!.of]).toEqual([['WREN'], 1, { WREN: 1 }]); expect(JSON.stringify(await q.db.kvGet('work:forms', null))).toMatch(/Ridge.*WREN-417/);
    // and on a phone only one person has used, deleting everything takes it all too
    await q.exp.deleteEverything(); expect(await has(q)).toEqual([null, null, null]);
  });

  test('back on a phone they have used, with no work report of their own: what was chosen while signed out changes no report of theirs; at a true first sign-in it stays', async () => {
    const CHOSE = { initials: true, places: 'names', noClients: true, shared: 'each', homePaid: 'yes', travelPaid: { by: 'km' }, name: 'Ada', shifts: [{ id: 's', start: 1, end: 2, breakMs: 0, entered: 1 }] } as any, cal = () => require('../workCalendar') as typeof import('../workCalendar');
    const X = require('expo-file-system/legacy'), copy = async (p: P) => { await X.makeDirectoryAsync(p.work.DIR, { intermediates: true }); await X.writeAsStringAsync(`${p.work.DIR}a.csv`, 'x'); }, there = async (p: P) => (await X.getInfoAsync(p.work.DIR)).exists;
    const p = await phone(); await p.work.changePrefs((x) => ({ ...x, ...CHOSE })); await up(p, 'v1'); expect(await p.work.reportPrefs()).toMatchObject(CHOSE); // only they have used it
    await p.exp.deleteEverything(); await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await up(p, 'v2'); await p.own.setOwnPlace('home', { lonlat: [1, 1], detail: 'A Road' }); await copy(p); await p.cloud.signOut();
    await up(p, 'v3'); expect(await there(p)).toBe(false); await p.exp.deleteEverything(); // the last copy isn't the next person's
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); p.db.newStart(); await p.work.changePrefs((x) => ({ ...x, ...CHOSE })); await cal().readFrom(['c']); await cal().writeTo('c'); await cal().addToCheck([{ key: 'k', who: 'AB', start: 1, end: 2 }]);
    await p.cloud.signIn(mail('v2'), pass); const r = await p.work.reportPrefs(); expect(r).toMatchObject({ name: 'Ada', shifts: CHOSE.shifts }); for (const k of ['initials', 'places', 'noClients', 'shared', 'homePaid', 'travelPaid'] as const) expect([k, r[k]]).toEqual([k, undefined]);
    expect(await cal().calendarPrefs()).toMatchObject({ read: [], write: null, check: [{ who: 'AB' }] });
  });

  test('deleting everything turns work off in memory too: the next new account doesn’t start with it on', async () => {
    const p = await phone(); await up(p, 's1'); await p.cloud.signOut(); await up(p, 's2'); const C = require('../../core/purpose') as typeof import('../../core/purpose'), J = require('../journal') as typeof import('../journal');
    await J.savePurposePrefs({ work: true, defaultPurpose: 'work', colors: { work: '#123456' } } as any); expect([C.usesWork(p.store.get().purposePrefs), C.PURPOSES.work.color]).toEqual([true, '#123456']); const on = C.PURPOSES.work.label;
    await p.exp.deleteEverything(); const off = () => { expect(p.store.get().purposePrefs).toEqual({ workPrivate: true }); expect(C.PURPOSES.work.label).not.toBe(on); expect(C.PURPOSES.work.color).not.toBe('#123456'); }; off();
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await p.cloud.signUp(mail('s3'), pass); off();
  });

  test('deleting everything of one person’s: originals kept beside their photos go, the other’s stay', async () => {
    const F = require('expo-file-system/legacy'), p = await phone(); await up(p, 'r1'); const dir = `${F.documentDirectory}photos-before/`; await F.makeDirectoryAsync(dir, { intermediates: true }); for (const x of ['r1.jpg', 'on-r1.jpg', 'r2.jpg', 'on-r2.jpg']) await F.writeAsStringAsync(dir + x, 'AAAA', { encoding: 'base64' });
    const own = async (x: string) => { const t = await drive(p, []); await run(p, 'UPDATE journeys SET photos = ? WHERE id = ?', JSON.stringify([{ local: `${F.documentDirectory}photos/${x}` }]), t); }; await own('r1.jpg'); await p.cloud.signOut(); await up(p, 'r2'); await own('r2.jpg');
    await p.exp.deleteEverything(); expect((await F.readDirectoryAsync(dir)).sort()).toEqual(['on-r1.jpg', 'r1.jpg']);
  });
});
