/**
 * Walks, notes, trip photos, pins and trips, saved online by themselves (services/keepOnline.ts), end to end: the app's real code
 * against real PostgreSQL with the real rules. The server here is today's with only the one prepared step on top of it, as it will
 * be. Each phone has its own storage and its own files. Made-up people and places. Needs a PostgreSQL server (RLT_PG_HOST...).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(180_000);
const g = globalThis as any;
g.__net = { isConnected: true, isInternetReachable: true, type: 'wifi', details: {} };
g.__battery = { state: 1, level: 0.9, saving: false };
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => (globalThis as any).__net, addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const m = () => (globalThis as any).__phoneStorage as Map<string, string>;
  return { __esModule: true, default: { getItem: async (k: string) => m().get(k) ?? null, setItem: async (k: string, v: string) => { m().set(k, v); }, removeItem: async (k: string) => { m().delete(k); }, multiRemove: async (l: string[]) => { l.forEach((k) => m().delete(k)); }, getAllKeys: async () => [...m().keys()] } };
});
jest.mock('expo-battery', () => ({
  BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 }, getBatteryStateAsync: async () => (globalThis as any).__battery.state,
  getBatteryLevelAsync: async () => (globalThis as any).__battery.level, isLowPowerModeEnabledAsync: async () => (globalThis as any).__battery.saving,
}), { virtual: true });

const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, real = g.fetch;
const conn = () => ({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' });
const JPG = fs.readFileSync(path.join(__dirname, '../../../test/fixtures/photos/says-where.jpg')); // holds a made-up place at sea
const STEP = '20270102_kept_online.sql';
const plain = (u: string) => u.replace('file://', '');

/** What the network does: true: never gets there, 'lost': gets there and the answer doesn't come back. */
let fails: (url: string, method: string, body: string) => boolean | 'lost' = () => false, asked: string[] = [];
beforeAll(() => {
  g.fetch = async (url: any, o: any) => {
    const u = String(url?.url ?? url), f = fails(u, o?.method ?? 'GET', String(o?.body ?? '')); asked.push(`${o?.method ?? 'GET'} ${u.replace(/^.*\/v1\//, '')} ${typeof o?.body === 'string' ? o.body : ''}`);
    if (f === true) throw new Error('Network request failed');
    const r = await real(url, o); if (f === 'lost') throw new Error('Network request failed'); return r;
  };
});
afterAll(() => { g.fetch = real; g.setTimeout = realTimeout; });
// what the app does by itself a while later is done here when a test says so
const realTimeout = g.setTimeout; g.setTimeout = (f: any, ms?: number, ...a: any[]) => (([1000, 2000, 4000, 8000] as any[]).includes(ms) ? realTimeout(f, 20, ...a) /* asking again after a failure */ : (ms ?? 0) >= 5000 ? { unref() {}, ref() {} } : realTimeout(f, ms, ...a));
beforeEach(() => { fails = () => false; asked = []; g.__net = { isConnected: true, isInternetReachable: true, type: 'wifi', details: {} }; g.__battery = { state: 1, level: 0.9, saving: false }; });

function modules() {
  return {
    cloud: require('../cloud') as typeof import('../cloud'), sync: require('../sync') as typeof import('../sync'), keep: require('../keepOnline') as typeof import('../keepOnline'),
    store: require('../../state/store') as typeof import('../../state/store'), db: require('../../data/db') as typeof import('../../data/db'), journal: require('../journal') as typeof import('../journal'),
    pins: require('../pins') as typeof import('../pins'), covers: require('../pinCovers') as typeof import('../pinCovers'), links: require('../linkImports') as typeof import('../linkImports'),
    stories: require('../tripStories') as typeof import('../tripStories'), trips: require('../trips') as typeof import('../trips'), photos: require('../tripPhotos') as typeof import('../tripPhotos'),
    journeys: require('../processing') as typeof import('../processing'), data: require('../dataExport') as typeof import('../dataExport'),
    bring: require('../dataImport') as typeof import('../dataImport'),
  };
}
type Modules = ReturnType<typeof modules>;
/** What stays on a phone when the app is closed: its storage and its files. `m` is the app as it is running there. */
type Phone = Modules & { root: string; sqlite: Map<string, unknown>; storage: Map<string, string>; m: Modules; withIt: boolean; /** how far its clock is off */ clock?: number };
let on = true, now: Phone | null = null;
const realNow = Date.now.bind(Date); Date.now = () => realNow() + (now?.clock ?? 0); afterAll(() => { Date.now = realNow; });
/** Opens the app on this phone, after it was closed on the other: nothing in memory goes along from one to the other. */
async function use(p: Phone) {
  if (now === p) return;
  const first = !now || !p.m;
  now = p; g.__fsRoot = p.root; g.__sqliteDbs = p.sqlite; g.__phoneStorage = p.storage;
  if (p.withIt) process.env.EXPO_PUBLIC_KEEP_ONLINE = '1'; else delete process.env.EXPO_PUBLIC_KEEP_ONLINE;
  jest.resetModules(); p.m = modules();
  const me = await p.m.db.kvGet<any>('me', null);
  p.m.store.store.set({ me: me ?? { ...p.m.store.store.get().me, name: 'Someone' }, onboarded: true });
  if (first && !me) return;
  await p.m.cloud.initCloud(); await p.m.pins.initPins().catch(() => {});
}
async function newPhone(fake: FakeSupabase): Promise<Phone> {
  const p = { root: fs.mkdtempSync(path.join(os.tmpdir(), 'rlt-keep-')), sqlite: new Map(), storage: new Map(), withIt: on } as unknown as Phone;
  for (const k of ['cloud', 'sync', 'keep', 'db', 'journal', 'pins', 'covers', 'links', 'stories', 'trips', 'photos', 'journeys', 'data', 'bring'] as const)
    (p as any)[k] = new Proxy({}, { get: (_, f) => async (...a: any[]) => { await use(p); return (p.m[k] as any)[f](...a); } });
  Object.defineProperty(p, 'store', { get: () => p.m.store });
  await use(p); await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
  return p;
}
const PASS = 'correct-horse-1';
let n = 0;
const mail = () => `keep${n++}@example.com`;
const sql = async (p: Phone, q: string, ...a: any[]) => (await p.db.getDb()).runAsync(q, ...a);
const rows = async (p: Phone, q: string, ...a: any[]) => (await p.db.getDb()).getAllAsync<any>(q, ...a);
const me = (p: Phone) => p.store.store.get().me.id;
const error = (p: Phone) => p.store.store.get().cloud.error ?? null;
async function back(p: Phone, o: { restore?: boolean; asked?: boolean } = {}) { await p.sync.fullSync(o); expect(error(p)).toBeNull(); }

const T0 = Date.UTC(2026, 10, 2, 1);
async function journey(p: Phone, walk: boolean, title: string, pieces: string[] = []) {
  const id = require('node:crypto').randomUUID() as string, t = T0 + n++ * 3_600_000;
  await sql(p, `INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, updated_at, synced, activity, steps, route, moving_ms, stopped_ms)
    VALUES (?, ?, ?, ?, 'complete', 'driver', 1234.5, 0, 0, ?, ?, 0, ?, ?, ?, 500000, 1000)`, id, me(p), t, t + 600_000, title, t, walk ? 'walk' : 'drive', walk ? 1800 : null, walk ? '["abc_~|\\\\x"]' : '["drive_line"]');
  for (const [i, x] of pieces.entries()) {
    await sql(p, `INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced) VALUES (?, ?, 77, ?, 10.5, 1.25, 10.6, 1.25, 50, 'Made-up Road', 'residential', 0, ?, ?, 1, ?, 0)`, me(p), x, Number(/\d*$/.exec(x)![0]), t, t, id);
    await sql(p, 'INSERT INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', id, x);
  }
  return id;
}
const place = (title: string, lon: number) => ({ kind: 'place' as const, place: { id: `osm:${title}`, name: title, kind: 'lookout', lonlat: [lon, 1.5] } as any });
function picture(p: Phone, name: string, b: Buffer = JPG) { const f = path.join(p.root, name); fs.writeFileSync(f, b); return `file://${f}`; }
const TABLES = ['pins', 'pin_boards', 'board_pins', 'board_days', 'trip_stories', 'trip_events', 'trip_media', 'trip_stays', 'trip_people', 'trip_ideas'];
/** Everything this is about, as it is on a phone: rows, settings and the photos' own bytes. */
async function all(p: Phone) {
  const out: Record<string, any> = {}, strip = (s: string) => s.split(`file://${p.root}/`).join('<phone>/');
  for (const t of TABLES) out[t] = (await rows(p, `SELECT * FROM ${t}`).catch(() => [])).map((r) => strip(JSON.stringify(r))).sort();
  out.journeys = (await rows(p, 'SELECT id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, purpose, note, activity, steps, route, moving_ms, stopped_ms, est_ms, est_m, own_from, own_to, photos FROM journeys ORDER BY id')).map((r) => strip(JSON.stringify({ ...r, photos: JSON.parse(r.photos || '[]').map(({ local, at }: any) => ({ local, at })) })));
  out.pieces = (await rows(p, 'SELECT journey_id, piece_id FROM journey_pieces ORDER BY 1, 2')).map((r) => JSON.stringify(r));
  out.roads = (await rows(p, 'SELECT user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, first_at, last_at, times FROM explored ORDER BY piece_id')).map((r) => JSON.stringify(r));
  for (const k of ['pins:covers', 'pins:links', 'pins:pending']) out[k] = JSON.parse(strip(JSON.stringify(await p.db.kvGet(k, null))));
  const dir = path.join(p.root, 'photos');
  out.files = (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []).map((f) => `${f} ${require('node:crypto').createHash('sha1').update(fs.readFileSync(path.join(dir, f))).digest('hex')}`);
  return out;
}
/** A bit of everything. */
async function fill(p: Phone) {
  await use(p);
  const walk = await journey(p, true, 'Walk by the pier'), drive = await journey(p, false, 'To the hills', ['a1', 'a2']), work = await journey(p, false, 'A job', ['a2', 'w1']);
  await p.journal.setJourneyNote(walk, 'Saw two seals'); await p.journal.setJourneyNote(drive, 'Café → “closed” 🙂'); await p.journal.setPurpose(drive, 'adventure'); await p.journal.setPurpose(work, 'work');
  await p.photos.addTripPhotos(walk, [picture(p, 'one.jpg')]); await p.photos.addTripPhotos(drive, [picture(p, 'two.jpg'), picture(p, 'three.jpg')]);
  const b = await p.pins.createBoard({ name: 'Made-up Coast' }), pin = await p.pins.pinTo([b.id], place('Lighthouse', 20)), pin2 = await p.pins.pinTo([b.id], place('Cove', 21));
  await p.pins.updatePin(pin.id, { note: 'Go at dusk' });
  const day = await p.pins.addDay(b.id, 'Day one'); await p.pins.assignToDay(b.id, pin2.id, day.id);
  const cover = picture(p, 'c.jpg'); await p.covers.setPinCover(pin.id, (await (require('../discoveries') as typeof import('../discoveries')).keepPhoto(cover)).local!);
  await p.links.saveImported({ id: 'osm:Inn', name: 'Inn', kind: 'lookout', lonlat: [22, 1.6] } as any, [b.id], { url: 'https://example.com/inn', app: 'web' } as any, 'try the soup');
  await p.links.savePending({ url: 'https://example.com/later', app: 'web' } as any, 'where is this');
  await p.trips.startTrip(b.id); await p.stories.addJourneys(b.id, [drive], 'UTC');
  await p.stories.addPhotos(b.id, null, [{ uri: picture(p, 'four.jpg'), kind: 'photo', takenAt: T0, width: 10, height: 10 } as any], 'UTC');
  await p.trips.addFriend(b.id, 'Friend'); const friend = (await p.trips.loadExtras(b.id)).people[0]; await p.trips.saidBy(b.id, pin.id, friend.id);
  await p.trips.saveStay(b.id, { name: 'Made-up Inn', lonlat: [22, 1.6], from: T0, to: T0 + 86_400_000, note: 'room 4' } as any);
  return { walk, drive, work, board: b.id, pin: pin.id, pin2: pin2.id };
}

d('walks, notes, trip photos and pins, online by themselves', () => {
  let fake: FakeSupabase;
  beforeAll(async () => { fake = await startFakeSupabase(conn(), { only: [STEP] }); await fake.pool.query('update private.kept_settings set open = true'); });
  afterAll(async () => { await fake?.close(); });
  beforeEach(async () => { on = true; await fake.pool.query('update private.kept_settings set open = true, things_each = 20000, roads_each = 5000, photos_each = 200'); });
  const there = async (uid: string, kind?: string) => (await fake.pool.query(`select kind, id, data, rev from public.kept_things where user_id = $1 and data is not null${kind ? ' and kind = $2' : ''} order by kind, id`, kind ? [uid, kind] : [uid])).rows as any[];
  const files = async (uid: string) => (await fake.pool.query("select name from storage.objects where bucket_id = 'kept' and name like $1 order by 1", [`${uid}/%`])).rows.map((r: any) => r.name as string);
  const noteOf = async (p: Phone, id: string) => (await rows(p, 'SELECT note FROM journeys WHERE id = ?', id))[0]?.note ?? null;

  test('a new phone gets all of it back, identical to the last byte, and then has nothing to send', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS);
    const x = await fill(a); await back(a);
    const before = await all(a), uid = me(a);
    expect(before.files).toHaveLength(5); expect(await files(uid)).toHaveLength(5);
    // what went says nothing of where a photo was taken
    for (const f of await files(uid)) expect(fake.file(f, 'kept')!.toString('latin1')).not.toMatch(/GPS|Made-up Camera|xmpmeta/);
    expect(a.store.store.get().cloud.backup).toMatchObject({ waiting: 0, stuck: 0, onlyHere: 0, kept: { walks: 0, notes: 0, pins: 0 }, online: { going: 0, coming: 0, noRoom: 0, smaller: 0 } });
    await back(a); asked = []; await back(a); expect(asked.filter((u) => /kept/.test(u))).toEqual(['POST rpc/kept_state {}']); // nothing changed: one question and no more

    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await back(b);
    const after = await all(b);
    for (const k of Object.keys(before)) expect({ [k]: after[k] }).toEqual({ [k]: before[k] });
    expect(await b.keep.keptSummary(uid)).toMatchObject({ waits: { walks: 0, notes: 0, pins: 0, other: 0 }, stays: { walks: 0, notes: 0, pins: 0, other: 0 }, going: 0, coming: 0 });
    expect((await there(uid)).every((r) => Number(r.rev) === 1 || r.kind === 'trip')).toBe(true); // the new phone changed nothing online
    expect((await b.pins.loadPins()).pins).toHaveLength(3); expect(x.walk).toBeTruthy();
  });

  test('roads driven only for work come back too, and family still never sees them, nor any of this', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await a.cloud.createFamily('Made-up family', true); const code = a.store.store.get().cloud.inviteCode!; const x = await fill(a); await back(a); const uid = me(a);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await back(b);
    expect((await rows(b, 'SELECT piece_id, synced FROM explored ORDER BY 1')).map((r) => `${r.piece_id} ${r.synced}`)).toEqual(['a1 1', 'a2 1', 'w1 2']);
    expect(Number((await fake.pool.query("select count(*) n from public.explored_pieces where user_id = $1 and piece_id = 'w1'", [uid])).rows[0].n)).toBe(0);
    const f = await newPhone(fake); await f.cloud.signUp(mail(), PASS); await f.cloud.joinFamily(code, true); asked = []; await back(f, { restore: true });
    expect((await rows(f, 'SELECT piece_id FROM explored WHERE user_id = ? ORDER BY 1', uid)).map((r) => r.piece_id)).toEqual(['a1', 'a2']);
    const sb = (await f.cloud.cloud())!;
    expect((await sb.from('kept_things').select('*')).data).toEqual([]); expect((await sb.from('kept_things').select('*').eq('user_id', uid)).data).toEqual([]);
    expect((await sb.storage.from('kept').list(uid)).data ?? []).toEqual([]); expect((await sb.storage.from('kept').createSignedUrl((await files(uid))[0], 60)).data?.signedUrl ?? null).toBeNull();
    expect((await there(uid, 'trip')).find((r) => r.id === x.drive).data.note).toContain('closed');
  });

  test('a work drive over hundreds of the same roads again is a few requests, not one for each', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const ids = Array.from({ length: 450 }, (_, i) => `r${i}`), w = await journey(a, false, 'A job', ids); await a.journal.setPurpose(w, 'work'); await back(a); const uid = me(a);
    const on450 = async () => Object.values((await there(uid, 'road'))[0].data) as string[]; expect(await there(uid, 'road')).toHaveLength(1); expect(await on450()).toHaveLength(450); await sql(a, 'UPDATE explored SET times = 7, last_at = last_at + 1000'); asked = []; await back(a);
    expect(asked.filter((u) => /kept_things/.test(u)).length).toBeLessThan(6); expect((await on450()).every((v) => v.split('|')[10] === '7')).toBe(true); expect(Number((await there(uid, 'road'))[0].rev)).toBe(2);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await back(b); expect(Number((await rows(b, 'SELECT COUNT(*) n FROM explored WHERE times = 7 AND synced = 2'))[0].n)).toBe(450);
  });

  test('switched off: nothing is asked of the server, and everything is said as before', async () => {
    on = false; const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); await fill(a); asked = []; await back(a);
    expect(asked.filter((u) => /kept/.test(u))).toEqual([]); expect(await there(me(a))).toEqual([]);
    expect(a.store.store.get().cloud.backup).toMatchObject({ kept: { walks: 1, notes: 2, pins: 3 }, onlyHere: 5 }); expect(a.store.store.get().cloud.backup!.online).toBeUndefined();
    expect(await a.keep.keptThere()).toBe(false); expect(await rows(a, 'SELECT * FROM kept_online')).toEqual([]);
  });

  test('paused, on a server with room for a trip’s photos with the trip: those saved there aren’t called only here', async () => {
    const both = await startFakeSupabase(conn(), { only: ['20261223_journal_privacy.sql', STEP] });
    try {
      const a = await newPhone(both); await a.cloud.signUp(mail(), PASS); const w = await journey(a, true, 'Walk'), dr = await journey(a, false, 'Drive', ['r1']), noRoom = async () => (await a.sync.backupSummary(me(a))).online!.noRoom;
      await a.photos.addTripPhotos(w, [picture(a, 'w.jpg')]); await a.photos.addTripPhotos(dr, [picture(a, 'd.jpg'), picture(a, 'e.jpg')]); await back(a); await back(a);
      expect((await a.photos.tripPhotos(dr)).filter((x) => x.remote)).toHaveLength(2); expect(await noRoom()).toBe(0); // a walk's too: there they go with it
      // one that isn't there yet is still said
      fails = (u) => /storage/.test(u); await a.photos.addTripPhotos(dr, [picture(a, 'f.jpg')]); await a.sync.fullSync(); fails = () => false; expect((await a.photos.tripPhotos(dr)).filter((x) => x.remote)).toHaveLength(2); expect(await noRoom()).toBe(1);
      await both.pool.query('update private.kept_settings set open = true'); await back(a); await back(a); expect(await noRoom()).toBe(0);
    } finally { await both.close(); }
  });

  test('the server without the step: quietly as today. Then it is there, and all of it goes', async () => {
    const old = await startFakeSupabase(conn(), {});
    try {
      const a = await newPhone(old); await a.cloud.signUp(mail(), PASS); const x = await fill(a); await back(a);
      expect(a.store.store.get().cloud.backup).toMatchObject({ kept: { walks: 1, notes: 2, pins: 3 } }); expect(a.store.store.get().cloud.backup!.online).toBeUndefined(); expect(await a.keep.keptThere()).toBe(false);
      await a.data.deleteAllJourneys(); await back(a); expect(await a.sync.deletionsWaiting()).toBe(0); // nothing waits for a server that hasn't got it
      const w = await journey(a, true, 'Another');
      const text = fs.readFileSync(path.join(__dirname, '../../../supabase/migrations', STEP), 'utf8'); await old.pool.query(text);
      await back(a); expect((await old.pool.query('select * from public.kept_things')).rows).toEqual([]); expect(a.store.store.get().cloud.backup!.kept).toMatchObject({ walks: 1, pins: 3 }); expect(await a.keep.keptThere()).toBe(false); // there, and closed
      await old.pool.query('update private.kept_settings set open = true'); await back(a);
      expect((await old.pool.query("select id from public.kept_things where kind = 'trip'")).rows.map((r: any) => r.id)).toEqual([w]); expect(x.pin).toBeTruthy();
      // and taken out again under an app that has it on
      await old.pool.query("delete from storage.objects where bucket_id = 'kept'"); await old.pool.query(fs.readFileSync(path.join(__dirname, '../../../supabase/kept/remove.sql'), 'utf8')); const was = await all(a); await back(a); expect(await all(a)).toEqual(was);
    } finally { await old.close(); }
  });

  test('two phones: each one’s changes are kept, and two notes on one trip are both there', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const x = await fill(a); await back(a); const uid = me(a);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b);
    await a.journal.setJourneyNote(x.walk, 'Saw two seals and a boat'); await a.pins.renameBoard(x.board, 'The Coast'); await a.photos.addTripPhotos(x.walk, [picture(a, 'n1.jpg')]); const aw = await journey(a, true, 'On phone A');
    await b.journal.setJourneyNote(x.walk, 'Windy'); await b.pins.updatePin(x.pin, { visitedAt: T0 }); await b.photos.addTripPhotos(x.walk, [picture(b, 'n2.jpg')]); const bw = await journey(b, true, 'On phone B');
    await back(a); await back(b);
    for (const p of [a, b]) { await p.cloud.signOut(); await p.cloud.signIn(as, PASS); await back(p); await back(p); }
    for (const p of [a, b]) {
      expect(await noteOf(p, x.walk)).toBe('Saw two seals and a boat\n\nWindy');
      expect((await rows(p, 'SELECT id FROM journeys WHERE activity = ?', 'walk')).map((r) => r.id).sort()).toEqual([x.walk, aw, bw].sort());
      expect((await rows(p, 'SELECT name FROM pin_boards WHERE id = ?', x.board))[0].name).toBe('The Coast'); expect((await rows(p, 'SELECT visited_at FROM pins WHERE id = ?', x.pin))[0].visited_at).toBe(T0);
      expect(await p.photos.tripPhotos(x.walk)).toHaveLength(3); for (const ph of await p.photos.tripPhotos(x.walk)) expect(fs.existsSync(plain(ph.local!))).toBe(true);
    }
    expect(await files(uid)).toHaveLength(7);
  });

  test('deleted stays deleted; one changed on another phone since stays there, with its photos', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const x = await fill(a), second = await journey(a, true, 'Second'); await a.photos.addTripPhotos(second, [picture(a, 's.jpg')]); await back(a); const uid = me(a);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await back(b);
    await b.journal.setJourneyNote(second, 'Changed on B'); await back(b);
    await a.journeys.deleteJourney(x.walk); await a.journeys.deleteJourney(second); await a.pins.unpin(x.board, x.pin2); await a.pins.deleteBoard(x.board); expect(await a.sync.deletionsWaiting()).toBeGreaterThan(0); await back(a); expect(await a.sync.deletionsWaiting()).toBe(0);
    const ids = (await there(uid)).map((r) => r.id); expect(ids).not.toContain(x.walk); expect(ids).not.toContain(x.board); expect(ids).toContain(second);
    expect(JSON.stringify((await fake.pool.query('select data from public.kept_things where user_id = $1 and id = $2', [uid, x.walk])).rows)).toBe('[{"data":null}]'); // nothing of it is left
    await back(b); await back(a); const left = await files(uid), photo = path.basename((await b.photos.tripPhotos(second))[0].local!); expect(left.map((f) => path.basename(f))).toContain(photo); expect(left.map((f) => path.basename(f)).sort()).toEqual([...(await a.keep.keptSummary(uid))!.photos, photo].sort()); // what A still shows, and the changed one's
    expect(left).toHaveLength(3); // the pin's own photo went with the pin
    const c = await newPhone(fake); await c.cloud.signIn(as, PASS); await back(c); await back(c);
    expect((await rows(c, "SELECT id FROM journeys WHERE activity = 'walk'")).map((r) => r.id)).toEqual([second]); expect(await rows(c, 'SELECT id FROM pin_boards WHERE id = ?', x.board)).toEqual([]); expect(fs.existsSync(plain((await c.photos.tripPhotos(second))[0].local!))).toBe(true);
    // deleted on one and then changed on the other: as it was wanted last, photos too
    await b.journal.setJourneyNote(x.walk, 'Still want it'); await back(b); await back(b); expect((await there(uid, 'trip')).find((r) => r.id === x.walk).data.note).toBe('Still want it'); expect(await files(uid)).toHaveLength(4);
  });

  test('a phone with nothing on it deletes nothing and empties nothing', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await fill(a); await back(a); const uid = me(a), was = JSON.stringify(await there(uid)), photos = await files(uid);
    // the restore stops at every step in turn; what is online is never touched by a phone that hasn't got it all
    for (let stop = 1; stop < 12; stop += 2) {
      const b = await newPhone(fake); let k = 0; fails = (u) => /kept_things|object\/sign\/kept/.test(u) && ++k >= stop; await b.cloud.signIn(as, PASS); await b.sync.fullSync(); await b.sync.fullSync();
      expect(JSON.stringify(await there(uid))).toBe(was); fails = () => false; await back(b); await back(b); expect((await all(b)).pins).toEqual((await all(a)).pins); expect(JSON.stringify(await there(uid))).toBe(was); expect(await files(uid)).toEqual(photos);
    }
  });

  test('an older version beside it can’t wipe a note, and its deletions count', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const x = await fill(a); await back(a); const uid = me(a), was = await there(uid);
    on = false; const old = await newPhone(fake); await old.cloud.signIn(as, PASS); await sql(old, 'UPDATE journeys SET title = ?, note = NULL, synced = 0 WHERE id = ?', 'Renamed there', x.drive); await back(old);
    expect(await there(uid)).toEqual(was); // it doesn't know of them, so it can't
    await old.journeys.deleteJourney(x.drive); await back(old); expect((await there(uid, 'trip')).map((r) => r.id)).not.toContain(x.drive);
    expect(await noteOf(a, x.drive)).toContain('closed'); await back(a); expect(await noteOf(a, x.drive)).toContain('closed'); // this phone keeps its own, as with drives
  });

  test('no reception, or the answer lost at any moment: it goes on where it stopped, and nothing is there twice', async () => {
    const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); await fill(a); const uid = me(a), here = await all(a);
    for (const how of [true, 'lost'] as const) for (const at of [1, 2, 3]) { let k = 0; fails = (u, m) => (/kept/.test(u) && m !== 'GET' && !/rpc/.test(u) && ++k === at ? how : false); await a.sync.fullSync(); }
    fails = () => true; await a.sync.fullSync(); expect(error(a)).toBeTruthy(); expect(await all(a)).toEqual(here);
    fails = () => false; await back(a, { asked: true }); await back(a); expect(await files(uid)).toHaveLength(5); expect(await all(a)).toEqual(here);
    const s = await a.keep.keptSummary(uid); expect(s).toMatchObject({ waits: { walks: 0, notes: 0, pins: 0, other: 0 }, going: 0 }); expect((await there(uid, 'photo'))).toHaveLength(5);
  });

  test('a photo that came only partly isn’t taken for whole', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await fill(a); await back(a); const uid = me(a), want = (await all(a)).files;
    const b = await newPhone(fake), was = g.fetch; let cut = 0;
    g.fetch = async (u: any, o: any) => { const r = await was(u, o); return /object\/sign\/kept.*token/.test(String(u)) && cut++ < 2 ? new Response(Buffer.from(await r.arrayBuffer()).subarray(0, 100), { status: 200 }) : r; };
    try { await b.cloud.signIn(as, PASS); await b.sync.fullSync(); await b.sync.fullSync(); await b.sync.fullSync(); } finally { g.fetch = was; }
    expect(cut).toBeGreaterThan(2); expect((await all(b)).files).toEqual(want); expect(uid).toBe(me(b));
  });

  test('photos only on Wi-Fi, not on a low battery nor while recording, unless they say so; the words go anyway', async () => {
    const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); g.__net = { ...g.__net, type: 'cellular' }; await fill(a); await back(a); const uid = me(a);
    expect(await files(uid)).toEqual([]); expect((await there(uid, 'trip')).length).toBe(3); expect(a.store.store.get().cloud.backup).toMatchObject({ waiting: 0, online: { going: 5 } });
    g.__net = { ...g.__net, type: 'wifi' }; g.__battery = { state: 1, level: 0.1, saving: false }; await back(a); expect(await files(uid)).toEqual([]);
    g.__battery = { state: 1, level: 0.9, saving: true }; await back(a); expect(await files(uid)).toEqual([]);
    g.__battery = { state: 1, level: 0.9, saving: false }; a.store.store.set({ recording: {} as any }); await back(a); expect(await files(uid)).toEqual([]); a.store.store.set({ recording: null });
    g.__net = { ...g.__net, type: 'wifi', details: { isConnectionExpensive: true } }; await back(a); expect(await files(uid)).toEqual([]);
    g.__net = { ...g.__net, type: 'cellular', details: {} }; await a.keep.setPhotosOnMobile(true); await back(a); expect(await files(uid)).toHaveLength(5);
  });

  test('no more room: the rest stays here, is said so, and goes when there is room', async () => {
    const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); await fill(a); const uid = me(a), here = await all(a);
    await fake.pool.query('update private.kept_settings set photos_each = 2, things_each = 8'); await back(a);
    const b = a.store.store.get().cloud.backup!; expect(b.kept!.other!).toBeGreaterThan(0); expect((await files(uid)).length).toBeLessThanOrEqual(2); expect(await all(a)).toEqual(here);
    expect(Number((await fake.pool.query('select count(*) n from public.explored_pieces where user_id = $1', [uid])).rows[0].n)).toBe(2); // the drives' own backup isn't held up
    await fake.pool.query('update private.kept_settings set things_each = 20000'); await back(a); expect(await files(uid)).toHaveLength(2); expect(a.store.store.get().cloud.backup!.online!.noRoom).toBe(3);
    await fake.pool.query('update private.kept_settings set photos_each = 200'); await back(a); expect(await files(uid)).toHaveLength(5);
  });

  test('two people on one phone: nothing of one is ever among the other’s', async () => {
    const a = await newPhone(fake), one = mail(), two = mail(); await a.cloud.signUp(one, PASS); await fill(a); await back(a); const u1 = me(a), was = await there(u1), here = await all(a);
    await a.cloud.signOut(); await a.cloud.signUp(two, PASS); const u2 = me(a); expect(u2).not.toBe(u1); await back(a); await back(a, { restore: true });
    expect(await there(u2)).toEqual([]); expect(await files(u2)).toEqual([]); expect(await there(u1)).toEqual(was);
    const w = await journey(a, true, 'Of the second'); await a.pins.pinTo([(await a.pins.createBoard({ name: 'Second’s' })).id], place('Mill', 30)); await back(a);
    expect((await there(u2, 'trip')).map((r) => r.id)).toEqual([w]); expect(await there(u1)).toEqual(was);
    await a.cloud.signOut(); await a.cloud.signIn(one, PASS); await back(a); await back(a); expect(me(a)).toBe(u1);
    expect(await there(u1)).toEqual(was); const again = await all(a); for (const t of TABLES) expect({ [t]: again[t] }).toEqual({ [t]: here[t] }); expect((await there(u2, 'pin'))).toHaveLength(1);
  });

  test('signed out nothing goes, and nothing here is lost', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const x = await fill(a); await back(a); const uid = me(a); await a.cloud.signOut(); const was = await there(uid);
    await a.journal.setJourneyNote(x.walk, 'Written signed out'); asked = []; await a.sync.fullSync(); expect(asked.filter((u) => /kept/.test(u))).toEqual([]); expect(await there(uid)).toEqual(was);
    await a.cloud.signIn(as, PASS); await back(a); expect((await there(uid, 'trip')).find((r) => r.id === x.walk).data.note).toBe('Written signed out'); expect(await noteOf(a, x.walk)).toBe('Written signed out');
  });

  test('“Delete all journeys” takes the walks and notes of their other phone off too, and no pins', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await fill(a); await back(a); const uid = me(a);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await journey(b, true, 'Only on B'); await back(b);
    await back(a); const pins = await there(uid, 'pin'); await a.data.deleteAllJourneys(); await back(a); await back(a);
    expect(await there(uid, 'trip')).toEqual([]); expect(await there(uid, 'road')).toEqual([]); expect(await there(uid, 'pin')).toEqual(pins); expect(await files(uid)).toHaveLength(2); // the pin's own and the trip's own
    expect((await all(b)).journeys.length).toBe(4);
  });

  test('“Delete everything” and the account: every row and every photo goes, or the account stays and nothing is lost', async () => {
    const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); await fill(a); await back(a); const uid = me(a), here = await all(a);
    for (const bad of [(u: string) => /object\/list\/kept/.test(u), (u: string, m: string) => m === 'DELETE' && /object\/kept/.test(u)]) { fails = bad; await expect(a.data.deleteEverything()).rejects.toThrow(/hasn’t been deleted/); fails = () => false; expect(await all(a)).toEqual(here); expect((await there(uid)).length).toBeGreaterThan(5); }
    await back(a); expect(await files(uid)).toHaveLength(5); // they kept it after all: whole again
    await a.data.deleteEverything();
    expect(await files(uid)).toEqual([]); expect(Number((await fake.pool.query('select (select count(*) from public.kept_things where user_id = $1) + (select count(*) from auth.users where id = $1) + (select count(*) from private.kept_people where user_id = $1) n', [uid])).rows[0].n)).toBe(0);
    for (const t of ['journeys', 'kept_online', 'pins']) expect(await rows(a, `SELECT * FROM ${t}`).catch(() => [])).toEqual([]);
  });

  test('deleted from a phone whose photos are only online: they come home first', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await fill(a); await back(a);
    const b = await newPhone(fake); g.__net = { ...g.__net, type: 'cellular' }; await b.cloud.signIn(as, PASS); await back(b); expect((await all(b)).files).toEqual([]); expect(b.store.store.get().cloud.backup!.online!.coming).toBe(5);
    fails = (u) => /delete_my_account/.test(u); await expect(b.data.deleteEverything()).rejects.toThrow(); fails = () => false;
    expect((await all(b)).files).toEqual((await all(a)).files); g.__net = { ...g.__net, type: 'wifi' }; await back(b); expect(await files(me(b))).toHaveLength(5);
  });

  test('what somebody can eat, each day’s steps, settings and raw points never go; a photo that can’t be cleaned stays, and is said', async () => {
    const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); const x = await fill(a), uid = me(a);
    await a.db.kvSet('food:needs', { needs: ['secret-nut'] }); await a.db.kvSet('steps:days', { '2026-11-02': 987654321 }); await sql(a, 'INSERT INTO points (journey_id, t, lat, lon) VALUES (?, ?, 1.2345678, 10.1234567)', x.walk, T0).catch(() => {});
    const odd = path.join(a.root, 'photos/odd.jpg'); fs.writeFileSync(odd, 'not really a photo GPSLatitude'); await a.photos.addTripPhotos(x.walk, [`file://${odd}`]);
    asked = []; await back(a); const sent = asked.join('\n'); expect(sent).not.toMatch(/secret-nut|987654321|1\.2345678|food:needs|steps:days/);
    expect(await files(uid)).toHaveLength(5); expect(a.store.store.get().cloud.backup!.stuck).toBe(1);
    await a.stories.addPhotos(x.board, null, [{ uri: picture(a, 'v.mp4', Buffer.from('movie')), kind: 'video', takenAt: T0 } as any], 'UTC'); await back(a); expect(await files(uid)).toHaveLength(5); if ((await rows(a, "SELECT 1 FROM trip_media WHERE kind = 'video'")).length) expect(a.store.store.get().cloud.backup!.onlyHere).toBe(1);
  });

  // ——— found by an independent check, 2 January ———
  const roadsOf = async (uid: string) => (await fake.pool.query('select piece_id from public.explored_pieces where user_id = $1 order by 1', [uid])).rows.map((r: any) => r.piece_id as string);
  test('a work drive deleted by a phone without this: a new phone never gets its roads, so never sends them to family', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await fill(a); const both = await journey(a, false, 'Second job', ['w1', 'w2']); await a.journal.setPurpose(both, 'work'); await back(a); const uid = me(a), x = (await rows(a, "SELECT id FROM journeys WHERE title = 'A job'"))[0].id as string;
    on = false; const old = await newPhone(fake); await old.cloud.signIn(as, PASS); await back(old); await old.journeys.deleteJourney(both); await back(old);
    on = true; const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await back(b); await b.journal.savePurposePrefs({ workPrivate: true }); await back(b); await back(b);
    expect(await roadsOf(uid)).toEqual(['a1', 'a2']); expect((await rows(b, 'SELECT piece_id, synced FROM explored ORDER BY 1')).map((r) => `${r.piece_id} ${r.synced}`)).toEqual(['a1 1', 'a2 1', 'w1 2']); // w1: the other work drive still has it
    expect(JSON.stringify(await there(uid, 'road'))).not.toContain('w2'); // and it is gone online
    await old.journeys.deleteJourney(x); await back(old); expect(await there(uid, 'road')).toEqual([]);
    await back(a); await a.journal.savePurposePrefs({ workPrivate: true }); await back(a); expect(await roadsOf(uid)).toEqual(['a1', 'a2']); // the phone that still has both
  });

  test('sent, the answer lost, then deleted or changed: it doesn’t stay online or come back', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await back(a); const uid = me(a);
    const w = await journey(a, true, 'Lost answer'), w2 = await journey(a, true, 'Changed'); await a.journal.setJourneyNote(w2, 'first');
    fails = (u, m) => (/kept_things/.test(u) && m !== 'GET' ? 'lost' : false); await a.sync.fullSync(); expect(error(a)).toBeTruthy(); fails = () => false; expect(await there(uid, 'trip')).toHaveLength(2);
    await a.journeys.deleteJourney(w); await a.journal.setJourneyNote(w2, 'second'); expect(await a.sync.deletionsWaiting()).toBeGreaterThan(0); await back(a);
    expect((await there(uid, 'trip')).map((r) => [r.id, r.data.note])).toEqual([[w2, 'second']]);
    // the same for a change of one that was there before
    await a.journal.setJourneyNote(w2, 'third'); fails = (u, m) => (/kept_things/.test(u) && m !== 'GET' ? 'lost' : false); await a.sync.fullSync(); fails = () => false; expect((await there(uid, 'trip'))[0].data.note).toBe('third');
    await a.journeys.deleteJourney(w2); await back(a); expect(await there(uid, 'trip')).toEqual([]);
    await a.cloud.signOut(); await a.cloud.signIn(as, PASS); await back(a); expect(await rows(a, 'SELECT id FROM journeys')).toEqual([]);
  });

  test('a photo’s file never stays behind: cut off just after it was sent and then deleted, and one nobody knows of', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await back(a); const uid = me(a), w = await journey(a, true, 'With a photo'); await a.photos.addTripPhotos(w, [picture(a, 'p.jpg')]);
    fails = (u, m) => (m === 'POST' && /object\/kept/.test(u) ? 'lost' : false); await a.sync.fullSync(); fails = () => false; expect(await files(uid)).toHaveLength(1);
    await a.photos.removeTripPhoto(w, (await a.photos.tripPhotos(w))[0]); await back(a); expect(await files(uid)).toEqual([]);
    await fake.pool.query("insert into storage.objects (bucket_id, name, created_at) values ('kept', $1, now() - interval '3 days'), ('kept', $2, now())", [`${uid}/stray.jpg`, `${uid}/justnow.jpg`]);
    await back(a, { restore: true }); expect(await files(uid)).toEqual([`${uid}/justnow.jpg`]); // another phone may be sending that one this moment
  });

  test('at the limit: deleting makes room, edits still go, roads never stop a walk, and what is counted is true', async () => {
    const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); await back(a); const uid = me(a);
    const ids: string[] = []; for (let i = 0; i < 6; i++) ids.push(await journey(a, true, `W${i}`));
    await fake.pool.query('update private.kept_settings set things_each = 4'); await back(a); expect(await there(uid, 'trip')).toHaveLength(4); // as many as fit
    expect(a.store.store.get().cloud.backup!.kept).toMatchObject({ walks: 2 }); expect(a.store.store.get().cloud.backup!.waiting).toBe(0);
    const in0 = (await there(uid, 'trip')).map((r) => r.id), out = ids.filter((x) => !in0.includes(x)); await a.journal.setJourneyNote(in0[0], 'edited'); await back(a); expect((await there(uid, 'trip')).find((r) => r.id === in0[0]).data.note).toBe('edited');
    now = null; await use(a); await a.sync.countBackup(); expect(a.store.store.get().cloud.backup!.kept).toMatchObject({ walks: 2 }); // opened again: still true
    await a.journeys.deleteJourney(in0[1]); await a.journeys.deleteJourney(in0[2]); await back(a); expect((await there(uid, 'trip')).map((r) => r.id).sort()).toEqual([in0[0], in0[3], ...out].sort());
    const b = await a.pins.createBoard({ name: 'No room' }); await back(a); expect(a.store.store.get().cloud.backup!.kept).toMatchObject({ walks: 0, other: 1 }); expect(b).toBeTruthy();
    const c = await newPhone(fake); await c.cloud.signUp(mail(), PASS); const u2 = me(c), job = await journey(c, false, 'Long job', Array.from({ length: 2000 }, (_, i) => `q${i}`)); await c.journal.setPurpose(job, 'work'); await back(c);
    expect(JSON.stringify(await there(u2, 'road'))).toContain('"q1999"'); expect(await there(u2, 'road')).toHaveLength(1); expect((await there(u2)).length).toBeLessThan(5);
  });

  test('deleted on one phone, still on the other: the other says so', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const x = await fill(a); await back(a);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await back(b); const has = await all(b);
    await a.journeys.deleteJourney(x.walk); await a.journeys.deleteJourney(x.drive); await a.pins.deleteBoard(x.board); await back(a); await back(b);
    expect(await all(b)).toEqual(has); const { allBackedUp, backupWords } = require('../../core/backupWords') as typeof import('../../core/backupWords'), s = b.store.store.get().cloud.backup!, w = backupWords(s);
    expect(allBackedUp(s)).toBe(false); expect(w.notes.join(' ')).toMatch(/1 walk, 1 drive, \d pins?.*deleted from your backup on another phone.*only on this phone/); expect(s.away).toMatchObject({ walks: 1, drives: 1, pins: 3, boards: 1 }); expect(await there(me(a), 'pin')).toEqual([]);
    await b.journal.setJourneyNote(x.walk, 'keep this one'); await back(b); expect(b.store.store.get().cloud.backup!.away?.walks ?? 0).toBe(0);
  });

  test('work roads of two phones in one square: put together, neither takes the other’s off, and an answer lost changes nothing', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await back(a); const uid = me(a), b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b);
    const job = async (p: Phone, l: string[]) => { const id = await journey(p, false, 'Job', l); await p.journal.setPurpose(id, 'work'); return id; }, on = async () => Object.keys((await there(uid, 'road'))[0]?.data ?? {}).sort();
    const one = await job(a, ['k1', 'k2']), two = await job(b, ['k2', 'k3']); await back(a); await back(b); expect(await on()).toEqual(['k1', 'k2', 'k3']);
    await job(a, ['k4']); fails = (u, m) => (/kept_things/.test(u) && m === 'POST' ? 'lost' : false); await a.sync.fullSync(); fails = () => false; await back(a); expect(await on()).toEqual(['k1', 'k2', 'k3', 'k4']);
    await a.journeys.deleteJourney(one); await back(a); expect(await on()).toEqual(['k2', 'k3', 'k4']); // k2: B’s drive has it too
    await b.journeys.deleteJourney(two); await back(b); expect(await on()).toEqual(['k4']); expect(await roadsOf(uid)).toEqual([]);
    await fake.pool.query('update private.kept_settings set roads_each = 1'); const far = await job(a, ['k5']); await sql(a, "UPDATE explored SET lat1 = 9 WHERE piece_id = 'k5'"); const w = await journey(a, true, 'A walk'); await back(a); // no room for another square
    expect((await there(uid, 'trip')).map((r) => r.id)).toContain(w); expect(far).toBeTruthy(); const s = a.store.store.get().cloud.backup!; expect(s.waiting).toBe(0);
    await fake.pool.query('update private.kept_settings set roads_each = 5000'); await back(a); expect((await there(uid, 'road')).flatMap((r) => Object.keys(r.data)).sort()).toEqual(['k4', 'k5']); expect(a.store.store.get().cloud.backup!.kept).toMatchObject({ other: 0 });
  });

  test('switched off too: a drive and a place deleted on another phone are said to be only here', async () => {
    on = false; const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const d1 = await journey(a, false, 'One'), d2 = await journey(a, false, 'Two'); await back(a);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); expect(b.store.store.get().cloud.backup!.away).toBeUndefined();
    await a.journeys.deleteJourney(d1); await back(a); await back(b); expect((await rows(b, 'SELECT id FROM journeys')).length).toBe(2);
    const { allBackedUp, backupWords } = require('../../core/backupWords') as typeof import('../../core/backupWords'), s = b.store.store.get().cloud.backup!; expect(s.away).toMatchObject({ drives: 1 }); expect(allBackedUp(s)).toBe(false); expect(backupWords(s).notes[0]).toMatch(/^1 drive was deleted from your backup on another phone\. It’s still here, but only on this phone\./);
    await b.journeys.deleteJourney(d1); await back(b); expect(b.store.store.get().cloud.backup!.away).toBeUndefined(); expect(d2).toBeTruthy();
  });

  // ——— found by the second check ———
  const later = (uid: string) => fake.pool.query("update storage.objects set created_at = created_at - interval '3 days' where bucket_id = 'kept' and name like $1", [`${uid}/%`]);
  test.each([500, 503, 403, 400])('only counting what is online fails (%i): the backup still ends well, family too', async (status) => {
    on = false; const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); await journey(a, false, 'One', ['z1']); await a.cloud.createFamily('Made-up family', true); const was = g.fetch; let seen = 0;
    g.fetch = async (u: any, o: any) => (/rest\/v1\/journeys/.test(String(u)) && /count=exact/.test(JSON.stringify([...new Headers(o?.headers)])) ? (seen++, new Response('', { status })) : was(u, o));
    try { asked = []; const before = Date.now(); await back(a); expect(seen).toBeGreaterThan(0); expect(a.store.store.get().cloud.lastSync!).toBeGreaterThanOrEqual(before); expect(asked.some((u) => /family_members/.test(u))).toBe(true); } finally { g.fetch = was; }
  });

  test('a work drive deleted there, changed here before this phone knew: it goes back with its roads, or the page says so', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const w = await journey(a, false, 'Job', ['g1', 'g2']), o = await journey(a, false, 'Out', ['o1', 'o2']); await a.journal.setPurpose(w, 'work'); await back(a); const uid = me(a);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await b.journeys.deleteJourney(w); await b.journeys.deleteJourney(o); await back(b); expect(await there(uid, 'road')).toEqual([]); expect(await roadsOf(uid)).toEqual([]);
    await a.journal.setJourneyNote(w, 'Changed'); await a.journal.setJourneyNote(o, 'Changed too'); await back(a); await back(a);
    // the phone that deleted them said which was for work: the other goes back to family
    expect((await there(uid, 'road')).flatMap((r) => Object.keys(r.data)).sort()).toEqual(['g1', 'g2']); expect(await roadsOf(uid)).toEqual(['o1', 'o2']); expect((await there(uid, 'trip')).map((r) => [r.data.note, r.data.purpose]).sort()).toEqual([['Changed too', null], ['Changed', 'work']]);
    await a.journal.setPurpose(o, 'adventure'); await back(a); await back(a); expect(await roadsOf(uid)).toEqual(['o1', 'o2']);
    const { allBackedUp } = require('../../core/backupWords') as typeof import('../../core/backupWords'); expect(allBackedUp(a.store.store.get().cloud.backup!)).toBe(true);
    // the title only, which says nothing of what the drive was for: that goes back as well
    await b.sync.fullSync({ restore: true }); await b.journeys.deleteJourney(w); await back(b); await sql(a, "UPDATE journeys SET title = 'New name', synced = 0 WHERE id = ?", w); await back(a); await back(a);
    expect((await there(uid, 'trip')).find((r) => r.id === w)?.data).toMatchObject({ purpose: 'work', note: 'Changed' }); expect((await there(uid, 'road'))).toHaveLength(1);
  });

  test('a place deleted there and changed here: its photo goes back too', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await use(a); const uid = me(a), id = require('node:crypto').randomUUID() as string, f = path.join(a.root, 'photos/spot.jpg'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JPG);
    await sql(a, `INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, shared, created_at, updated_at, synced) VALUES (?, ?, 'Spot', 'other', 1.5, 10.5, 1, ?, 0, 1, 1, 0)`, id, uid, JSON.stringify([{ local: `file://${f}` }])); await back(a);
    const stored = async () => (await fake.pool.query("select name from storage.objects where bucket_id = 'photos' and name like $1", [`${uid}/%`])).rows.length; expect(await stored()).toBe(1);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await use(b); await (require('../discoveries') as typeof import('../discoveries')).deleteDiscovery(id); await back(b); expect(await stored()).toBe(0);
    await sql(a, "UPDATE discoveries SET title = 'Spot again', updated_at = 9999999999999, synced = 0 WHERE id = ?", id); await back(a); expect(await stored()).toBe(1);
  });

  test('a photo goes only after what shows it, no phone clears it for another, and one that was cleared and is wanted goes again', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await back(a); const uid = me(a), b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b);
    await fake.pool.query('update private.kept_settings set things_each = 0'); const w = await journey(a, true, 'No room'); await a.photos.addTripPhotos(w, [picture(a, 'n.jpg')]); await back(a);
    expect(await files(uid)).toEqual([]); expect(a.store.store.get().cloud.backup!).toMatchObject({ kept: { walks: 1 }, online: { noRoom: 1, going: 0 } });
    await later(uid); await back(b, { restore: true }); await fake.pool.query('update private.kept_settings set things_each = 20000'); await back(a); expect(await files(uid)).toHaveLength(1); expect(a.store.store.get().cloud.backup!.away).toBeUndefined();
    const f = (await files(uid))[0].split('/')[1]; await fake.pool.query("delete from storage.objects where bucket_id = 'kept' and name like $1", [`${uid}/%`]); await fake.pool.query("update public.kept_things set data = null where user_id = $1 and kind = 'photo'", [uid]);
    await back(a); await back(a); expect(await files(uid)).toEqual([`${uid}/${f}`]); expect(a.store.store.get().cloud.backup!.away).toBeUndefined();
    await later(uid); await back(b, { restore: true }); await back(a, { restore: true }); expect(await files(uid)).toHaveLength(1);
  });

  test('the same square for the first time from two phones at the same instant: neither wipes the other’s', async () => {
    const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); const uid = me(a), one = await fake.pool.connect(), two = await fake.pool.connect();
    const put = `insert into public.kept_things (user_id, kind, id, data, rev) values ($1, 'road', '5:5', $2, 0) on conflict (user_id, kind, id) do update set data = excluded.data, rev = excluded.rev returning rev`;
    try {
      for (const c of [one, two]) { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' }), uid]); await c.query('set local role authenticated'); }
      await one.query(put, [uid, '{"p1":"x"}']); const second = two.query(put, [uid, '{"p2":"y"}']); await new Promise((r) => realTimeout(r, 200)); await one.query('commit'); expect((await second).rows).toEqual([]); await two.query('commit');
    } finally { for (const c of [one, two]) { await c.query('rollback').catch(() => {}); c.release(); } }
    expect((await there(uid, 'road')).map((r) => [r.data, Number(r.rev)])).toEqual([[{ p1: 'x' }, 1]]);
  });

  test('clearing work roads never touches an ordinary road, one of theirs, or a square nobody deleted from', async () => {
    const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); const uid = me(a), w = await journey(a, false, 'Job', ['s1', 's2', 'both']), w2 = await journey(a, false, 'Other job', ['s2']), o = await journey(a, false, 'Out', ['both', 'n1']); await a.journal.setPurpose(w, 'work'); await a.journal.setPurpose(w2, 'work'); await back(a);
    const b = await newPhone(fake); await b.cloud.signUp(mail(), PASS); const bw = await journey(b, false, 'Theirs', ['s1']); await b.journal.setPurpose(bw, 'work'); await back(b); const ub = me(b);
    const ordinary = async () => JSON.stringify((await fake.pool.query('select * from public.explored_pieces where user_id = any($1) order by user_id, piece_id', [[uid, ub]])).rows), was = await ordinary(), others = await there(ub); expect(await roadsOf(uid)).toEqual(['both', 'n1']);
    await fake.pool.query('delete from public.journeys where id = $1', [w]); // by any version, at the server
    expect(await ordinary()).toBe(was); expect(await there(ub)).toEqual(others); expect((await there(uid, 'road')).flatMap((r) => Object.keys(r.data))).toEqual(['s2']); expect(o).toBeTruthy();
  });

  test('the same road, for work on one phone and not on the other: family has it while one drive wasn’t for work, and not when only the work drive is left', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const out = await journey(a, false, 'Out', ['s1', 's2']); await back(a); const uid = me(a);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await b.sync.fullSync(); const late = await journey(a, false, 'Later', ['s3']); await back(a); // b hasn’t heard of this one
    const job = await journey(b, false, 'Job', ['s3', 's4']); await b.journal.setPurpose(job, 'work'); await back(b); await back(a); expect(await roadsOf(uid)).toEqual(['s1', 's2', 's3']);
    await fake.pool.query("delete from public.explored_pieces where user_id = $1 and piece_id = 's2'", [uid]); // taken off by a version that didn’t ask
    await a.journal.setJourneyNote(out, 'x'); await back(a); await back(a); expect(await roadsOf(uid)).toEqual(['s1', 's2', 's3']);
    await a.journeys.deleteJourney(late); await back(a); await back(b); await back(b); expect(await roadsOf(uid)).toEqual(['s1', 's2']); // only the work drive is left on it
  });

  const rename = (p: Phone, id: string) => sql(p, "UPDATE journeys SET title = 'Another name', synced = 0 WHERE id = ?", id);
  const pair = async (withIt: boolean, first: (a: Phone) => Promise<string>, more: Phone[] = []) => {
    on = withIt; try { const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); const id = await first(a); await back(a); for (let k = 0; k < 2; k++) { const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); more.push(b); } return { a, b: more[0], c: more[1], id, as, uid: me(a) }; } finally { on = true; }
  };
  const work = async (p: Phone, id: string) => p.journal.setPurpose(id, 'work');

  test('switched off: a drive called work and deleted on one phone, and changed on another that never heard: it goes back as it does today, without its roads', async () => {
    const { a, b, id, uid } = await pair(false, (p) => journey(p, false, 'D', ['v1', 'v2'])); await work(a, id); await back(a); expect(await roadsOf(uid)).toEqual([]); await a.journeys.deleteJourney(id); await back(a);
    await rename(b, id); await back(b); await back(b); expect(await roadsOf(uid)).toEqual([]);
  });
  test('switched off: a work drive deleted on one phone and changed on the other never takes off a road driven for something else', async () => {
    const { a, b, id, uid } = await pair(false, async (p) => { const w = await journey(p, false, 'Job', ['v1']); await work(p, w); return w; });
    await journey(b, false, 'Out', ['v1']); await back(b); expect(await roadsOf(uid)).toEqual(['v1']); await b.journeys.deleteJourney(id); await back(b);
    await rename(a, id); await back(a); await back(a); expect(await roadsOf(uid)).toEqual(['v1']);
  });
  test('called work and deleted on one phone, changed on another that never heard: its roads stay from family, on every phone, until it is said what it was for', async () => {
    const { a, b, c, id, as, uid } = await pair(true, (p) => journey(p, false, 'D', ['v1', 'v2'])); await work(a, id); await back(a); expect(await roadsOf(uid)).toEqual([]); await a.journeys.deleteJourney(id); await back(a);
    await rename(b, id); await back(b); expect(await roadsOf(uid)).toEqual([]); await back(b); await rename(c, id); await back(c); await back(c); await back(b); expect(await roadsOf(uid)).toEqual([]);
    expect((await there(uid, 'road')).flatMap((r) => Object.keys(r.data)).sort()).toEqual(['v1', 'v2']); // theirs alone, and not lost
    const d2 = await newPhone(fake); await d2.cloud.signIn(as, PASS); await back(d2); await back(d2); expect(await roadsOf(uid)).toEqual([]); expect((await rows(d2, 'SELECT piece_id q FROM explored ORDER BY 1')).map((r) => r.q)).toEqual(['v1', 'v2']);
    await c.journal.setPurpose(id, 'adventure'); await back(c); expect(await roadsOf(uid)).toEqual(['v1', 'v2']); await back(b); await rename(b, id); await back(b); await back(c); expect(await roadsOf(uid)).toEqual(['v1', 'v2']);
  });
  test('called work and deleted in one go: a road family had from before goes too, with another work drive on it, or a drive the other phone still has', async () => {
    const { a, b, id, uid } = await pair(true, (p) => journey(p, false, 'D', ['v1'])); await work(b, await journey(b, false, 'Job', ['v1'])); await back(b); await back(a); expect(await roadsOf(uid)).toEqual(['v1']);
    await work(a, id); await a.journeys.deleteJourney(id); await rename(b, id); await back(a); await back(b); await back(b); expect(await roadsOf(uid)).toEqual([]);
    const o = await pair(true, (p) => journey(p, false, 'D', ['v1'])); const y = await journey(o.b, false, 'Y', ['v1']); await back(o.b); await work(o.a, o.id); await o.a.journeys.deleteJourney(o.id); await back(o.a); await back(o.b); expect(await roadsOf(o.uid)).toEqual(['v1']);
    await o.b.journeys.deleteJourney(y); await back(o.b); await back(o.b); expect(await roadsOf(o.uid)).toEqual([]); expect(await rows(o.b, "SELECT 1 FROM explored WHERE piece_id = 'v1'")).toHaveLength(1); // still lit on the phone that has the drive
  });
  test('the same when nothing could be written on it there, or a phone without this deleted it', async () => {
    for (const how of ['full', 'older']) {
      if (how === 'full') await fake.pool.query('update private.kept_settings set things_each = 0');
      const { a, b, id, uid } = await pair(true, (p) => journey(p, false, 'D', ['v1'])); await fake.pool.query('update private.kept_settings set things_each = 20000');
      if (how === 'older') { a.withIt = false; now = null; } else await fake.pool.query('update private.kept_settings set things_each = 0');
      await work(a, id); await back(a); await a.journeys.deleteJourney(id); await back(a); await fake.pool.query('update private.kept_settings set things_each = 20000');
      await rename(b, id); await back(b); await back(b); expect([how, await roadsOf(uid)]).toEqual([how, []]);
    }
  });
  test('called work while there is no more room: that still gets there, and no other phone puts its roads back', async () => {
    const { a, b, id, uid } = await pair(true, (p) => journey(p, false, 'D', ['v1'])); await fake.pool.query('update private.kept_settings set bytes_each = 1');
    try { await work(a, id); await back(a); await journey(b, false, 'More', ['v9']); await back(b); await back(b); expect(await roadsOf(uid)).toEqual(['v9']); expect((await rows(b, 'SELECT purpose FROM journeys WHERE id = ?', id))[0].purpose).toBe('work'); } finally { await fake.pool.query('update private.kept_settings set bytes_each = 6000000'); }
  });

  const unsaid = async (p: Phone) => { await use(p); await p.sync.countBackup(); const b = p.store.store.get().cloud.backup!, { allBackedUp, backupWords, backupLine } = require('../../core/backupWords') as typeof import('../../core/backupWords'); return { n: b.unsaid?.n ?? 0, first: b.unsaid?.first, all: allBackedUp(b), line: backupWords(b).line, say: backupWords(b).say, way: backupLine('a@example.com', b) }; };
  test('deleted here and brought back from their own copy: its roads are family’s again, whatever it was called, unless it was work', async () => {
    for (const how of ['one', 'all', 'new phone']) {
      let a = await newPhone(fake); const as = mail(); await a.cloud.signUp(as, PASS); const uid = me(a), adv = await journey(a, false, 'Out', ['v1']), plain_ = await journey(a, false, 'Plain', ['v2']), job = await journey(a, false, 'Job', ['v3']); await a.journal.setPurpose(adv, 'adventure'); await work(a, job); await back(a); expect(await roadsOf(uid)).toEqual(['v1', 'v2']);
      const copy = JSON.parse(JSON.stringify((await a.data.exportData()).data)); if (how === 'one') for (const id of [adv, plain_, job]) await a.journeys.deleteJourney(id); else await a.data.deleteAllJourneys(); await back(a); expect(await roadsOf(uid)).toEqual([]);
      if (how === 'new phone') { a = await newPhone(fake); await a.cloud.signIn(as, PASS); await back(a); }
      await a.bring.importBackup(copy); for (let k = 0; k < 3; k++) await back(a); expect([how, await roadsOf(uid)]).toEqual([how, ['v1', 'v2']]); expect(await unsaid(a)).toMatchObject({ n: 0, all: true });
      // deleted once more, by another phone that called it work, and changed here: that is newer than the copy
      const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await work(b, adv); await b.journeys.deleteJourney(adv); await back(b); await rename(a, adv); await back(a); await back(a); expect([how, await roadsOf(uid)]).toEqual([how, ['v2']]);
      expect(await unsaid(a)).toMatchObject({ n: 1, first: adv, all: false });
    }
  });
  test('the other phone had called it work, and this one deleted it without having heard: its copy doesn’t give family the roads', async () => {
    const { a, b, id, uid } = await pair(true, (p) => journey(p, false, 'D', ['v1'])); await a.journal.setPurpose(id, 'adventure'); await back(a); const copy = JSON.parse(JSON.stringify((await a.data.exportData()).data));
    await back(b); await work(b, id); await back(b); expect(await roadsOf(uid)).toEqual([]); await a.journeys.deleteJourney(id); await back(a); await a.bring.importBackup(copy); await back(a); await back(a); expect(await roadsOf(uid)).toEqual([]); expect(await unsaid(a)).toMatchObject({ n: 1, all: false });
    await a.journal.setPurpose(id, 'adventure'); await back(a); expect(await roadsOf(uid)).toEqual(['v1']); expect(await unsaid(a)).toMatchObject({ n: 0, all: true });
  });
  test('what wasn’t known when the copy was made isn’t known when it comes back, with this on or off', async () => {
    for (const withIt of [true, false]) for (const signedIn of [true, false]) {
      on = withIt; const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); if (withIt) await fake.pool.query('update private.kept_settings set things_each = 0'); const id = await journey(a, false, 'Job', ['v1']); await work(a, id); await back(a); const uid = me(a);
      const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await sql(b, "INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, guess, synced) VALUES (?, 'v1', 77, 2, 10.5, 1.25, 10.6, 1.25, 50, 1, 1, 1, 0)", uid); await back(b); const copy = JSON.parse(JSON.stringify((await b.data.exportData()).data));
      await b.data.deleteAllJourneys(); await back(b); await fake.pool.query('update private.kept_settings set things_each = 20000'); const c = await newPhone(fake), enter = async () => { await c.cloud.signIn(as, PASS); await back(c); }; if (signedIn) await enter(); await c.bring.importBackup(copy); if (!signedIn) await enter(); await back(c); await back(c); expect([withIt, await roadsOf(uid)]).toEqual([withIt, []]);
      if (withIt) expect(await unsaid(c)).toMatchObject({ n: 1, first: id, all: false });
    }
  });
  test('while roads are held for that, the page says so and how to say it, never that all is backed up', async () => {
    const { a, b, id, uid } = await pair(true, (p) => journey(p, false, 'D', ['v1', 'v2'])); await work(a, id); await a.journeys.deleteJourney(id); await back(a); await rename(b, id); await back(b); await back(b); expect(await roadsOf(uid)).toEqual([]);
    const u = await unsaid(b); expect(u).toMatchObject({ n: 1, first: id, all: false, say: 'The roads of 1 trip are only for you until you say what it was for.' }); expect(u.line).not.toMatch(/All of this/); expect(u.way).toMatch(/1 trip/);
    await b.journal.setPurpose(id, 'adventure'); await back(b); expect(await roadsOf(uid)).toEqual(['v1', 'v2']); expect(await unsaid(b)).toMatchObject({ n: 0, all: true });
  });
  test('no phone’s clock counts: said here before this phone heard it was deleted there as work, it is asked; once it has heard, one answer is enough', async () => {
    const H = 3_600_000;
    for (const [onA, onB, after] of [[0, 5, 0], [0, -5, 0], [0, 5, 5], [0, 5, -5], [5, -5, 0], [-5, 5, 5], [0, 0, 0]]) for (const first of [true, false]) {
      const { a, b, id, uid } = await pair(true, (p) => journey(p, false, 'D', ['v1'])), which = [onA, onB, after, first]; a.clock = onA * H; b.clock = onB * H; await use(a); await use(b);
      if (first) await b.journal.setPurpose(id, 'adventure'); await work(a, id); await back(a); await a.journeys.deleteJourney(id); await back(a); if (!first) await b.journal.setPurpose(id, 'adventure');
      await back(b); b.clock = after * H; await back(b); expect([which, await roadsOf(uid), (await unsaid(b)).n]).toEqual([which, [], 1]); await rename(b, id); await back(b); expect([which, await roadsOf(uid)]).toEqual([which, []]);
      await b.journal.setPurpose(id, 'adventure'); await back(b); await back(b); expect([which, await roadsOf(uid), (await unsaid(b)).all]).toEqual([which, ['v1'], true]);
      // that answer was for that deletion: deleted as work once more, and changed here, it is asked again
      const c = await newPhone(fake); await c.cloud.signIn((await a.cloud.cloud().then((x) => x!.auth.getUser())).data.user!.email!, PASS); await back(c); await work(c, id); await c.journeys.deleteJourney(id); await back(c);
      await rename(b, id); await back(b); await back(b); expect([which, await roadsOf(uid), (await unsaid(b)).n]).toEqual([which, [], 1]);
    }
  });
  test('deleted a second time while nothing could be written on it: that deletion counts for itself, and an answer to the first one doesn’t', async () => {
    for (const why of ['paused', 'full']) for (const how of ['this version', 'an older one', 'nothing said of it, an older one']) {
      const { a, b, id, as, uid } = await pair(true, async (p) => { const x = await journey(p, false, 'D', ['v1']); await back(p); await journey(p, false, 'Other', ['o1']); return x; }), which = `${why}, ${how}`; await work(a, id); await back(a); await a.journeys.deleteJourney(id); await back(a);
      const shut = async (no: boolean) => { await fake.pool.query(why === 'paused' ? `update private.kept_settings set open = ${!no}` : `update private.kept_settings set things_each = ${no ? 1 : 20000}`); }; await shut(true);
      try {
        await rename(b, id); await back(b); expect([which, await roadsOf(uid)]).toEqual([which, ['o1']]); await b.journal.setPurpose(id, 'adventure'); await back(b); await back(b); expect([which, await roadsOf(uid)]).toEqual([which, ['o1', 'v1']]); expect((await there(uid, 'trip')).some((r) => r.id === id)).toBe(false);
        on = how === 'this version'; const c = await newPhone(fake); on = true; await c.cloud.signIn(as, PASS); await back(c); if (!how.startsWith('nothing')) await work(c, id); await back(c); await c.journeys.deleteJourney(id); await back(c); expect([which, await roadsOf(uid)]).toEqual([which, ['o1']]);
        await rename(b, id); await back(b); await back(b); expect([which, await roadsOf(uid), (await unsaid(b)).n]).toEqual([which, ['o1'], 1]);
        await b.journal.setPurpose(id, 'adventure'); await back(b); expect([which, await roadsOf(uid)]).toEqual([which, ['o1', 'v1']]);
      } finally { await shut(false); }
      await back(b); await back(b); expect([which, await roadsOf(uid), (await unsaid(b)).all]).toEqual([which, ['o1', 'v1'], true]);
    }
  });
  test('deleted there as what it was, never work: changed here, it goes back with its roads, and nobody is asked', async () => {
    const { a, b, id, uid } = await pair(true, (p) => journey(p, false, 'D', ['v1'])); await a.journeys.deleteJourney(id); await back(a); await rename(b, id); await back(b); await back(b); expect(await roadsOf(uid)).toEqual(['v1']); expect(await unsaid(b)).toMatchObject({ n: 0, all: true });
  });
  test('called work, and deleted before that was ever sent: an older copy brought back doesn’t give family its roads, whether the deletion went or not', async () => {
    for (const how of ['went', 'not yet', 'all', 'new phone']) {
      let a = await newPhone(fake); const as = mail(); await a.cloud.signUp(as, PASS); const uid = me(a), id = await journey(a, false, 'D', ['v1']); await a.journal.setPurpose(id, 'adventure'); await back(a); const copy = JSON.parse(JSON.stringify((await a.data.exportData()).data));
      await work(a, id); if (how === 'all') await a.data.deleteAllJourneys(); else await a.journeys.deleteJourney(id); if (how !== 'not yet') await back(a); if (how === 'new phone') { a = await newPhone(fake); await a.cloud.signIn(as, PASS); await back(a); }
      await a.bring.importBackup(copy); await back(a); await back(a); expect([how, await roadsOf(uid), (await unsaid(a)).n]).toEqual([how, [], 1]); expect(await rows(a, "SELECT * FROM pending_deletes")).toEqual([]);
      await a.journal.setPurpose(id, 'adventure'); await back(a); expect([how, await roadsOf(uid)]).toEqual([how, ['v1']]); expect((await unsaid(a)).all).toBe(true);
    }
  });
  test('taking the tag off one that came back is an answer too', async () => {
    const { a, b, id, uid } = await pair(true, (p) => journey(p, false, 'D', ['v1'])); await a.journal.setPurpose(id, 'adventure'); await back(a); await back(b); await work(a, id); await a.journeys.deleteJourney(id); await back(a); await rename(b, id); await back(b); expect(await roadsOf(uid)).toEqual([]);
    await b.journal.setPurpose(id, null); await back(b); await back(b); expect(await roadsOf(uid)).toEqual(['v1']); expect((await unsaid(b)).n).toBe(0);
  });
  test('a server with an earlier try of the step, where a deleted drive didn’t say whether it was held: applied over it, all of it works', async () => {
    const old = await startFakeSupabase(conn(), { only: [STEP] });
    try {
      // as it was then: nothing of a deleted one but that it is gone
      await old.pool.query('drop function public.kept_forget(text[], text[], timestamptz); drop trigger kept_stamp on public.kept_things; drop trigger kept_trip_gone on public.journeys; alter table public.kept_things drop column held; update private.kept_settings set open = true');
      const a = await newPhone(old); await a.cloud.signUp(mail(), PASS); await old.pool.query("insert into public.kept_things (user_id, kind, id) values ($1, 'trip', 'gone-then'), ($1, 'pin', 'gone-pin')", [me(a)]);
      const text = fs.readFileSync(path.join(__dirname, '../../../supabase/migrations', STEP), 'utf8'); await old.pool.query(text); expect((await old.pool.query('select id, held from public.kept_things order by id')).rows).toEqual([{ id: 'gone-pin', held: false }, { id: 'gone-then', held: true }]);
      await old.pool.query("delete from public.kept_things where id like 'gone-%'"); const j = await journey(a, false, 'Job', ['v1']), o = await journey(a, false, 'Out', ['v2']); await work(a, j); await back(a); await a.journeys.deleteJourney(j); await a.journeys.deleteJourney(o); await back(a);
      expect((await old.pool.query("select id, held from public.kept_things where data is null and kind = 'trip'")).rows.sort((x: any) => (x.id === j ? -1 : 1))).toEqual([{ id: j, held: true }, { id: o, held: false }]);
      await old.pool.query(text); expect((await old.pool.query("select count(*)::int n from public.kept_things where held")).rows[0].n).toBe(1); // once more: nothing else is held
    } finally { await old.close(); }
  });
  test('switched off: while a drive’s roads are held because nobody here knows what it was for, the page says so too', async () => {
    const { b, id, uid } = await pair(false, async (p) => { const w = await journey(p, false, 'Job', ['v1']); await work(p, w); return w; });
    await sql(b, "INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, guess, synced) VALUES (?, 'v1', 77, 2, 10.5, 1.25, 10.6, 1.25, 50, 1, 1, 1, 0)", uid); asked = []; await back(b); expect(asked.filter((u) => /kept/.test(u))).toEqual([]);
    expect(await unsaid(b)).toMatchObject({ n: 1, first: id, all: false, say: 'The roads of 1 trip are only for you until you say what it was for.' }); await b.journal.setPurpose(id, 'adventure'); await back(b); expect(await roadsOf(uid)).toEqual(['v1']); expect((await unsaid(b)).n).toBe(0);
  });

  test('a drive from another phone that hasn’t said yet what it was for: in doubt its roads stay from family, and once it is known all is as it should be', async () => {
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await fake.pool.query('update private.kept_settings set things_each = 0'); const w = await journey(a, false, 'Job', ['d1', 'd2']), o = await journey(a, false, 'Out', ['d3']); await a.journal.setPurpose(w, 'work'); await back(a); const uid = me(a); expect(await roadsOf(uid)).toEqual(['d3']); // the drive is there; that it was for work isn’t
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); const mine = await journey(b, false, 'My job', ['d1', 'd3']); await b.journal.setPurpose(mine, 'work'); await sql(b, "INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, guess, synced) VALUES (?, 'd2', 77, 2, 10.5, 1.25, 10.6, 1.25, 50, 1, 1, 1, 0)", uid); // lit again from the drive’s own list
    await back(b); await back(b); expect(await roadsOf(uid)).toEqual(['d3']); // one family had already stays
    await fake.pool.query('update private.kept_settings set things_each = 20000'); await back(a); await back(b); expect(await roadsOf(uid)).toEqual(['d3']); expect((await rows(b, 'SELECT purpose FROM journeys WHERE id = ?', w))[0].purpose).toBe('work');
    // said afterwards: the other phone hears of it before it sends a road
    const k = await journey(b, false, 'Over it', ['d3', 'd4']); await back(b); await a.journal.setPurpose(o, 'work'); await back(a); await b.journeys.deleteJourney(k); await back(b); await back(b); expect(await roadsOf(uid)).toEqual([]);
  });

  /**
   * Two phones of one person through a long random mix: adding, changing, deleting, no reception, answers lost, full, fetching all again.
   * Then reception and room for everything, and what is true is worked out from the two phones and the server, not from the app's own memory.
   * Other seeds: KEEP_SEEDS=1,2,3 (or a number: that many new ones).
   */
  const SEEDS: number[] = ((v) => (!v ? [11, 385322, 417731, 597884, 732632, 902742, 243817, 465546] : v.includes(',') ? v.split(',').map(Number) : Array.from({ length: Number(v) }, () => Math.floor(Math.random() * 1e6))))(process.env.KEEP_SEEDS ?? '');
  for (const seed of SEEDS) test(`two phones, a long random mix, seed ${seed}: nothing wanted is missing, nothing deleted is there, and the page is true`, async () => {
    let x = seed; const rnd = (k: number) => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % k; };
    const pick = <T,>(l: T[]): T | undefined => l[rnd(l.length || 1)], log: string[] = [];
    const a = await newPhone(fake), as = mail(); await a.cloud.signUp(as, PASS); await back(a); const uid = me(a), b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b);
    const phones = [a, b], ordinary = new Set<string>(), neverOn = new Set<string>(), noFile = new Set<string>(), worked = new Set<string>(), outing = new Set<string>(), said = new Map<string, string>(), ids = async (p: Phone, t: string, w = '1') => (await rows(p, `SELECT id FROM ${t} WHERE ${w} ORDER BY ${t === 'journeys' ? 'started_at' : t === 'pins' ? 'title, place' : 'name'}`)).map((r) => r.id as string) /* never by id: those aren't the same twice */, WALK = "activity = 'walk'", DRIVE = "activity = 'drive'";
    const limits = (o: object = {}) => fake.pool.query('update private.kept_settings set open = true, things_each = $1, roads_each = $2, photos_each = $3', Object.values({ t: 20000, r: 5000, p: 200, ...o })), photosOf = async (p: Phone) => new Set((await rows(p, 'SELECT photos FROM journeys')).flatMap((r) => (JSON.parse(r.photos || '[]') as any[]).map((q) => path.basename(q.local))));
    const some = () => Array.from({ length: 1 + rnd(3) }, () => `r${rnd(14)}`).filter((v, i, l) => l.indexOf(v) === i);
    const ops: [string, number, (p: Phone, which?: string) => Promise<unknown>][] = [
      ['walk', 3, (p) => journey(p, true, 'W')],
      ['drive', 3, async (p) => { const l = some(); l.forEach((q) => ordinary.add(q)); await journey(p, false, 'D', l); }],
      ['work', 3, async (p) => { const id = await journey(p, false, 'Job', some()); await p.journal.setPurpose(id, 'work'); worked.add(id); }],
      ['call it work', 2, async (p) => { const id = pick(await ids(p, 'journeys', DRIVE)); if (id) { await p.journal.setPurpose(id, 'work'); worked.add(id); } }],
      ['call it an outing', 2, async (p) => { const id = pick(await ids(p, 'journeys', DRIVE)); if (id) { await p.journal.setPurpose(id, 'adventure'); outing.add(id); for (const r of await rows(p, 'SELECT piece_id q FROM journey_pieces WHERE journey_id = ?', id)) ordinary.add(r.q); } }],
      ['a copy, deleted, and brought back', 2, async (p) => { const id = pick(await ids(p, 'journeys', DRIVE)); if (!id) return; const copy = JSON.parse(JSON.stringify((await p.data.exportData()).data)); await ops.find((o) => o[0] === 'delete')![2](p, id); if (rnd(2)) await p.sync.fullSync(); await p.bring.importBackup(copy); }],
      ['name', 2, async (p) => { const id = pick(await ids(p, 'journeys')); if (id) await rename(p, id); }],
      ['note', 4, async (p) => { const id = pick(await ids(p, 'journeys')); if (id) { const t = `n${n++};`; await p.journal.setJourneyNote(id, t); said.set(id, t); } }],
      ['photo', 3, async (p) => { const id = pick(await ids(p, 'journeys')); if (id) await p.photos.addTripPhotos(id, [picture(p, `q${n++}.jpg`)]); }],
      ['photo off', 1, async (p) => { const id = pick(await ids(p, 'journeys')); const ph = id && (await p.photos.tripPhotos(id))[0]; if (ph) await p.photos.removeTripPhoto(id!, ph); }],
      ['pin', 2, async (p) => p.pins.pinTo([pick(await ids(p, 'pin_boards')) ?? (await p.pins.createBoard({ name: `B${n++}` })).id], place(`P${n++}`, 30))],
      ['delete', 4, async (p, which) => { const id = which ?? pick(await ids(p, 'journeys')); if (!id) return;
        const on = new Set([...(await roadsOf(uid)), ...(await there(uid, 'road')).flatMap((r) => Object.keys(r.data ?? {}))]); // a road deleted by the phone that had it, before it ever got online: nobody can give that back
        for (const r of await rows(p, 'SELECT piece_id q FROM journey_pieces WHERE journey_id = ?', id)) if (!on.has(r.q)) neverOn.add(r.q);
        const other = phones.find((x) => x !== p)!; for (const r of await rows(p, 'SELECT photos FROM journeys WHERE id = ?', id)) for (const q of JSON.parse(r.photos || '[]')) if (!fs.existsSync(path.join(other.root, 'photos', path.basename(q.local)))) noFile.add(path.basename(q.local)); // and a photo that only this phone had likewise, when the other keeps the trip
        await p.journeys.deleteJourney(id); said.delete(id); }],
      ['delete board', 1, async (p) => { const id = pick(await ids(p, 'pin_boards')); if (id) await p.pins.deleteBoard(id); }],
      ['backup', 5, (p) => p.sync.fullSync()],
      ['cut off', 4, async (p) => { const at = 1 + rnd(25); let k = 0; fails = (u) => !/auth/.test(u) && ++k >= at; await p.sync.fullSync(); fails = () => false; }],
      ['answer lost', 4, async (p) => { const at = 1 + rnd(10); let k = 0; fails = (u, m) => (!/auth/.test(u) && m !== 'GET' && !/rpc/.test(u) && ++k === at ? 'lost' : false); await p.sync.fullSync(); fails = () => false; }],
      ['all again', 1, (p) => p.sync.fullSync({ restore: true })],
      ['full', 1, () => limits(pick([{ t: 3 }, { r: 1 }, { p: 1 }, { t: 0, r: 0, p: 0 }])!)], ['room', 1, () => limits()], ['paused', 1, () => fake.pool.query('update private.kept_settings set open = false')],
      ['a day later', 1, () => later(uid)], ['clock', 1, async (p) => { p.clock = (rnd(11) - 5) * 3_600_000; }],
    ], all_ = ops.flatMap((o) => Array.from({ length: o[1] }, () => o));
    try {
      for (let turn = 0; turn < 26; turn++) { const p = pick(phones)!; for (let k = 1 + rnd(5); k; k--) { const [name, , f] = pick(all_)!; log.push(`${p === a ? 'A' : 'B'} ${name}`); await use(p); await f(p); } }
      await limits(); for (let k = 0; k < 2; k++) for (const p of phones) { await back(p, { asked: true }); await back(p); }
      const check = async () => {
        const on = await there(uid), live = (k: string) => new Set(on.filter((r) => r.kind === k).map((r) => r.id as string)), drives = (await fake.pool.query('select id, pieces from public.journeys where user_id = $1', [uid])).rows as { id: string; pieces: string }[], driveIds = new Set(drives.map((r) => r.id));
        const store_ = new Set((await files(uid)).map((f) => f.split('/')[1])), squares = new Set(on.filter((r) => r.kind === 'road').flatMap((r) => Object.keys(r.data))), roads = new Set(await roadsOf(uid)), trips = live('trip'), held = new Set<string>(), shownThere = new Set(on.filter((r) => r.kind === 'trip').flatMap((r) => (r.data.photos ?? []).map((q: any) => q.f as string)));
        for (const q of roads) if (!ordinary.has(q)) throw new Error(`a road driven only for work is where family sees it: ${q}`);
        // ever called work, on any phone, and deleted or not: a road family sees has a drive, there or still on a phone, that never was
        const had = new Map(drives.map((r) => [r.id, (r.pieces ?? '').split(',')])); for (const p of phones) for (const r of await rows(p, `SELECT j.id, group_concat(jp.piece_id) q FROM journeys j JOIN journey_pieces jp ON jp.journey_id = j.id WHERE ${DRIVE} GROUP BY j.id`)) had.set(r.id, r.q.split(','));
        for (const q of roads) if (![...had].some(([id, l]) => (!worked.has(id) || outing.has(id)) && l.includes(q))) throw new Error(`family sees a road that only drives called work have: ${q}`);
        for (const p of phones) {
          await use(p); await p.sync.countBackup(); const s = p.store.store.get().cloud.backup!, off = async (t: string, l: Set<string>, w?: string) => (await ids(p, t, w)).filter((id) => { held.add(id); return !l.has(id); }), [walks, mineGone, pins, boards] = [await off('journeys', trips, WALK), await off('journeys', driveIds, DRIVE), await off('pins', live('pin')), await off('pin_boards', live('board'))];
          const photos = [...(await photosOf(p))].filter((f) => !(store_.has(f) && shownThere.has(f)) && fs.existsSync(path.join(p.root, 'photos', f))), notes = (await rows(p, `SELECT id FROM journeys WHERE ${DRIVE} AND (note IS NOT NULL OR purpose IS NOT NULL OR photos <> '[]')`)).filter((r) => driveIds.has(r.id) && !trips.has(r.id));
          expect({ who: p === a ? 'A' : 'B', waiting: s.waiting, kept: s.kept, going: s.online!.going + s.online!.noRoom + s.online!.coming, ...{ walks: 0, drives: 0, pins: 0, boards: 0, notes: 0, photos: 0, ...s.away }, other: 0 }).toEqual({ who: p === a ? 'A' : 'B', waiting: 0, kept: { walks: 0, notes: 0, pins: 0, other: 0 }, going: 0, walks: walks.length, drives: mineGone.length, pins: pins.length, boards: boards.length, notes: notes.length, photos: photos.length, places: s.away ? 0 : undefined, other: 0 });
          // and the other way round: family has every road of a drive that isn't called work, or the page counts that drive as held
          const { n: heldTrips } = s.unsaid ?? { n: 0 }, { allBackedUp } = require('../../core/backupWords') as typeof import('../../core/backupWords'); if (heldTrips) expect(allBackedUp(s)).toBe(false); const named = new Set(p.store.store.get().purposePrefs.workPrivate === false ? [] : await (require('../unsureDrives') as typeof import('../unsureDrives')).unsaid(await p.db.getDb(), uid, new Set((await p.db.kvGet<any>(`away:${uid}`, {})).journeys ?? []))); expect(named.size).toBe(heldTrips);
          if (p.store.store.get().purposePrefs.workPrivate !== false)
            for (const r of await rows(p, `SELECT jp.journey_id j, jp.piece_id q FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id JOIN explored e ON e.piece_id = jp.piece_id WHERE ${DRIVE} AND COALESCE(j.purpose, '') <> 'work'`)) if (driveIds.has(r.j) && !named.has(r.j) && !roads.has(r.q)) throw new Error(`an ordinary road family hasn’t, and nobody says so: ${r.q} on ${p === a ? 'A' : 'B'}`);
          for (const r of await rows(p, `SELECT jp.journey_id j, jp.piece_id q FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id JOIN explored e ON e.piece_id = jp.piece_id WHERE ${DRIVE}`)) if (driveIds.has(r.j) && !roads.has(r.q) && !squares.has(r.q)) throw new Error(`a road of a drive that is online isn’t: ${r.q}`);
        }
        for (const [k, l] of [['trip', trips], ['drive', driveIds], ['pin', live('pin')], ['board', live('board')]] as const) for (const id of l) if (!held.has(id)) throw new Error(`online, and on neither phone: ${k} ${id}`);
        for (const r of on) if (r.kind === 'trip' && r.data.activity !== 'walk' && !driveIds.has(r.id)) throw new Error('written on a drive that isn’t there');
        const work = new Map(on.filter((r) => r.kind === 'trip').map((r) => [r.id, r.data.purpose === 'work' && !r.data.unsure])); // of two phones too: no road where every drive online was for work
        for (const q of roads) { const l = drives.filter((r) => (r.pieces ?? '').split(',').includes(q)); if (l.length && l.every((r) => work.get(r.id))) throw new Error(`every drive on it was for work, and family sees it: ${q}`); }
        for (const q of squares) if (!drives.some((r) => (r.pieces ?? '').split(',').includes(q))) throw new Error(`a work road no drive has: ${q}`);
        for (const [id, t] of said) { const r = on.find((o) => o.kind === 'trip' && o.id === id); if (r && !String(r.data.note).includes(t)) throw new Error(`the last note on ${id} is lost: ${t} ${r.data.note}`); }
        return { on, store_, drives };
      };
      await check();
      await later(uid); for (const p of phones) { await back(p, { restore: true }); await back(p); }
      const { on, store_, drives } = await check(), shown = on.filter((r) => r.kind === 'trip').flatMap((r) => (r.data.photos ?? []).map((q: any) => q.f as string)); expect([...store_].sort()).toEqual([...new Set(shown)].filter((f) => store_.has(f) || !noFile.has(f)).sort());
      const c = await newPhone(fake); await c.cloud.signIn(as, PASS); await back(c); await back(c); // and a new phone gets all of it
      expect((await ids(c, 'journeys')).sort()).toEqual([...drives.map((r) => r.id), ...on.filter((r) => r.kind === 'trip' && r.data.activity === 'walk').map((r) => r.id)].sort()); expect((await ids(c, 'pins')).sort()).toEqual(on.filter((r) => r.kind === 'pin').map((r) => r.id).sort());
      const got = new Set((await rows(c, 'SELECT piece_id q FROM explored')).map((r) => r.q as string)), somewhere = new Set([...(await roadsOf(uid)), ...(await there(uid, 'road')).flatMap((r) => Object.keys(r.data))]);
      // and an ordinary road of a drive deleted on one phone that the other still has: which of them counts is for Kara to say
      const still = new Set<string>(), open = new Set(await roadsOf(uid)); for (const p of phones) { await use(p); for (const r of await rows(p, 'SELECT piece_id q FROM journey_pieces')) if (open.has(r.q)) still.add(r.q); } await use(c);
      expect([...got].sort()).toEqual([...new Set([...still, ...drives.flatMap((r) => (r.pieces ?? '').split(',').filter((q) => q && (somewhere.has(q) || !neverOn.has(q))))])].sort()); for (const f of await photosOf(c)) expect([f, fs.existsSync(path.join(c.root, 'photos', f))]).toEqual([f, store_.has(f)]);
    } catch (e) { fails = () => false; (e as Error).message = `seed ${seed}: ${log.join(', ')}\n${(e as Error).message}`; throw e; }
  }, 120_000);
});
