/**
 * "Delete everything", and whatever was still under way as it was pressed: each save there is, held back on purpose until the
 * deletion is over, one at a time. Nothing of it comes back, and the next person's own saves do go in.
 * The app's real code against a local PostgreSQL with the real rules; made-up people and places.
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: { getPacks: async () => [], setProgressEventThrottle() {} } }));
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any, realFetch = g.fetch;
const { SETTINGS, NEWCOMERS, TABLES } = require('../../data/whose') as typeof import('../../data/whose');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

d('held back until everything is deleted', () => {
  let fake: FakeSupabase, n = 0;
  const storage = require('@react-native-async-storage/async-storage/jest/async-storage-mock').default ?? require('@react-native-async-storage/async-storage/jest/async-storage-mock');
  const app = () => { jest.resetModules(); return {
    cloud: require('../cloud') as typeof import('../cloud'), exp: require('../dataExport') as typeof import('../dataExport'), db: require('../../data/db') as typeof import('../../data/db'), store: (require('../../state/store') as typeof import('../../state/store')).store,
    stats: require('../stats') as typeof import('../stats'), sync: require('../sync') as typeof import('../sync'), boot: require('../bootstrap') as typeof import('../bootstrap'), map: require('../../state/mapState') as typeof import('../../state/mapState'),
    own: require('../ownPlaces') as typeof import('../ownPlaces'), pins: require('../pins') as typeof import('../pins'), geo: require('../geocode') as typeof import('../geocode'), safe: require('../photoSafety') as typeof import('../photoSafety'),
  }; };
  type P = ReturnType<typeof app>;
  const mail = (k: string) => `${k}@example.com`, pass = 'correct-horse-1';
  beforeAll(async () => { fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true }); });
  afterEach(() => { g.fetch = realFetch; });
  afterAll(async () => { await fake?.close(); });
  /** somebody signed in, with a trip and a road; `shared`: after somebody else */
  const phone = async (shared = false) => {
    require('expo-sqlite').__resetAll(); await storage.clear?.(); const p = app(); p.store.set({ me: { ...p.store.get().me, name: 'Test' }, onboarded: true }); await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
    if (shared) { await p.cloud.signUp(mail(`a${n}`), pass); await p.own.setOwnPlace('home', { lonlat: [1, 1], detail: 'First Street' }); await p.cloud.signOut(); }
    await p.cloud.signUp(mail(`b${n++}`), pass); const uid = p.store.get().me.id;
    await (await p.db.getDb()).runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, title, updated_at, synced) VALUES ('t', ?, 1, 2, 'complete', 'driver', 2000000, 'T', 1, 0)", uid);
    await p.sync.fullSync(); return { p, uid };
  };
  const rows = () => { const raw = g.__sqliteDbs.get('roadlesstravelled.db'), out: Record<string, unknown[]> = {}; for (const { name } of raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%'").all()) if (name !== 'kv') out[name] = raw.prepare(`SELECT * FROM ${name}`).all(); out.kv = raw.prepare('SELECT k, v FROM kv ORDER BY k').all(); return JSON.parse(JSON.stringify(out)); };
  const fresh = (k: string) => NEWCOMERS.some((x) => (x.endsWith(':') ? k.startsWith(x) : k === x));
  const other = (uid: string) => `x${uid.slice(1)}`;

  test.each([[false], [true]])('every setting and every table there is, with somebody else’s things on the phone: %s', async (shared) => {
    const { p, uid } = await phone(shared); await p.cloud.signOut(); await p.exp.deleteEverything(); const after = rows(), back: string[] = [], refused: string[] = [];
    const late = async (what: string, f: () => Promise<unknown>) => { await f().then(() => {}, () => refused.push(what)); };
    for (const k of Object.keys(SETTINGS)) for (const key of k.endsWith(':') || k.endsWith('_') ? [k + uid, `${k}138.6,-34.9`] : [k]) {
      const was = JSON.stringify(rows().kv); await late(key, () => p.db.kvSet(key, { user: uid })); if (JSON.stringify(rows().kv) !== was) back.push(key);
    }
    expect(back.filter((k) => !fresh(k))).toEqual([]);
    const db = await p.db.getDb();
    for (const t of Object.keys(TABLES)) if (t !== 'kv' && TABLES[t] !== 'phone' && after[t]) {
      const cols = await db.getAllAsync<{ name: string; type: string; notnull: number; pk: number; dflt_value: unknown }>(`PRAGMA table_info(${t})`), need = cols.filter((c) => c.pk || (c.notnull && c.dflt_value == null) || c.name === 'user_id');
      const sql = `INSERT OR REPLACE INTO ${t} (${need.map((c) => c.name).join(', ')}) VALUES (${need.map(() => '?').join(', ')})`, args = need.map((c) => (c.name === 'user_id' ? uid : /INT|REAL/.test(c.type) ? 1 : 'x'));
      await late(t, () => db.runAsync(sql, ...args)); await late(t, () => p.db.inTransaction(async () => { await db.runAsync(sql, ...args); })); await late(t, async () => (await p.db.getDbBeside()).runAsync(sql, ...args)); expect(refused.filter((x) => x === t)).toHaveLength(3);
    }
    const { kv, ...tables } = rows(), { kv: _, ...then } = after; expect(tables).toEqual(then);
    // somebody begins: theirs goes in; what names the one who left still doesn't, until they are back themselves
    p.db.newStart(); await p.own.setOwnPlace('home', { lonlat: [2, 2], detail: 'New Street' }); expect((await p.own.ownPlaces()).home?.detail).toBe('New Street');
    for (const [k, v] of [[`restored:${uid}`, true], [`achievements:${uid}`, { a: 1 }], ['home:area', { user: uid }], [`server:met:${uid}`, 'x']] as [string, unknown][]) await expect(p.db.kvSet(k, v)).rejects.toThrow('deleted');
    await p.db.kvSet(`restored:${other(uid)}`, true); expect(rows().kv.filter((r: any) => (r.k + r.v).includes(uid) && !fresh(r.k))).toEqual([]);
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await p.cloud.signIn(mail(`b${n - 1}`), pass); expect(await p.db.kvGet(`restored:${uid}`, false)).toBe(true);
  });

  /** The real ones, each stopped part of the way and let go once the deletion is over. */
  const hold = () => { let go!: () => void; const held = new Promise<void>((r) => { go = r; }); return { held, go }; };
  const answers = (what: RegExp, held: Promise<void>, seen: string[]) => { g.fetch = async (u: any, o: any) => { const url = String(u?.url ?? u), r = /127\.0\.0\.1|localhost/.test(url) ? await realFetch(u, o) : { ok: true, status: 200, json: async () => ({ address: { suburb: 'Example Bay', state: 'South Australia', country: 'Australia', country_code: 'au' } }) }; if (what.test(url)) { seen.push(url); await held; } return r; }; };
  const CASES: [string, (p: P, uid: string, held: Promise<void>, seen: string[]) => Promise<unknown>][] = [
    ['the profile, answered late (server:met:)', async (p, _u, held, seen) => { answers(/profiles/, held, seen); await p.boot.saveMe({ name: 'Renamed' }); }], // it sends the name without waiting
    ['a trip being sent (server:met:, and the trip’s row)', async (p, _u, held, seen) => { await (await p.db.getDb()).runAsync('UPDATE journeys SET synced = 0'); answers(/rest\/v1\/journeys/, held, seen); return p.sync.fullSync(); }],
    ['achievements, being worked out (achievements:)', async (p, _u, held, seen) => { const db = Object.getPrototypeOf(await p.db.getDb()), real = db.getFirstAsync.bind(db); db.getFirstAsync = async (sql: string, ...a: any[]) => { const r = await real(sql, ...a); if (String(a[0]).startsWith('achievements:')) { seen.push('x'); await held; } return r; }; return p.stats.checkAchievements(false).finally(() => { delete db.getFirstAsync; }); }],
    ['a restore from the backup (restored:, and its rows)', async (p, _u, held, seen) => { answers(/explored_pieces|journeys/, held, seen); return p.sync.fullSync({ restore: true }); }],
    ['the name of a suburb (geo:areas)', async (p, _u, held, seen) => { answers(/reverse/, held, seen); return p.geo.nearbyPlace([138.6, -34.9]); }],
    ['where the map was (mapView)', async (p, _u, held, seen) => { Object.assign(p.map.mapState, { center: [138.6, -34.9], zoom: 12 }); seen.push('x'); p.map.rememberView(); await held; await wait(2300); }],
    ['a place of one’s own, waiting its turn', async (p, _u, held, seen) => { seen.push('x'); await held; await p.own.setOwnPlace('home', { lonlat: [138.6, -34.9], detail: 'Old Street' }); }],
    ['a photo kept for later (photos:held)', async (p, _u, held, seen) => { seen.push('x'); await held; await p.safe.holdPhoto('old.jpg'); }],
    ['a board', async (p, _u, held, seen) => { seen.push('x'); await held; await p.pins.createBoard({ name: 'Old' }); }],
    ['their name and colour', async (p, uid, held, seen) => { seen.push('x'); const me = p.store.get().me; await held; await p.db.kvSet('me', { ...me, id: uid }); }],
  ];
  test.each(CASES)('%s', async (_name, start) => {
    const { p, uid } = await phone(), { held, go } = hold(), seen: string[] = [];
    const job = Promise.resolve(start(p, uid, held, seen)).catch(() => {}); for (let i = 0; i < 100 && !seen.length; i++) await wait(20); expect(seen.length).toBeGreaterThan(0);
    const all = g.fetch; g.fetch = realFetch; await p.cloud.signOut(); g.fetch = all;
    // work still holding the storage's own answer lets the deletion wait: it is let go as soon as nothing else can go on
    const gone = p.exp.deleteEverything(); await Promise.race([gone, wait(9000)]); await gone; await wait(50); const after = rows();
    go(); await job; await wait(200); expect(rows()).toEqual(after); expect(JSON.stringify(after.kv)).not.toContain(uid);
  });

  test('she signs out and deletes everything, then somebody of her family signs in: the family and her shared roads arrive; and what was hers still can’t', async () => {
    const { p, uid: ann } = await phone(); const db = () => p.db.getDb(), road = "INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, synced) VALUES (?, 'r-1', 7, 0, 138.6, -34.9, 138.61, -34.9, 50, 1, 1, 0)";
    await (await db()).runAsync(road, ann); await p.sync.fullSync(); await p.cloud.createFamily('Family', true); const code = p.store.get().cloud.inviteCode!; await p.cloud.signOut();
    await p.cloud.signUp(mail(`bea${n}`), pass); await p.cloud.joinFamily(code, true); await p.cloud.signOut(); await p.cloud.signIn(mail(`b${n - 1}`), pass); await p.cloud.signOut();
    await p.exp.deleteEverything(); await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await p.cloud.signIn(mail(`bea${n}`), pass); await p.sync.fullSync();
    const shared = async () => [(await (await db()).getAllAsync<any>('SELECT user_id FROM members')).map((x) => x.user_id).includes(ann), (await (await db()).getAllAsync('SELECT * FROM explored WHERE user_id = ?', ann)).length, p.store.get().members.length, p.store.get().cloud.error];
    expect(await shared()).toEqual([true, 1, 2, null]);
    // handed on and back again, with her in the family list that is put away
    await p.cloud.signOut(); await p.cloud.signUp(mail(`cy${n}`), pass); await p.cloud.signOut(); await p.cloud.signIn(mail(`bea${n}`), pass); await p.sync.fullSync(); expect(await shared()).toEqual([true, 1, 2, null]);
    for (const [k, v] of [[`achievements:${ann}`, { a: 1 }], ['me', { id: ann }], ['home:area', { user: ann }], ['me:picture', { [ann]: { use: 'photo' } }]] as [string, unknown][]) await expect(p.db.kvSet(k, v)).rejects.toThrow('deleted');
    await expect((await db()).runAsync(road.replace('r-1', 'r-2'), ann)).rejects.toThrow('deleted'); await expect((await db()).runAsync("INSERT INTO challenges (id, user_id, kind, spec, started_at) VALUES ('c', ?, 'x', '{}', 1)", ann)).rejects.toThrow('deleted');
  });

  test('an answer asked for before the deletion is never passed on, even once somebody new has begun', async () => {
    const { p } = await phone(), { held, go } = hold(), ask = p.db.onlyNew(async () => { await held; return 'theirs'; }), old = ask(); await p.cloud.signOut(); await p.exp.deleteEverything(); p.db.newStart(); go(); await expect(old).rejects.toThrow('deleted');
    expect(await p.db.onlyNew(async () => 'mine')()).toBe('mine');
  });
});
