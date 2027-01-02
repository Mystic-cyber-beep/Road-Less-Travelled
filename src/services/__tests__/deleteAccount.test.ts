/**
 * "Delete my account" takes every photo off the server, or doesn't delete the account at all: docs/legal/DELETE_ACCOUNT.md
 * promises it, and once the account is gone nobody can reach what was left. The app's real code against a local server.
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any, real = g.fetch;

d('deleting an account', () => {
  let fake: FakeSupabase, n = 0, uid: string, p: { cloud: typeof import('../cloud'); data: typeof import('../dataExport'); db: typeof import('../../data/db'); store: typeof import('../../state/store') };
  /** what goes wrong: a request it is true for never gets there ('lost': gets there, and its answer doesn't come back) */
  let fails: (url: string, method: string, body: string) => boolean | 'lost' = () => false, asked: string[] = [];
  beforeAll(async () => {
    fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true });
    g.fetch = async (url: any, o: any) => {
      const u = String(url?.url ?? url), f = fails(u, o?.method ?? 'GET', String(o?.body ?? '')); asked.push(`${o?.method ?? 'GET'} ${u.replace(/^.*\/v1\//, '')}`);
      if (f === true) throw new Error('Network request failed');
      const r = await real(url, o); if (f === 'lost') throw new Error('Network request failed'); return r;
    };
  });
  afterAll(async () => { g.fetch = real; await fake?.close(); });
  const count = async (sql: string, ...a: unknown[]) => Number((await fake.pool.query(sql, a)).rows[0].n);
  const photos = () => count('select count(*) n from storage.objects where name like $1', `${uid}/%`), accounts = () => count('select count(*) n from auth.users where id = $1', uid);
  const kept = async () => (await (await p.db.getDb()).getFirstAsync<{ n: number }>('SELECT COUNT(*) n FROM discoveries'))!.n;
  const put = (folders: number, files: number, name = 'f') => fake.pool.query("insert into storage.objects (bucket_id, name) select 'photos', $1 || '/' || $4 || a || '/' || b || '.jpg' from generate_series(1, $2::int) a, generate_series(1, $3::int) b", [uid, folders, files, name]);
  beforeEach(async () => {
    fails = () => false; jest.resetModules(); require('expo-sqlite').__resetAll();
    p = { cloud: require('../cloud'), data: require('../dataExport'), db: require('../../data/db'), store: require('../../state/store') };
    p.store.store.set({ me: { ...p.store.store.get().me, name: 'Test' }, onboarded: true });
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await p.cloud.signUp(`gone${n++}@example.com`, 'correct-horse-1');
    uid = p.store.store.get().me.id;
    await (require('../discoveries') as typeof import('../discoveries')).saveDiscovery({ title: 'Kept', note: null as any, category: 'other', lat: -34.9, lon: 138.6, visited_at: 1, photos: [], shared: false });
    asked = [];
  });
  const onServer = async (path: string, text: string) => { const r = await real(`${fake.url}/storage/v1/object/photos/${path}`, { method: 'POST', headers: { apikey: fake.anonKey, authorization: `Bearer ${(await (await p.cloud.cloud())!.auth.getSession()).data.session!.access_token}`, 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: text }); expect(r.status).toBe(200); };
  /** a try that must stop: the account, the phone and the words */
  const stops = async (places = 1) => {
    const said = await p.data.deleteEverything().then(() => 'deleted', (e) => String(e.message));
    expect(said).toMatch(/hasn’t been deleted[\s\S]*nothing more was deleted[\s\S]*try again/i);
    expect([await accounts(), await kept(), p.store.store.get().cloud.signedIn]).toEqual([1, places, true]);
    expect(asked.filter((x) => /delete_my_account/.test(x))).toEqual([]);
  };
  const finishes = async () => { fails = () => false; await p.data.deleteEverything(); expect([await photos(), await accounts(), await kept(), !!p.store.store.get().cloud.signedIn]).toEqual([0, 0, 0, false]); };

  test('the list of folders, or of one folder’s photos, can’t be read', async () => {
    await put(3, 2);
    let lists = 0;
    for (const at of [1, 3]) { lists = 0; fails = (u) => /object\/list/.test(u) && ++lists === at; await stops(); }
    await finishes();
  });

  test('the connection goes half-way through, and trying again finishes it', async () => {
    await put(2, 300);
    let removes = 0; fails = (u, m) => m === 'DELETE' && /\/object\//.test(u) && ++removes > 1;
    await stops(); expect(await photos()).toBe(400);
    await finishes();
  });

  test('the server says yes but leaves some there', async () => {
    await put(1, 5);
    await fake.pool.query("create or replace function storage.stuck() returns trigger language plpgsql as $$ begin if old.name like '%/3.jpg' then return null; end if; return old; end $$");
    await fake.pool.query('create trigger stuck before delete on storage.objects for each row execute function storage.stuck()');
    try { await stops(); expect(await photos()).toBe(1); } finally { await fake.pool.query('drop trigger stuck on storage.objects'); }
    await finishes();
  });

  test('stopped half-way and the account kept: the photos already taken out are sent again, and nothing else changes', async () => {
    const fs = require('expo-file-system/legacy'), db = await p.db.getDb(), id = (await db.getFirstAsync<{ id: string }>('SELECT id FROM discoveries'))!.id;
    const list = [1, 2].map((i) => ({ local: `${fs.documentDirectory}photos/${i}.jpg`, remote: `${uid}/${id}/${i}.jpg` })), only = { remote: `${uid}/${id}/only-there.jpg` }, away = { remote: `${uid}/${id}/binned.jpg` }; await onServer(only.remote, 'only there'); for (const x of list) await fs.writeAsStringAsync(x.local, 'here');
    await db.runAsync('UPDATE discoveries SET photos = ?, synced = 1', JSON.stringify([...list, only]));
    await fake.pool.query("insert into storage.objects (bucket_id, name) select 'photos', unnest($1::text[])", [[...list, away].map((x) => x.remote)]);
    await fake.pool.query('update public.discoveries set photos = $2 where id = $1', [id, JSON.stringify([...list, only, away].map((x) => x.remote))]); await (require('../../data/waitingDeletes') as typeof import('../../data/waitingDeletes')).waitToDelete(db, 'photo', away.remote);
    let removed = 0; fails = (u, m) => (m === 'DELETE' && /\/object\//.test(u) ? (removed++ ? true : 'lost') : false);
    await stops(); expect(removed).toBe(1);
    const row = (await db.getFirstAsync<{ photos: string; synced: number }>('SELECT photos, synced FROM discoveries'))!;
    const now = JSON.parse(row.photos); expect(now.slice(0, 2)).toEqual(list.map(({ local }) => ({ local }))); expect(row.synced).toBe(0);
    // the one only the backup had is on the phone now, and counts as not sent like the others; the one deleted here isn't fetched
    expect(now).toHaveLength(3); expect(now[2].remote).toBeUndefined(); expect(await fs.readAsStringAsync(now[2].local)).toBe('only there');
    await finishes();
  });

  test('photos only the backup has, also of a place this phone hasn’t got: they come here first, and if they can’t, none is taken out', async () => {
    const fs = require('expo-file-system/legacy'), sync = require('../sync') as typeof import('../sync'), db = await p.db.getDb(), id = (await db.getFirstAsync<{ id: string }>('SELECT id FROM discoveries'))!.id, other = p.db.uuid();
    await sync.fullSync();
    const a = `${uid}/${id}/a.jpg`, b = `${uid}/${other}/b.jpg`; await onServer(a, 'photo a'); await onServer(b, 'photo b');
    await fake.pool.query('update public.discoveries set photos = $2 where id = $1', [id, JSON.stringify([a])]);
    await fake.pool.query("insert into public.discoveries (id, user_id, title, category, lat, lon, visited_at, photos, shared, created_at, updated_at) select $1, user_id, 'From the other phone', category, lat, lon, visited_at, $2::jsonb, false, created_at, updated_at from public.discoveries where id = $3", [other, JSON.stringify([b]), id]);
    fails = (u) => /object\/sign.*b\.jpg/.test(u);
    const said = await p.data.deleteEverything().then(() => 'deleted', (e) => String(e.message));
    expect(said).toMatch(/hasn’t been deleted[\s\S]*only in your backup[\s\S]*try again/); expect([await photos(), await accounts()]).toEqual([2, 1]);
    fails = (u, m) => m === 'DELETE' && /\/object\//.test(u); await stops(2);
    for (const [x, words] of [[id, 'photo a'], [other, 'photo b']]) { const [ph] = JSON.parse((await db.getFirstAsync<{ photos: string }>('SELECT photos FROM discoveries WHERE id = ?', x))!.photos); expect(await fs.readAsStringAsync(ph.local)).toBe(words); }
    await finishes();
  });

  test('no backup begins while the account is being deleted, and one is asked for again if that fails', async () => {
    const sync = require('../sync') as typeof import('../sync'); let go: () => void = () => {}, fail: (e: Error) => void = () => {};
    const gone = sync.withoutBackup(() => new Promise<void>((r, j) => { go = r; fail = j; })); await new Promise((r) => setTimeout(r, 20)); asked = [];
    await sync.fullSync(); await sync.fullSync({ asked: true }); expect(asked).toEqual([]);
    fail(new Error('no')); await expect(gone).rejects.toThrow('no'); await sync.fullSync(); expect(asked.length).toBeGreaterThan(0); void go;
  });

  test.each([['a backup is sending photos', false], ['the connection drops, a backup starts, and Delete is pressed again', true]])('%s: none is left behind', async (_, dropped) => {
    const fs = require('expo-file-system/legacy'), db = await p.db.getDb(), sync = require('../sync') as typeof import('../sync'), id = (await db.getFirstAsync<{ id: string }>('SELECT id FROM discoveries'))!.id;
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2]), Buffer.alloc(5000, 'n'), Buffer.from([0xff, 0xd9])]).toString('base64');
    const list = [1, 2, 3, 4, 5, 6].map((i) => ({ local: `${fs.documentDirectory}photos/${i}.jpg`, ...(dropped ? { remote: `${uid}/${id}/${i}.jpg` } : {}) }));
    await fs.makeDirectoryAsync(`${fs.documentDirectory}photos/`, { intermediates: true }).catch(() => {}); for (const x of list) await fs.writeAsStringAsync(x.local, jpg, { encoding: 'base64' });
    await db.runAsync('UPDATE discoveries SET photos = ?, synced = ?', JSON.stringify(list), dropped ? 1 : 0);
    if (dropped) { await fake.pool.query("insert into storage.objects (bucket_id, name) select 'photos', unnest($1::text[])", [list.map((x: any) => x.remote)]); fails = (u, m) => (m === 'DELETE' && /\/object\//.test(u) ? 'lost' : false); await stops(); fails = () => false; }
    const f0 = g.fetch; let begun = 0;
    g.fetch = async (u: any, o: any) => { if (o?.method === 'POST' && /\/object\/photos/.test(String(u?.url ?? u))) { begun++; await new Promise((r) => setTimeout(r, 700)); } return f0(u, o); };
    try {
      const backup = sync.fullSync(); while (!begun) await new Promise((r) => setTimeout(r, 10));
      const gone = p.data.deleteEverything(); void sync.fullSync(); await gone; await backup; await new Promise((r) => setTimeout(r, 1500));
    } finally { g.fetch = f0; }
    expect([await accounts(), await photos(), begun]).toEqual([0, 0, 1]); // it stopped after the one it was sending
  });

  test('somebody else’s sign-in left on this phone: their account is never the one deleted', async () => {
    p.store.store.set({ me: { ...p.store.store.get().me, id: 'another' } }); await put(1, 1);
    await expect(p.data.deleteEverything()).rejects.toThrow(/Nothing was deleted/); expect([await accounts(), await photos(), await kept()]).toEqual([1, 1, 1]);
  });

  test('more than one page of folders, and of photos in one', async () => {
    await put(1010, 1); await put(1, 1020, 'big');
    // counted as they are taken away one by one: the account's own deletion sweeps the list, but not the files themselves
    let left = -1; const f0 = g.fetch; g.fetch = async (u: any, o: any) => { if (/delete_my_account/.test(String(u))) left = await photos(); return f0(u, o); };
    try { await finishes(); } finally { g.fetch = f0; }
    expect(left).toBe(0);
  });

  test('the photos went but the account’s own answer was lost: trying again ends it', async () => {
    await put(1, 2); fails = (u) => (/delete_my_account/.test(u) ? 'lost' : false);
    await expect(p.data.deleteEverything()).rejects.toThrow(/couldn’t finish[\s\S]*try again/); expect(await kept()).toBe(1);
    await finishes();
  });
});
