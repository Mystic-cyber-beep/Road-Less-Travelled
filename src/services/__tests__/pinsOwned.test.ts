/**
 * Saved places, boards and wishes are a person's, not the phone's (data/pinOwner.ts): an older phone is updated, somebody signs
 * in, somebody else does after them, one of them leaves, a saved file comes back. Each has their own, all of it, once, on the
 * board it was on. The app's real code against a local PostgreSQL with the real rules; made-up people, public places.
 */
import * as nodeFs from 'fs';
import * as path from 'path';
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: { getPacks: async () => [], setProgressEventThrottle() {} } }));
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any, DB = 'roadlesstravelled.db';
const raw = () => g.__sqliteDbs.get(DB), rows = (sql: string, ...a: any[]) => raw().prepare(sql).all(...a) as any[];

/** The app opened on whatever is stored. */
const app = () => { jest.resetModules(); return {
  cloud: require('../cloud') as typeof import('../cloud'), pins: require('../pins') as typeof import('../pins'), exp: require('../dataExport') as typeof import('../dataExport'), imp: require('../dataImport') as typeof import('../dataImport'),
  links: require('../linkImports') as typeof import('../linkImports'), covers: require('../pinCovers') as typeof import('../pinCovers'), db: require('../../data/db') as typeof import('../../data/db'), store: (require('../../state/store') as typeof import('../../state/store')).store,
  things: require('../../data/accountThings') as typeof import('../../data/accountThings'),
}; };
type P = ReturnType<typeof app>;
const old = JSON.parse(nodeFs.readFileSync(path.resolve(__dirname, '../../../test/fixtures/upgrade/1.0.157.json'), 'utf8'));
const TABLES = ['pin_boards', 'pins', 'board_pins', 'board_days'], KV = "k LIKE 'pins:%' AND k NOT LIKE '%shapes%' AND k NOT LIKE '%shared%'";
/** What an older version left: its tables as they were, with who it was used by. */
const putBack = async (me?: string) => {
  const sql = require('expo-sqlite'); sql.__resetAll(); await sql.openDatabaseAsync(DB);
  for (const s of old.schema) raw().exec(s);
  for (const [t, x] of Object.entries<any>(old.tables)) { const st = raw().prepare(`INSERT INTO ${t} (${x.cols.join(', ')}) VALUES (${x.cols.map(() => '?').join(', ')})`); for (const r of x.rows) st.run(...r); }
  raw().exec(`PRAGMA user_version = ${old.userVersion}`);
  if (me !== undefined) raw().prepare("INSERT OR REPLACE INTO kv (k, v) VALUES ('me', ?)").run(me);
};
/** Every row of the four tables and their settings, but for whose they are. */
const stored = () => JSON.parse(JSON.stringify([...TABLES.map((t) => rows(`SELECT * FROM ${t} ORDER BY 1, 2`).map(({ user_id, ...r }) => r)), rows(`SELECT k, v FROM kv WHERE ${KV} ORDER BY k`)]));
const owners = () => [...new Set([...rows('SELECT user_id FROM pins'), ...rows('SELECT user_id FROM pin_boards')].map((r) => r.user_id))];
/** What somebody sees: each board, and the places on it. */
const seen = async (p: P) => { const s = await p.pins.loadPins(true); return s.boards.map((b) => `${b.name}: ${p.pins.boardPins(s, b.id).map((x) => x.place.name).sort().join(', ')}`).sort(); };
const HAD = ['Bali 2027: Mount Barker Summit', 'Hills weekend: Morialta Conservation Park, Mount Barker Summit', 'Want to go: Lookout to try'];
const JETTY = { id: 'osm:n1', kind: 'beach', name: 'Rapid Bay', lonlat: [138.18, -35.52], source: 'osm', info: {} } as any;

test.each([['signed in', '{"id":"one","name":"T"}', 'one'], ['never signed in', '{"id":"local","name":"T"}', 'local'], ['unreadable', '{"id":', 'local']])('an older phone, %s: every saved place is there after the update, on its board, and has its owner', async (_n, me, owner) => {
  await putBack(me); const was = TABLES.map((t) => old.tables[t].rows.length); const p = app(); await p.db.getDb();
  expect([TABLES.map((t) => rows(`SELECT * FROM ${t}`).length), owners()]).toEqual([was, [owner]]);
  expect(await seen(p)).toEqual(HAD); const then = stored(); expect(await seen(app())).toEqual(HAD); expect(stored()).toEqual(then);
});

test('closed at any write of bringing the Want to go places over: afterwards each is there once, on one board', async () => {
  let tried = 0;
  for (let at = 0; ; at++) {
    require('expo-sqlite').__resetAll(); let p = app(); const db = await p.db.getDb(), real = db.runAsync.bind(db); let k = 0;
    for (const x of ['a', 'b']) raw().prepare("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, created_at, updated_at, wish) VALUES (?, 'local', ?, 'lookout', ?, 138.1, 1, 1, 1, 1)").run(x, `Wish ${x}`, x === 'a' ? -34.1 : -35.7);
    (db as any).runAsync = async (...x: any[]) => { if (k++ >= at) throw new Error('closed'); return (real as any)(...x); };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {}); await p.pins.initPins(); warn.mockRestore(); (db as any).runAsync = real; const all = k <= at;
    p = app(); expect({ at, seen: await seen(p) }).toEqual({ at, seen: ['Want to go: Wish a, Wish b'] }); expect(await seen(p)).toHaveLength(1);
    if (all) break; tried++;
  }
  expect(tried).toBeGreaterThan(6);
});

d('two people on one phone', () => {
  let fake: FakeSupabase;
  const storage = require('@react-native-async-storage/async-storage/jest/async-storage-mock').default ?? require('@react-native-async-storage/async-storage/jest/async-storage-mock');
  const mail = (k: string) => `${k}@example.com`, pass = 'correct-horse-1';
  beforeAll(async () => { fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true }); });
  afterAll(async () => { await fake?.close(); });
  /** the app updated on an older phone nobody had signed in on */
  const updated = async () => { await storage.clear?.(); await putBack('{"id":"local","name":"Test"}'); const p = app(); p.store.set({ me: { ...p.store.get().me, name: 'Test' }, onboarded: true }); await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await p.pins.initPins(); return p; };
  const up = async (p: P, k: string) => { await p.cloud.signOut(); await p.cloud.signUp(mail(k), pass); return p.store.get().me.id; };
  const into = async (p: P, k: string) => { await p.cloud.signOut(); await p.cloud.signIn(mail(k), pass); };
  const save = async (p: P, board: string, place = JETTY) => p.pins.pinTo([(await p.pins.createBoard({ name: board })).id], { kind: 'place', place });

  test('taking turns: the first has all the older phone had; the next nothing of it, not even the wishes; and each finds their own, to the letter', async () => {
    const p = await updated(), was = stored(), a = await up(p, 'a1'); expect([await seen(p), stored(), owners()]).toEqual([HAD, was, [a]]);
    const b = await up(p, 'a2'); expect([await seen(p), rows('SELECT * FROM pins'), await p.links.pendingImports(), await p.covers.pinCovers(), await p.links.pinLinks()]).toEqual([[], [], [], {}, {}]);
    expect(rows('SELECT COUNT(*) n FROM discoveries WHERE wish = 1 AND user_id = ?', a)[0].n).toBeGreaterThan(0); // the wish is still there, and the first one's
    // the same place as the first one's, for themselves
    const his = old.tables.pins.rows.map((r: any[]) => JSON.parse(r[old.tables.pins.cols.indexOf('place')])).find((x: any) => x.name.startsWith('Morialta')); await save(p, 'Mine', his); const mine = stored(); expect(owners()).toEqual([b]);
    const file = JSON.stringify((await p.exp.exportData()).data ?? {}); expect(file).toContain('Mine'); expect(file).not.toMatch(/Bali|Barker|Lookout to try|Go early/);
    for (let i = 0; i < 2; i++) {
      await into(p, 'a1'); expect([await seen(p), stored(), owners()]).toEqual([HAD, was, [a]]); expect(await seen(app())).toEqual(HAD);
      await into(p, 'a2'); expect([await seen(p), stored(), owners()]).toEqual([['Mine: Morialta Conservation Park'], mine, [b]]);
    }
  });

  test('closed at any write of the first sign-in, and of the next one’s: whoever is signed in has all of theirs, and nobody else’s', async () => {
    const p = await updated(), was = stored(); await p.cloud.signUp(mail('b1'), pass); const a = p.store.get().me.id; await up(p, 'b2'); await save(p, 'Mine'); const mine = stored(), b = p.store.get().me.id;
    const step = async (k: string, id: string, before: unknown, after: unknown) => {
      let tried = 0;
      for (let at = 0; ; at++) {
        const db = await p.db.getDb(), real = db.runAsync.bind(db); let n = 0; await p.cloud.signOut();
        (db as any).runAsync = async (...x: any[]) => { if (n++ >= at) throw new Error('closed'); return (real as any)(...x); };
        await p.cloud.signIn(mail(k), pass).catch(() => {}); (db as any).runAsync = real; await p.pins.loadPins();
        if (p.store.get().me.id === id) break;
        tried++; expect({ at, is: stored() }).toEqual({ at, is: before });
      }
      expect(tried).toBeGreaterThan(12); expect(stored()).toEqual(after);
    };
    await step('b1', a, mine, was); await step('b2', b, was, mine);
    await p.cloud.signOut(); await p.store.set({ me: { ...p.store.get().me, id: 'local' } }); // and on the older phone itself, before anybody had
    const q = await updated(), first = stored(); let tried = 0;
    for (let at = 0; ; at++) {
      const db = await q.db.getDb(), real = db.runAsync.bind(db); let n = 0; await q.cloud.signOut();
      (db as any).runAsync = async (...x: any[]) => { if (n++ >= at) throw new Error('closed'); return (real as any)(...x); };
      await q.cloud.signIn(mail('b1'), pass).catch(() => {}); (db as any).runAsync = real; if (q.store.get().me.id === a) break;
      tried++; expect([stored(), owners()]).toEqual([first, ['local']]);
    }
    expect(tried).toBeGreaterThan(5); expect([await seen(q), stored(), owners()]).toEqual([HAD, first, [a]]);
  });

  test('one of them deletes their account: theirs is gone, and the other’s is all there when they are back', async () => {
    const p = await updated(), was = stored(), a = await up(p, 'c1'), b = await up(p, 'c2'); await save(p, 'Mine'); await p.exp.deleteEverything();
    expect([await seen(p), rows('SELECT * FROM pins'), rows("SELECT COUNT(*) n FROM kv WHERE k LIKE '%' || ? || '%' OR v LIKE '%Rapid Bay%'", b)[0].n]).toEqual([[], [], 0]);
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await p.cloud.signIn(mail('c1'), pass); expect([await seen(p), stored(), owners()]).toEqual([HAD, was, [a]]);
    // and the last one there takes nothing with them that isn't theirs, and leaves nothing
    await p.exp.deleteEverything(); expect([await seen(p), ...TABLES.map((t) => rows(`SELECT * FROM ${t}`).length)]).toEqual([[], 0, 0, 0, 0]);
  });

  test('a file saved before pins had owners comes back to whoever opens it, once, and the other person’s stay as they were', async () => {
    const p = await updated(), file = (await p.exp.exportData()).data as any, json = JSON.parse(JSON.stringify(file)); expect(JSON.stringify([json.pins])).not.toMatch(/user_id|userId/);
    const was = stored(), a = await up(p, 'd1'), b = await up(p, 'd2');
    for (let i = 0; i < 2; i++) { await p.imp.importBackup(json); await p.pins.initPins(); expect(owners()).toEqual([b]); expect(await seen(p)).toEqual(HAD); }
    expect(TABLES.map((t) => rows(`SELECT * FROM ${t}`).length)).toEqual(TABLES.map((t) => old.tables[t].rows.length));
    await into(p, 'd1'); expect([await seen(p), stored(), owners()]).toEqual([HAD, was, [a]]);
  });

  test('pressed by one, and somebody else signs in before it is saved: not put among theirs, and not said to be saved', async () => {
    const p = await updated(), a = await up(p, 'e1'), board = (await p.pins.loadPins()).boards[0]; let go!: () => void; const wait = new Promise<void>((r) => { go = r; });
    const line = p.db.inTransaction(() => wait), late = [p.pins.pinTo([board.id], { kind: 'place', place: JETTY }), p.pins.pinToOne({ kind: 'place', place: JETTY }, () => ({ name: 'Late' })), p.pins.createBoard({ name: 'Late' })].map((x) => x.then(() => 'saved', () => 'not saved'));
    // the storage as it is after the next one signed in
    const db = await p.db.getDb(); go(); await line; await p.db.inTransaction(async () => {}); const said = await Promise.all(late); expect(said).toEqual(['saved', 'saved', 'saved']); // nobody came between
    const busy = p.db.inTransaction(async () => { await p.things.changeHands(db, a, 'two'); await db.runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('me', '{\"id\":\"two\"}')"); });
    const then = [p.pins.pinTo([board.id], { kind: 'place', place: { ...JETTY, id: 'osm:n2', name: 'Second' } }), p.pins.pinToOne({ kind: 'place', place: { ...JETTY, id: 'osm:n2' } }, () => ({ name: 'Later' })), p.pins.createBoard({ name: 'Later' })].map((x) => x.then(() => 'saved', () => 'not saved'));
    await busy; expect(await Promise.all(then)).toEqual(['not saved', 'not saved', 'not saved']); expect(await seen(p)).toEqual([]); expect(rows('SELECT * FROM pin_boards')).toEqual([]);
  });

  test('a row of somebody else’s that is still among the rest is never shown, saved to a file, moved or deleted by the one here', async () => {
    const p = await updated(), a = await up(p, 'f1'), was = stored(), copy = Object.fromEntries(TABLES.map((t) => [t, rows(`SELECT * FROM ${t}`)])); const b = await up(p, 'f2'); await save(p, 'Mine');
    for (const t of TABLES) for (const r of copy[t]) raw().prepare(`INSERT INTO ${t} (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map(() => '?').join(', ')})`).run(...Object.values(r));
    expect(await seen(p)).toEqual(['Mine: Rapid Bay']); expect(JSON.stringify((await p.exp.exportData()).data)).not.toMatch(/Bali|Barker/); expect(await p.things.somebodyElses(await p.db.getDb(), b)).toBe(true);
    await p.exp.deleteEverything(); expect([await seen(p), owners()]).toEqual([[], [a]]);
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await p.cloud.signIn(mail('f1'), pass); expect([await seen(p), stored()]).toEqual([HAD, was]);
  });
});
