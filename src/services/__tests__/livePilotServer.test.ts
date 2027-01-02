/**
 * The trial as it will be used: phones with the trial's version of the app, and a server with the trial's own rules on top
 * (supabase/livefamily/trial.sql). Made-up people and places, real PostgreSQL (RLT_PG_HOST). Not a real phone, and not the real server.
 */
import * as fs from 'fs';
import * as path from 'path';
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const m = (globalThis as any).__phoneStorage as Map<string, string>;
  return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
});
const d = process.env.RLT_PG_HOST ? describe : describe.skip, g = globalThis as any, was = process.env.EXPO_PUBLIC_LIVE_PILOT, realNow = Date.now.bind(Date);
let ahead = 0;
/** everything any phone here sends to anybody, as it goes out */
const out: string[] = [], realFetch = g.fetch;
beforeAll(() => { g.fetch = (u: any, o: any) => { out.push(`${typeof u === 'string' ? u : u.url ?? u} ${typeof o?.body === 'string' ? o.body : ''}`); return realFetch(u, o); }; process.env.EXPO_PUBLIC_LIVE_PILOT = '1'; Date.now = () => realNow() + ahead; });
afterAll(() => { g.fetch = realFetch; if (was == null) delete process.env.EXPO_PUBLIC_LIVE_PILOT; else process.env.EXPO_PUBLIC_LIVE_PILOT = was; Date.now = realNow; });

async function phone(fake: FakeSupabase, name: string) {
  g.__sqliteDbs = new Map(); g.__phoneStorage = new Map(); jest.resetModules();
  const p = { db: require('../../data/db') as typeof import('../../data/db'), store: require('../../state/store').store as typeof import('../../state/store').store, cloud: require('../cloud') as typeof import('../cloud'), live: require('../live') as typeof import('../live') };
  await p.db.getDb();
  p.store.set({ me: { ...p.store.get().me, name, color: '#3A86FF' }, onboarded: true });
  await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
  await p.cloud.signUp(`${name.toLowerCase()}@example.com`, 'correct-horse-1');
  return p;
}
type Phone = Awaited<ReturnType<typeof phone>>;
const fix = (lat: number, lon: number) => ({ timestamp: Date.now(), coords: { latitude: lat, longitude: lon, accuracy: 6, speed: 15, heading: 90, altitude: null, altitudeAccuracy: null } }) as any;
async function go(p: Phone, ...f: [number, number][]) { ahead += 21_000; const s = p.live.liveState(), before = `${s.sentAt} ${s.hidden}`; p.live.onRecordedFixes(f.map(([a, b]) => fix(a, b))); for (let i = 0; i < 150; i++) { const n = p.live.liveState(); if (`${n.sentAt} ${n.hidden}` !== before) return; await new Promise((r) => setTimeout(r, 20)); } }
const seen = async (p: Phone, who: string) => { await p.live.refreshLiveSessions(); return p.live.liveState().sessions.flatMap((s) => s.members).find((m) => m.name === who)?.pos ?? null; };
const problem = async (x: Promise<any>) => { try { await x; return 'no error'; } catch (e: any) { return String(e.message); } };

d('the trial', () => {
  let fake: FakeSupabase, ana: Phone, ben: Phone, cy: Phone;
  const sql = (q: string) => fake.pool.query(q);
  beforeAll(async () => {
    fake = await startFakeSupabase({ host: process.env.RLT_PG_HOST!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true });
    await sql(fs.readFileSync(path.join(__dirname, '../../../supabase/livefamily/trial.sql'), 'utf8'));
    ana = await phone(fake, 'Ana'); ben = await phone(fake, 'Ben'); cy = await phone(fake, 'Cy');
    for (const n of ['ana', 'ben']) await sql(`select private.live_allow('${n}@example.com', true)`);
  });
  afterAll(async () => { await fake?.close(); });

  test('off: it says so, with no made-up people. Switched on: a phone that heard "off" asks again within seconds', async () => {
    expect(await ana.live.checkLive()).toBe('preview');
    expect(ana.live.liveProblem(new Error(await problem(ana.live.createSession({ kind: 'share', minutes: 60 }))))).toMatch(/isn’t switched on/);
    await sql('select private.live_on()'); ahead += 11_000;
    expect(await ana.live.checkLive()).toBe('server');
    await ana.live.confirmAdult(); await ben.live.checkLive(true); await ben.live.confirmAdult();
  });

  test('somebody not named is told so in plain words, and gets no further with an invitation', async () => {
    expect(await cy.live.checkLive(true)).toBe('server');
    expect(cy.live.liveProblem(new Error(await problem(cy.live.confirmAdult())))).toMatch(/Only the people testing/);
    expect(cy.live.liveState().adult).toBe(false);
  });

  test('nobody shares before their phone knows where home is, and it goes quiet within 500 m of it', async () => {
    expect(await problem(ana.live.createSession({ kind: 'share', minutes: 60 }))).toBe('live_home');
    await ana.live.setLiveHome([138.60123, -34.90123], 'A made-up street');
    expect(ana.live.liveState().home).toBe(true);
    const id = await ana.live.createSession({ kind: 'share', minutes: 720, until_finish: true, showTrail: true }), s = ana.live.liveState().sessions[0];
    expect(s.maxEndsAt - Date.now()).toBeLessThanOrEqual(120 * 60_000 + 1000);
    await ben.live.joinInvite(ana.live.liveState().codes[id]);
    await go(ana, [-34.9, 138.602], [-34.9, 138.604]); // 370 m away
    expect(ana.live.liveState().hidden).toBe(true); expect(await seen(ben, 'Ana')).toBeNull();
    await go(ana, [-34.9, 138.62], [-34.9, 138.63]);
    expect(await seen(ben, 'Ana')).toMatchObject({ lat: -34.9, lon: 138.63, trail: [] }); // asked for a trail: none is sent
    await go(ana, [-34.9, 138.605]);
    expect(await seen(ben, 'Ana')).toMatchObject({ lon: 138.63 }); // home again: they only have where it was before
    await ana.live.endSession(id); expect(await seen(ben, 'Ana')).toBeNull();
    // live.ts knows where home is only to keep quiet there: it is in nothing that left the phone, and neither is any position near it
    const posts = out.filter((x) => x.includes('live_post'));
    expect(posts.some((x) => x.includes('138.63'))).toBe(true);
    expect(out.filter((x) => /138\.60|34\.901|made-up street|own:places|ownPlaces/.test(x))).toEqual([]);
  });

  test('nobody is asked to meet near home, and who joins must say where home is before sharing too', async () => {
    expect(ana.live.liveProblem(new Error(await problem(ana.live.createSession({ kind: 'meet', minutes: 60, sharing: true, meeting: { lat: -34.9, lon: 138.604 } }))))).toMatch(/close to home/);
    const id = await ana.live.createSession({ kind: 'meet', minutes: 60, sharing: true, meeting: { lat: -34.95, lon: 138.65, name: 'Test Kiosk' } });
    expect(await problem(ana.live.setMeeting(id, { lat: -34.9, lon: 138.604, name: null, note: null }))).toBe('live_near_home');
    await ben.live.joinInvite(ana.live.liveState().codes[id]);
    expect(await problem(ben.live.startSharing(id))).toBe('live_home');
    await ben.live.setLiveHome([138.7, -34.8]); await ben.live.startSharing(id);
    await go(ben, [-34.93, 138.64]); expect(await seen(ana, 'Ben')).toMatchObject({ lat: -34.93 });
  });

  test('taken off the list, or switched off: gone from the other phone, and this one stops sending', async () => {
    await sql(`select private.live_disallow('ben@example.com')`);
    expect(await seen(ana, 'Ben')).toBeNull();
    await ben.live.refreshLiveSessions(); expect(ben.live.liveState().sessions).toEqual([]);
    await go(ana, [-34.94, 138.64]); expect(ana.live.liveState().sessions.length).toBe(1);
    await sql('select private.live_off()');
    await ana.live.refreshLiveSessions(); expect(ana.live.liveState().sessions).toEqual([]);
    await go(ana, [-34.95, 138.64]); expect((await sql('select count(*)::int n from private.live_positions')).rows[0].n).toBe(0);
  });
});
