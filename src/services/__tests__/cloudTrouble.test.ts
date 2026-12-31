/**
 * Backup when things go wrong: edits made while a record is on its way, connections that hang or
 * drop, records the server refuses, and carrying on by itself. The app's real sync code against a
 * local PostgreSQL with the real schema (test/fake-supabase.ts); made-up data only.
 * Needs RLT_PG_HOST, like cloudSync.test.ts. Skipped otherwise.
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(60_000);
jest.mock('@react-native-community/netinfo', () => ({
  fetch: async () => ({ isConnected: true, isInternetReachable: true }),
  addEventListener: () => () => {},
}));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const PG = process.env.RLT_PG_HOST;
const d = PG ? describe : describe.skip;
const g = globalThis as any;
const realFetch = g.fetch;
const WHERE: Buffer = require('fs').readFileSync(require('path').join(__dirname, '../../../test/fixtures/photos/says-where.jpg')); // a made-up place
const CLEAN = Buffer.from(require('../../core/photoMeta').withoutDetails(WHERE)).toString('base64');

d('backup in trouble', () => {
  let fake: FakeSupabase;
  let cloud: typeof import('../cloud');
  let sync: typeof import('../sync');
  let store: typeof import('../../state/store');
  let db: import('expo-sqlite').SQLiteDatabase;
  let uuid: () => string;
  let me = '';
  /** what happens to a request before it reaches the server */
  let trouble: ((url: string, init: any) => Promise<Response | void> | Response | void) | null = null;
  const server = async (sql: string, ...p: unknown[]) => (await fake.pool.query(sql, p)).rows;
  const here = async (sql: string, ...p: any[]) => (await db.getFirstAsync<any>(sql, ...p));
  const problem = () => store.store.get().cloud.error ?? null;

  beforeAll(async () => {
    fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' });
    g.fetch = async (url: any, init: any) => (await trouble?.(String(url?.url ?? url), init)) || realFetch(url, init);
    require('expo-sqlite').__resetAll();
    cloud = require('../cloud'); sync = require('../sync'); store = require('../../state/store');
    db = await require('../../data/db').getDb(); uuid = require('../../data/db').uuid;
    store.store.set({ me: { ...store.store.get().me, name: 'Test', color: '#E5484D' }, onboarded: true });
    await cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
    await cloud.signUp('trouble@example.com', 'correct-horse-1');
    me = store.store.get().me.id;
  });
  afterAll(async () => { g.fetch = realFetch; await fake?.close(); });
  beforeEach(() => { trouble = null; });

  const drive = async (title: string, len = 120) => {
    const id = uuid();
    await db.runAsync(`INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, title, updated_at, synced) VALUES (?, ?, 1, 2, 'complete', 'driver', ?, ?, 1, 0)`, id, me, len, title);
    return id;
  };
  const roads = async (prefix: string, n: number) => {
    for (let i = 0; i < n; i++)
      await db.runAsync(`INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, synced) VALUES (?, ?, 1, ?, 138.6, -34.9, 138.6, -34.9, 50, 'R', 'residential', 0, 1, 1, 1, 0)`, me, `${prefix}${i}`, i);
  };
  /** runs `change` once, while the first request that matches is on its way */
  const during = (match: RegExp, change: () => Promise<unknown>) => {
    let done = false;
    trouble = async (url, init) => { if (!done && init?.method === 'POST' && match.test(url)) { done = true; await change(); } };
  };

  test('trying the photos again: the server doesn’t answer what it can keep, and the rest of the backup goes all the same', async () => {
    const kv = `photos:tried:${me}`, tried = async () => (await here('SELECT v FROM kv WHERE k = ?', kv))?.v ?? null;
    await db.runAsync('DELETE FROM kv WHERE k = ?', kv);
    const j = await drive('Retry'); await roads('retry', 2); let asked = 0;
    trouble = (url) => (/explored_pieces\?select=private&/.test(url) && !asked++ ? new Response('{"message":"busy"}', { status: 400 }) : undefined);
    await sync.fullSync(); expect(asked).toBeGreaterThan(1); expect(problem()).toBeNull(); expect(await tried()).toBeNull(); // asked again next time
    expect([(await server('select id from public.journeys where id = $1', j)).length, (await server("select piece_id from public.explored_pieces where piece_id like 'retry%'")).length]).toEqual([1, 2]);
    trouble = null; await sync.fullSync(); expect(await tried()).not.toBeNull();
  });

  test('a change made while the old copy is being sent is sent too', async () => {
    const j = await drive('Before');
    during(/\/journeys/, () => db.runAsync(`UPDATE journeys SET title = 'After', synced = 0 WHERE id = ?`, j));
    await sync.fullSync();
    expect((await here('SELECT synced FROM journeys WHERE id = ?', j)).synced).toBe(0); // still to go, and shown as such
    expect(store.store.get().cloud.backup?.waiting).toBe(1);
    trouble = null;
    await sync.fullSync();
    expect((await server('select title from public.journeys where id = $1', j))[0].title).toBe('After');
    expect(store.store.get().cloud.backup?.waiting).toBe(0);
  });

  test('a road driven again while it is being sent keeps its new count', async () => {
    await roads('again-', 3);
    during(/explored_pieces/, () => db.runAsync(`UPDATE explored SET times = 2, synced = 0 WHERE piece_id = 'again-1'`));
    await sync.fullSync();
    expect((await server(`select times from public.explored_pieces where piece_id = 'again-1'`))[0].times).toBe(2);
  });

  test('a road that becomes work-only while others are being sent is not sent', async () => {
    const j = await drive('To the office');
    await roads('work-', 700); // two lots
    for (let i = 0; i < 700; i++) await db.runAsync('INSERT INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', j, `work-${i}`);
    during(/explored_pieces/, async () => {
      await db.runAsync(`UPDATE journeys SET purpose = 'work', synced = 0 WHERE id = ?`, j);
      await db.runAsync(`UPDATE explored SET synced = 0 WHERE piece_id LIKE 'work-%'`);
    });
    await sync.fullSync();
    expect(problem()).toBeNull();
    expect(await server(`select 1 from public.explored_pieces where piece_id like 'work-%'`)).toHaveLength(0);
    expect((await here(`SELECT COUNT(*) n FROM explored WHERE piece_id LIKE 'work-%' AND synced = 2`)).n).toBe(700);
  });

  test('no photo reaches the server with where it was taken, and photos already kept or backed up are not touched', async () => {
    const FS = require('expo-file-system/legacy'), says = (b?: Buffer) => /GPS|12\.58|xmpmeta/.test(b!.toString('latin1')), HEIC = Buffer.from('ftypheic GPSLatitude 12.58');
    const at = (n: string) => `${FS.documentDirectory}photos/${n}.jpg`, put = (n: string, b: Buffer) => FS.writeAsStringAsync(at(n), b.toString('base64'), { encoding: 'base64' });
    const place = async (photos: unknown[], synced = 0) => { const id = uuid(); await db.runAsync(`INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, shared, created_at, updated_at, synced) VALUES (?, ?, 'Creek', 'other', -34.9, 138.6, 1, ?, 1, 1, 1, ?)`, id, me, JSON.stringify(photos), synced); return id; };
    const row = async (id: string) => JSON.parse((await here('SELECT photos FROM discoveries WHERE id = ?', id)).photos);
    // new ones: one is cleaned as it goes, one stays
    await put('n1', WHERE); await put('n2', HEIC);
    const fresh = await place([{ local: at('n1') }, { local: at('n2') }]);
    // copies an earlier version sent: here and there; one that can't be cleaned; and one only online
    const sent = async (name: string, b: Buffer) => { const p = `${me}/old/${name}.jpg`; const { error } = await (await cloud.cloud())!.storage.from('photos').upload(p, b, { upsert: true }); expect(error).toBeNull(); return p; };
    await put('o1', WHERE); await put('o2', HEIC);
    const o1 = await sent('o1', WHERE), o2 = await sent('o2', HEIC), o3 = await sent('o3', WHERE), o4 = await sent('o4', HEIC);
    const old = await place([{ local: at('o1'), remote: o1 }, { local: at('o2'), remote: o2 }, { remote: o3 }, { remote: o4 }], 1);
    const was = await row(old);
    await sync.fullSync(); await require('../photoMend').mendStored(); await sync.fullSync();
    expect(problem()).toBeNull();
    const [a, b] = await row(fresh);
    expect(says(fake.file(a.remote))).toBe(false); expect(b.remote).toBeUndefined();
    // the switch is off (config/release.ts, PHOTO_MEND): every stored photo and every copy is exactly as it was
    expect(require('../../config/release').PHOTO_MEND).toBe('off');
    for (const [p, is] of [[o1, WHERE], [o2, HEIC], [o3, WHERE], [o4, HEIC]] as const) expect(fake.file(p)).toEqual(is);
    for (const [n, is] of [['n1', WHERE], ['n2', HEIC], ['o1', WHERE], ['o2', HEIC]] as const) expect(Buffer.from(await FS.readAsStringAsync(at(n), { encoding: 'base64' }), 'base64')).toEqual(is);
    expect(await row(old)).toEqual(was); expect((await here("SELECT COUNT(*) n FROM pending_deletes WHERE kind = 'photo'")).n).toBe(0);
    expect((await FS.getInfoAsync(`${FS.documentDirectory}photos-before/`)).exists).toBe(false);
    // the one that couldn't go is said, never counted as backed up
    const { allBackedUp, backupLine, backupWords } = require('../../core/backupWords'), sum = () => store.store.get().cloud.backup!;
    expect(sum()).toMatchObject({ waiting: 0, stuck: 1 }); expect(allBackedUp(sum())).toBe(false);
    expect(backupWords(sum()).notes[0]).toMatch(/^1 photo isn’t backed up\. .*safe on this phone.*again after each app update/); expect(backupWords(sum()).line).not.toMatch(/^All/); expect(backupLine('a@b.c', sum())).toContain('1 photo or video is only on this phone');
    // not tried over and over; tried again with the next version, or when asked. This time the phone can draw it
    const before = { n2: await FS.readAsStringAsync(at('n2'), { encoding: 'base64' }) };
    const M = require('expo-image-manipulator').ImageManipulator, was2 = M.manipulate; let drew = 0;
    M.manipulate = () => ({ renderAsync: async () => ({ width: 4, height: 3, saveAsync: async () => { drew++; const uri = `${FS.cacheDirectory}drawn-${drew}.jpg`; await FS.writeAsStringAsync(uri, WHERE.toString('base64'), { encoding: 'base64' }); return { uri }; } }) });
    try {
      await sync.fullSync(); expect(drew).toBe(0);
      await require('../../data/db').kvSet(`photos:tried:${me}`, 'an older version'); await sync.fullSync();
    } finally { M.manipulate = was2; }
    expect(drew).toBe(1); const n2 = (await row(fresh))[1];
    expect(says(fake.file(n2.remote))).toBe(false); expect(n2.held).toBeUndefined(); expect(await FS.readAsStringAsync(at('n2'), { encoding: 'base64' })).toBe(before.n2);
    expect(sum()).toMatchObject({ waiting: 0, stuck: 0 }); expect(await row(old)).toEqual(was); expect(fake.file(o2)).toEqual(HEIC);
    // a pin's own cover never goes to the backup, so it is said too
    await require('../../data/db').kvSet('pins:covers', { p: { local: at('n1').replace('n1', 'cover') } }); await put('cover', WHERE); await sync.countBackup();
    expect(sum().onlyHere).toBe(1); expect(allBackedUp(sum())).toBe(false); expect(backupWords(sum()).notes[0]).toMatch(/^1 photo or video on your pins.*only on this phone/);
    await require('../../data/db').kvSet('pins:covers', {}); await sync.countBackup();
  });

  test('a photo added while its place is being sent is kept, and sent next', async () => {
    const FS = require('expo-file-system/legacy');
    const [a, b] = ['a', 'b'].map((n) => `${FS.documentDirectory}photos/${n}.jpg`);
    for (const f of [a, b]) await FS.writeAsStringAsync(f, CLEAN, { encoding: 'base64' });
    const id = uuid();
    await db.runAsync(`INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, shared, created_at, updated_at, synced) VALUES (?, ?, 'Creek', 'other', -34.9, 138.6, 1, ?, 0, 1, 1, 0)`, id, me, JSON.stringify([{ local: a }]));
    during(/\/discoveries/, () => db.runAsync('UPDATE discoveries SET photos = ?, synced = 0 WHERE id = ?', JSON.stringify([{ local: a }, { local: b }]), id));
    await sync.fullSync();
    let photos = JSON.parse((await here('SELECT photos FROM discoveries WHERE id = ?', id)).photos);
    expect(photos.map((p: any) => p.local)).toEqual([a, b]);
    await sync.fullSync();
    photos = JSON.parse((await here('SELECT photos FROM discoveries WHERE id = ?', id)).photos);
    expect(photos.every((p: any) => p.remote)).toBe(true);
    expect((await server('select photos from public.discoveries where id = $1', id))[0].photos).toHaveLength(2);
  });

  test('one road and one journey the server refuses do not hold up the rest', async () => {
    await roads('ok-', 9);
    await roads('bad-', 1);
    const [first, bad, last] = [await drive('First'), await drive('Bad'), await drive('Last')];
    trouble = (url, init) => {
      if (init?.method === 'POST' && /bad-0|"Bad"/.test(String(init.body)))
        return new Response(JSON.stringify({ code: '22003', message: 'value out of range' }), { status: 400, headers: { 'content-type': 'application/json' } });
    };
    await sync.fullSync();
    expect(problem()).toMatch(/out of range/); // said, not hidden
    expect(await server(`select 1 from public.explored_pieces where piece_id like 'ok-%'`)).toHaveLength(9);
    expect(await server('select 1 from public.journeys where id = any($1)', [first, last])).toHaveLength(2);
    trouble = null;
    await sync.fullSync(); // whatever was wrong is put right: they go too
    expect(problem()).toBeNull();
    expect(await server('select 1 from public.journeys where id = $1', bad)).toHaveLength(1);
    expect(await server(`select 1 from public.explored_pieces where piece_id = 'bad-0'`)).toHaveLength(1);
  });

  test('a connection that hangs is given up, and backup carries on by itself afterwards', async () => {
    const j = await drive('Tunnel');
    cloud.REQUEST_LIMIT.ms = 300;
    sync.RETRY_MINUTES[0] = 1 / 600; // a tenth of a second
    trouble = (url, init) => new Promise((_, no) => init?.signal?.addEventListener('abort', () => no(new Error('Aborted'))));
    const t = Date.now();
    await sync.fullSync();
    expect(Date.now() - t).toBeLessThan(20_000);
    expect(problem()).toBeTruthy();
    expect(store.store.get().cloud.syncing).toBe(false);
    trouble = null;
    cloud.REQUEST_LIMIT.ms = 30_000;
    for (let i = 0; i < 100 && !(await server('select 1 from public.journeys where id = $1', j)).length; i++) await new Promise((r) => setTimeout(r, 100));
    expect(await server('select 1 from public.journeys where id = $1', j)).toHaveLength(1); // nobody pressed anything
    await sync.fullSync();
    expect(problem()).toBeNull();
  });

  test('a reply lost after the server saved it, and the app closed mid-backup, leave no duplicates and nothing behind', async () => {
    const j = await drive('Lost reply');
    await roads('lost-', 5);
    let lost = 0;
    trouble = async (url, init) => { if (init?.method === 'POST' && /explored_pieces/.test(url) && !lost++) { await realFetch(url, init); throw new Error('Network request failed'); } };
    await sync.fullSync();
    trouble = null;
    await db.runAsync('UPDATE journeys SET synced = 3 WHERE id = ?', j); // as the app being closed mid-send leaves it
    await sync.fullSync();
    expect(await server(`select 1 from public.explored_pieces where piece_id like 'lost-%'`)).toHaveLength(5);
    expect(await server('select 1 from public.journeys where id = $1', j)).toHaveLength(1);
    expect(store.store.get().cloud.backup?.waiting).toBe(0);
  });

  test('photos whose deletion failed are deleted next time', async () => {
    await db.runAsync(`INSERT INTO pending_deletes (kind, id, owners) VALUES ('photo', ?, ?)`, `${me}/x/old.jpg`, `|${me}|`);
    trouble = (url, init) => { if (init?.method === 'DELETE' && /storage/.test(url)) return new Response(JSON.stringify({ statusCode: '500', error: 'busy', message: 'busy' }), { status: 500, headers: { 'content-type': 'application/json' } }); };
    await sync.fullSync();
    expect((await here(`SELECT COUNT(*) n FROM pending_deletes WHERE kind = 'photo'`)).n).toBe(1);
    trouble = null;
    await sync.fullSync();
    expect((await here(`SELECT COUNT(*) n FROM pending_deletes WHERE kind = 'photo'`)).n).toBe(0);
  });

  describe('opening the app more than an hour after it was last used', () => {
    const storage = require('@react-native-async-storage/async-storage/jest/async-storage-mock').default ?? require('@react-native-async-storage/async-storage/jest/async-storage-mock');
    /** a new start of the app, with the hour-long sign-in run out */
    const reopen = async (renewal?: string) => {
      const key = (await storage.getAllKeys()).find((k: string) => /auth-token$/.test(k));
      const s = JSON.parse(await storage.getItem(key));
      await storage.setItem(key, JSON.stringify({ ...s, expires_at: Math.floor(Date.now() / 1000) - 10, ...(renewal ? { refresh_token: renewal } : null) }));
      const signedIn: boolean[] = [];
      store.store.set({ cloud: { ...store.store.get().cloud, signedIn: false, email: null } });
      const stop = store.store.subscribe(() => signedIn.push(store.store.get().cloud.signedIn));
      await cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
      stop();
      return signedIn;
    };

    test('no reception: still signed in, at once and after giving up; the backup carries on when it returns', async () => {
      trouble = (url) => { if (/auth\/v1\/token/.test(url)) throw new TypeError('Network request failed'); };
      expect((await reopen()).every(Boolean)).toBe(true);
      expect(store.store.get().cloud).toMatchObject({ signedIn: true, email: 'trouble@example.com' });
      expect(store.store.get().me.id).toBe(me);
      const j = await drive('Out bush');
      trouble = null;
      await cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); // back in reception, before the library's one-minute pause is over
      await sync.fullSync();
      expect(await server('select 1 from public.journeys where id = $1', j)).toHaveLength(1);
    }, 90_000);

    test('in reception: renewed', async () => {
      await reopen();
      expect(store.store.get().cloud.signedIn).toBe(true);
      expect(await cloud.currentUserId()).toBe(me);
    });

    test('refused by the server: signed out, and signing in again works', async () => {
      await reopen('not-a-real-one');
      expect(store.store.get().cloud.signedIn).toBe(false);
      await cloud.signIn('trouble@example.com', 'correct-horse-1');
      expect(store.store.get().me.id).toBe(me);
    });
  });

  // last: it signs out and back in
  test('forgotten password: a wrong code changes nothing, the right one works once, and nobody learns who has an account', async () => {
    await cloud.signOut();
    await expect(cloud.sendResetCode('nobody@example.com')).resolves.toBeUndefined();
    await cloud.sendResetCode('trouble@example.com');
    await expect(cloud.resetPassword('trouble@example.com', '000000', 'new-password-22')).rejects.toThrow(/wrong or too old/);
    expect(store.store.get().cloud.signedIn).toBe(false);
    await cloud.resetPassword('trouble@example.com', '123 456', 'new-password-22');
    expect(store.store.get().cloud.signedIn).toBe(true);
    expect(store.store.get().me.id).toBe(me);
    await cloud.signOut();
    await expect(cloud.signIn('trouble@example.com', 'correct-horse-1')).rejects.toThrow();
    await cloud.signIn('trouble@example.com', 'new-password-22');
    await expect(cloud.resetPassword('trouble@example.com', '123456', 'another-pass-33')).rejects.toThrow(/wrong or too old/);
  });

  test('a trip finished just as reception comes back, with the sign-in run out: tried again by itself; never once really signed out', async () => {
    await cloud.signOut(); await cloud.signIn('trouble@example.com', 'new-password-22'); await sync.fullSync(); // whichever account state the tests before left
    const auth = ((await cloud.cloud()) as any).auth, real = auth.getSession, soon = sync.RETRY_MINUTES.slice(), wait = (ms: number) => new Promise((r) => setTimeout(r, ms)); let asked = 0, reception = false;
    auth.getSession = async (...x: any[]) => { asked++; return reception ? real.apply(auth, x) : { data: { session: null } }; }; sync.RETRY_MINUTES.fill(1 / 600);
    try {
      const id = await drive('Finished as it came back'); await sync.fullSync(); reception = true;
      for (let i = 0; i < 60 && !(await server('select 1 from public.journeys where id = $1', id)).length; i++) await wait(50);
      expect(await server('select title from public.journeys where id = $1', id)).toEqual([{ title: 'Finished as it came back' }]); await sync.fullSync();
      // the server refused the sign-in: the library has forgotten it, though the app still says signed in
      const storage = require('@react-native-async-storage/async-storage/jest/async-storage-mock'), kept = await storage.getItem(auth.storageKey); expect(kept).toBeTruthy();
      reception = false; await storage.removeItem(auth.storageKey); expect(store.store.get().cloud.signedIn).toBe(true); await sync.fullSync(); asked = 0; await wait(500); expect(asked).toBe(0); await storage.setItem(auth.storageKey, kept);
      // and signed out while one is waiting: that one ends it
      await sync.fullSync(); await cloud.signOut(); await wait(300); asked = 0; await wait(500); expect(asked).toBe(0);
    } finally { auth.getSession = real; soon.forEach((m, i) => { sync.RETRY_MINUTES[i] = m; }); }
  });
});
