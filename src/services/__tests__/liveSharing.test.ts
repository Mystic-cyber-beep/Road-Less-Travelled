/**
 * Share my journey, Meet Up, Convoy: several phones, each its own app instance and database, signed
 * in to the real database rules (test/fake-supabase.ts, real PostgreSQL). Made-up people and places.
 * Needs PostgreSQL (RLT_PG_HOST); the preview tests at the end do not.
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const m = (globalThis as any).__phoneStorage as Map<string, string>;
  return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
});
// as in a build that may really share (the practice phones'); what any other build does is in livePilot.test.ts
jest.mock('../../config/release', () => ({ ...jest.requireActual('../../config/release'), LIVE_REAL: true }));

const PG = process.env.RLT_PG_HOST;
const d = PG ? describe : describe.skip;
const g = globalThis as any;
const realFetch = g.fetch;
let airplane = false;
/** Time passing without waiting for it. */
let ahead = 0;
const realNow = Date.now.bind(Date);
const later = (s: number) => { ahead += s * 1000; };

interface Disk { sqlite: Map<string, any>; storage: Map<string, string> }
async function boot(disk: Disk) {
  g.__sqliteDbs = disk.sqlite; g.__phoneStorage = disk.storage;
  jest.resetModules();
  const p = {
    disk,
    db: require('../../data/db') as typeof import('../../data/db'),
    store: require('../../state/store') as typeof import('../../state/store'),
    cloud: require('../cloud') as typeof import('../cloud'),
    live: require('../live') as typeof import('../live'),
  };
  await p.db.getDb();
  const me = await p.db.kvGet<any>('me', null); // what hydrate() does at the real start
  if (me) p.store.store.set({ me });
  return p;
}
type Phone = Awaited<ReturnType<typeof boot>>;
let n = 0;
async function person(fake: FakeSupabase, name: string, color: string, adult = true): Promise<Phone> {
  const p = await boot({ sqlite: new Map(), storage: new Map() });
  p.store.store.set({ me: { ...p.store.store.get().me, name, color }, onboarded: true });
  await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
  await p.cloud.signUp(`live${++n}@example.com`, 'correct-horse-1');
  expect(await p.live.checkLive(true)).toBe('server');
  if (adult) await p.live.confirmAdult();
  return p;
}
(globalThis as any).__silent = true; // what the recorder hands over is looked at here; that the phone is asked too: liveFirstSpot.test.ts
const fix = (lat: number, lon: number, o: { speed?: number; acc?: number; ago?: number } = {}) => ({ timestamp: Date.now() - (o.ago ?? 0), coords: { latitude: lat, longitude: lon, accuracy: o.acc ?? 6, speed: o.speed ?? 15, heading: 90, altitude: null, altitudeAccuracy: null } }) as any;
async function until(what: () => boolean, ms = 5000) { const t = realNow(); while (!what()) { if (realNow() - t > ms) throw new Error('waited too long'); await new Promise((r) => setTimeout(r, 20)); } }
/** As the recorder does it: hand the fixes over and carry on. */
async function drive(p: Phone, ...f: any[]) {
  const before = p.live.liveState().sentAt;
  later(9);
  p.live.onRecordedFixes(f);
  await until(() => p.live.liveState().sentAt !== before);
}
const see = async (p: Phone, id: string) => { await p.live.refreshLiveSessions(); return p.live.liveState().sessions.find((s) => s.id === id) ?? null; };
const other = (s: any, name: string) => s.members.find((m: any) => m.name === name);
const problem = async (p: Promise<any>) => { try { await p; return 'no error'; } catch (e: any) { return String(e.message); } };

beforeAll(() => { Date.now = () => realNow() + ahead; g.fetch = async (...a: any[]) => { if (airplane) throw new TypeError('Network request failed'); return realFetch(...a); }; });
afterEach(() => { airplane = false; });
afterAll(() => { g.fetch = realFetch; Date.now = realNow; });

d('live sharing between accounts', () => {
  let fake: FakeSupabase, ana: Phone, ben: Phone;
  const rows = async (sql: string) => Number((await fake.pool.query(sql)).rows[0].n);
  beforeAll(async () => {
    fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true });
    // switched off at the server: the app stays in its on-phone preview
    const early = await boot({ sqlite: new Map(), storage: new Map() });
    await early.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
    await early.cloud.signUp('early@example.com', 'correct-horse-1');
    expect(await early.live.checkLive(true)).toBe('preview');
    await fake.pool.query('update private.live_settings set enabled = true');
    ana = await person(fake, 'Ana', '#E5484D');
    ben = await person(fake, 'Ben', '#3A86FF');
  });
  afterAll(async () => { airplane = false; await fake?.close(); });

  test('Share my journey: seen by the invited person, once per link, and gone at Finish', async () => {
    const id = await ana.live.createSession({ kind: 'share', minutes: 720, until_finish: true });
    const code = ana.live.liveState().codes[id];
    await drive(ana, fix(-34.9, 138.6), fix(-34.9, 138.6005));
    expect((await see(ben, id))).toBeNull();
    const peek = await ben.live.peekInvite(code);
    expect(peek).toMatchObject({ kind: 'share', from: 'Ana', mine: false });
    expect(await ben.live.joinInvite(code)).toBe(id);
    const a = other(await see(ben, id), 'Ana');
    expect(a.pos).toMatchObject({ lat: -34.9, lon: 138.6005, moving: true, heading: 90, trail: [] }); // the trail only when chosen
    expect(ben.live.liveState().sessions[0].members.some((m) => m.me && m.sharing)).toBe(false);
    const cy = await person(fake, 'Cy', '#06D6A0');
    expect(ben.live.liveProblem(await problem(cy.live.joinInvite(code)))).toMatch(/isn’t valid any more/);
    await ana.live.onRecordingFinished(true);
    expect(await see(ben, id)).toBeNull();
    expect(await see(ana, id)).toBeNull();
    expect(await rows('select count(*) n from private.live_positions')).toBe(0);
  });

  test('Finish with this phone’s storage stuck: gone from the other phone at once; shared again with no reception between, the new one stays', async () => {
    const id = await ana.live.createSession({ kind: 'share', minutes: 60 });
    await ben.live.joinInvite(ana.live.liveState().codes[id]); await drive(ana, fix(-34.9, 138.6)); expect(other(await see(ben, id), 'Ana').pos).not.toBeNull();
    const db = await ana.db.getDb() as any, run = db.runAsync; let free!: () => void; const until = new Promise<void>((r) => { free = r; });
    db.runAsync = async (...a: any[]) => { await until; return run.apply(db, a); };
    const done = ana.live.onRecordingFinished(true); await new Promise((r) => setTimeout(r, 300));
    expect(await see(ben, id)).toBeNull(); expect(await rows('select count(*) n from private.live_positions')).toBe(0); // told while nothing can be saved here
    free(); await done; db.runAsync = run;
    const two = await ana.live.createSession({ kind: 'share', minutes: 60 });
    airplane = true; await ana.live.onRecordingFinished(true); airplane = false; // the server hasn't heard
    const three = await ana.live.createSession({ kind: 'share', minutes: 60 }); await new Promise((r) => setTimeout(r, 200));
    await ana.live.refreshLiveSessions(); expect(ana.live.liveState().sessions.map((x) => x.id)).toEqual([three]); expect(await see(ana, two)).toBeNull();
    await ana.live.endSession(three);
  });

  test('two shares stopped with no reception and the storage stuck: neither comes back after the app was closed', async () => {
    const a = await ana.live.createSession({ kind: 'share', minutes: 60 }), b = await ana.live.createSession({ kind: 'share', minutes: 60 }); await see(ana, a);
    const db = await ana.db.getDb() as any, run = db.runAsync; let free!: () => void; const until = new Promise<void>((r) => { free = r; });
    db.runAsync = async (...x: any[]) => { await until; return run.apply(db, x); };
    airplane = true; const done = [ana.live.endSession(a), ana.live.endSession(b)]; await new Promise((r) => setTimeout(r, 600));
    ana.live.forgetLiveMemory(); await ana.live.loadLive(); airplane = false; // closed, and opened again
    later(9); ana.live.onRecordedFixes([fix(-34.9, 138.6)]); await new Promise((r) => setTimeout(r, 400));
    expect(await rows('select count(*) n from private.live_positions')).toBe(0); expect(await rows('select count(*) n from private.live_sessions where ended_at is null')).toBe(0);
    free(); await Promise.all(done); db.runAsync = run; await new Promise((r) => setTimeout(r, 200));
    const FS = require('expo-file-system/legacy'); expect((await FS.getInfoAsync(`${FS.documentDirectory}live-ended.json`)).exists).toBe(false);
  });
  test('Finish while the list just read is being saved: it isn’t shown as shared again', async () => {
    const id = await ana.live.createSession({ kind: 'share', minutes: 60 }); await ana.live.loadLive();
    await ana.db.kvSet('live:kept', { mode: 'server', codes: {}, own: [id], sharing: [], stops: [], showTrail: false }); ana.live.forgetLiveMemory(); await ana.live.loadLive(); // so that there is something to save
    const db = await ana.db.getDb() as any, run = db.runAsync; let free!: () => void; const until = new Promise<void>((r) => { free = r; });
    db.runAsync = async (...x: any[]) => { await until; return run.apply(db, x); };
    const read = ana.live.refreshLiveSessions(); await new Promise((r) => setTimeout(r, 300)); const end = ana.live.onRecordingFinished(true); await new Promise((r) => setTimeout(r, 100));
    let again = false; const look = setInterval(() => { again ||= ana.live.liveState().sessions.some((x) => x.id === id && x.members.some((m) => m.me && m.sharing)); }, 1);
    free(); await read; again ||= ana.live.liveState().sessions.some((x) => x.id === id && x.members.some((m) => m.me && m.sharing)); await end; clearInterval(look); db.runAsync = run; expect(again).toBe(false);
  });

  test('no reception: nothing piles up, Stop works at once and reaches the server later', async () => {
    const id = await ana.live.createSession({ kind: 'share', minutes: 60 });
    await ben.live.joinInvite(ana.live.liveState().codes[id]);
    await drive(ana, fix(-34.8, 138.6));
    airplane = true;
    later(9);
    ana.live.onRecordedFixes([fix(-34.81, 138.6)]);
    await until(() => ana.live.liveState().offline);
    await ana.live.endSession(id); // out of reception
    expect(ana.live.liveState()).toMatchObject({ stopping: true, sessions: [] });
    const sent = ana.live.liveState().sentAt;
    ana.live.onRecordedFixes([fix(-34.82, 138.6)]);
    await new Promise((r) => setTimeout(r, 200));
    expect(ana.live.liveState().sentAt).toBe(sent);
    // the app is closed and opened again with the stop still waiting
    ana = await boot(ana.disk);
    await ana.cloud.initCloud();
    await ana.live.loadLive();
    expect(ana.live.liveState().stopping).toBe(true);
    airplane = false;
    const b = other(await see(ben, id), 'Ana');
    expect(b.pos.lat).toBe(-34.8); // the last one that got through, with its own time
    ana.live.onRecordedFixes([fix(-34.83, 138.6)]);
    await until(() => !ana.live.liveState().stopping);
    expect(await see(ben, id)).toBeNull();
    expect(await rows('select count(*) n from private.live_positions')).toBe(0);
  });

  test('closing the app keeps the same sharing; after it has ended, it never starts again', async () => {
    const id = await ana.live.createSession({ kind: 'share', minutes: 60 });
    await ben.live.joinInvite(ana.live.liveState().codes[id]);
    ana = await boot(ana.disk);
    await ana.cloud.initCloud();
    await drive(ana, fix(-34.7, 138.6));
    expect(other(await see(ben, id), 'Ana').pos.lat).toBe(-34.7);
    await fake.pool.query("update private.live_sessions set ends_at = now() - interval '1 second' where id = $1", [id]);
    ana = await boot(ana.disk);
    await ana.cloud.initCloud();
    ana.live.onRecordedFixes([fix(-34.71, 138.6)]);
    await new Promise((r) => setTimeout(r, 400));
    ana.live.onRecordedFixes([fix(-34.72, 138.6)]);
    await new Promise((r) => setTimeout(r, 200));
    expect(await rows('select count(*) n from private.live_positions')).toBe(0);
    expect(await see(ben, id)).toBeNull();
    expect(await see(ana, id)).toBeNull();
  });

  test('home is never sent: near where trips keep starting, others just see an older time', async () => {
    const db = await ana.db.getDb(), { encodePolyline } = require('../../core/geo') as any;
    for (let i = 0; i < 6; i++) await db.runAsync(`INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, places, route, updated_at, synced) VALUES (?, ?, ?, ?, 'complete', 'driver', 5000, 0, 5000, 'x', '[]', ?, 1, 1)`,
      `home${i}`, ana.store.store.get().me.id, Date.now() - (i + 1) * 86400_000, Date.now() - (i + 1) * 86400_000 + 1, JSON.stringify([encodePolyline([[138.5, -34.5], [138.6 + i * 0.03, -34.6 - i * 0.03]])]));
    ana.live.forgetPrivateSpots();
    const id = await ana.live.createSession({ kind: 'share', minutes: 60, showTrail: true });
    await ben.live.joinInvite(ana.live.liveState().codes[id]);
    ana.live.onRecordedFixes([fix(-34.5005, 138.5005)]);
    await until(() => ana.live.liveState().hidden);
    expect(other(await see(ben, id), 'Ana').pos).toBeNull();
    await drive(ana, ...Array.from({ length: 40 }, (_, i) => fix(-34.5, 138.5 + i * 0.0003, { ago: (40 - i) * 1000 })));
    const pos = other(await see(ben, id), 'Ana').pos;
    expect(pos.trail.length).toBeGreaterThan(3); // chosen this time
    expect(pos.trail.every((q: any) => q[0] > 138.5025)).toBe(true); // and it stops well before home
    await ana.live.endSession(id);
  });

  test('Meet Up: both decide, both seen, arrival said without anyone touching the phone', async () => {
    const id = await ana.live.createSession({ kind: 'meet', minutes: 90, sharing: true, meeting: { lat: -35.1, lon: 138.7, name: 'Test Park' } });
    await ben.live.joinInvite(ana.live.liveState().codes[id]);
    await drive(ana, fix(-35, 138.7));
    ben.live.onRecordedFixes([fix(-35.05, 138.9)]); // invited, but hasn't switched sharing on
    await new Promise((r) => setTimeout(r, 200));
    expect(other(await see(ana, id), 'Ben')).toMatchObject({ sharing: false, pos: null });
    await ben.live.startSharing(id, 30);
    await drive(ben, fix(-35.05, 138.9));
    expect(other(await see(ana, id), 'Ben').pos.lat).toBe(-35.05);
    expect(other(await see(ben, id), 'Ana').pos.lat).toBe(-35);
    await ben.live.agreeSpot(id, (await see(ben, id))!.meeting!);
    later(90); // drives in, parks, and a minute passes
    ben.live.onRecordedFixes([fix(-35.1002, 138.7, { ago: 60_000, speed: 0 }), fix(-35.1002, 138.7, { speed: 0 })]);
    await until(() => ben.live.liveState().sessions.some((s) => s.members.some((m) => m.me && m.status === 'arrived')));
    const b = other(await see(ana, id), 'Ben');
    expect(b).toMatchObject({ status: 'arrived', pos: null });
    // Finish keeps Ana's parked spot for the meet-up, until Stop
    await ana.live.onRecordingFinished(true);
    expect(other(await see(ben, id), 'Ana').pos).not.toBeNull();
    await ana.live.stopAll();
    expect(other(await see(ben, id), 'Ana').pos).toBeNull();
    await ana.live.endSession(id);
    expect(await see(ben, id)).toBeNull();
  });

  describe('Stop, whatever else is on its way at that moment', () => {
    const pos = (id: string, lat: number) => rows(`select count(*) n from private.live_positions where session_id = '${id}' and lat = ${lat}`);
    const sharing = () => rows('select count(*) n from private.live_members m join private.live_sessions s on s.id = m.session_id where m.sharing and s.ended_at is null');
    const meet = () => ana.live.createSession({ kind: 'meet', minutes: 60, sharing: true }), on = () => ana.live.liveState().sessions.filter((s) => s.members.some((m) => m.me && m.sharing)).map((s) => s.id);
    /** calls of this kind wait (`hold`) or don't get through (`cut`) until let go */
    let real: any; beforeEach(() => { real = g.fetch; }); afterEach(async () => { g.fetch = real; await ana.live.stopAll(); for (const s of ana.live.liveState().sessions) await ana.live.endSession(s.id); await new Promise((r) => setTimeout(r, 50)); });
    const hold = (what: RegExp, after = false) => { let free!: () => void, seen = 0; const until = new Promise<void>((r) => { free = r; }); g.fetch = async (...x: any[]) => { if (!what.test(String(x[0]))) return real(...x); seen++; if (!after) { await until; return real(...x); } const r = await real(...x); await until; return r; }; return { free, seen: () => seen }; };

    test('one of two stopped, and the server hasn’t heard: nothing more goes to either until it has', async () => {
      const a = await meet(), b = await meet(); await drive(ana, fix(-34.9, 138.6)); expect(await pos(a, -34.9)).toBe(1);
      g.fetch = async (...x: any[]) => { if (/live_sharing/.test(String(x[0]))) throw new TypeError('Network request failed'); return real(...x); };
      await ana.live.stopSharing(a); later(30); ana.live.onRecordedFixes([fix(-34.8, 138.6)]); await new Promise((r) => setTimeout(r, 400));
      expect(await pos(a, -34.8)).toBe(0);
      g.fetch = real; later(30); ana.live.onRecordedFixes([fix(-34.7, 138.6)]); for (let i = 0; i < 50 && !(await pos(b, -34.7)); i++) await new Promise((r) => setTimeout(r, 40));
      expect(await pos(b, -34.7)).toBe(1); expect(await pos(a, -34.7)).toBe(0);
    });
    test('two at once with a slow answer: both have stopped with the press, not one after the other', async () => {
      await meet(); await meet(); expect(on()).toHaveLength(2); const h = hold(/live_sharing/), done = ana.live.stopAll();
      expect(on()).toEqual([]); h.free(); await done; expect(await sharing()).toBe(0);
    });
    test('another one was just being switched on, or begun: it isn’t', async () => {
      const a = await meet(), b = await ana.live.createSession({ kind: 'meet', minutes: 60, sharing: false });
      let h = hold(/live_sharing/, true); const start = problem(ana.live.startSharing(b)); await until(() => h.seen() > 0);
      let done = ana.live.stopAll(); h.free(); expect(await start).toBe('live_stopped'); await done; await ana.live.refreshLiveSessions(); expect(on()).toEqual([]); expect(await sharing()).toBe(0);
      g.fetch = real; await ana.live.startSharing(a);
      h = hold(/live_create/, true); const made = problem(meet()); await until(() => h.seen() > 0);
      done = ana.live.stopAll(); h.free(); expect(await made).toBe('live_stopped'); await done; await new Promise((r) => setTimeout(r, 200)); await ana.live.refreshLiveSessions(); expect(on()).toEqual([]); expect(await sharing()).toBe(0);
    });
    test('one the phone hasn’t read back yet is stopped as well', async () => {
      const r = real; g.fetch = async (...x: any[]) => { if (/live_read/.test(String(x[0]))) throw new TypeError('Network request failed'); return r(...x); };
      await meet(); expect(on()).toEqual([]); expect(await sharing()).toBe(1); await ana.live.stopAll(); expect(await sharing()).toBe(0);
    });
    test('an answer being put away as Stop is pressed doesn’t put it back on', async () => {
      const a = await meet(), b = await meet(); await fake.pool.query(`update private.live_sessions set ended_at = now() where id = '${b}'`); // the other ended
      const db = await ana.db.getDb() as any, run = db.runAsync; let free!: () => void, stuck = false; const h = new Promise<void>((r) => { free = r; });
      await new Promise((r) => setTimeout(r, 200)); // what was being saved before has been
      db.runAsync = async (...x: any[]) => { if (JSON.stringify(x).includes('live:kept')) stuck = true; await h; return run.apply(db, x); };
      const read = ana.live.refreshLiveSessions(); await until(() => stuck); airplane = true; const done = ana.live.stopSharing(a); await new Promise((r) => setTimeout(r, 50)); free(); await read; await done; db.runAsync = run;
      expect((await ana.db.kvGet<any>('live:kept', null)).sharing).not.toContain(a); expect(on()).not.toContain(a); airplane = false;
    });
    test('"We’ve met" with an older answer on its way: it doesn’t come back', async () => {
      const a = await meet(), h = hold(/live_read/, true), read = ana.live.refreshLiveSessions(); await until(() => h.seen() > 0); const done = ana.live.doneMeeting(a);
      await new Promise((r) => setTimeout(r, 300)); h.free(); await read; await done; expect(ana.live.liveState().sessions.map((s) => s.id)).not.toContain(a); expect((await ana.db.kvGet<any>('live:kept', null)).sharing).toEqual([]);
    });
    test('where they are standing isn’t sent for one that has stopped', async () => {
      const a = await meet(); await ana.live.stopSharing(a); const h = hold(/live_place/); h.free(); expect(await problem(ana.live.setAccess(a, { lat: -34.9, lon: 138.6, name: null, note: null }))).toBe('live_ended'); expect(h.seen()).toBe(0);
    });
  });

  test('Pick me up: someone walking and someone driving agree on a place, and it ends for both', async () => {
    const id = await ana.live.createSession({ kind: 'meet', pickup: 'host_rides', minutes: 60, sharing: true, meeting: { lat: -35.1, lon: 138.7, name: 'Test Beach', note: 'Main entrance' } });
    const code = ana.live.liveState().codes[id];
    expect(await ben.live.peekInvite(code)).toMatchObject({ kind: 'meet', pickup: 'host_rides', from: 'Ana' });
    await ben.live.joinInvite(code);
    const old = (await see(ben, id))!;
    await ana.live.setMeeting(id, { lat: -35.2, lon: 138.7, name: 'Test Jetty', note: null }); // Ana thinks again
    await ben.live.agreeSpot(id, old.meeting!).then(() => { throw new Error('should not work'); }, (e: any) => expect(ben.live.liveProblem(e)).toMatch(/changed just now/));
    const now = (await see(ben, id))!;
    expect(now).toMatchObject({ agreed: false, meeting: { name: 'Test Beach', note: 'Main entrance' }, suggestion: { name: 'Test Jetty', mine: false } });
    await ben.live.agreeSpot(id, now.suggestion!);
    expect(await see(ana, id)).toMatchObject({ agreed: true, suggestion: null, meeting: { name: 'Test Jetty' } });
    ben.store.store.set({ recording: { activity: 'walk', state: 'recording' } as any });
    await ben.live.startSharing(id);
    expect(other(await see(ana, id), 'Ben').marker).toBe('walk'); // how they travel now, not when they joined
    ben.store.store.set({ recording: null });
    // Ana waits on foot at the very spot: her sharing carries on until she says she's there
    later(90);
    ana.live.onRecordedFixes([fix(-35.2, 138.7, { ago: 60_000, speed: 0 }), fix(-35.2, 138.7, { speed: 0 })]);
    await until(() => ana.live.liveState().sentAt != null);
    expect(other(await see(ben, id), 'Ana')).toMatchObject({ status: 'in', sharing: true, pos: { lat: -35.2 } });
    // and with a drive still recording, whoever is waiting to be picked up is still on foot
    ana.store.store.set({ recording: { journeyId: 'left-on', activity: 'drive', state: 'recording' } as any });
    later(60);
    await drive(ana, fix(-35.2, 138.7, { speed: 0 }));
    expect(other(await see(ben, id), 'Ana').marker).toBe('walk');
    ana.store.store.set({ recording: null });
    // no reception after the app was closed: the place still shows, nobody's position does
    airplane = true;
    ben = await boot(ben.disk);
    await ben.live.loadLive();
    const kept = ben.live.liveState().sessions.find((s) => s.id === id)!;
    expect(kept.meeting).toMatchObject({ name: 'Test Jetty' });
    expect(kept.members.every((m) => m.pos == null)).toBe(true);
    airplane = false;
    await ben.cloud.initCloud();
    await ana.live.arrive(id);
    expect(other(await see(ben, id), 'Ana').status).toBe('arrived');
    await ben.live.doneMeeting(id);
    expect(await see(ana, id)).toBeNull();
    expect(await rows('select count(*) n from private.live_positions')).toBe(0);
  });

  test('drives, parks round the corner, walks the rest: one meet-up throughout, and parking is not arriving', async () => {
    const id = await ana.live.createSession({ kind: 'meet', minutes: 90, sharing: true, meeting: { lat: -35.1, lon: 138.7, name: 'Test Markets' } });
    await ben.live.joinInvite(ana.live.liveState().codes[id]);
    await ben.live.agreeSpot(id, (await see(ben, id))!.meeting!);
    ana.store.store.set({ recording: { journeyId: 'd1', activity: 'drive', state: 'recording' } as any });
    await drive(ana, fix(-35.05, 138.7));
    expect(other(await see(ben, id), 'Ana').marker).toBe('car');
    later(90);
    ana.live.onRecordedFixes([fix(-35.1009, 138.7, { ago: 60_000, speed: 0 }), fix(-35.1009, 138.7, { speed: 0 })]); // parked 100 m away
    await until(() => ana.live.liveState().sentAt != null);
    await new Promise((r) => setTimeout(r, 200));
    expect(other(await see(ben, id), 'Ana')).toMatchObject({ status: 'in', sharing: true });
    // "I've parked": the drive is finished and a walk begins; the meet-up is the same one
    await ana.live.onRecordingFinished(true);
    ana.store.store.set({ recording: { journeyId: 'w1', activity: 'walk', state: 'recording' } as any });
    later(20);
    await drive(ana, fix(-35.1006, 138.7, { speed: 1.4 }));
    expect(other(await see(ben, id), 'Ana')).toMatchObject({ marker: 'walk', status: 'in', sharing: true });
    expect(await rows('select count(*) n from private.live_sessions where ended_at is null')).toBe(1);
    later(90);
    ana.live.onRecordedFixes([fix(-35.1, 138.7, { ago: 60_000, speed: 0 }), fix(-35.1, 138.7, { speed: 0 })]);
    await until(() => ana.live.liveState().sessions.some((s) => s.members.some((m) => m.me && m.status === 'arrived')));
    ana.store.store.set({ recording: null });
    await ana.live.doneMeeting(id);
  });

  test('Convoy of five: let in one by one, one opts out, the leader stops and leaves', async () => {
    const five = [ana, ben, await person(fake, 'Cass', '#06D6A0'), await person(fake, 'Dev', '#8338EC'), await person(fake, 'Eli', '#FF9F1C')];
    const id = await ana.live.createSession({ kind: 'convoy', minutes: 180, sharing: true, title: 'Hills run' });
    const code = ana.live.liveState().codes[id];
    await Promise.all(five.slice(1).map((p) => p.live.joinInvite(code))); // all at once
    await drive(ana, fix(-34.9, 138.6));
    expect((await see(ben, id))!.members.map((m) => m.name).sort()).toEqual(['Ana', 'Ben']); // still waiting: a name, no places
    expect(other(await see(ben, id), 'Ana').pos).toBeNull();
    for (const m of (await see(ana, id))!.members.filter((x) => x.status === 'asked')) await ana.live.admit(id, m.id, true);
    for (const p of five.slice(1)) await p.live.startSharing(id);
    await Promise.all(five.slice(1).map((p, i) => drive(p, fix(-34.8 - i / 100, 138.7))));
    for (const p of five) expect((await see(p, id))!.members.filter((m) => m.pos)).toHaveLength(5);
    await five[2].live.stopSharing(id);
    expect((await see(ben, id))!.members.filter((m) => m.pos)).toHaveLength(4);
    five[2].live.onRecordedFixes([fix(-34.5, 138.7)]);
    await new Promise((r) => setTimeout(r, 200));
    expect(other(await see(ben, id), 'Cass').pos).toBeNull(); // and stays off
    expect(await problem(ben.live.extend(id, 60))).toMatch(/live_not_yours/);
    await ana.live.onRecordingFinished(true); // the leader's drive is over; the convoy is not
    expect(other(await see(ben, id), 'Ana')).toMatchObject({ status: 'finished', pos: null });
    await ana.live.leaveSession(id);
    expect((await see(ben, id))!.members.filter((m) => m.pos)).toHaveLength(3);
    for (const p of five.slice(1)) await p.live.leaveSession(id);
    expect(await rows('select count(*) n from private.live_positions')).toBe(0);
  });

  test('blocked people are out at once; without the 18+ answer nothing opens; signed out is told so', async () => {
    const kid = await person(fake, 'Not confirmed', '#8338EC', false);
    const id = await ana.live.createSession({ kind: 'meet', minutes: 60, sharing: true });
    expect(await problem(kid.live.peekInvite(ana.live.liveState().codes[id]))).toMatch(/live_adults_only/);
    await ben.live.joinInvite(ana.live.liveState().codes[id]);
    const b = other(await see(ana, id), 'Ben');
    await ana.live.block(b.id, 'unwanted');
    expect(await see(ben, id)).toBeNull();
    expect(await problem(ben.live.joinInvite(await ana.live.newInvite(id)))).toMatch(/live_link/);
    await ana.live.endSession(id);
  });

  test('a broken server or a rejected call never reaches the recorder', async () => {
    const id = await ana.live.createSession({ kind: 'share', minutes: 60 });
    await fake.pool.query('update private.live_settings set enabled = false');
    expect(() => ana.live.onRecordedFixes([fix(-34, 138), {} as any])).not.toThrow();
    ana.live.onRecordedFixes([fix(-34, 138)]);
    await until(() => ana.live.liveState().sessions.length === 0);
    await ana.live.endSession(id); // stopping still works while it is switched off
    expect(ana.live.liveState().stopping).toBe(false);
    expect(await rows('select count(*) n from private.live_sessions where ended_at is null and ends_at > now()')).toBe(0);
  });
});

describe('the preview, on one phone with made-up people', () => {
  test('a convoy: they ask to join, move, one stops with a pin, one loses reception; nothing is sent', async () => {
    let calls = 0;
    const was = g.fetch;
    g.fetch = async () => { calls++; throw new TypeError('Network request failed'); };
    try {
      const p = await boot({ sqlite: new Map(), storage: new Map() });
      await p.live.confirmAdult();
      const id = await p.live.createSession({ kind: 'convoy', minutes: 120, sharing: true });
      expect(p.live.liveState().mode).toBe('preview');
      const after = async (s: number) => { later(s); return (await see(p, id))!; };
      await new Promise((r) => setTimeout(r, 200));
      const asked = (await after(5)).members.filter((m) => m.status === 'asked');
      expect(asked).toHaveLength(3);
      for (const m of asked) await p.live.admit(id, m.id, true);
      const s = await after(200);
      expect(s.members.filter((m) => !m.me && m.sharing)).toHaveLength(3);
      await p.live.leaveSession(id);
      expect(await see(p, id)).toBeNull();
      expect(calls).toBeLessThanOrEqual(12); // road data for the made-up routes only
    } finally { g.fetch = was; }
  });
});

describe('recording comes first', () => {
  test('a sharing service that breaks in every way costs a recording nothing', async () => {
    g.__sqliteDbs = new Map(); g.__phoneStorage = new Map();
    jest.resetModules();
    const calls = { fixes: 0, finish: 0 };
    jest.doMock('../live', () => ({ onRecordedFixes: () => { calls.fixes++; throw new Error('broken'); }, onRecordingFinished: () => { calls.finish++; throw new Error('broken'); } }));
    const was = g.fetch;
    g.fetch = async () => { throw new TypeError('Network request failed'); };
    try {
      require('react-native').Platform.OS = 'android';
      const tracking = require('../tracking') as typeof import('../tracking'), db = require('../../data/db') as typeof import('../../data/db');
      expect((await tracking.startJourney('driver', 'drive')).ok).toBe(true);
      const t0 = realNow() + ahead, batch = g.__tasks.get('rlt-location-recording');
      for (let k = 0; k < 4; k++) await batch({ data: { locations: Array.from({ length: 5 }, (_, i) => ({ ...fix(-34.9, 138.6 + (k * 5 + i) * 0.0004), timestamp: t0 + (k * 5 + i) * 3000 })) }, error: null });
      later(70);
      const id = await tracking.finishJourney();
      expect(calls).toEqual({ fixes: 4, finish: 2 /* pressed, and saved */ });
      const d1 = await db.getDb();
      expect(await d1.getFirstAsync<any>('SELECT COUNT(*) n FROM points WHERE journey_id = ?', id!)).toEqual({ n: 20 });
      expect((await d1.getFirstAsync<any>('SELECT status, ended_at FROM journeys WHERE id = ?', id!)).status).not.toBe('recording');
    } finally { g.fetch = was; jest.dontMock('../live'); }
  });
});
