/**
 * A person's name and whether their roads are shared: the newest choice is the one the server ends with, whatever is slow,
 * lost or late, and whichever of their phones it was made on. The app's real code against a local server; made-up people.
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }));
const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any, real = g.fetch, pass = 'correct-horse-1';
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

d('the newest choice', () => {
  let fake: FakeSupabase, n = 0;
  type Trouble = (url: string, how: string, send: () => Promise<Response>) => Promise<Response> | null;
  let trouble: Trouble = () => null;
  const writes = (url: string, how: string) => /\/rest\/v1\/profiles/.test(url) && how !== 'GET';
  beforeAll(async () => {
    fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true });
    g.fetch = async (u: any, o: any) => trouble(String(u?.url ?? u), o?.method ?? 'GET', () => real(u, { ...o, signal: undefined })) ?? real(u, o);
  });
  afterAll(async () => { g.fetch = real; await fake?.close(); });
  beforeEach(() => { trouble = () => null; });
  const there = async (id: string) => (await fake.pool.query('select display_name, color, share_history from public.profiles where id = $1', [id])).rows[0];
  const phone = async () => {
    jest.resetModules(); require('expo-sqlite').__resetAll(); require('@react-native-async-storage/async-storage/jest/async-storage-mock').clear?.();
    const p = { cloud: require('../cloud') as typeof import('../cloud'), boot: require('../bootstrap') as typeof import('../bootstrap'), sync: require('../sync') as typeof import('../sync'), db: require('../../data/db') as typeof import('../../data/db'), store: (require('../../state/store') as typeof import('../../state/store')).store };
    p.store.set({ me: { ...p.store.get().me, name: 'First' }, onboarded: true });
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
    return p;
  };
  const person = async () => { const p = await phone(), mail = `choice${n++}@example.com`; await p.cloud.signUp(mail, pass); await p.boot.saveMe({ shareHistory: false }); await p.cloud.pushProfile(); return { p, mail, id: p.store.get().me.id }; };
  /** what another phone of the same person's writes: a choice made there after reading what the server had */
  const elsewhere = (id: string, set: string) => fake.pool.query(`update public.profiles set ${set}, updated_at = greatest(now(), updated_at + interval '1 millisecond') where id = $1`, [id]);

  test('sharing on, and off again while the “on” is still on its way: off', async () => {
    const { p, id } = await person(); let first = true;
    trouble = (u, how, send) => (writes(u, how) && first ? ((first = false), wait(600).then(send)) : null);
    void p.boot.saveMe({ shareHistory: true }); await wait(150); await p.boot.saveMe({ shareHistory: false }); await wait(1500);
    expect((await there(id)).share_history).toBe(false); expect(p.store.get().me.shareHistory).toBe(false); expect((await p.db.kvGet<any>('me', null)).shareHistory).toBe(false);
  });

  test('the “on” was given up on, and lands after the “off”: still off', async () => {
    const { p, id } = await person(); let late: (() => Promise<Response>) | null = null;
    trouble = (u, how, send) => (writes(u, how) && !late ? ((late = send), Promise.reject(new Error('Network request failed'))) : null);
    await p.boot.saveMe({ shareHistory: true }); await p.cloud.pushProfile().catch(() => {}); // tried again, or not
    await p.boot.saveMe({ shareHistory: false }); await p.cloud.pushProfile();
    await late!(); expect((await there(id)).share_history).toBe(false);
  });

  test('pressed on, off, on, off quickly: what is on the phone and on the server is the last press', async () => {
    const { p, id } = await person();
    for (const on of [true, false, true, false]) void p.boot.saveMe({ shareHistory: on });
    await wait(1500); expect((await p.db.kvGet<any>('me', null)).shareHistory).toBe(false); expect((await there(id)).share_history).toBe(false);
    for (const on of [true, false, true]) void p.boot.saveMe({ shareHistory: on });
    await wait(1500); expect((await p.db.kvGet<any>('me', null)).shareHistory).toBe(true); expect((await there(id)).share_history).toBe(true);
  });

  test('sharing on with its answer lost, then off on another phone: this phone’s next backup leaves it off', async () => {
    const { p, id } = await person();
    trouble = (u, how, send) => (writes(u, how) ? send().then(() => { throw new Error('Network request failed'); }) : null);
    await p.boot.saveMe({ shareHistory: true }); await p.cloud.pushProfile().catch(() => {}); trouble = () => null;
    expect((await there(id)).share_history).toBe(true);
    await elsewhere(id, 'share_history = false'); await p.sync.fullSync();
    expect((await there(id)).share_history).toBe(false); expect(p.store.get().me.shareHistory).toBe(false);
  });

  test('turned on here after another phone changed only the colour: on, and the colour comes too', async () => {
    const { p, id } = await person(); await elsewhere(id, "color = '#123456'"); await wait(20);
    await p.boot.saveMe({ shareHistory: true }); await p.cloud.pushProfile();
    expect(await there(id)).toMatchObject({ share_history: true, color: '#123456' }); expect(p.store.get().me).toMatchObject({ shareHistory: true, color: '#123456' });
  });

  test('sharing turned off on another phone, then “yes” when joining a family here: the yes counts, and a “no” stays no', async () => {
    const { p, id } = await person(); await p.boot.saveMe({ shareHistory: true }); await p.cloud.pushProfile(); expect((await there(id)).share_history).toBe(true);
    await elsewhere(id, 'share_history = false'); await wait(20); // this phone hasn't heard
    await p.cloud.createFamily('Made up', true); expect((await there(id)).share_history).toBe(true); expect(p.store.get().me.shareHistory).toBe(true);
    await p.cloud.leaveFamily(); await p.cloud.createFamily('Made up too', false); expect((await there(id)).share_history).toBe(false);
  });

  test('a new name with no reception, then signed out and in: it is kept, and sent', async () => {
    const { p, id, mail } = await person();
    trouble = (u, how) => (writes(u, how) ? Promise.reject(new Error('Network request failed')) : null);
    await p.boot.saveMe({ name: 'New name' }); await wait(200); trouble = () => null;
    await p.cloud.signOut(); await p.cloud.signIn(mail, pass);
    expect(p.store.get().me.name).toBe('New name'); expect((await there(id)).display_name).toBe('New name');
    // and with somebody else on the phone in between
    trouble = (u, how) => (writes(u, how) ? Promise.reject(new Error('Network request failed')) : null);
    await p.boot.saveMe({ name: 'Newer name' }); await wait(200); trouble = () => null;
    await p.cloud.signOut(); await p.cloud.signUp(`between${n++}@example.com`, pass); expect(p.store.get().me.name).not.toBe('Newer name');
    await p.cloud.signOut(); await p.cloud.signIn(mail, pass); expect(p.store.get().me.name).toBe('Newer name'); expect((await there(id)).display_name).toBe('Newer name');
  });

  test('a name changed on another phone: this one’s backup brings it here, and doesn’t send the old one back', async () => {
    const { p, id } = await person(); await elsewhere(id, "display_name = 'Changed there'"); await p.sync.fullSync();
    expect((await there(id)).display_name).toBe('Changed there'); expect(p.store.get().me.name).toBe('Changed there'); expect((await p.db.kvGet<any>('me', null)).name).toBe('Changed there');
    // changed in both places: the later one
    trouble = (u, how) => (writes(u, how) ? Promise.reject(new Error('Network request failed')) : null);
    await p.boot.saveMe({ name: 'Mine first' }); await wait(200); await elsewhere(id, "display_name = 'Theirs after'"); trouble = () => null; await p.sync.fullSync();
    expect((await there(id)).display_name).toBe('Theirs after'); expect(p.store.get().me.name).toBe('Theirs after');
  });

  test('chosen here, and then back again after another phone changed it: this last choice counts', async () => {
    const { p, id } = await person(); await p.boot.saveMe({ name: 'Mine', color: '#111111' }); await p.cloud.pushProfile();
    trouble = (u, how) => (writes(u, how) ? Promise.reject(new Error('Network request failed')) : null);
    await p.boot.saveMe({ name: 'Other', color: '#222222' }); await p.cloud.pushProfile().catch(() => {}); await elsewhere(id, "display_name = 'Theirs', color = '#333333'"); await wait(20);
    await p.boot.saveMe({ name: 'Mine', color: '#111111' }); await p.cloud.pushProfile().catch(() => {}); trouble = () => null; await p.sync.fullSync();
    expect(await there(id)).toMatchObject({ display_name: 'Mine', color: '#111111' }); expect(p.store.get().me).toMatchObject({ name: 'Mine', color: '#111111' });
  });

  test('signing in over a connection that hangs can be stopped: quickly, and nobody is signed in, then or later', async () => {
    const { p, mail } = await person(); await p.cloud.signOut();
    for (const which of [/\/token/, /\/profiles/]) {
      const hung: (() => void)[] = [];
      trouble = (u, _h, send) => (which.test(u) ? new Promise<Response>((r, no) => { hung.push(() => { send().then(r, no); }); }) : null);
      const going = p.cloud.signIn(mail, pass).then(() => 'in', (e) => e.message); await wait(300);
      const began = Date.now(); p.cloud.stopSigningIn(); expect(await going).toBe(p.cloud.STOPPED); expect(Date.now() - began).toBeLessThan(1500);
      trouble = () => null; hung.forEach((f) => f()); await wait(400);
      expect([p.store.get().cloud.signedIn, await p.cloud.currentUserId()]).toEqual([false, null]);
    }
    await p.cloud.signIn(mail, pass); expect(p.store.get().cloud.signedIn).toBe(true); // and it isn't stuck
  });

  test('the page says it is still trying after about ten seconds, with a way to stop', () => {
    const s = require('fs').readFileSync(require('path').join(__dirname, '../../app/account.tsx'), 'utf8');
    expect(s).toMatch(/setTimeout\(\(\) => setSlow\(true\), 10_000\)/); expect(s).toMatch(/\{slow \? [\s\S]{0,300}Still trying[\s\S]{0,400}title="Stop"/);
    expect(s).toMatch(/accessibilityLiveRegion="polite"/);
  });
});
