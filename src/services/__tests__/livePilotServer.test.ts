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
const out: string[] = [], sent: { fn: string; body: any; headers: Record<string, string> }[] = [], realFetch = g.fetch;
let airplane = false;
beforeAll(() => { g.fetch = (u: any, o: any) => { out.push(`${typeof u === 'string' ? u : u.url ?? u} ${typeof o?.body === 'string' ? o.body : ''}`); if (airplane) throw new TypeError('Network request failed');
  const fn = /\/rpc\/(live_\w+)/.exec(typeof u === 'string' ? u : u.url ?? String(u))?.[1]; if (fn) { const h: Record<string, string> = {}; new Headers(o?.headers).forEach((v, k) => { h[k] = v; }); sent.push({ fn, body: JSON.parse(o?.body ?? '{}'), headers: h }); }
  return realFetch(u, o); }; process.env.EXPO_PUBLIC_LIVE_PILOT = '1'; Date.now = () => realNow() + ahead; });
afterAll(() => { g.fetch = realFetch; if (was == null) delete process.env.EXPO_PUBLIC_LIVE_PILOT; else process.env.EXPO_PUBLIC_LIVE_PILOT = was; Date.now = realNow; });

async function phone(fake: FakeSupabase, name: string, known = false) {
  g.__sqliteDbs = new Map(); g.__phoneStorage = new Map(); jest.resetModules();
  const p = { db: require('../../data/db') as typeof import('../../data/db'), store: require('../../state/store').store as typeof import('../../state/store').store, cloud: require('../cloud') as typeof import('../cloud'), live: require('../live') as typeof import('../live'), gems: require('../gems') as typeof import('../gems') };
  await (require('../liveServer') as typeof import('../liveServer')).thisPhone(); // its own, while the next phone isn't here yet
  await p.db.getDb();
  p.store.set({ me: { ...p.store.get().me, name, color: '#3A86FF' }, onboarded: true });
  await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
  await (known ? p.cloud.signIn : p.cloud.signUp)(`${name.toLowerCase()}@example.com`, 'correct-horse-1');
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
  const name = (n: string) => sql(`select private.live_allow('${n}@example.com', true, (private.live_look('${n}@example.com')->>'id')::uuid)`);
  const positions = async () => (await sql('select count(*)::int n from private.live_positions')).rows[0].n as number;
  beforeAll(async () => {
    fake = await startFakeSupabase({ host: process.env.RLT_PG_HOST!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true });
    await sql(fs.readFileSync(path.join(__dirname, '../../../supabase/livefamily/trial.sql'), 'utf8'));
    ana = await phone(fake, 'Ana'); ben = await phone(fake, 'Ben'); cy = await phone(fake, 'Cy');
    for (const n of ['ana', 'ben']) await name(n);
  });
  afterAll(async () => { await fake?.close(); });

  test('off: it says so, with no made-up people. Switched on: a phone that heard "off" asks again within seconds', async () => {
    expect(await ana.live.checkLive()).toBe('preview');
    expect(ana.live.liveProblem(new Error(await problem(ana.live.createSession({ kind: 'share', minutes: 60 }))))).toMatch(/isn’t on for you/);
    await sql('select private.live_off()'); await sql('select private.live_on()'); ahead += 11_000;
    expect(await ana.live.checkLive()).toBe('server');
    await ana.live.confirmAdult(); await ben.live.checkLive(true); await ben.live.confirmAdult();
  });

  test('somebody not named is told only that it is off, and gets no further with an invitation', async () => {
    expect(await cy.live.checkLive(true)).toBe('preview');
    expect(await problem(cy.live.peekInvite('ABCDEFGHJKLMNPQR'))).toBe('live_off');
    expect(cy.live.liveProblem(new Error('live_off'))).toBe('Live sharing isn’t on for you just now.'); expect(cy.live.liveState().adult).toBe(false);
  });

  test('nobody shares before their phone knows where home is, and near it nothing is sent and the last position goes', async () => {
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
    expect(await seen(ben, 'Ana')).toBeNull(); expect(await positions()).toBe(0); // home again: not even where it was before
    expect(ana.live.liveState().sessions[0].members[0].sharing).toBe(true); // and sharing is still on
    await go(ana, [-34.9, 138.62], [-34.9, 138.63]); expect(await seen(ben, 'Ana')).toMatchObject({ lon: 138.63 });
    // no reception just as they get there: it goes as soon as there is some
    airplane = true; await go(ana, [-34.9, 138.605]); expect(ana.live.liveState().hidden).toBe(true); airplane = false;
    expect(await positions()).toBe(1); await new Promise((r) => setTimeout(r, 10_500)); expect(await positions()).toBe(0);
    // the same area every time, and it isn't round home
    const area = await ana.db.kvGet<any[]>('live:quiet', []); expect(area).toHaveLength(1); expect(Math.hypot((area[0].at[0] - 138.60123) * 91_300, (area[0].at[1] + 34.90123) * 110_900)).toBeGreaterThan(240);
    await ana.live.endSession(id); expect(await seen(ben, 'Ana')).toBeNull();
  });

  test('nobody is asked to meet near home, whoever asks, and when that can’t be told the answer is no', async () => {
    expect(ana.live.liveProblem(new Error(await problem(ana.live.createSession({ kind: 'meet', minutes: 60, sharing: true, meeting: { lat: -34.9, lon: 138.604 } }))))).toMatch(/close to home/);
    const id = await ana.live.createSession({ kind: 'meet', minutes: 60, sharing: true, meeting: { lat: -34.95, lon: 138.65, name: 'Test Kiosk' } });
    expect(await problem(ana.live.setMeeting(id, { lat: -34.9, lon: 138.604, name: null, note: null }))).toBe('live_near_home');
    expect(await problem(ana.live.setAccess(id, { lat: -34.9, lon: 138.604, name: null, note: null }))).toBe('live_near_home');
    await ben.live.joinInvite(ana.live.liveState().codes[id]);
    // the guest hasn't said where home is: they can't suggest or share anything yet
    expect(await problem(ben.live.setMeeting(id, { lat: -34.8, lon: 138.7, name: null, note: null }))).toBe('live_home');
    expect(await problem(ben.live.startSharing(id))).toBe('live_home');
    await ben.live.setLiveHome([138.7, -34.8]);
    // and with their trips not readable it isn't taken for fine
    const was = ben.gems.myPrivateSpots; (ben.gems as any).myPrivateSpots = async () => { throw new Error('disk'); }; ben.live.forgetPrivateSpots();
    expect(await problem(ben.live.setMeeting(id, { lat: -34.95, lon: 138.66, name: null, note: null }))).toBe('live_unsure'); expect(await ben.live.checkSpot([138.66, -34.95])).toContain('home');
    (ben.gems as any).myPrivateSpots = was;
    await ben.live.startSharing(id);
    await go(ben, [-34.93, 138.64]); expect(await seen(ana, 'Ben')).toMatchObject({ lat: -34.93 });
  });

  test('the same account on another phone: it is told of nothing, sends nothing, and can’t make this one send', async () => {
    const spy = await phone(fake, 'Ben', true); await spy.live.checkLive(true); await spy.live.confirmAdult(); await spy.live.setLiveHome([139.5, -34.2]);
    await spy.live.refreshLiveSessions(); expect(spy.live.liveState().sessions).toEqual([]);
    spy.live.onRecordedFixes([fix(-33.1, 139.1)]); await new Promise((r) => setTimeout(r, 300)); expect(await seen(ana, 'Ben')).toMatchObject({ lat: -34.93 });
    // started over there in Ben's name: Ben's own phone hears nothing of it, and sends only for what was pressed on it
    const theirs = await spy.live.createSession({ kind: 'share', minutes: 60 }); await ben.live.refreshLiveSessions();
    expect(ben.live.liveState().sessions.map((s) => s.id)).not.toContain(theirs);
    await go(ben, [-34.94, 138.645]); expect((await sql(`select count(*)::int n from private.live_positions where session_id = '${theirs}'`)).rows[0].n).toBe(0);
    await spy.live.endSession(theirs);
    // even a server that said it was this phone's wouldn't be believed
    const id = ben.live.liveState().sessions[0].id; await ben.db.kvSet('live:kept', { ...(await ben.db.kvGet<any>('live:kept', {})), own: [] }); ben.live.forgetLiveMemory(); await ben.live.loadLive();
    await ben.live.refreshLiveSessions(); await sql('delete from private.live_positions'); ben.live.onRecordedFixes([fix(-34.91, 138.66)]); await new Promise((r) => setTimeout(r, 300)); expect(await positions()).toBe(0);
    await ben.live.startSharing(id); await go(ben, [-34.93, 138.64]); expect(await positions()).toBe(1);
  });

  test('every message, and every part of it, is on the agreed list; home, and how far it is, are in none', async () => {
    const PLACE = ['lat', 'lon', 'name', 'note', 'at', 'acc', 'age', 'low'], AGREED: Record<string, string[]> = {
      live_ready: [], live_adult: [], live_read: [], live_hide: [], live_finish: [], live_invite: ['p_session'], live_peek: ['p_code'], live_arrive: ['p_session'], live_done: ['p_session'], live_leave: ['p_session', 'p_end'],
      live_join: ['p_code', 'p', 'p.name', 'p.color', 'p.marker'], live_sharing: ['p_session', 'p_on', 'p_minutes', 'p_marker'], live_admit: ['p_session', 'p_user', 'p_yes'], live_extend: ['p_session', 'p_minutes'], live_block: ['p_user', 'p_reason'],
      live_create: ['p', ...['kind', 'minutes', 'pickup', 'mutual', 'until_finish', 'title', 'sharing', 'meeting', 'name', 'color', 'marker', ...PLACE.map((k) => `meeting.${k}`)].map((k) => `p.${k}`)],
      live_post: ['p', ...['lat', 'lon', 'acc', 'heading', 'moving', 'at', 'marker', 'low'].map((k) => `p.${k}`)], live_place: ['p_session', 'p_what', 'p_pin', ...PLACE.map((k) => `p_pin.${k}`)] };
    const parts = (o: any, at = ''): string[] => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).flatMap((k) => [`${at}${k}`, ...parts(o[k], `${at}${k}.`)]) : []);
    const HEADERS = ['accept', 'apikey', 'authorization', 'content-profile', 'content-type', 'x-client-info', 'x-supabase-api-version', 'x-rlt-device', 'x-rlt-live', 'prefer'];
    expect(new Set(sent.map((m) => m.fn)).size).toBeGreaterThan(8); expect(sent.filter((m) => m.fn === 'live_post').length).toBeGreaterThan(4);
    for (const m of sent) { expect({ fn: m.fn, more: parts(m.body).filter((k) => !AGREED[m.fn]?.includes(k)) }).toEqual({ fn: m.fn, more: [] }); expect(Object.keys(m.headers).filter((h) => !HEADERS.includes(h))).toEqual([]); expect(m.headers['x-rlt-live']).toBe('trial-2'); expect(m.headers['x-rlt-device']).toMatch(/^[0-9a-f]{64}$/); }
    expect(new Set(sent.map((m) => m.headers['x-rlt-device'])).size).toBe(4); // one for each phone here, the same every time
    // what is asked for with them that isn't on the list doesn't go, even if a screen passes it on by mistake
    const n = sent.length; await ana.live.setMeeting(ana.live.liveState().sessions[0].id, { lat: -34.951, lon: 138.651, name: 'x', note: null, home: 1234, fromHome: 900 } as any); expect(JSON.stringify(sent.slice(n))).not.toMatch(/home|1234|900/i);
    // nothing near either home ever went out, nor the made-up street, nor the areas, nor the phone's own secret to anybody but the sharing server
    const secret = new Set(sent.map((m) => m.headers['x-rlt-device']));
    expect(out.filter((x) => /138\.60|34\.901|made-up street|own:places|ownPlaces|live:quiet/.test(x))).toEqual([]); expect(out.filter((x) => [...secret].some((k) => x.includes(k)))).toEqual([]);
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

  test('three hours and nobody pressed off: the next phone to ask finds it off, and everything gone', async () => {
    await name('ben'); await sql('select private.live_on()'); await ana.live.checkLive(true); await ana.live.confirmAdult();
    await ana.live.createSession({ kind: 'share', minutes: 60 }); await go(ana, [-34.95, 138.66]); expect(await positions()).toBe(1);
    await sql("update private.live_settings set on_until = now() - interval '1 second'");
    await go(ana, [-34.96, 138.66]); await new Promise((r) => setTimeout(r, 200)); expect(await positions()).toBe(0);
    expect((await sql('select (select count(*) from private.live_sessions) + (select count(*) from private.live_members) + (select count(*) from private.live_adults) n')).rows[0].n).toBe('0');
  });

  test('any other version of the app, with the same account, is refused by the server and doesn’t ask it anyway', async () => {
    await sql('select private.live_off()'); await sql('select private.live_on()');
    delete process.env.EXPO_PUBLIC_LIVE_PILOT; const n = sent.length, old = await phone(fake, 'Ana', true); process.env.EXPO_PUBLIC_LIVE_PILOT = '1';
    expect(await old.live.checkLive(true)).toBe('preview'); expect(sent.length).toBe(n);
    const sb = (await old.cloud.cloud())!; // as a version from before this rule would
    expect((await sb.rpc('live_ready')).data).toEqual({ enabled: false, adult: false });
    for (const [fn, a] of [['live_adult', {}], ['live_read', {}], ['live_post', { p: { lat: -34.95, lon: 138.66, at: Date.now() } }], ['live_create', { p: { kind: 'share', name: 'Ana', color: '#3A86FF' } }]] as const) expect((await sb.rpc(fn, a)).error?.message).toBe('live_off');
  });
});
