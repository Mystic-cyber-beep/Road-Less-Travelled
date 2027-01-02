/**
 * One phone, two accounts, one after the other. The first one's roads stay on the phone, unsent ones too, and the second
 * never sees, counts, exports or sends them; a family's roads still go when somebody leaves or stops sharing.
 * The app's real sync code against a local PostgreSQL with the real rules; made-up people and roads.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { AppState } from '../../state/store';
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any, realFetch = g.fetch;

d('two accounts on one phone', () => {
  let fake: FakeSupabase, offline = false, n = 0;
  const storage = require('@react-native-async-storage/async-storage/jest/async-storage-mock').default ?? require('@react-native-async-storage/async-storage/jest/async-storage-mock');
  const app = () => { jest.resetModules(); return {
    cloud: require('../cloud') as typeof import('../cloud'), sync: require('../sync') as typeof import('../sync'), trips: require('../processing') as typeof import('../processing'),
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

  const ids = async (p: P, sql: string, ...a: any[]) => (await (await p.db.getDb()).getAllAsync<{ id: string }>(sql, ...a)).map((r) => r.id);
  const mine = (p: P) => ids(p, 'SELECT piece_id AS id FROM explored WHERE user_id = ? ORDER BY piece_id', p.store.get().me.id);
  const of = (p: P, uid: string) => ids(p, 'SELECT piece_id AS id FROM explored WHERE user_id = ? ORDER BY piece_id', uid);
  const sent = async (uid: string) => (await fake.pool.query('select piece_id from public.explored_pieces where user_id = $1 order by 1', [uid])).rows.map((r) => r.piece_id);
  const up = async (p: P, k: string) => { await p.cloud.signUp(mail(k), pass); return p.store.get().me.id; };
  /**
   * Everything the app holds while it is open, each piece naming a made-up place or person. The type asks for every field there is, so one
   * added later doesn't get past here: say what it could name, and put it away in state/forget.ts or among KEPT, with the reason.
   */
  const M = 'Zzyzx', AT: [number, number] = [12.34567, -45.67891], named = { id: M, name: M, detail: M, lonlat: AT };
  const full = (now: AppState, tripOn: boolean): AppState => ({
    ready: now.ready, boot: { phase: 'ready', error: null } /* the app's own words */, onboarded: true, me: { ...now.me, name: M }, dataVersion: now.dataVersion,
    members: [{ userId: M, name: M, color: '#000', emoji: null, sharing: true }], recording: tripOn ? { journeyId: 'trip', state: 'recording', seg: 0, startedAt: 1, role: 'driver' } : null,
    live: { distance: 5, fixes: 1, lastFixAt: 1, speed: 3, fastAt: 1, track: [AT] }, processing: { journeyId: M, message: M },
    themePref: 'light', nightMap: true, palette: 'gulf', mapPref: 'auto', viewMode: { kind: 'member', userId: M }, mapRange: { kind: 'range', start: 1, end: 2, period: 'custom', label: M }, showUnexplored: true, showWalks: true,
    wandererPreview: false, entitlement: null /* services/wanderer.ts asks again for each account */, purposePrefs: now.purposePrefs, settings: now.settings, autoTrack: now.autoTrack,
    cloud: { ...now.cloud, error: M, familyName: M, inviteCode: M }, toast: { id: -1, text: M }, news: [{ text: M }],
    destination: { name: M, detail: M, lonlat: AT }, focus: { lonlat: AT, at: 1, spots: [named], place: null, title: M }, mapRequest: 1, mapEveryone: 1,
  });
  /** where a made-up name or spot is still found */
  const left = (x: unknown, at = ''): string[] => (x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => left(v, at ? `${at}.${k}` : k)) : (typeof x === 'string' && x.includes(M)) || AT.includes(x as number) ? [at] : []);
  const elsewhere = () => {
    const outings = require('../outings') as typeof import('../outings'), nav = require('../navigation') as typeof import('../navigation'), closed = require('../closedAsk') as typeof import('../closedAsk'), guide = require('../guidance') as typeof import('../guidance'), way = { to: AT, name: M };
    const look = require('../placeSearch') as typeof import('../placeSearch'), geo = require('../geocode') as typeof import('../geocode'), pins = require('../pins') as typeof import('../pins');
    return {
      fill() { require('expo-location').watchPositionAsync ??= async () => ({ remove() {} }); outings.rememberPlans(AT, [{ id: M } as any]); closed.askClosed({ place: named as any, info: {} as any }); pins.openPinPicker({ kind: 'place', place: named as any }); guide.startGuidance(way, { line: [AT, [12.35, -45.68]], distance: 1500, duration: 100, steps: [], notices: [] } as any, { by: null }); void nav; void look; void geo; },
      still: () => ({ plan: outings.plannedOuting(M), shut: closed.closedAsk(), way: guide.guidance(), sheet: pins.pickerNow() }),
    };
  };
  const NOTHING = { plan: null, shut: null, way: null, sheet: null };
  for (const tripOn of [false, true]) test(`nothing held in memory names a place or a person after signing out, another account, or “Delete everything”${tripOn ? '; a trip goes on being recorded' : ''}`, async () => {
    const p = await phone(), mem = elsewhere(), fill = () => { p.store.set(full(p.store.get(), tripOn)); mem.fill(); }, found = () => left({ ...p.store.get(), recording: null }).sort();
    const trip = () => expect(p.store.get().recording?.journeyId ?? null).toBe(tripOn ? 'trip' : null);
    await up(p, 'z1' + tripOn); fill(); expect(found().length).toBeGreaterThan(15); expect(mem.still().plan).not.toBeNull();
    // KEPT: this phone's own name, as its trips stay on it after signing out; and the line of a trip still being recorded
    const line = tripOn ? ['live.track.0.0', 'live.track.0.1'] : [];
    await p.cloud.signOut(); expect(found()).toEqual([...line, 'me.name']); expect(mem.still()).toEqual(NOTHING); trip();
    fill(); await up(p, 'z2' + tripOn); expect(found()).toEqual(line); expect(mem.still()).toEqual(NOTHING); trip();
    fill(); p.store.set({ recording: null }); await p.exp.deleteEverything(); expect(found()).toEqual([]); expect(mem.still()).toEqual(NOTHING); expect(p.store.get().cloud).toMatchObject({ signedIn: false, email: null });
  });
  test('adding a backup to a phone used without one is the same person: what they were doing stays', async () => {
    const p = await phone(); p.store.set({ destination: { name: M, detail: '', lonlat: AT } }); await up(p, 'z3'); expect(p.store.get().destination?.name).toBe(M); expect(p.store.get().me.name).toBe('Test');
  });
  test('searches kept while the app is open are put away with the rest', () => {
    const src = (x: string) => fs.readFileSync(path.join(__dirname, '../..', x), 'utf8');
    for (const x of ['outings', 'guidance', 'navigation', 'closedAsk', 'geocode', 'placeSearch', 'feedPlaces', 'feedScope', 'pins'].map((n) => `services/${n}.ts`)) expect([x, /^onForget\(/m.test(src(x))]).toEqual([x, true]);
    for (const x of ['services/sync.ts', 'services/dayLit.ts', 'services/discoverPicks.ts', 'services/tripLight.ts', 'services/longTrip.ts', 'services/peoplePosts.ts', 'components/discover/index.tsx', 'components/ScrollFeed.tsx', 'components/MapPeople.tsx']) expect([x, /^onForget\(/m.test(src(x))]).toEqual([x, true]);
    // every tab begins again for somebody else: it stays open underneath while they sign in
    const tabs = fs.readdirSync(path.join(__dirname, '../../app/(tabs)')).filter((x) => x !== '_layout.tsx').sort(); expect(tabs).toEqual(['boards.tsx', 'discoveries.tsx', 'feed.tsx', 'index.tsx', 'journeys.tsx', 'profile.tsx']);
    for (const x of tabs) expect([x, /^export default perAccount\(\w+\);$/m.test(src(`app/(tabs)/${x}`))]).toEqual([x, true]);
    expect(src('app/(tabs)/index.tsx')).toMatch(/onForget\(/); // a planned route, Surprise Me and an open card are held by the map's own screen
  });
  // ——— whose settings are whose: an answer that never came isn't "there is nothing there" ———
  type Row = { display_name: string; color: string; share_history: boolean };
  const profile = async (uid: string): Promise<Row | undefined> => (await fake.pool.query('select display_name, color, share_history from public.profiles where id = $1', [uid])).rows[0];
  /** the server can't answer when the profile is read, `times` times */
  const deaf = async <T>(times: number, f: () => Promise<T>): Promise<{ got?: T; err?: string; asked: number; sent: number }> => {
    const was = g.fetch; let asked = 0, sent = 0;
    g.fetch = async (u: any, o: any) => {
      const url = String(u?.url ?? u), how = o?.method ?? 'GET';
      if (/\/rest\/v1\/profiles/.test(url) && how === 'GET' && /[?&]id=eq\./.test(url) && asked++ < times) return new Response('{"message":"upstream"}', { status: 500, headers: { 'content-type': 'application/json' } });
      if (/\/rest\/v1\//.test(url) && how !== 'GET') sent++;
      return was(u, o);
    };
    try { return { got: await f(), asked, sent }; } catch (e: any) { return { err: String(e?.message ?? e), asked, sent }; } finally { g.fetch = was; }
  };
  /** Bea, with a name, a colour and sharing off; then Ann uses the phone, and signs out */
  const beaThenAnn = async (k: string) => {
    const p = await phone(); p.cloud.PROFILE_WAITS.fill(5); const bea = await up(p, k + 'b');
    p.store.set({ me: { ...p.store.get().me, name: 'Bea', color: '#123456', shareHistory: false } }); await p.cloud.pushProfile(); await p.cloud.signOut();
    await up(p, k + 'a'); p.store.set({ me: { ...p.store.get().me, name: 'Ann' } }); await p.cloud.signOut();
    return { p, bea };
  };
  const BEA: Row = { display_name: 'Bea', color: '#123456', share_history: false };
  test('one answer that fails as somebody signs in: it is asked again, and their name and sharing are as they left them', async () => {
    const { p, bea } = await beaThenAnn('y1'); expect(await profile(bea)).toEqual(BEA);
    const r = await deaf(1, () => p.cloud.signIn(mail('y1b'), pass)); expect(r.err).toBeUndefined();
    expect(await profile(bea)).toEqual(BEA); expect(p.store.get().me).toMatchObject({ id: bea, name: 'Bea', color: '#123456', shareHistory: false });
  });
  test('no answer at all: nothing is changed and nothing is sent, it says so, and signing in later works', async () => {
    const { p, bea } = await beaThenAnn('y2'), me = p.store.get().me;
    const r = await deaf(99, () => p.cloud.signIn(mail('y2b'), pass)); expect(r.err).toMatch(/couldn’t finish.*[Nn]othing.*changed/s); expect(r.asked).toBeGreaterThan(2); expect(r.sent).toBe(0);
    expect(await profile(bea)).toEqual(BEA); expect(p.store.get().me).toEqual(me); expect(p.store.get().cloud.signedIn).toBe(false); expect(await p.cloud.currentUserId()).toBeNull();
    await p.cloud.signIn(mail('y2b'), pass); expect(p.store.get().me).toMatchObject({ id: bea, name: 'Bea', shareHistory: false }); expect(await profile(bea)).toEqual(BEA);
  });
  test('a new account that couldn’t be signed in to says the account is made, and signing in with it works', async () => {
    const p = await phone(); p.cloud.PROFILE_WAITS.fill(5); const r = await deaf(99, () => p.cloud.signUp(mail('y9'), pass)); expect(r.err).toMatch(/account is made/); expect(p.store.get().cloud.signedIn).toBe(false);
    await p.cloud.signIn(mail('y9'), pass); expect((await profile(p.store.get().me.id))!.display_name).toBe('Test');
  });
  test('the app closed halfway through signing in, and no answer at the next start: nobody else’s settings are sent over theirs', async () => {
    const { p, bea } = await beaThenAnn('y3'), ann = p.store.get().me; await p.cloud.signIn(mail('y3b'), pass);
    p.store.set({ me: ann, cloud: { ...p.store.get().cloud, signedIn: false } }); await p.db.kvSet('me', ann); // the sign-in is kept, the person not yet
    const again = () => p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
    const r = await deaf(99, async () => { await again(); await p.sync.fullSync(); }); expect(r.sent).toBe(0); expect(p.store.get().me).toEqual(ann); expect(p.store.get().cloud.signedIn).toBe(false); expect(await profile(bea)).toEqual(BEA);
    await again(); expect(p.store.get().me).toMatchObject({ id: bea, name: 'Bea', shareHistory: false }); await p.sync.fullSync(); expect(await profile(bea)).toEqual(BEA);
  });
  test('sharing never turns itself on: not by another phone’s backup, nor by signing in again, nor on a second account', async () => {
    const p = await phone(), id = await up(p, 'y4'); await p.sync.fullSync(); expect((await profile(id))!.share_history).toBe(true);
    // turned off on another phone: this one, still on, follows
    await fake.pool.query('update public.profiles set share_history = false where id = $1', [id]); await p.sync.fullSync();
    expect((await profile(id))!.share_history).toBe(false); expect(p.store.get().me.shareHistory).toBe(false); expect((await p.db.kvGet<any>('me', null)).shareHistory).toBe(false);
    // turned on by hand here: that counts
    p.store.set({ me: { ...p.store.get().me, shareHistory: true } }); await p.sync.fullSync(); expect((await profile(id))!.share_history).toBe(true);
    // turned off with no reception, signed out and in again before it was sent
    p.store.set({ me: { ...p.store.get().me, shareHistory: false } }); await p.cloud.signOut(); await p.cloud.signIn(mail('y4'), pass);
    expect(p.store.get().me.shareHistory).toBe(false); expect((await profile(id))!.share_history).toBe(false);
    await p.cloud.signOut(); const two = await up(p, 'y5'); expect((await profile(two))!.share_history).toBe(false); expect(p.store.get().me.shareHistory).toBe(false);
  });
  test('a phone from before this was kept: off on either side means off, and its own name is still sent', async () => {
    const p = await phone(), id = await up(p, 'y6'), before = async (server: boolean, here: boolean) => {
      await run(p, 'DELETE FROM kv WHERE k = ?', `profile:agreed:${id}`); await fake.pool.query('update public.profiles set share_history = $2 where id = $1', [id, server]);
      p.store.set({ me: { ...p.store.get().me, name: 'Own', shareHistory: here } }); await p.sync.fullSync(); return [(await profile(id))!.share_history, p.store.get().me.shareHistory, (await profile(id))!.display_name];
    };
    expect(await before(false, true)).toEqual([false, false, 'Own']); expect(await before(true, false)).toEqual([false, false, 'Own']); expect(await before(true, true)).toEqual([true, true, 'Own']);
  });
  test('a server that stumbles isn’t taken for one that can’t keep work roads private', async () => {
    const p = await phone(); await up(p, 'y7'); p.sync.resetCloudCaps(); const was = g.fetch;
    g.fetch = async (u: any, o: any) => (/explored_pieces\?select=private/.test(String(u?.url ?? u)) ? new Response('{"message":"upstream"}', { status: 500, headers: { 'content-type': 'application/json' } }) : was(u, o));
    try { await expect(p.sync.cloudCaps()).rejects.toBeTruthy(); } finally { g.fetch = was; } expect((await p.sync.cloudCaps()).journal).toBe(true);
  });
  test('a backup still running at “Sign out” doesn’t bring the family’s names back; and out of reception they are signed out all the same', async () => {
    const p = await phone(); await up(p, 'y8'); await p.cloud.createFamily('Zzyzx family', true); await p.sync.fullSync(); expect(p.store.get().members.length).toBe(1);
    for (const at of [/family_members\?select=family_id/, /rest\/v1\/families/, /family_members\?select=user_id/, /profiles\?select=id/]) {
      await p.cloud.signIn(mail('y8'), pass); const was = g.fetch; let go!: () => void, reached!: () => void; const hold = new Promise<void>((r) => { go = r; }), there = new Promise<void>((r) => { reached = r; });
      g.fetch = async (u: any, o: any) => { const a = await was(u, o); if (at.test(decodeURIComponent(String(u?.url ?? u)))) { reached(); await hold; } return a; };
      const back = p.sync.fullSync(); await there; const out = p.cloud.signOut(); await new Promise((r) => setTimeout(r, 30)); go(); await out; await back; g.fetch = was;
      expect([p.store.get().members, p.store.get().cloud.familyName, p.store.get().cloud.signedIn]).toEqual([[], null, false]);
    }
    await p.cloud.signIn(mail('y8'), pass); offline = true; await p.cloud.signOut(); offline = false; expect(await p.cloud.currentUserId()).toBeNull();
  });
  const into = async (p: P, k: string) => { await p.cloud.signOut(); await p.cloud.signIn(mail(k), pass); };
  /** somebody with a phone of their own, in a family of theirs; gives the code to join it */
  const relative = async (k: string, r: string[]) => { const p = await phone(), id = await up(p, k); await drive(p, r); await p.sync.fullSync(); await p.cloud.createFamily('Family', true); return { id, code: p.store.get().cloud.inviteCode! }; };

  test('roads not backed up yet are still there when their owner is back, and are backed up then', async () => {
    const p = await phone(), a = await up(p, 'a1'); offline = true; await drive(p, roads('a')); await p.sync.fullSync(); offline = false;
    await p.cloud.signOut(); const b = await up(p, 'a2'); await drive(p, ['a-2', 'a-9']); await p.sync.fullSync(); await p.sync.fullSync();
    expect([await mine(p), await sent(b), await sent(a)]).toEqual([['a-2', 'a-9'], ['a-2', 'a-9'], []]);
    await into(p, 'a1'); expect([await mine(p), await sent(a), await sent(b)]).toEqual([roads('a'), roads('a'), ['a-2', 'a-9']]);
    expect(await count(p, 'SELECT COUNT(*) n FROM explored WHERE user_id = ? AND first_journey IS NOT NULL AND times = 1 AND first_at > 0', a)).toBe(3);
  });

  test('leaving a family: its roads go, the ones of whoever used this phone before stay, and so does a road both have driven', async () => {
    const f = await relative('b0', roads('b'));
    const p = await phone(), a = await up(p, 'b1'); offline = true; await drive(p, ['b-1', 'b-own']); await p.sync.fullSync(); offline = false; await p.cloud.signOut();
    await up(p, 'b2'); await drive(p, ['b-1', 'b-mine']); await p.cloud.joinFamily(f.code, true); expect(await of(p, f.id)).toEqual(roads('b'));
    await run(p, "INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES ('local', 'b-background', 1, 0, 1, 1, 1, 1, 1, 5, 5)"); // noticed before the account had loaded
    await p.cloud.leaveFamily(); expect([await of(p, f.id), await mine(p), await of(p, 'local')]).toEqual([[], ['b-1', 'b-mine'], ['b-background']]);
    await into(p, 'b1'); expect(await mine(p)).toEqual(['b-1', 'b-background', 'b-own']); expect(await sent(a)).toEqual(['b-1', 'b-background', 'b-own']);
  });

  test('somebody who stops sharing, or is no longer in the family: their roads go, also ones marked to be checked again', async () => {
    const f = await relative('c0', roads('c')), p = await phone(); await up(p, 'c1'); const w = await drive(p, ['c-1', 'c-mine']); await p.cloud.joinFamily(f.code, true); await p.journal.setPurpose(w, 'work');
    await p.journal.savePurposePrefs({ workPrivate: false } as any); await p.sync.fullSync(); expect(await of(p, f.id)).toEqual(roads('c'));
    await run(p, 'UPDATE explored SET synced = 0'); await run(p, 'UPDATE explored SET first_at = 9 WHERE user_id = ?', f.id); // as earlier versions left them
    await fake.pool.query('update public.profiles set share_history = false where id = $1', [f.id]); await p.sync.fullSync(); expect([await of(p, f.id), await mine(p)]).toEqual([[], ['c-1', 'c-mine']]);
    await fake.pool.query('update public.profiles set share_history = true where id = $1', [f.id]); await p.sync.fullSync(); expect(await of(p, f.id)).toEqual(roads('c'));
    await fake.pool.query('delete from public.family_members where user_id = $1', [f.id]); await p.sync.fullSync(); expect([await of(p, f.id), await mine(p)]).toEqual([[], ['c-1', 'c-mine']]);
  });

  test('two of one family on the same phone: the second sees only what the first shares, and nothing of the first’s is lost', async () => {
    const p = await phone(), a = await up(p, 'd1'); await drive(p, roads('d')); const w = await drive(p, ['d-work']); await p.journal.setPurpose(w, 'work'); await p.sync.fullSync(); await p.cloud.createFamily('Family', true); const code = p.store.get().cloud.inviteCode!;
    offline = true; await drive(p, ['d-unsent']); await p.sync.fullSync(); offline = false; await p.cloud.signOut();
    await up(p, 'd2'); await drive(p, ['d-1', 'd-second']); await p.cloud.joinFamily(code, true); await p.sync.fullSync();
    expect(await of(p, a)).toEqual(roads('d')); expect(p.store.get().members.map((m) => m.userId)).toContain(a);
    let asked = 0; const f0 = g.fetch; g.fetch = async (u: any, o: any) => { if (/explored_pieces\?select=piece_id%2Cway/.test(String(u?.url ?? u)) || /explored_pieces\?select=piece_id,way/.test(decodeURIComponent(String(u?.url ?? u)))) asked++; return f0(u, o); };
    await p.sync.fullSync(); g.fetch = f0; expect(asked).toBe(1); // not all of them again at every backup
    await fake.pool.query('update public.profiles set share_history = false where id = $1', [a]); await p.sync.fullSync(); expect(await of(p, a)).toEqual([]);
    await into(p, 'd1'); expect(await mine(p)).toEqual(['d-1', 'd-2', 'd-3', 'd-unsent', 'd-work']); expect(await sent(a)).toEqual(['d-1', 'd-2', 'd-3', 'd-unsent', 'd-work']);
    expect(await count(p, 'SELECT COUNT(*) n FROM explored WHERE user_id = ? AND first_at = 0', a)).toBe(0);
  });

  test('changing over with no reception, and a backup of the second still running as the first comes back', async () => {
    const p = await phone(), a = await up(p, 'e1'); offline = true; await drive(p, roads('e')); await p.sync.fullSync(); offline = false; await p.cloud.signOut(); await up(p, 'e2'); await into(p, 'e1'); expect(await mine(p)).toEqual(roads('e'));
    await p.cloud.signOut(); await p.cloud.signIn(mail('e2'), pass); const late = p.sync.fullSync(); await into(p, 'e1'); await late; await p.sync.fullSync();
    expect([await mine(p), await sent(a)]).toEqual([roads('e'), roads('e')]);
  });

  test('what the second account sees, counts, exports and sends has nothing of the first’s', async () => {
    const p = await phone(), a = await up(p, 'f1'); await drive(p, roads('f')); await p.sync.fullSync(); offline = true; await drive(p, ['f-unsent']); await p.sync.fullSync(); offline = false; await p.cloud.signOut();
    const look = async () => {
      const me = p.store.get().me, at: [number, number] = [138.605, -34.9], out: Record<string, unknown> = {};
      for (const mode of [{ kind: 'me' }, { kind: 'family' }] as const) out[`map ${mode.kind}`] = await p.layer.exploredLayer(mode, me, p.store.get().members, Math.random());
      const file = (await p.exp.exportData()).data as any; out.file = JSON.stringify([file.journeys, file.exploredRoadPieces, file.journeyPieces, file.places]);
      const s = await p.stats.snapshot(); out.stats = [s.uniqueKm, s.journeys, s.drivenKm, s.sharedRoads]; out.badges = Object.keys(await p.stats.checkAchievements(false));
      out.home = (await p.home.loadHomeMap(at))!.segs; out.road = await p.info.roadInfoAt(at, 15); out.widget = JSON.stringify(await p.widgets.widgetProps(null)); out.backup = (({ journeys, roads: r, waiting }) => [journeys, r, waiting])(await p.sync.backupSummary(me.id));
      return out;
    };
    const b = await up(p, 'f2'); await p.sync.fullSync(); const second = await look(), said = JSON.stringify(second);
    expect(second).toMatchObject({ 'map me': p.layer.NO_ROADS, 'map family': p.layer.NO_ROADS, file: '[[],[],[],[]]', stats: [0, 0, 0, 0], home: [], road: null, backup: [0, 0, 0] }); expect(said).not.toContain(a); expect(said).not.toContain('f-'); expect(await sent(b)).toEqual([]);
    await p.exp.deleteAllJourneys(); await into(p, 'f1'); expect(await mine(p)).toEqual(['f-1', 'f-2', 'f-3', 'f-unsent']); expect((await look()).backup).toEqual([2, 4, 0]);
  });

  test('a trip of the first’s deleted while the second is signed in takes its own roads, and only those', async () => {
    const p = await phone(), a = await up(p, 'g1'); await drive(p, roads('g')); const t = await drive(p, ['g-1', 'g-alone']); await p.sync.fullSync(); await p.cloud.signOut(); await up(p, 'g2'); await drive(p, ['g-alone']); await p.sync.fullSync();
    await p.trips.deleteJourney(t); expect([await mine(p), await of(p, a), await of(p, `kept:${a}`)]).toEqual([['g-alone'], [], roads('g')]); expect(await count(p, "SELECT times AS n FROM explored WHERE user_id = ? AND piece_id = 'g-1'", `kept:${a}`)).toBe(1); await p.sync.fullSync(); expect(await sent(a)).toContain('g-alone');
    await into(p, 'g1'); expect([await mine(p), await sent(a)]).toEqual([roads('g'), roads('g')]);
  });

  /** the account is changed just as the first request that matches has been answered; the sync goes on, as somebody else */
  const changeAt = async (p: P, match: RegExp, method: RegExp, to: string, work: () => Promise<unknown>) => {
    const sb = (await p.cloud.cloud())!, f0 = g.fetch; let done = false;
    g.fetch = async (u: any, o: any) => { const r = await f0(u, o); if (!done && match.test(String(u?.url ?? u)) && method.test(o?.method ?? 'GET')) { done = true; await sb.auth.signInWithPassword({ email: mail(to), password: pass }); } return r; };
    try { await work(); } finally { g.fetch = f0; } expect(done).toBe(true);
  };
  const waiting = (p: P) => count(p, 'SELECT COUNT(*) n FROM pending_deletes');

  test('the account changed in the middle of a slow backup: no deletion is ticked off that wasn’t made', async () => {
    const q = await phone(); await up(q, 'h2'); const p = await phone(), a = await up(p, 'h1'), t = await drive(p, roads('h')); await p.sync.fullSync(); offline = true; await p.trips.deleteJourney(t); await p.sync.fullSync(); offline = false;
    await run(p, 'INSERT INTO pending_deletes (kind, id, owners) VALUES (?, ?, ?), (?, ?, ?)', 'photo', `${a}/trip-x/y.jpg`, `|${a}|`, 'discovery', 'none', `|${a}|`); expect(await waiting(p)).toBe(6);
    const left: number[] = [];
    for (const [at, how] of [[/\/profiles/, /GET/], [/\/journeys|rpc\/kept_forget/, /DELETE|POST/] /* the second with config/release.ts KEEP_ONLINE */, [/\/discoveries/, /DELETE/], [/\/journeys\?select=id/, /GET/], [/explored_pieces/, /DELETE/]] as const) {
      await changeAt(p, at, how, 'h2', () => p.sync.fullSync()); left.push(await waiting(p));
      await (await p.cloud.cloud())!.auth.signInWithPassword({ email: mail('h1'), password: pass });
    }
    expect(left).toEqual([6, 6, 5, 4, 4]); // only what was answered while it was still them
    await p.sync.fullSync(); expect([await waiting(p), await sent(a)]).toEqual([0, []]);
  });

  test('the same for what is sent, held back, restored and looked at', async () => {
    const q = await phone(), b = await up(q, 'i2'); await drive(q, ['i-b']); await q.sync.fullSync();
    const p = await phone(), a = await up(p, 'i1'), back = async () => { await (await p.cloud.cloud())!.auth.signInWithPassword({ email: mail('i1'), password: pass }); };
    await drive(p, roads('i')); await run(p, "INSERT INTO place_visits (user_id, place, state, first_at) VALUES (?, 'Hahndorf|SA', 'SA', 1)", a);
    const unsent = () => count(p, `SELECT (SELECT COUNT(*) FROM explored WHERE user_id = '${a}' AND synced <> 1) + (SELECT COUNT(*) FROM journeys WHERE synced <> 1) + (SELECT COUNT(*) FROM place_visits WHERE synced <> 1) AS n`);
    await changeAt(p, /\/profiles/, /GET/, 'i2', () => p.sync.fullSync()); expect([await unsent(), await sent(a), await sent(b)]).toEqual([5, [], ['i-b']]); expect(p.store.get().cloud.error ?? null).toBeNull(); // not an error to show the next one
    await back(); await p.sync.fullSync(); expect([await unsent(), await sent(a)]).toEqual([0, roads('i')]);
    const r = await phone();
    await changeAt(r, /explored_pieces\?select=\*/, /GET/, 'i2', () => r.cloud.signIn(mail('i1'), pass)); expect(await r.db.kvGet(`restored:${a}`, false)).toBe(false);
    await r.cloud.signIn(mail('i1'), pass); expect([await mine(r), await count(r, 'SELECT COUNT(*) n FROM journeys')]).toEqual([roads('i'), 1]);
    // the one who has just signed in never gets the other's name
    await changeAt(p, /family_members/, /GET/, 'i2', () => p.sync.fullSync()); p.store.set({ me: { ...p.store.get().me, name: 'First' } }); await p.cloud.pushProfile();
    expect((await fake.pool.query('select display_name from public.profiles where id = $1', [b])).rows[0].display_name).toBe('Test');
  });

  /** the reception goes for one request, and for each time the library tries that one again by itself */
  const breaking = async (match: (url: string, method: string, i: number) => boolean, work: () => Promise<unknown>) => {
    const f0 = g.fetch, asked = new Set<string>(); let i = 0, hit: string | null = null;
    g.fetch = async (u: any, o: any) => { const url = String(u?.url ?? u); const one = `${o?.method ?? 'GET'} ${url}`; if (one === hit) throw new Error('Network request failed'); if (!url.includes('/auth/') && !hit && !asked.has(one) && match(url, o?.method ?? 'GET', i++)) { hit = one; throw new Error('Network request failed'); } asked.add(one); return f0(u, o); };
    const wait = g.setTimeout; g.setTimeout = (f: any, ms: number, ...x: any[]) => wait(f, [1000, 2000, 4000].includes(ms) ? 1 : ms, ...x); // its pauses between tries
    try { await work(); } finally { g.fetch = f0; g.setTimeout = wait; } return !!hit;
  };

  test('reception going at any request of a sync: the family’s roads stay, and somebody really out of the family still loses them', async () => {
    const f = await relative('j0', roads('j')), p = await phone(), a = await up(p, 'j1'); await drive(p, ['j-mine']); await p.cloud.joinFamily(f.code, true); expect(await of(p, f.id)).toEqual(roads('j'));
    let n = 0; const seen: string[] = [];
    for (;;) { const at = n; const hit = await breaking((_u, _m, i) => i === at, () => p.sync.fullSync()); if (!hit) break; n++; seen.push(`${(await of(p, f.id)).length} ${p.store.get().members.length} ${!!p.store.get().cloud.familyId}`); }
    expect([...new Set(seen)]).toEqual(['3 2 true']); expect(n).toBeGreaterThan(7); await p.sync.fullSync(); expect([p.store.get().cloud.error, await sent(a)]).toEqual([null, ['j-mine']]);
    await fake.pool.query('delete from public.family_members where user_id = $1', [a]); await p.sync.fullSync(); expect([await of(p, f.id), p.store.get().members, p.store.get().cloud.familyId]).toEqual([[], [], null]);
  });

  test('nobody gets stuck: creating, joining, leaving, a new code, first sign-in and an opened invitation, with the family’s request failing', async () => {
    const family = (u: string, m: string) => /\/(family_members|families)\?/.test(u) && m === 'GET', f = await relative('k0', roads('k')), p = await phone(); await up(p, 'k1');
    for (const which of [/family_members/, /families/]) {
      expect(await breaking((u, m) => family(u, m) && which.test(u), () => p.cloud.createFamily('Ours', true))).toBe(true); await p.cloud.createFamily('Ours', true); expect(p.store.get().cloud.familyName).toBe('Ours'); // pressed again: it is there
      offline = false; const f0 = g.fetch; g.fetch = async (u: any, o: any) => { if (family(String(u?.url ?? u), o?.method ?? 'GET')) throw new Error('Network request failed'); return f0(u, o); };
      await p.cloud.leaveFamily(); g.fetch = f0; expect(p.store.get().cloud.familyId).toBeNull();
    }
    expect(await breaking((u, m) => family(u, m), () => p.cloud.joinFamily(f.code, true))).toBe(true); await p.sync.fullSync(); expect([p.store.get().cloud.familyName, await of(p, f.id)]).toEqual(['Family', roads('k')]);
    await p.cloud.leaveFamily(); await p.cloud.createFamily('Mine', true); const was = p.store.get().cloud.inviteCode; await expect(breaking((u, m) => family(u, m), () => p.cloud.regenerateInvite())).rejects.toBeTruthy(); expect(p.store.get().cloud.inviteCode).toBeNull(); // never the old one, which no longer works
    await p.sync.fullSync(); expect(p.store.get().cloud.inviteCode).not.toBe(was); expect(p.store.get().cloud.inviteCode).toBeTruthy(); await p.cloud.leaveFamily(); await p.cloud.joinFamily(f.code, true);
    // a new phone: signed in, everything restored, and the family with the next sync
    const r = await phone(); expect(await breaking((u, m) => family(u, m), () => r.cloud.signIn(mail('k1'), pass))).toBe(true); expect(r.store.get().cloud.signedIn).toBe(true); await r.sync.fullSync(); expect(await of(r, f.id)).toEqual(roads('k'));
    offline = true; await r.cloud.initCloud(); await r.sync.fullSync(); offline = false; expect([r.store.get().cloud.signedIn, await of(r, f.id)]).toEqual([true, roads('k')]);
    const z = await phone(), inv = require('../invite') as typeof import('../invite'); await up(z, 'k2'); await inv.savePendingInvite(f.code); await breaking((u) => /join_family/.test(u), () => z.cloud.joinPendingInvite()); expect(await inv.getPendingInvite()).toBe(f.code);
    expect(await z.cloud.joinPendingInvite()).toBe('Family'); expect(await inv.getPendingInvite()).toBeNull(); await z.cloud.leaveFamily(); await inv.savePendingInvite('WRONG99'); await z.cloud.joinPendingInvite(); expect(await inv.getPendingInvite()).toBeNull();
  });

  test('a member who has used this phone too: what they share is fetched once, not at every sync', async () => {
    const p = await phone(), a = await up(p, 'l1'); await drive(p, roads('l')); await p.sync.fullSync(); await p.cloud.createFamily('Family', true); const code = p.store.get().cloud.inviteCode!; await p.cloud.signOut();
    await up(p, 'l2'); await p.cloud.joinFamily(code, true); expect(await of(p, a)).toEqual(roads('l')); await p.sync.fullSync(); expect(await of(p, a)).toEqual(roads('l'));
    const f0 = g.fetch; let whole = 0; g.fetch = async (u: any, o: any) => { if (/explored_pieces\?.*order=piece_id/.test(String(u?.url ?? u)) && String(u?.url ?? u).includes(a)) whole++; return f0(u, o); };
    await run(p, 'UPDATE members SET synced_at = ?', Date.now() + 120_000); await p.sync.fullSync(); g.fetch = f0; expect([whole, await of(p, a), await of(p, `kept:${a}`)]).toEqual([0, roads('l'), roads('l')]);
  });

  test('an older version left only copies of their own roads: they are fetched again, even if the signal goes as they sign in', async () => {
    const p = await phone(), a = await up(p, 'n1'); await drive(p, roads('n')); await p.sync.fullSync(); await p.cloud.signOut(); await up(p, 'n2');
    await run(p, 'DELETE FROM explored WHERE user_id IN (?, ?)', a, `kept:${a}`); for (const r of roads('n')) await run(p, 'INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, synced) VALUES (?, ?, 7, 0, 138.6, -34.9, 138.61, -34.9, 50, 0, 0, 1)', a, r);
    await p.cloud.signOut(); await breaking((u, m) => /explored_pieces/.test(u) && m === 'GET', () => p.cloud.signIn(mail('n1'), pass)); await p.sync.fullSync(); expect(await mine(p)).toEqual(roads('n'));
  });

  test('deleted with no reception, then somebody of the same family uses the phone: it is still deleted when its owner is back', async () => {
    const p = await phone(), a = await up(p, 'm1'), t = await drive(p, roads('m')); await drive(p, ['m-stays']); await p.sync.fullSync(); await p.cloud.createFamily('Family', true); const code = p.store.get().cloud.inviteCode!;
    offline = true; await p.trips.deleteJourney(t); await p.sync.fullSync(); offline = false; await p.cloud.signOut(); await up(p, 'm2'); await p.cloud.joinFamily(code, true); await p.sync.fullSync(); expect((await of(p, a)).length).toBe(4); // still in the backup
    await into(p, 'm1'); expect([await mine(p), await sent(a), await count(p, 'SELECT COUNT(*) n FROM pending_deletes')]).toEqual([['m-stays'], ['m-stays'], 0]);
  });

  test('an older version kept only the family’s copies of the owner’s roads: they are lit again, even if the first try is cut off', async () => {
    const p = await phone(), a = await up(p, 'q1'); await drive(p, roads('n')); await p.sync.fullSync(); await p.cloud.signOut(); await up(p, 'q2'); await p.sync.fullSync();
    await run(p, 'DELETE FROM explored'); for (const r of roads('n')) await run(p, "INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, synced) VALUES (?, ?, 1, 0, 1, 1, 1, 1, 1, 0, 0, 1)", a, r);
    const f0 = g.fetch; g.fetch = async (u: any, o: any) => { if (/explored_pieces/.test(String(u?.url ?? u))) throw new Error('Network request failed'); return f0(u, o); };
    await into(p, 'q1').catch(() => {}); await p.sync.fullSync().catch(() => {}); g.fetch = f0;
    await p.sync.fullSync(); expect([await mine(p), await sent(a)]).toEqual([roads('n'), roads('n')]);
  });

  test('saved places: signing up, out and in again on this phone loses none; a second phone says none came, and nothing of them was sent', async () => {
    const p = await phone(), pins = () => require('../pins') as typeof import('../pins');
    const b = await pins().createBoard({ name: 'Secretboard' });
    await pins().pinTo([b.id], { kind: 'place', place: { id: 'osm:r123', kind: 'waterfall', name: 'Morialta', lonlat: [138.72, -34.9], source: 'osm', info: {} } });
    const all = async () => { const s = await pins().loadPins(true); return [s.pins.map((x) => x.place.name), s.entries.length]; };
    await up(p, 'pins'); expect(await all()).toEqual([['Morialta'], 1]);
    await p.sync.fullSync(); await into(p, 'pins'); await p.sync.fullSync(); expect(await all()).toEqual([['Morialta'], 1]);
    const q = await phone(); await q.cloud.signIn(mail('pins'), pass); await q.sync.fullSync(); expect(await all()).toEqual([[], 0]); // they come with the saved file (pinsStay.test.ts)
  });
});
