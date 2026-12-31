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
  things: require('../../data/accountThings') as typeof import('../../data/accountThings'), boot: require('../bootstrap') as typeof import('../bootstrap'),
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

test('an older phone two people used: a wish goes to whose it is, on a Want to go of their own; the rest stays with whoever is signed in, and each sees a wish once', async () => {
  await putBack('{"id":"two","name":"T"}'); const wishPin = 'd2d647e7-541b-4e3a-b0d8-8cb15adfe2f2', hills = '29927924-7c59-45a9-96b0-f8dd62178966';
  raw().exec(`UPDATE discoveries SET user_id = 'one', note = 'her own words'; UPDATE pins SET note = 'her own words' WHERE id = '${wishPin}'; INSERT INTO board_pins (board_id, pin_id, added_at, ord) VALUES ('${hills}', '${wishPin}', 5, 2); UPDATE pin_boards SET cover_pin = '${wishPin}' WHERE id = '${hills}'`);
  raw().exec("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, created_at, updated_at, wish) VALUES ('wish-2', 'two', 'His lookout', 'nature', -36.2, 139.1, 1, 1, 1, 1), ('wish-3', 'one', 'Taken off again', 'nature', -30.2, 137.1, 1, 1, 1, 1)");
  raw().exec(`UPDATE kv SET v = '["wish-1","wish-3"]' WHERE k = 'pins:wishImported'; UPDATE kv SET v = json_set(v, '$.${wishPin}', json('[{"url":"https://a.example","app":"web","at":1}]')) WHERE k = 'pins:links'`);
  const p = app(), db = await p.db.getDb(); const his = [HAD[0], 'Hills weekend: Lookout to try, Morialta Conservation Park, Mount Barker Summit', 'Want to go: His lookout'];
  expect(await seen(p)).toEqual(his); expect(await seen(app())).toEqual(his); expect((await p.pins.loadPins()).pins.map((x) => x.note).filter(Boolean)).toEqual(['Go early']); // not what she wrote
  expect(JSON.stringify((await p.exp.exportData()).data)).not.toContain('her own words'); expect(await p.things.somebodyElses(db, 'two')).toBe(true);
  // she signs in (cloud.ts, adoptUser)
  const turn = async (from: string, to: string) => { const q = app(), x = await q.db.getDb(); await q.db.inTransaction(async () => { await q.things.changeHands(x, from, to); await x.runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('me', ?)", JSON.stringify({ id: to })); }); return q; };
  for (let i = 0; i < 2; i++) {
    const q = await turn('two', 'one'); expect(await seen(q)).toEqual(['Want to go: Lookout to try']); expect((await q.pins.loadPins()).pins[0]).toMatchObject({ id: wishPin, note: 'her own words', discoveryId: 'wish-1' }); expect(Object.keys(await q.links.pinLinks())).toEqual([wishPin]);
    expect(await seen(await turn('one', 'two'))).toEqual(his);
  }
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

// ───────────── adventures and stops from before anybody signed in (accountThings.ts, settleOwnerless)
const PLACES = /Pie shop|Old jetty/;
/** What an older version left of the first person's: an adventure and two stops that never got their owner, one of its trip gone, one of hers. */
const leftovers = (a: string | null) => {
  if (a) raw().exec(`UPDATE journeys SET user_id = '${a}'`);
  const trip = rows("SELECT id FROM journeys ORDER BY id")[0].id;
  raw().prepare("INSERT INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) VALUES ('local', 'osm:p1', 'cafe', 'Pie shop', 5, ?, -34.9, 138.6), ('local', 'osm:p2', 'beach', 'Old jetty', 6, 'gone', -35.5, 138.1)").run(trip);
  return trip as string;
};
const whose = () => [rows("SELECT user_id FROM challenges WHERE id = 'c1'")[0]?.user_id, ...['p1', 'p2'].map((x) => rows('SELECT user_id FROM place_stops WHERE place_id = ?', `osm:${x}`)[0]?.user_id)];
/** The storage opened with `me` signed in, and what starting the app does to it. */
const opened = async (me: string) => { const p = app(), db = await p.db.getDb(); p.store.set({ me: { ...p.store.get().me, id: me }, onboarded: true, cloud: { ...p.store.get().cloud, signedIn: true } }); await p.boot.ownWaiting(db, me); return p; };
const adventures = async () => (await (require('../challenges') as typeof import('../challenges')).listChallenges()).map((c) => c.id);
const shared = async () => { await putBack('{"id":"two","name":"T"}'); leftovers('one'); };
const askNow = async (press?: string) => { g.__alerts = []; g.__answer = press; await (require('../ownerless') as typeof import('../ownerless')).askOwnerless(); g.__answer = undefined; return g.__alerts as { title: string; text: string; buttons: string[] }[]; };

test('the first one’s adventure and stops, left by an older version, with the second signed in at the update: a stop goes to its trip’s owner, the rest to nobody', async () => {
  await shared(); const p = await opened('two');
  expect(whose()).toEqual(['nobody', 'one', 'nobody']); expect(await adventures()).toEqual([]);
  expect(JSON.stringify((await p.exp.exportData()).data)).not.toMatch(PLACES); await opened('two'); expect(whose()).toEqual(['nobody', 'one', 'nobody']);
});
test('the same on a phone where the first one had made only the adventure: that they signed in here is enough', async () => {
  await putBack('{"id":"two","name":"T"}'); raw().exec("UPDATE journeys SET user_id = 'two'; UPDATE discoveries SET user_id = 'two'; INSERT INTO kv (k, v) VALUES ('restored:one', 'true')");
  const p = await opened('two'); expect(await adventures()).toEqual([]); p.store.set({ cloud: { ...p.store.get().cloud, signedIn: false } }); await p.exp.deleteEverything(); expect(whose()[0]).toBe('nobody');
});
test('on a phone one person has used they are theirs, with nothing asked; and with nobody signed in they stay as they are', async () => {
  await putBack('{"id":"one","name":"T"}'); raw().exec("UPDATE discoveries SET user_id = 'one'"); leftovers('one'); await opened('one'); expect([whose(), await adventures(), await askNow()]).toEqual([['one', 'one', 'one'], ['c1'], []]);
  await putBack('{"id":"local","name":"T"}'); leftovers(null); await opened('local'); expect([whose(), await adventures(), await askNow()]).toEqual([['local', 'local', 'local'], ['c1'], []]);
});
test('they are asked once: “Not mine” leaves them for the others, “They’re mine” brings them back', async () => {
  await shared(); let p = await opened('two'); const [q] = await askNow(); expect(q.buttons).toEqual(['Not mine', 'They’re mine']); expect(q.text).not.toMatch(PLACES); // dismissed: asked again
  expect(await askNow('Not mine')).toHaveLength(1); expect([whose()[0], await askNow('They’re mine')]).toEqual(['nobody', []]);
  p = await opened('two'); expect(await askNow('They’re mine')).toEqual([]); // nor after opening again
  const db = await p.db.getDb(); await p.db.inTransaction(async () => { await p.things.changeHands(db, 'two', 'one'); await db.runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('me', '{\"id\":\"one\"}')"); });
  p = await opened('one'); expect(await adventures()).toEqual([]); expect(await askNow('They’re mine')).toHaveLength(1); expect([whose(), await adventures(), await askNow()]).toEqual([['one', 'one', 'one'], ['c1'], []]);
});
test('the line on the Privacy page: there while something has no owner, and a wrong “Not mine” can be undone from it', async () => {
  await shared(); let p = await opened('two'); await askNow('Not mine'); expect(await askNow()).toEqual([]);
  const again = async (press?: string) => { g.__alerts = []; g.__answer = press; await (require('../ownerless') as typeof import('../ownerless')).askOwnerlessAgain(); g.__answer = undefined; return g.__alerts.map((a: any) => a.buttons.join('|')); };
  p = await opened('two'); const own = require('../ownerless') as typeof import('../ownerless'), db = await p.db.getDb(); expect(await own.ownerlessHere('two')).toEqual({ here: true, stays: true });
  p.store.set({ cloud: { ...p.store.get().cloud, signedIn: false } }); expect(await again('They’re mine')).toEqual(['']); expect(whose()[0]).toBe('nobody'); // nobody to give them to: told to sign in
  p.store.set({ cloud: { ...p.store.get().cloud, signedIn: true } }); expect(await again('Not mine')).toEqual(['Not mine|They’re mine']); expect(whose()[0]).toBe('nobody');
  expect(await again('They’re mine')).toHaveLength(1); expect([await adventures(), await own.ownerlessHere('two'), await again()]).toEqual([['c1'], { here: false, stays: false }, []]);
  // the only one left: they would go too, and nothing is said to stay
  raw().exec("UPDATE challenges SET user_id = 'nobody'; UPDATE journeys SET user_id = 'two'; UPDATE discoveries SET user_id = 'two'; UPDATE place_stops SET user_id = 'two'"); expect([await p.things.somebodyElses(db, 'two'), await own.ownerlessHere('two')]).toEqual([false, { here: true, stays: false }]);
  const page = nodeFs.readFileSync(path.resolve(__dirname, '../../app/privacy.tsx'), 'utf8'); expect(page).toMatch(/ownerless\.here && [\s\S]*title=\{OWNERLESS_LINE\}[\s\S]*askOwnerlessAgain/); expect(page).toMatch(/ownerless\.stays \? `\\n\\n\$\{OWNERLESS_STAYS\}`/); expect(own.OWNERLESS_STAYS).toContain(own.OWNERLESS_LINE);
});
test('answered after somebody else signed in: nothing changes hands. While a trip is recorded, or signed out, nobody is asked', async () => {
  await shared(); const p = await opened('two'); p.store.set({ recording: { state: 'recording' } as any }); expect(await askNow()).toEqual([]);
  p.store.set({ recording: null, cloud: { ...p.store.get().cloud, signedIn: false } }); expect(await askNow()).toEqual([]); p.store.set({ cloud: { ...p.store.get().cloud, signedIn: true } });
  const own = require('../ownerless') as typeof import('../ownerless'); raw().exec(`UPDATE kv SET v = '{"id":"one"}' WHERE k = 'me'`); await own.answerOwnerless('two', true); expect(whose()).toEqual(['nobody', 'one', 'nobody']);
});
test('“Delete everything”: on a phone somebody else used too, what has no owner stays; once theirs is all there is, it goes', async () => {
  await shared(); const p = app(), db = await p.db.getDb(); raw().exec("UPDATE challenges SET user_id = 'local'; UPDATE place_stops SET user_id = 'local'"); // not opened to the end
  p.store.set({ me: { ...p.store.get().me, id: 'two' } }); await p.exp.deleteEverything(); expect(whose()).toEqual(['nobody', 'one', 'nobody']);
  p.db.newStart(); await p.db.kvSet('me', { id: 'one' }); p.store.set({ me: { ...p.store.get().me, id: 'one' } }); expect(await p.things.somebodyElses(db, 'one')).toBe(false);
  await p.exp.deleteEverything(); expect(whose()).toEqual([undefined, undefined, undefined]);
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

  /** the first one's things are kept, the second has deleted everything, and nobody is signed in */
  const between = async (p: P, k: string) => { await up(p, `${k}2`); await save(p, 'Gone'); await p.exp.deleteEverything(); await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); p.db.newStart(); await p.pins.initPins(); expect(p.store.get().me.id).toBe('local'); expect(await seen(p)).toEqual([]); };

  test('saved between one leaving and the other coming back: both are there, once each, with one Want to go', async () => {
    const p = await updated(), a = await up(p, 'g1'), O = require('../outings') as typeof import('../outings'), A = require('../adventures') as typeof import('../adventures'), F = require('expo-file-system/legacy'), pic = `${F.documentDirectory}photos/own.jpg`;
    await F.writeAsStringAsync(pic, 'x'); await O.saveOuting([1, 1], { id: 'hers' } as any); await A.toggleSavedAdventure('hers'); await p.db.kvSet('own:places', { home: { lonlat: [1, 1], detail: 'Her road' } }); await p.db.kvSet('photos:held', ['a.jpg']); await between(p, 'g');
    // nobody signed in: a wish, her Morialta again with words of its own, a new place with a link and a photo, an outing, an adventure, a walk
    raw().exec("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, created_at, updated_at, wish) VALUES ('new-wish', 'local', 'New wish', 'nature', -36.2, 139.1, 1, 1, 1, 1)");
    raw().exec("INSERT INTO place_visits (user_id, place, first_at) VALUES ('local', 'Testville', 900)"); raw().prepare("INSERT INTO place_visits (user_id, place, first_at) VALUES (?, 'Testville', 5)").run(a);
    await p.pins.initPins(); const mor = JSON.parse(old.tables.pins.rows[2][2]), again = await save(p, 'Later', mor); await p.pins.updatePin(again.id, { note: 'Bring boots' });
    const x = await save(p, 'Beaches'); await p.covers.setPinCover(x.id, pic); await p.db.kvSet('pins:links', { [x.id]: [{ url: 'https://b.example', app: 'web', at: 2 }], [again.id]: [{ url: 'https://c.example', app: 'web', at: 3 }] }); await p.links.savePending({ url: 'https://d.example', app: 'web', text: 'd' } as any);
    await O.saveOuting([1, 1], { id: 'later' } as any); await A.toggleSavedAdventure('later'); await p.db.kvSet('own:places', { home: { lonlat: [2, 2], detail: 'Nobody’s' }, work: { lonlat: [3, 3], detail: 'Work' } }); await p.db.kvSet('photos:held', ['b.jpg']);
    await (require('../challenges') as typeof import('../challenges')).startChallenge('adventure' as any, { id: 'hills' } as any);
    await p.cloud.signIn(mail('g1'), pass);
    const now = ['Bali 2027: Mount Barker Summit', 'Beaches: Rapid Bay', HAD[1], 'Later: Morialta Conservation Park', 'Want to go: Lookout to try, New wish'];
    const check = async (q: P) => {
      expect([await seen(q), owners()]).toEqual([now, [a]]); const s = await q.pins.loadPins(), m = s.pins.find((y) => y.place.name.startsWith('Morialta'))!, links = await q.links.pinLinks(); expect(m.note!.split('\n').sort()).toEqual(['Bring boots', 'Go early']);
      expect(links[m.id].map((l) => l.url).sort()).toEqual(['https://c.example', 'https://www.instagram.com/reel/C1abcDEF/']); expect(links[x.id]).toHaveLength(1); expect((await q.covers.pinCovers())[x.id].local).toBe(pic); expect(Object.keys(await q.covers.pinCovers())).toHaveLength(2); expect(await q.links.pendingImports()).toHaveLength(2);
      expect((await q.db.kvGet<any[]>('outings:saved', [])).map((y) => y.outing.id).sort()).toEqual(['hers', 'later']); expect((await q.db.kvGet<string[]>('adventures:saved', [])).sort()).toEqual(['hers', 'later']); expect((await q.db.kvGet<string[]>('photos:held', [])).sort()).toEqual(['a.jpg', 'b.jpg']);
      expect(await q.db.kvGet('own:places', null)).toEqual({ home: { lonlat: [1, 1], detail: 'Her road' }, work: { lonlat: [3, 3], detail: 'Work' } }); expect(rows('SELECT user_id, first_at FROM place_visits WHERE place = ?', 'Testville')).toEqual([{ user_id: a, first_at: 5 }]); expect(rows("SELECT user_id FROM challenges WHERE spec LIKE '%hills%'").map((y) => y.user_id)).toContain(a);
    };
    await check(p); const q = app(); await check(q); expect(rows("SELECT COUNT(*) n FROM kv WHERE k LIKE 'kept:%'")[0].n).toBe(0);
  });

  test('her file opened while nobody is signed in, then she signs in: a later name wins, whichever it is; a note, which has no time, is the phone’s', async () => {
    for (const [k, later] of [['h', false], ['i', true]] as const) {
      const p = await updated(); await up(p, `${k}1`); const s = await p.pins.loadPins(), b = s.boards.find((x) => x.name === 'Bali 2027')!, m = s.pins.find((x) => x.note === 'Go early')!;
      const file = JSON.parse(JSON.stringify((await p.exp.exportData()).data)); await p.pins.renameBoard(b.id, 'Bali 2028'); await p.pins.updatePin(m.id, { note: 'Go late' }); await between(p, k);
      await p.imp.importBackup(file); expect(await seen(p)).toEqual(HAD); if (later) { await new Promise((r) => setTimeout(r, 5)); await p.pins.renameBoard(b.id, 'Bali one day'); }
      await p.cloud.signIn(mail(`${k}1`), pass); expect(await seen(p)).toEqual([`${later ? 'Bali one day' : 'Bali 2028'}: Mount Barker Summit`, ...HAD.slice(1)]);
      expect((await p.pins.loadPins()).pins.find((x) => x.id === m.id)!.note).toBe('Go late'); expect(TABLES.map((t) => rows(`SELECT * FROM ${t}`).length)).toEqual(TABLES.map((t) => old.tables[t].rows.length));
    }
  });

  test('adventures begun before signing in are theirs afterwards', async () => {
    const p = await updated(), C = require('../challenges') as typeof import('../challenges'), had = (await C.listChallenges()).length; expect(had).toBeGreaterThan(0); await p.cloud.signUp(mail('j1'), pass); expect(await C.listChallenges()).toHaveLength(had);
  });

  test('the first one’s adventure and stops still without an owner when the second signs in: none are the second’s; made since, they are', async () => {
    const p = await updated(), a = await up(p, 'k1'); raw().exec("UPDATE challenges SET user_id = 'local'"); leftovers(null); const b = await up(p, 'k2');
    expect([whose(), await adventures()]).toEqual([[a, a, a], []]); expect(JSON.stringify((await p.exp.exportData()).data)).not.toMatch(PLACES);
    // both have used it now: what turns up can't be told apart
    raw().exec("UPDATE challenges SET user_id = 'local'; UPDATE place_stops SET user_id = 'local'"); await into(p, 'k1'); expect([whose(), await adventures()]).toEqual([['nobody', a, 'nobody'], []]);
    expect(await askNow('They’re mine')).toHaveLength(1); expect([whose(), await adventures()]).toEqual([[a, a, a], ['c1']]);
    // the first deletes everything; an adventure is begun with nobody signed in; the second is back
    await p.exp.deleteEverything(); p.db.newStart(); const id = await (require('../challenges') as typeof import('../challenges')).startStarter(Object.keys((require('../../core/challenges') as any).STARTERS)[0]);
    await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey }); await p.cloud.signIn(mail('k2'), pass); expect([p.store.get().me.id, await adventures()]).toEqual([b, [id]]);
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
