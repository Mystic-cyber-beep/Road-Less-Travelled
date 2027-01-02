/**
 * The private live test: the real app code with two servers at once, the family's (real schema) and the
 * separate test one (exactly what supabase/livetest/order.sh sets up). Every request either phone makes is
 * written down, so "only sharing goes there, and nothing about sharing goes here" is checked, not assumed.
 * Made-up people and places. Needs PostgreSQL (RLT_PG_HOST).
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';
import { memberLine } from '../../core/live';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const m = (globalThis as any).__phoneStorage as Map<string, string>;
  return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
});

const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any;
const REF = 'abcdefghijklmnopqrst', TEST = `https://${REF}.supabase.co`, KEY = `x.${Buffer.from(JSON.stringify({ role: 'anon', ref: REF })).toString('base64url')}.y`;
const FAMILY = require('../../config/server').BUILT_IN_SERVER.url as string;
const realFetch = g.fetch, realNow = Date.now.bind(Date);
let ahead = 0, airplane = false;
let log: { to: 'test' | 'family'; path: string; auth: string; body: string }[] = [];

interface Disk { sqlite: Map<string, any>; storage: Map<string, string> }
async function boot(disk: Disk, on = true) {
  g.__sqliteDbs = disk.sqlite; g.__phoneStorage = disk.storage;
  if (on) Object.assign(process.env, { EXPO_PUBLIC_LIVE_TEST_URL: TEST, EXPO_PUBLIC_LIVE_TEST_KEY: KEY });
  else { delete process.env.EXPO_PUBLIC_LIVE_TEST_URL; delete process.env.EXPO_PUBLIC_LIVE_TEST_KEY; }
  jest.resetModules();
  const p = {
    disk, db: require('../../data/db') as typeof import('../../data/db'), store: require('../../state/store') as typeof import('../../state/store'),
    cloud: require('../cloud') as typeof import('../cloud'), sync: require('../sync') as typeof import('../sync'), live: require('../live') as typeof import('../live'), server: require('../liveServer') as typeof import('../liveServer'),
  };
  await p.db.getDb();
  const me = await p.db.kvGet<any>('me', null);
  if (me) p.store.store.set({ me });
  await p.cloud.initCloud();
  await p.live.loadLive();
  return p;
}
type Phone = Awaited<ReturnType<typeof boot>>;
(globalThis as any).__silent = true; // what the recorder hands over is looked at here; that the phone is asked too: liveFirstSpot.test.ts
const fix = (lat: number, lon: number) => ({ timestamp: Date.now(), coords: { latitude: lat, longitude: lon, accuracy: 6, speed: 15, heading: 90, altitude: null, altitudeAccuracy: null } }) as any;
async function drive(p: Phone, lat: number) {
  const before = p.live.liveState().sentAt; ahead += 9000;
  p.live.onRecordedFixes([fix(lat, 138.6)]);
  const t = realNow(); while (p.live.liveState().sentAt === before) { if (realNow() - t > 5000) throw new Error('not sent'); await new Promise((r) => setTimeout(r, 20)); }
}
const see = async (p: Phone, id: string) => { await p.live.refreshLiveSessions(); return p.live.liveState().sessions.find((s) => s.id === id) ?? null; };
const them = (s: any) => s?.members.find((m: any) => !m.me);
const problem = async (p: Promise<any>) => { try { await p; return 'no error'; } catch (e: any) { return String(e.message); } };

d('live sharing on its own test server', () => {
  let family: FakeSupabase, test_: FakeSupabase, one: Phone, two: Phone;
  const count = async (sql: string) => Number((await test_.pool.query(sql)).rows[0].n);
  const journeys = async (p: Phone) => (await (await p.db.getDb()).getAllAsync<any>('SELECT id, route, distance_m FROM journeys ORDER BY id'));
  beforeAll(async () => {
    Date.now = () => realNow() + ahead;
    const at = { host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' };
    family = await startFakeSupabase(at); test_ = await startFakeSupabase(at, { livetest: true });
    g.fetch = async (input: any, init: any) => {
      if (airplane) throw new TypeError('Network request failed');
      const url = String(input?.url ?? input), to = url.startsWith(TEST) ? 'test' as const : 'family' as const;
      if (to === 'family' && !url.startsWith(FAMILY)) throw new Error(`unexpected address ${url}`);
      log.push({ to, path: new URL(url).pathname, auth: new Headers(init?.headers).get('authorization') ?? '', body: String(init?.body ?? '') });
      return realFetch(url.replace(to === 'test' ? TEST : FAMILY, to === 'test' ? test_.url : family.url), init);
    };
    // the testers are made by hand on the server, not by the app
    for (const n of ['tester-one', 'tester-two', 'tester-three']) await realFetch(`${test_.url}/auth/v1/signup`, { method: 'POST', headers: { apikey: 'x', 'content-type': 'application/json' }, body: JSON.stringify({ email: `${n}@example.com`, password: 'made-up-password' }) });
    const person = async (name: string, i: number) => {
      const p = await boot({ sqlite: new Map(), storage: new Map() });
      p.store.store.set({ me: { ...p.store.store.get().me, name }, onboarded: true });
      await (await p.db.getDb()).runAsync(`INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, places, route, updated_at, synced) VALUES (?, 'local', 1, 2, 'complete', 'driver', 1234, 0, 0, 'SECRET-TRIP', '[]', '["SECRET-ROUTE"]', 1, 0)`, `trip-${i}`);
      await p.cloud.signUp(`family${i}@example.com`, 'correct-horse-1'); // their real account and backup
      return p;
    };
    one = await person('Real Name A', 1); two = await person('Real Name B', 2);
  });
  afterAll(async () => { g.fetch = realFetch; Date.now = realNow; airplane = false; delete process.env.EXPO_PUBLIC_LIVE_TEST_URL; delete process.env.EXPO_PUBLIC_LIVE_TEST_KEY; await family?.close(); await test_?.close(); });

  test('signed in to the family server is not signed in to the test, and nothing is shared or pretended', async () => {
    expect(one.store.store.get().cloud.signedIn).toBe(true);
    expect(log.some((l) => l.to === 'family' && /\/rest\/v1\/journeys/.test(l.path))).toBe(true); // the usual backup goes on as before
    expect(log.filter((l) => l.to === 'test')).toEqual([]);
    expect(await one.live.checkLive(true)).toBe('preview');
    expect(await problem(one.live.createSession({ kind: 'share', minutes: 60 }))).toBe('live_signed_out');
    expect(one.live.liveProblem(await problem(one.live.signInTester('tester-one', 'wrong')))).toMatch(/isn’t right/);
    expect(one.live.liveState().tester).toBeNull();
    for (const [p, n] of [[one, 'Tester one'], [two, 'tester-two ']] as const) { await p.live.signInTester(n, 'made-up-password'); expect(p.live.liveState().mode).toBe('server'); await p.live.confirmAdult(); }
    expect(one.live.liveState().tester).toBe('Tester one');
  });

  test('share, see, go stale, stop: and the position is gone', async () => {
    const id = await one.live.createSession({ kind: 'share', minutes: 720 });
    expect(one.live.liveState().sessions[0].maxEndsAt - Date.now()).toBeLessThanOrEqual(2 * 3600_000 + 5000);
    const code = one.live.liveState().codes[id];
    await drive(one, -34.9);
    expect(await see(two, id)).toBeNull(); // not invited yet
    await two.live.joinInvite(code);
    expect(them(await see(two, id))).toMatchObject({ name: 'Tester one', pos: { lat: -34.9 } });
    const three = await boot({ sqlite: new Map(), storage: new Map() });
    await three.live.signInTester('tester-three', 'made-up-password'); await three.live.confirmAdult();
    expect(three.live.liveProblem(await problem(three.live.joinInvite(code)))).toMatch(/isn’t valid any more/); // a used link
    expect(three.live.liveProblem(await problem(three.live.joinInvite('ABCDEFGHJKLMNPQR')))).toMatch(/isn’t valid any more/);
    expect(await see(three, id)).toBeNull();
    airplane = true; // out of reception: old is shown as old
    expect(memberLine(them(two.live.liveState().sessions[0]), Date.now() + 20 * 60_000)).toMatchObject({ state: 'Last seen here', fresh: 'old' });
    airplane = false;
    await one.live.stopAll();
    expect(await see(two, id)).toBeNull();
    expect(await count('select count(*) n from private.live_positions')).toBe(0);
  });

  test('a convoy: let in first, each stops for themselves, and leaving takes the position away', async () => {
    const id = await one.live.createSession({ kind: 'convoy', minutes: 60, sharing: true });
    await two.live.joinInvite(one.live.liveState().codes[id]);
    await drive(one, -34.7);
    expect(them(await see(two, id)).pos).toBeNull(); // waiting to be let in
    await one.live.admit(id, them(await see(one, id)).id, true);
    await two.live.startSharing(id, 30); await drive(two, -34.71);
    expect(them(await see(one, id)).pos.lat).toBe(-34.71);
    expect(them(await see(two, id)).pos.lat).toBe(-34.7);
    await two.live.leaveSession(id);
    expect(await count('select count(*) n from private.live_positions')).toBe(1);
    // time runs out with both phones silent: hidden at once, then deleted by the server's own clean-up
    await test_.pool.query(`update private.live_sessions set ends_at = now() - interval '1 second' where id = '${id}'`);
    expect(await see(one, id)).toBeNull();
    await test_.pool.query('select private.live_purge()');
    expect(await count('select count(*) n from private.live_positions')).toBe(0);
  });

  test('a backup during the test goes to the family server only', async () => {
    log = [];
    await (await one.db.getDb()).runAsync('UPDATE journeys SET synced = 0');
    await one.sync.fullSync();
    expect(log.some((l) => l.to === 'family' && /\/rest\/v1\/journeys/.test(l.path) && /SECRET-ROUTE/.test(l.body))).toBe(true);
    expect(log.filter((l) => l.to === 'test')).toEqual([]);
  });

  test('the test connection itself refuses anything but sharing', async () => {
    const sb = (await one.server.liveClient())!;
    const n = log.length;
    expect((await sb.from('journeys').select('*')).error?.message).toMatch(/live_not_allowed/);
    expect((await sb.rpc('delete_my_account')).error?.message).toMatch(/live_not_allowed/);
    expect((await sb.auth.signUp({ email: 'stranger@example.com', password: 'made-up-password' })).error?.message).toMatch(/live_not_allowed/);
    expect((await sb.storage.from('photos').list('x')).error?.message).toMatch(/live_not_allowed/);
    expect(log.length).toBe(n);
  });

  test('switched off again: every journey, the account and the backup are as they were, and the test is forgotten', async () => {
    const id = await one.live.createSession({ kind: 'share', minutes: 60 });
    airplane = true; await one.live.endSession(id); airplane = false; // a stop the test server never heard
    const before = await journeys(one);
    log = [];
    const normal = await boot(one.disk, false);
    expect(await journeys(normal)).toEqual(before);
    expect(before).toMatchObject([{ id: 'trip-1', distance_m: 1234 }]);
    expect(normal.store.store.get().cloud).toMatchObject({ signedIn: true, email: 'family1@example.com' });
    expect(normal.live.liveState()).toMatchObject({ mode: 'preview', sessions: [], tester: null, stopping: false });
    normal.live.onRecordedFixes([fix(-34.5, 138.6)]);
    await new Promise((r) => setTimeout(r, 200));
    await (await normal.db.getDb()).runAsync('UPDATE journeys SET synced = 0');
    await normal.sync.fullSync();
    expect(log.filter((l) => l.to === 'test' || /live_/.test(l.path))).toEqual([]);
    expect([...one.disk.storage.keys()].some((k) => /live-test/.test(k))).toBe(false);
  });

  test('over the whole run: two servers, nothing crossed', async () => {
    // (the log is cleared in places above; run one more full round and check everything in it)
    log = [];
    const a = await boot(two.disk); await a.live.checkLive(true);
    const id = await a.live.createSession({ kind: 'share', minutes: 30 }); await drive(a, -34.6);
    await (await a.db.getDb()).runAsync('UPDATE journeys SET synced = 0'); await a.sync.fullSync(); await a.live.endSession(id);
    const [t, f] = (['test', 'family'] as const).map((x) => log.filter((l) => l.to === x));
    const backedUp = (l: (typeof log)[number]) => /\/rest\/v1\/journeys/.test(l.path) && /SECRET-ROUTE/.test(l.body);
    expect(t.some((l) => /live_post/.test(l.path))).toBe(true); expect(f.some(backedUp)).toBe(true); expect(t.some(backedUp)).toBe(false);
    expect(t.filter((l) => !/^\/(rest\/v1\/rpc\/live_\w+|auth\/v1\/(token|user|logout))$/.test(l.path))).toEqual([]);
    expect(f.filter((l) => /live/.test(l.path) || /34\.6/.test(l.body))).toEqual([]);
    expect(t.filter((l) => /SECRET|Real Name|family\d@/.test(l.body))).toEqual([]);
    const tokens = (x: typeof log) => new Set(x.map((l) => l.auth).filter((v) => v.split('.').length === 3));
    expect(tokens(t).size).toBeGreaterThan(0); expect(tokens(f).size).toBeGreaterThan(0);
    for (const v of tokens(t)) expect(tokens(f).has(v)).toBe(false);
    expect(await count('select count(*) n from private.live_positions')).toBe(0);
  });
});
