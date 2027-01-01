/**
 * Saved pins stay saved. The old trouble (31 Dec) was pins that didn't: here the app is closed at every single write
 * after Save is pressed, two presses come at once, the storage is slow or fails, there is no reception, the storage is
 * the one 1.0.157 left, and somebody signs in or moves to a second phone. The same place must be there afterwards, once,
 * with its own id, the same way in and the photo's credit. tools/live-test/flows/29-pins-stay.yaml does it on pretend phones.
 */
import * as nodeFs from 'fs';
import * as path from 'path';
import type { Place } from '../../core/places';
import type { PinSource } from '../../core/pins';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
const g = globalThis as any, DB = 'roadlesstravelled.db', realFetch = g.fetch;
const raw = () => g.__sqliteDbs.get(DB);
beforeEach(() => { g.fetch = jest.fn(async () => { throw new Error('Network request failed'); }); require('expo-sqlite').__resetAll(); });
afterAll(() => { g.fetch = realFetch; });

interface Life { writes: number; dieAt: number; dead: boolean; last: string; slow: (sql: string, how: string) => number; fail: (sql: string) => boolean; stuck?: (sql: string) => Promise<void> | void }
/** The app opened on whatever the storage holds. It can be closed at one write, be slow, or have one refused. */
function open(o: Partial<Life> = {}) {
  jest.resetModules();
  const sql = require('expo-sqlite'), real = sql.openDatabaseAsync, life: Life = { writes: 0, dieAt: Infinity, dead: false, last: '', slow: () => 0, fail: () => false, ...o };
  let died!: () => void; const death = new Promise<void>((r) => { died = r; });
  sql.openDatabaseAsync = async (name: string) => new Proxy(await real(name), {
    get(d: any, k: string) {
      if (typeof d[k] !== 'function') return d[k];
      const step = async (q: string) => {
        if (life.dead) return new Promise(() => {});
        if (life.dieAt < Infinity && ++life.writes === life.dieAt) { life.dead = true; life.last = q.trim().slice(0, 60); if (raw().isTransaction) raw().exec('ROLLBACK'); died(); return new Promise(() => {}); }
      };
      if (k === 'withTransactionAsync') return async (f: () => Promise<void>) => { // through this proxy, so that the start and the end count as steps too
        await step('BEGIN'); raw().exec('BEGIN');
        try { await f(); await step('COMMIT'); raw().exec('COMMIT'); } catch (e) { if (!life.dead) raw().exec('ROLLBACK'); throw e; }
      };
      return async (...a: any[]) => {
        if (life.dead) return new Promise(() => {}); // that process is gone
        const q = String(a[0]), write = k === 'runAsync' || k === 'execAsync', ms = life.slow(q, k);
        if (write) await step(q);
        if (write && life.fail(q)) throw new Error('disk I/O error');
        const got = await d[k](...a); // what was there when it was asked for, however long the answer takes
        if (ms) await new Promise((r) => setTimeout(r, ms));
        await life.stuck?.(q);
        return got;
      };
    },
  });
  return { life, death, pins: require('../pins') as typeof import('../pins'), mix: require('../feedMix') as typeof import('../feedMix'), db: require('../../data/db') as typeof import('../../data/db'), store: (require('../../state/store') as typeof import('../../state/store')).store };
}
type App = ReturnType<typeof open>;

/** The sample postcard from the feed the walkthrough saves too. */
const sample = (key = 'second-valley') => {
  const p = (require('../communitySeed') as typeof import('../communitySeed')).testSeeds().find((x) => x.key === key)!;
  return { kind: 'post', postId: `test-seed-${key}`, place: p.place, photo: p.photo ?? null, credit: p.photoCredit ?? null } as PinSource;
};
const X: Place = { id: 'osm:r123', kind: 'waterfall', name: 'Morialta Conservation Park', lonlat: [138.7206, -34.9008], source: 'osm', info: {} };
/** What somebody sees of one saved place, and where it takes them. */
async function seen(a: App, name: string) {
  await a.pins.initPins();
  const s = await a.pins.loadPins(), C = require('../../core/pins') as typeof import('../../core/pins'), all = s.pins.filter((p) => p.place.name === name), p = all[0];
  if (!p) return { n: 0 };
  const place = C.pinAsPlace(p), photo = (require('../placeGallery') as typeof import('../placeGallery')).leadPhoto(place);
  return { n: all.length, place: p.place.id, at: p.place.lonlat, entrance: (require('../curation') as typeof import('../curation')).arrivalFor(place)?.lonlat ?? null, photo: p.photo ?? photo?.key ?? null, credit: p.credit ?? photo?.credit ?? null, source: photo?.link ?? null,
    boards: s.entries.filter((e) => e.pinId === p.id).map((e) => s.boards.find((b) => b.id === e.boardId)?.name ?? 'no such board') };
}

test('a sample postcard saved from the feed: after closing the app it is the same place, way in, photo, credit and source; saving it again adds nothing', async () => {
  const a = open(); await a.pins.initPins();
  await a.mix.quickPin(sample());
  const first = await seen(open(), 'Second Valley');
  expect(first).toMatchObject({ n: 1, place: 'curated:second-valley', at: [138.22, -35.51], credit: expect.stringMatching(/CC|public domain/i), source: expect.stringMatching(/^https:\/\//), boards: ['Places to go'] });
  expect(first.photo).toMatch(/Second Valley Beach/); // it used to keep the feed's own word for "this place's photo", which is no picture
  const b = open(); await b.mix.quickPin(sample());
  expect(await seen(b, 'Second Valley')).toEqual(first); expect(await seen(open(), 'Second Valley')).toEqual(first);
});

test('a pin already saved with that word shows the place’s own photo and credit now; the row itself is left alone', async () => {
  const a = open(); await a.mix.quickPin(sample());
  raw().exec("UPDATE pins SET photo = 'place-photo', credit = 'old words'");
  expect(await seen(open(), 'Second Valley')).toMatchObject({ n: 1, credit: expect.stringMatching(/CC|public domain/i) });
  expect(raw().prepare('SELECT photo FROM pins').get()).toMatchObject({ photo: 'place-photo' });
});

describe('the app closed at any moment after Save is pressed', () => {
  test.each([['one press in the feed, with no board yet', (a: App) => a.mix.quickPin(sample())], ['the board sheet', async (a: App) => a.pins.pinTo([(await a.pins.loadPins()).boards[0].id], sample())], ['a link, before there is a board', (a: App) => (require('../linkImports') as typeof import('../linkImports')).saveImported({ ...X, name: 'Second Valley' }, [], { url: 'https://example.com/x', app: 'web' } as any)]])('%s', async (what, save) => {
    const spots: string[] = [];
    for (let k = 1; k < 60; k++) {
      require('expo-sqlite').__resetAll();
      const a = open(); await a.pins.initPins(); if (what === 'the board sheet') await a.pins.createBoard({ name: 'Mine' });
      a.life.writes = 0; a.life.dieAt = k; let said = false;
      await Promise.race([save(a).then(() => { said = true; }), a.death]);
      const now = await seen(open(), 'Second Valley'), at = `${k}: ${a.life.last}`;
      // all of it or none of it: never a place on no board, nor a board made for a place that isn't there
      if (now.n) expect({ at, boards: now.boards }).toEqual({ at, boards: [what === 'the board sheet' ? 'Mine' : 'Places to go'] });
      else { expect({ at, said }).toEqual({ at, said: false }); expect({ at, boards: (raw().prepare('SELECT COUNT(*) n FROM pin_boards').get() as any).n }).toEqual({ at, boards: what === 'the board sheet' ? 1 : 0 }); }
      // pressed again: there, once
      const again = open(); await save(again);
      expect({ step: at, ...(await seen(open(), 'Second Valley')) }).toMatchObject({ n: 1 });
      expect((raw().prepare('SELECT COUNT(*) n FROM pins WHERE id NOT IN (SELECT pin_id FROM board_pins)').get() as any).n).toBe(0);
      if (!a.life.dead) break;
      spots.push(a.life.last);
    }
    expect(spots).toContain('COMMIT'); expect(spots.length).toBeGreaterThan(3);
  });
});

test('two presses at once, and two places at once: one pin each, on one board', async () => {
  const a = open({ slow: (_, how) => (how === 'getAllAsync' ? 5 : 1) });
  await Promise.all([a.mix.quickPin(sample()), a.mix.quickPin(sample()), a.mix.quickPin({ kind: 'place', place: X }), a.mix.quickPin(sample())]);
  const s = await open().pins.loadPins(true);
  expect(s.pins.map((p) => p.place.name).sort()).toEqual(['Morialta Conservation Park', 'Second Valley']); expect(s.boards).toHaveLength(1); expect(s.entries).toHaveLength(2);
});

test('slow storage: a list being read when Save is pressed can’t put the old list back over it', async () => {
  let slow = 0;
  const a = open({ slow: (q) => (/SELECT \* FROM pins WHERE/.test(q) ? slow : 0) }); await a.pins.initPins();
  slow = 60; const page = a.pins.refreshPins(); // My Pins being opened
  await new Promise((r) => setTimeout(r, 10)); slow = 0;
  await a.mix.quickPin(sample()); expect(a.pins.pinFor(sample())).not.toBeNull();
  await page; await new Promise((r) => setTimeout(r, 80));
  expect(a.pins.pinFor(sample())).not.toBeNull(); expect(a.pins.boardsWith(sample())).toHaveLength(1);
});

test('saved while something else is being stored, and that fails: the pin stays', async () => {
  const a = open(); await a.pins.initPins();
  let go!: () => void; const wait = new Promise<void>((r) => { go = r; });
  const other = a.db.inTransaction(async () => { await wait; throw new Error('no'); }).catch(() => {});
  const save = a.mix.quickPin(sample()); setTimeout(go, 20);
  await save; await other;
  expect(await seen(open(), 'Second Valley')).toMatchObject({ n: 1, boards: ['Places to go'] });
});

test('the storage refuses: it is never said to be saved, nothing is left half done, and the next press works', async () => {
  let bad = true;
  const a = open({ fail: (q) => bad && /INTO board_pins/.test(q) }); await a.pins.initPins();
  await expect(a.mix.quickPin(sample())).rejects.toThrow(); expect(await seen(a, 'Second Valley')).toEqual({ n: 0 }); expect((await a.pins.loadPins()).boards).toEqual([]);
  bad = false; await a.mix.quickPin(sample());
  expect(await seen(open(), 'Second Valley')).toMatchObject({ n: 1 });
  // and a board deleted while its name was still on the screen
  await expect(open().pins.pinTo(['gone'], { kind: 'place', place: X })).rejects.toThrow();
  for (const f of ['components/PinButton.tsx', 'app/(tabs)/feed.tsx', 'app/add-link.tsx', 'app/pins/index.tsx']) expect(nodeFs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8')).toContain('That didn’t save. Try again.');
});

test('with no reception it is saved just the same, and nothing is asked of the network', async () => {
  const a = open(); await a.mix.quickPin(sample());
  expect(g.fetch).not.toHaveBeenCalled(); expect(await seen(open(), 'Second Valley')).toMatchObject({ n: 1 });
});

test('a place with a car park of its own: the drive still goes to that way in, not the middle of it', async () => {
  const a = open(), src = sample('left-or-right'), way = (require('../curation') as typeof import('../curation')).arrivalFor(src.place as any)!.lonlat;
  await a.mix.quickPin(src); const now = await seen(open(), 'Horsnell Gully');
  expect(now).toMatchObject({ n: 1, place: 'osm:w56255423', entrance: way, credit: expect.stringMatching(/CC BY/), source: expect.stringContaining('commons.wikimedia.org') }); expect(way).not.toEqual(now.at);
});

describe('the storage 1.0.157 left behind', () => {
  const old = JSON.parse(nodeFs.readFileSync(path.resolve(__dirname, '../../../test/fixtures/upgrade/1.0.157.json'), 'utf8'));
  const putBack = async () => {
    const sql = require('expo-sqlite'); sql.__resetAll(); await sql.openDatabaseAsync(DB);
    for (const s of old.schema) raw().exec(s);
    for (const [t, { cols, rows }] of Object.entries<any>(old.tables)) { const st = raw().prepare(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`); for (const r of rows) st.run(...r); }
    raw().exec(`PRAGMA user_version = ${old.userVersion}`);
  };
  test('its pins are all there, one more can be saved, and none of them is ever saved twice', async () => {
    await putBack();
    const a = open(); await a.pins.initPins(); const was = await a.pins.loadPins();
    expect(was.pins).toHaveLength(old.tables.pins.rows.length); expect(was.entries).toHaveLength(old.tables.board_pins.rows.length); expect(was.pins.length).toBeGreaterThan(2);
    const C = require('../../core/pins') as typeof import('../../core/pins');
    for (const p of was.pins) await a.mix.quickPin({ kind: 'place', place: C.pinAsPlace(p) });
    await a.mix.quickPin(sample());
    const now = await open().pins.loadPins(true);
    expect(now.pins).toHaveLength(was.pins.length + 1); for (const p of was.pins) expect(now.pins.find((x) => x.id === p.id)).toMatchObject({ note: p.note, place: { id: p.place.id, lonlat: p.place.lonlat } });
    for (const e of was.entries) expect(now.entries).toContainEqual(expect.objectContaining({ boardId: e.boardId, pinId: e.pinId }));
  });
  test('a pin it was closed in the middle of saving is put on a board, once, and doesn’t go with the next one removed', async () => {
    await putBack();
    raw().exec("INSERT INTO pins (id, place_id, place, origin, lon, lat, created_at) VALUES ('lost', 'osm:w9', '{\"id\":\"osm:w9\",\"name\":\"Lost Beach\",\"kind\":\"beach\",\"lonlat\":[138.1,-35.1]}', 'place', 138.1, -35.1, 5)");
    for (let i = 0; i < 2; i++) expect(await seen(open(), 'Lost Beach')).toMatchObject({ n: 1, place: 'osm:w9', boards: ['Places to go'] });
    const a = open(), s = await a.pins.loadPins(), e = s.entries.find((x) => s.boards.find((b) => b.id === x.boardId)!.name !== 'Places to go')!;
    await a.pins.unpin(e.boardId, e.pinId);
    expect(await seen(open(), 'Lost Beach')).toMatchObject({ n: 1 });
  });
});

test('taken off by hand, and the app closed at any write: gone or still there, but never back again later', async () => {
  for (let k = 1; k < 20; k++) {
    require('expo-sqlite').__resetAll();
    const a = open(); const b = await a.mix.quickPin(sample()), p = a.pins.pinFor(sample())!;
    a.life.writes = 0; a.life.dieAt = k; await Promise.race([a.pins.unpin(b.id, p.id), a.death]);
    const now = await seen(open(), 'Second Valley'); expect(await seen(open(), 'Second Valley')).toEqual(now);
    if (!a.life.dead) { expect(now.n).toBe(0); return; }
    expect(now.n ? now.boards : []).toEqual(now.n ? ['Places to go'] : []);
  }
  throw new Error('never got to the end');
});

test('signing in on this phone keeps every pin; on a second phone they come with the saved file, once each, and the page says so', async () => {
  const a = open(); await a.mix.quickPin(sample()); const first = await seen(open(), 'Second Valley');
  const b = open(); b.store.set({ me: { ...b.store.get().me, id: 'signed-in' } }); await b.db.kvSet('me', b.store.get().me); // what signing in changes (cloud.ts adoptUser)
  expect(await seen(b, 'Second Valley')).toEqual(first);
  const file = JSON.parse(JSON.stringify((await (require('../dataExport') as typeof import('../dataExport')).exportData()).data));
  expect(file.pins.pins).toHaveLength(1);
  // the second phone: signed in to the same account, and it has saved the same place already
  require('expo-sqlite').__resetAll();
  const fresh = open(); fresh.store.set({ me: { ...fresh.store.get().me, id: 'signed-in' } }); await (require('../dataImport') as typeof import('../dataImport')).importBackup(file);
  expect(await seen(open(), 'Second Valley')).toEqual(first);
  require('expo-sqlite').__resetAll();
  const c = open(); c.store.set({ me: { ...c.store.get().me, id: 'signed-in' } }); await c.mix.quickPin(sample());
  for (let i = 0; i < 2; i++) await (require('../dataImport') as typeof import('../dataImport')).importBackup(file);
  expect(await seen(open(), 'Second Valley')).toMatchObject({ ...first, boards: expect.arrayContaining(['Places to go']) });
  const page = nodeFs.readFileSync(path.resolve(__dirname, '../../app/account.tsx'), 'utf8'); expect(page).toContain('Pins and trip stories aren’t in it');
});

test('the walkthrough’s own check: happy when the pin stayed, and it notices each way it could not have', async () => {
  const a = open(), code = nodeFs.readFileSync(path.resolve(__dirname, '../../../tools/live-test/flows/pins.js'), 'utf8'), { onePin } = require('../testPins') as typeof import('../testPins');
  const src = sample('left-or-right'); await a.mix.quickPin(src); const said = await onePin('osm:w56255423'), output: any = {};
  const judge = (SAID: string, WHEN: string, BOARDS = '1') => new Function('SAID', 'PLACE', 'WHEN', 'WAY', 'BOARDS', 'output', 'json', 'console', code)(SAID, 'osm:w56255423', WHEN, '1', BOARDS, output, JSON.parse, { log() {} });
  judge(said, 'first');
  const b = open(), again = await (require('../testPins') as typeof import('../testPins')).onePin('osm:w56255423'); expect(again).toBe(said); judge(again, 'opened again');
  await b.pins.pinTo([(await b.pins.createBoard({ name: 'Another' })).id], src); judge(await (require('../testPins') as typeof import('../testPins')).onePin('osm:w56255423'), 'saved again', '2');
  const p = JSON.parse(said.slice(5)), bad = (o: object) => () => judge(`Pins ${JSON.stringify({ ...p, ...o })}`, 'opened again');
  for (const o of [{ n: 0 }, { n: 2 }, { place: 'osm:w1' }, { entrance: null }, { entrance: [1, 2] }, { credit: null }, { credit: 'Photo: somebody else' }, { source: null }, { boards: 0 }]) expect(bad(o)).toThrow(/did not stay/);
});

const row = (id: string, place: object, more = '') => raw().exec(`INSERT INTO pins (id, place_id, place, origin, lon, lat, created_at${more ? ', note, visited_at' : ''}) VALUES ('${id}', '${(place as any).id}', '${JSON.stringify(place)}', 'place', 138.1, -35.1, 5${more})`);
const all = (q: string) => raw().prepare(q).all() as any[];
const LOST = { id: 'osm:w9', name: 'Lost Beach', kind: 'beach', lonlat: [138.1, -35.1] };

test('the tidy-up on opening never makes a second pin of a place: one on a board already, two caught of one place, what was written on them kept', async () => {
  const a = open(), b = await a.pins.createBoard({ name: 'Mine' }), p = await a.pins.pinTo([b.id], { kind: 'place', place: X });
  row('extra', { id: 'curated:morialta', name: X.name, kind: 'waterfall', lonlat: X.lonlat, aliases: [X.id] }, ", 'take water', 7");
  await a.db.kvSet('pins:links', { extra: [{ url: 'https://example.com/a', app: 'web', at: 1 }] }); await a.db.kvSet('pins:covers', { extra: { local: 'file:///c.jpg', at: 1 } });
  row('one', LOST); row('two', { ...LOST, id: 'osm:n8' });
  const now = open(); expect(await seen(now, X.name!)).toMatchObject({ n: 1, place: X.id, boards: ['Mine'] }); expect(await seen(now, 'Lost Beach')).toMatchObject({ n: 1, boards: ['Places to go'] });
  const s = await now.pins.loadPins(); expect(s.pins).toHaveLength(2); expect(s.pins.find((x) => x.id === p.id)).toMatchObject({ note: 'take water', visitedAt: 7 });
  expect([Object.keys(await now.db.kvGet<any>('pins:links', {})), Object.keys(await now.db.kvGet<any>('pins:covers', {}))]).toEqual([[p.id], [p.id]]);
});

test('a pin whose board is gone goes to “Places to go”; rows of pins and boards that are gone are cleared', async () => {
  const a = open(), b = await a.pins.createBoard({ name: 'Mine' }); await a.pins.pinTo([b.id], { kind: 'place', place: X });
  raw().exec(`DELETE FROM pin_boards; INSERT INTO board_pins (board_id, pin_id, added_at, ord) VALUES ('${b.id}', 'nobody', 1, 0)`);
  expect(await seen(open(), X.name!)).toMatchObject({ n: 1, boards: ['Places to go'] });
  expect(all('SELECT * FROM board_pins e WHERE pin_id NOT IN (SELECT id FROM pins) OR board_id NOT IN (SELECT id FROM pin_boards)')).toEqual([]);
});

test('Remove, then Move, Also save to, been here or Cover pressed quickly: it is refused, not said to have worked, and leaves no row behind', async () => {
  const a = open(), b = await a.pins.createBoard({ name: 'Mine' }), c = await a.pins.createBoard({ name: 'Other' });
  for (const then of [(id: string) => a.pins.movePin(id, b.id, c.id), (id: string) => a.pins.copyPin(id, c.id), (id: string) => a.pins.updatePin(id, { visitedAt: 1 }), (id: string) => a.pins.setCover(b.id, id)]) {
    const p = await a.pins.pinTo([b.id], { kind: 'place', place: X }), r = await Promise.allSettled([a.pins.unpin(b.id, p.id), then(p.id)]);
    expect(r.map((x) => x.status)).toEqual(['fulfilled', 'rejected']); expect(all('SELECT * FROM board_pins')).toEqual([]);
  }
  const sheet = nodeFs.readFileSync(path.resolve(__dirname, '../../components/PinSheet.tsx'), 'utf8');
  expect(sheet).toMatch(/catch \{ toast\('That didn’t save/); for (const w of ['movePin(', 'copyPin(', 'unpin(', 'updatePin(', 'setCover(', 'choosePinCover(', 'removePinCover(']) for (const l of sheet.split('\n').filter((x) => x.includes(w))) expect(l.includes('doing(') || l.includes("step === 'move'")).toBe(true);
});

test('“Delete everything” answers with the storage stuck and a save waiting, and that save puts nothing back', async () => {
  const a = open(); await a.pins.initPins(); await a.mix.quickPin(sample());
  let free!: () => void; const stuck = new Promise<void>((r) => { free = r; }); let held = 0;
  a.life.stuck = (q) => { if (/SELECT .*FROM pin_boards .*ORDER/.test(q)) { held++; return stuck; } };
  const again = a.pins.refreshPins().catch(() => {}); while (!held) await new Promise((r) => setTimeout(r, 5));
  const late = a.pins.createBoard({ name: 'Too late' }).then(() => 'saved', () => 'refused'), late2 = a.mix.quickPin({ kind: 'place', place: X }).then(() => 'saved', () => 'refused');
  const said = await Promise.race([(require('../dataExport') as typeof import('../dataExport')).deleteEverything().then(() => 'deleted'), new Promise((r) => setTimeout(() => r('still waiting'), 8000))]); // it waits up to 2 s for storage that is stuck, and a busy computer adds to that
  expect(said).toBe('deleted'); expect(a.pins.pinFor(sample())).toBeNull();
  free(); expect([await late, await late2]).toEqual(['refused', 'refused']); await again;
  expect([all('SELECT * FROM pins'), all('SELECT * FROM pin_boards'), (await a.pins.loadPins()).pins]).toEqual([[], [], []]);
});

test('a save that has to wait says “Saving…” after a second, and stops saying it; a quick one never does', async () => {
  const a = open(); await a.pins.initPins(); const says: (string | undefined)[] = [], off = a.store.subscribe(() => { says.push(a.store.get().toast?.text); });
  await a.pins.createBoard({ name: 'Quick' }); expect(says).not.toContain('Saving…');
  let free!: () => void; const hold = a.db.inTransaction(() => new Promise<void>((r) => { free = r; })); const saved = a.mix.quickPin(sample());
  await new Promise((r) => setTimeout(r, 700)); expect(says).not.toContain('Saving…');
  await new Promise((r) => setTimeout(r, 500)); expect(a.store.get().toast?.text).toBe('Saving…');
  free(); await hold; await saved; expect(a.store.get().toast).toBeNull(); expect(await seen(open(), 'Second Valley')).toMatchObject({ n: 1 }); off();
});
