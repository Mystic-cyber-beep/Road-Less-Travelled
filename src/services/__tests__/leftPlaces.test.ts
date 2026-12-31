/**
 * What names somebody's places and people (home and work, a plan's start and finish, places looked for in the feed, the family)
 * is there while they are signed in, gone once they have signed out, and never the next person's; and all there when they are
 * back, with what was saved in between. The app's real code against a local PostgreSQL; made-up people and places.
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: { getPacks: async () => [], setProgressEventThrottle() {} } }));
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any;

d('places and people after signing out', () => {
  let fake: FakeSupabase;
  const storage = require('@react-native-async-storage/async-storage/jest/async-storage-mock').default ?? require('@react-native-async-storage/async-storage/jest/async-storage-mock');
  const app = () => { jest.resetModules(); return { cloud: require('../cloud') as typeof import('../cloud'), own: require('../ownPlaces') as typeof import('../ownPlaces'), db: require('../../data/db') as typeof import('../../data/db'), feed: require('../feedScope') as typeof import('../feedScope'), exp: require('../dataExport') as typeof import('../dataExport'), store: (require('../../state/store') as typeof import('../../state/store')).store }; };
  type P = ReturnType<typeof app>;
  const mail = (k: string) => `left-${k}@example.com`, pass = 'correct-horse-1';
  beforeAll(async () => { fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true }); });
  afterAll(async () => { await fake?.close(); });
  const phone = async () => { require('expo-sqlite').__resetAll(); await storage.clear?.(); const p = app(); p.store.set({ me: { ...p.store.get().me, name: 'Test' }, onboarded: true }); await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); return p; };
  /** the app closed and opened again */
  const again = async (p: P) => { const me = p.store.get().me, q = app(); q.store.set({ me: (await q.db.kvGet('me', me))!, onboarded: true }); await q.cloud.initCloud(); return q; };
  const spot = (name: string) => ({ kind: 'place', name, sub: 'X', lonlat: [1, 2], level: 'place', radiusKm: 5 });
  const KEYS = ['own:places', 'outings:ends', 'feed:places:recent', 'feed:places:v1:wattle bay|', 'community:feed:scope'];
  const fill = async (p: P, w: string) => {
    await p.own.setOwnPlace('home', { lonlat: [1, 1], detail: `${w} home` }); await p.own.setOwnPlace('work', { lonlat: [1, 2], detail: `${w} work` });
    await p.db.kvSet('outings:ends', { start: { name: `${w} start`, lonlat: [1, 1], kind: 'place' }, finish: null }); await p.db.kvSet('feed:places:recent', [spot(`${w} recent`)]); await p.db.kvSet(KEYS[3], { at: 1, found: { list: [], spellings: [w] } });
    await p.feed.setFeedScope(spot(`${w} chosen`) as any);
    await (await p.db.getDb()).runAsync("INSERT INTO members (user_id, name, color, emoji, sharing) VALUES (?, ?, '#fff', NULL, 1)", `rel-${w}`, `${w} aunt`); p.store.set({ members: [{ userId: `rel-${w}`, name: `${w} aunt`, color: '#fff', emoji: null, sharing: true }] });
  };
  const has = async (p: P) => JSON.stringify([...(await Promise.all(KEYS.map((k) => p.db.kvGet<unknown>(k, null)))), await (await p.db.getDb()).getAllAsync('SELECT * FROM members')]);
  const NONE = JSON.stringify([null, null, null, null, null, []]);
  const stored = () => JSON.stringify(g.__sqliteDbs.get('roadlesstravelled.db').prepare('SELECT * FROM kv').all());

  test('gone on signing out, also after a restart; never the next person’s; all back when they are, with what was saved in between', async () => {
    let p = await phone(); await p.cloud.signUp(mail('a1'), pass); await fill(p, 'Wattle'); const was = await has(p); expect(was).toMatch(/Wattle aunt/);
    await p.cloud.signOut(); expect([await has(p), p.store.get().members, stored().includes('Wattle home')]).toEqual([NONE, [], true]); // put away, not deleted
    p = await again(p); expect(await has(p)).toBe(NONE); expect(p.store.get().me.name).toBe('Test');
    // somebody uses it signed out: theirs stays there, also after a restart, and nothing of the first one's is lost by it
    await p.own.setOwnPlace('home', { lonlat: [3, 3], detail: 'Later home' }); await p.db.kvSet('feed:places:recent', [spot('Later recent')]); p = await again(p); expect((await p.own.ownPlaces()).home?.detail).toBe('Later home');
    await p.cloud.signUp(mail('a2'), pass); expect(await has(p)).not.toMatch(/Wattle|Later/); await fill(p, 'Banksia'); const second = await has(p); await p.cloud.signOut(); expect(await has(p)).toBe(NONE);
    await p.cloud.signIn(mail('a1'), pass); const back = await has(p); expect(back).not.toMatch(/Banksia/); for (const w of ['Wattle home', 'Wattle work', 'Wattle start', 'Wattle recent', 'Wattle chosen', 'Later recent']) expect(back).toContain(w); expect(back).not.toContain('Later home');
    await p.cloud.signOut(); await p.cloud.signIn(mail('a2'), pass); expect(JSON.parse(await has(p)).slice(0, 5)).toEqual(JSON.parse(second).slice(0, 5));
  });

  test('the same person in and out again: to the letter, and their work report is as they set it', async () => {
    const p = await phone(); await p.cloud.signUp(mail('b1'), pass); await fill(p, 'Wattle'); await p.db.kvSet('work:report', { initials: true, name: 'Ada' }); const was = JSON.parse(await has(p)).slice(0, 5);
    for (let i = 0; i < 2; i++) { await p.cloud.signOut(); expect(await has(p)).toBe(NONE); await p.cloud.signOut(); await p.cloud.signIn(mail('b1'), pass); expect(JSON.parse(await has(p)).slice(0, 5)).toEqual(was); }
    expect(await p.db.kvGet('work:report', null)).toEqual({ initials: true, name: 'Ada' }); expect(stored()).not.toContain('kept:');
  });

  test('closed at any write of signing out: still signed in, or signed out with nothing shown; never lost', async () => {
    let p = await phone(); await p.cloud.signUp(mail('c1'), pass); await fill(p, 'Wattle'); const was = JSON.parse(await has(p)).slice(0, 5); let tried = 0;
    for (let at = 0; ; at++) {
      const db = Object.getPrototypeOf(await p.db.getDb()), real = db.runAsync.bind(db); let k = 0; db.runAsync = async (...x: any[]) => { if (k++ >= at) throw new Error('closed'); return real(...x); };
      await p.cloud.signOut().catch(() => {}); delete db.runAsync; const all = k <= at; p = await again(p); expect([at, await has(p)]).toEqual([at, NONE]);
      await p.cloud.signIn(mail('c1'), pass); expect([at, JSON.parse(await has(p)).slice(0, 5)]).toEqual([at, was]); if (all) break; tried++;
    }
    expect(tried).toBeGreaterThan(5);
  });

  test('a backup that was still running writes the family down after signing out: it is put away too, at the latest when the app is next opened', async () => {
    let p = await phone(); await p.cloud.signUp(mail('e1'), pass); await fill(p, 'Wattle'); await p.cloud.signOut();
    await (await p.db.getDb()).runAsync("INSERT INTO members (user_id, name, color, emoji, sharing) VALUES ('late', 'Wattle aunt', '#fff', NULL, 1)"); await p.own.setOwnPlace('home', { lonlat: [3, 3], detail: 'Later home' });
    p = await again(p); expect(p.store.get().members).toEqual([]); expect(await has(p)).not.toMatch(/Wattle/); expect((await p.own.ownPlaces()).home?.detail).toBe('Later home');
  });

  test('a phone somebody had signed out on before the update; and “Delete everything” takes what was put away', async () => {
    let p = await phone(); await p.cloud.signUp(mail('d1'), pass); await p.cloud.signOut(); await (await p.db.getDb()).runAsync("DELETE FROM kv WHERE k = 'signedOut'"); await fill(p, 'Wattle');
    p = await again(p); expect([await has(p), p.store.get().members]).toEqual([NONE, []]); await p.exp.deleteEverything(); expect(stored()).not.toMatch(/Wattle/);
  });
});
