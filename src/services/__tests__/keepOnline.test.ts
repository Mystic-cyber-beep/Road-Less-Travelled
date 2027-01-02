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
  };
}
type Modules = ReturnType<typeof modules>;
/** What stays on a phone when the app is closed: its storage and its files. `m` is the app as it is running there. */
type Phone = Modules & { root: string; sqlite: Map<string, unknown>; storage: Map<string, string>; m: Modules; withIt: boolean };
let on = true, now: Phone | null = null;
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
  for (const k of ['cloud', 'sync', 'keep', 'db', 'journal', 'pins', 'covers', 'links', 'stories', 'trips', 'photos', 'journeys', 'data'] as const)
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
    await sql(p, `INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced) VALUES (?, ?, 77, ?, 10.5, 1.25, 10.6, 1.25, 50, 'Made-up Road', 'residential', 0, ?, ?, 1, ?, 0)`, me(p), x, i, t, t, id);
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
  beforeEach(async () => { on = true; await fake.pool.query('update private.kept_settings set open = true, things_each = 30000, photos_each = 200'); });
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
    asked = []; await back(a); expect(asked.filter((u) => /kept/.test(u))).toEqual(['POST rpc/kept_state {}']); // nothing changed: one question and no more

    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await back(b);
    const after = await all(b);
    for (const k of Object.keys(before)) expect({ [k]: after[k] }).toEqual({ [k]: before[k] });
    expect(await b.keep.keptSummary(uid)).toMatchObject({ walks: 0, notes: 0, pins: 0, other: 0, going: 0, coming: 0 });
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
    expect(await there(uid, 'road')).toHaveLength(450); await sql(a, 'UPDATE explored SET times = 7, last_at = last_at + 1000'); asked = []; await back(a);
    expect(asked.filter((u) => /kept_things/.test(u)).length).toBeLessThan(6); expect((await there(uid, 'road')).every((r) => r.data.times === 7 && Number(r.rev) === 2)).toBe(true);
    const b = await newPhone(fake); await b.cloud.signIn(as, PASS); await back(b); await back(b); expect(Number((await rows(b, 'SELECT COUNT(*) n FROM explored WHERE times = 7 AND synced = 2'))[0].n)).toBe(450);
  });

  test('switched off: nothing is asked of the server, and everything is said as before', async () => {
    on = false; const a = await newPhone(fake); await a.cloud.signUp(mail(), PASS); await fill(a); asked = []; await back(a);
    expect(asked.filter((u) => /kept/.test(u))).toEqual([]); expect(await there(me(a))).toEqual([]);
    expect(a.store.store.get().cloud.backup).toMatchObject({ kept: { walks: 1, notes: 2, pins: 3 }, onlyHere: 5 }); expect(a.store.store.get().cloud.backup!.online).toBeUndefined();
    expect(await a.keep.keptThere()).toBe(false); expect(await rows(a, 'SELECT * FROM kept_online')).toEqual([]);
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
    const s = await a.keep.keptSummary(uid); expect(s).toMatchObject({ walks: 0, notes: 0, pins: 0, other: 0, going: 0 }); expect((await there(uid, 'photo'))).toHaveLength(5);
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
    const b = a.store.store.get().cloud.backup!; expect(b.kept!.walks + b.kept!.notes + b.kept!.pins).toBeGreaterThan(0); expect((await files(uid)).length).toBeLessThanOrEqual(2); expect(await all(a)).toEqual(here);
    expect(Number((await fake.pool.query('select count(*) n from public.explored_pieces where user_id = $1', [uid])).rows[0].n)).toBe(2); // the drives' own backup isn't held up
    await fake.pool.query('update private.kept_settings set things_each = 30000'); await back(a); expect(await files(uid)).toHaveLength(2); expect(a.store.store.get().cloud.backup!.online!.noRoom).toBe(3);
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
});
