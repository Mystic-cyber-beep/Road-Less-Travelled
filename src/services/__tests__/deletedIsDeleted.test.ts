/**
 * "Delete everything" is true when it says so. Something else has the storage when it is pressed and fails afterwards; the
 * app is closed at every single write; a note is being saved a moment before; the storage or the small file fails. Nothing
 * comes back, and nothing goes that wasn't asked for: another person's, or what was made afterwards. Made-up people and places.
 */
import * as nodeFs from 'fs';

jest.setTimeout(120_000);
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
const g = globalThis as any, DB = 'roadlesstravelled.db', realFetch = g.fetch;
const raw = () => g.__sqliteDbs.get(DB), wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const root = () => String((require('expo-file-system/legacy') as any).documentDirectory).replace('file://', '');
const asked = () => nodeFs.existsSync(`${root()}deleting.json`);
beforeEach(() => { g.fetch = jest.fn(async () => { throw new Error('Network request failed'); }); fresh(); });
afterAll(() => { g.fetch = realFetch; });

interface Life { writes: number; dieAt: number; dead: boolean; ms: number; fail: (sql: string) => boolean; counting: boolean }
/** The app opened on what the phone holds. It can be closed at one write, have one refused, or be slow. */
function open(o: Partial<Life> = {}) {
  jest.resetModules();
  const sql = require('expo-sqlite'), fs = require('expo-file-system/legacy'), real = sql.openDatabaseAsync, life: Life = { writes: 0, dieAt: Infinity, dead: false, ms: 0, fail: () => false, counting: true, ...o };
  let died!: () => void; const death = new Promise<void>((r) => { died = r; });
  const close = () => { life.dead = true; if (raw()?.isTransaction) raw().exec('ROLLBACK'); died(); };
  const step = async () => { if (life.dead) return new Promise<any>(() => {}); if (life.counting && ++life.writes === life.dieAt) { close(); return new Promise<any>(() => {}); } };
  sql.openDatabaseAsync = async (name: string) => { const d = await real(name); return {
    async execAsync(q: string) { await step(); if (life.fail(q)) throw new Error('disk I/O error'); return d.execAsync(q); },
    async runAsync(q: string, ...a: any[]) { if (life.ms) await wait(life.ms); await step(); if (life.fail(q)) throw new Error('disk I/O error'); return d.runAsync(q, ...a); },
    async getFirstAsync(q: string, ...a: any[]) { if (life.dead) return new Promise<any>(() => {}); return d.getFirstAsync(q, ...a); },
    async getAllAsync(q: string, ...a: any[]) { if (life.dead) return new Promise<any>(() => {}); const r = await d.getAllAsync(q, ...a); if (life.ms) await wait(life.ms); return r; },
    async withTransactionAsync(f: () => Promise<void>) { await (this as any).execAsync('BEGIN'); try { await f(); await (this as any).execAsync('COMMIT'); } catch (e) { await (this as any).execAsync('ROLLBACK').catch(() => {}); throw e; } },
  }; };
  for (const k of ['writeAsStringAsync', 'moveAsync', 'deleteAsync']) { const was = fs[k]; jest.spyOn(fs, k).mockImplementation(async (...a: any[]) => { await step(); return was(...a); }); }
  return { life, death, close, fs, pins: require('../pins') as typeof import('../pins'), db: require('../../data/db') as typeof import('../../data/db'), exp: require('../dataExport') as typeof import('../dataExport'), rec: require('../tracking') as typeof import('../tracking'), cloud: require('../cloud') as typeof import('../cloud'), store: (require('../../state/store') as typeof import('../../state/store')).store };
}
type App = ReturnType<typeof open>;
const PLACE = { id: 'osm:n1', kind: 'waterfall', name: 'Made-up Falls', lonlat: [1.5, 1.5], source: 'osm', info: {} } as any;
const fresh = () => { require('expo-sqlite').__resetAll(); for (const f of ['deleting.json', 'deleting.json.new', 'photos', 'photos-before']) nodeFs.rmSync(root() + f, { recursive: true, force: true }); };
const n = (t: string) => raw().prepare(`SELECT COUNT(*) n FROM ${t}`).get().n as number;
const kv = (k: string) => raw().prepare('SELECT v FROM kv WHERE k = ?').get(k)?.v ?? null;
const trip = (id: string, who: string, at: number) => { raw().prepare("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', ?)").run(id, who, at, at + 1, at); raw().prepare('INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 0, ?, 1, 1)').run(id, at); };
const photo = (f: string) => { nodeFs.mkdirSync(`${root()}photos`, { recursive: true }); nodeFs.writeFileSync(`${root()}photos/${f}`, 'x'); };
const photos = () => { try { return nodeFs.readdirSync(`${root()}photos`).sort(); } catch { return []; } };
/** Somebody with a trip, its points, a photo, a saved place and a setting. */
async function used(o: Partial<Life> = {}) {
  const a = open({ ...o, counting: false }); await a.db.getDb(); await a.pins.initPins();
  const board = await a.pins.createBoard({ name: 'Mine' }); await a.pins.pinTo([board.id], { kind: 'place', place: PLACE } as any);
  trip('t1', 'local', Date.now() - 1e6); photo('mine.jpg'); await a.db.kvSet('palette', 'earth');
  a.life.counting = true; return a;
}
const there = () => ({ trips: n('journeys'), points: n('points'), pins: n('pins'), boards: n('pin_boards'), photos: photos().length, palette: kv('palette') });
const NOTHING = { trips: 0, points: 0, pins: 0, boards: 0, photos: 0, palette: null };
const outcome = (p: Promise<unknown>) => p.then(() => 'deleted', (e) => String(e?.message ?? e));
/** Another job, half-way through saving. */
function holding(a: App) {
  let end!: (e?: Error) => void, begun!: () => void; const until = new Promise<void>((r, x) => { end = (e) => (e ? x(e) : r()); }), on = new Promise<void>((r) => { begun = r; });
  const job = a.db.inTransaction(async () => { const d = await a.db.getDb(); await d.runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('job', '1')"); begun(); await until; await d.runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('job', '2')"); }).then(() => 'saved', () => 'failed');
  return { on, job, end };
}

test('a note being saved as it is pressed, at 40 moments: the place and the note don’t come back', async () => {
  const back: number[] = [];
  for (let ms = 0; ms < 40; ms++) {
    fresh(); const a = await used(); a.life.ms = 2;
    const pin = (await a.pins.loadPins()).pins[0], saved = a.pins.updatePin(pin.id, { note: 'Take a towel' }).catch(() => {});
    await wait(ms / 2); await a.exp.deleteEverything(); await saved; await wait(10);
    if (n('pins') || n('pin_boards') || n('board_pins')) back.push(ms);
  }
  expect(back).toEqual([]);
});

test.each([['fails', 'job failed'], ['ends well', '']])('another job has the storage and %s: “done” is only said once it is true, and nothing comes back', async (_, why) => {
  const a = await used(), h = holding(a); await h.on;
  const said = outcome(a.exp.deleteEverything()), early = await Promise.race([said, wait(1500).then(() => 'waiting')]);
  h.end(why ? new Error(why) : undefined); await h.job; expect(await said).toBe('deleted'); await wait(20);
  expect(there()).toEqual(NOTHING); expect(kv('job')).toBeNull(); expect(asked()).toBe(false); expect(early).toBe('waiting');
  // and the app can be used again at once
  a.db.newStart(); await a.db.kvSet('palette', 'sea'); const b = await a.pins.createBoard({ name: 'New' }); expect([kv('palette'), n('pin_boards'), b.name]).toEqual(['"sea"', 1, 'New']);
});

test('the app is closed while another job still has it: finished at the next opening, before anybody is given the storage', async () => {
  const a = await used(), h = holding(a); await h.on; let kept: boolean | null = null;
  void a.exp.deleteEverything((k) => { kept = k; }); await wait(4300); expect(kept).toBe(true); expect(asked()).toBe(true);
  a.close(); expect(there().trips).toBe(1);
  const b = open(); await b.db.getDb(); expect(there()).toEqual(NOTHING); expect(asked()).toBe(false);
});

test('while it is still deleting: no trip starts and nobody signs in, and a second press doesn’t start another', async () => {
  const a = await used(), h = holding(a); await h.on; const said = outcome(a.exp.deleteEverything()); await wait(50);
  expect(await a.rec.startJourney('driver')).toMatchObject({ ok: false, reason: expect.stringMatching(/still being deleted/) });
  expect(await outcome(a.cloud.signIn('a@example.com', 'x'))).toMatch(/still being deleted/); expect(await outcome(a.exp.deleteEverything())).toMatch(/still being deleted/);
  h.end(); expect(await said).toBe('deleted'); expect(there()).toEqual(NOTHING);
});

test('closed at every single write: all is still there and nothing is waiting to go, or all is gone when next opened; what is made after that stays', async () => {
  let tried = 0, before = 0;
  for (let at = 1; ; at++) {
    fresh();
    const a = await used({ dieAt: at }), done = await Promise.race([outcome(a.exp.deleteEverything()), a.death.then(() => 'closed')]);
    if (done !== 'closed') { expect(done).toBe('deleted'); break; }
    tried++; const was = asked(), b = open(); await b.db.getDb(); const now = there();
    if (was || now.trips === 0) expect([at, now]).toEqual([at, NOTHING]); else { before++; expect([at, now]).toEqual([at, { trips: 1, points: 1, pins: 1, boards: 1, photos: 1, palette: '"earth"' }]); }
    trip('new', 'somebody-new', Date.now()); photo('new.jpg'); const c = open(); await c.db.getDb(); await wait(0); expect([at, raw().prepare("SELECT id FROM journeys WHERE id = 'new'").all().length, photos().includes('new.jpg')]).toEqual([at, 1, true]);
  }
  expect(tried - before).toBeGreaterThan(15);
});

test('closed at every single write of finishing it at the next opening: the opening after that does', async () => {
  for (let at = 1; ; at++) {
    fresh(); const a = await used(), h = holding(a); await h.on; void a.exp.deleteEverything(); for (let i = 0; !asked(); i++) { if (i > 500) throw new Error('never written down'); await wait(2); } a.close();
    const b = open({ dieAt: at }), done = await Promise.race([b.db.getDb().then(() => 'open'), b.death.then(() => 'closed')]);
    const c = open(); await c.db.getDb(); expect([at, there(), asked()]).toEqual([at, NOTHING, false]);
    if (done === 'open') { expect(at).toBeGreaterThan(15); break; }
  }
});

test('the file can’t be taken away afterwards: it is never done a second time, for a new account and a new trip', async () => {
  const a = await used(), del = a.fs.deleteAsync.getMockImplementation(); a.fs.deleteAsync.mockImplementation(async (f: string, o: any) => { if (/deleting\.json$/.test(f)) throw new Error('EPERM'); return del(f, o); });
  expect(await outcome(a.exp.deleteEverything())).toBe('deleted'); expect([there(), asked()]).toEqual([NOTHING, true]);
  // the clock was put back meanwhile, so that the new trip even looks older
  trip('new', 'somebody-new', 1000); photo('new.jpg'); raw().prepare("INSERT OR REPLACE INTO kv (k, v) VALUES ('me', ?)").run(JSON.stringify({ id: 'somebody-new' }));
  for (let i = 0; i < 3; i++) await open().db.getDb();
  expect([n('journeys'), photos(), JSON.parse(kv('me')).id]).toEqual([1, ['new.jpg'], 'somebody-new']);
});

/** A deletion that was asked for, with the app closed before it could be done. */
async function cutOff() { const a = await used(), h = holding(a); await h.on; void a.exp.deleteEverything(); for (let i = 0; !asked(); i++) { if (i > 500) throw new Error('never written down'); await wait(2); } await wait(5); a.close(); }

test('a trip was started after it was asked for: nothing is deleted by itself, the person is told, and it isn’t tried again', async () => {
  await cutOff(); trip('new', 'local', Date.now() + 5000);
  const b = open(); await b.db.getDb(); expect([n('journeys'), there().pins, asked()]).toEqual([2, 1, false]);
  const D = require('../../data/deleting') as typeof import('../../data/deleting'); expect([D.deletionLeft(), D.deletionLeft()]).toEqual([true, false]);
  await open().db.getDb(); expect(n('journeys')).toBe(2);
});

test('the file couldn’t be looked for at one opening: what is made then never goes with it later', async () => {
  await cutOff(); const b = open(), info = b.fs.getInfoAsync; jest.spyOn(b.fs, 'getInfoAsync').mockImplementation(async (f: any) => { if (/deleting\.json$/.test(f)) throw new Error('EIO'); return info(f); });
  await b.db.getDb(); await b.pins.initPins(); await b.pins.createBoard({ name: 'Since' }); // no trip, so no time to go by
  await open().db.getDb(); expect([n('journeys'), n('pin_boards'), asked()]).toEqual([1, 2, false]);
});

test.each(['', '{', '{}', 'null', '[]', '{"id":"0123456789","who":"","at":1,"unsure":null}', '{"id":"0123456789","who":"local"}'])('a file that isn’t a whole request (%s) deletes nothing', async (what) => {
  await used(); nodeFs.writeFileSync(`${root()}deleting.json`, what); await open().db.getDb(); expect(there().trips).toBe(1); expect(photos()).toEqual(['mine.jpg']); expect(asked()).toBe(false);
});

test('the storage refuses: the person is told, the rows are all there, and it doesn’t happen by itself later', async () => {
  const a = await used(); a.life.fail = (q) => /DELETE FROM pins/.test(q); expect(await outcome(a.exp.deleteEverything())).toMatch(/disk I\/O/); a.life.fail = () => false;
  expect([there().trips, there().pins, there().palette, asked()]).toEqual([1, 1, '"earth"', false]); await a.db.kvSet('palette', 'sea'); expect(kv('palette')).toBe('"sea"');
  await open().db.getDb(); expect(there().trips).toBe(1); const b = open(); expect(await outcome(b.exp.deleteEverything())).toBe('deleted'); expect(there()).toEqual(NOTHING);
});

test('the small file can’t be written: it is deleted all the same, and somebody waiting is told to keep the app open', async () => {
  const a = await used(), h = holding(a); await h.on; a.fs.moveAsync.mockImplementation(async () => { throw new Error('No space left on device'); }); let kept: boolean | null = null;
  const said = outcome(a.exp.deleteEverything((k) => { kept = k; })); await wait(4300); expect(kept).toBe(false); h.end(new Error('x')); expect(await said).toBe('deleted'); expect(there()).toEqual(NOTHING);
});

test('somebody else’s things are on the phone too: closed at any moment, only the one who asked is deleted', async () => {
  const theirs = () => [raw().prepare("SELECT id FROM journeys WHERE user_id = 'other' ORDER BY id").all().length, raw().prepare("SELECT COUNT(*) n FROM pin_boards WHERE user_id = 'other'").get().n, raw().prepare("SELECT COUNT(*) n FROM pins WHERE user_id = 'other'").get().n, kv('kept:other:palette')];
  for (let at = 1; ; at++) {
    fresh(); const a = await used({ dieAt: at });
    trip('o1', 'other', Date.now() - 2e6); raw().prepare("INSERT INTO pin_boards (id, name, created_at, updated_at, user_id) VALUES ('ob', 'Theirs', 1, 1, 'other')").run();
    raw().prepare("INSERT INTO pins (id, place_id, place, origin, lon, lat, created_at, user_id) SELECT 'op', place_id, place, origin, lon, lat, created_at, 'other' FROM pins LIMIT 1").run(); raw().prepare("INSERT INTO kv (k, v) VALUES ('kept:other:palette', '\"night\"')").run();
    const was = theirs(); expect(was).toEqual([1, 1, 1, '"night"']);
    const done = await Promise.race([outcome(a.exp.deleteEverything()), a.death.then(() => 'closed')]), left = asked(); await open().db.getDb();
    expect([at, theirs()]).toEqual([at, was]); if (left || done !== 'closed') expect([at, raw().prepare("SELECT COUNT(*) n FROM journeys WHERE user_id <> 'other'").get().n, n('pins')]).toEqual([at, 0, 1]);
    if (done !== 'closed') { expect(done).toBe('deleted'); expect(at).toBeGreaterThan(15); break; }
  }
});

/** The phone refuses to take photos away: which of them, and for how long, the test says. */
const refusing = (a: App, no: (f: string) => boolean) => { const del = a.fs.deleteAsync.getMockImplementation(); a.fs.deleteAsync.mockImplementation(async (f: string, o: any) => { if (no(f)) throw new Error('EACCES'); return del(f, o); }); };
const D = () => require('../../data/deleting') as typeof import('../../data/deleting');

test('the storage refuses at any one write: nobody is left with their trips and without their photos', async () => {
  let refused = 0;
  for (let at = 1; ; at++) {
    fresh(); const a = await used(); photo('two.jpg'); let k = 0; a.life.fail = (q) => !/^ROLLBACK/.test(q) && ++k === at;
    const said = await outcome(a.exp.deleteEverything()); a.life.fail = () => false;
    if (said === 'deleted') { expect([at, photos(), n('journeys')]).toEqual([at, [], 0]); if (k < at) break; continue; }
    refused++; expect([at, n('journeys'), photos()]).toEqual([at, 1, ['mine.jpg', 'two.jpg']]);
    await open().db.getDb(); expect([at, n('journeys'), photos()]).toEqual([at, 1, ['mine.jpg', 'two.jpg']]);
  }
  expect(refused).toBeGreaterThan(15);
});

test('the phone won’t delete the photos: that is said, not “deleted”; each opening tries again, and what is made since stays', async () => {
  const a = await used(); photo('two.jpg'); refusing(a, (f) => /photos/.test(f));
  expect(await a.exp.deleteEverything()).toBe(2); expect([n('journeys'), n('pins'), photos(), asked()]).toEqual([0, 0, ['mine.jpg', 'two.jpg'], false]);
  // the rows are gone, so nobody who uses the phone next is told, on a slow opening, that they asked for everything to be deleted
  open(); expect(await D().deletionWaiting()).toBe(false);
  // somebody new uses it meanwhile: with a photo of their own, and one of the old ones brought back from the file they had kept
  trip('new', 'somebody-new', Date.now() + 1000); photo('new.jpg'); raw().prepare("UPDATE journeys SET photos = ? WHERE id = 'new'").run(JSON.stringify([{ local: 'file:///x/photos/two.jpg' }]));
  let b = open(); refusing(b, (f) => /photos/.test(f)); await b.db.getDb(); expect([n('journeys'), photos(), asked(), D().photosGone()]).toEqual([1, ['mine.jpg', 'new.jpg', 'two.jpg'], false, false]);
  b = open(); await b.db.getDb(); expect([n('journeys'), photos(), asked(), D().photosGone(), D().photosGone()]).toEqual([1, ['new.jpg', 'two.jpg'], false, true, false]);
  expect(n("kv WHERE k LIKE 'deleting:%'")).toBe(0);
});

test('only some of them, on a phone two people use: whose is whose is still known when the rows are gone, closed in between or not', async () => {
  for (const closed of [false, true]) {
    fresh(); const a = await used(); trip('o1', 'other', Date.now() - 2e6); photo('theirs.jpg'); photo('mine2.jpg'); raw().prepare("UPDATE journeys SET photos = ? WHERE id = 'o1'").run(JSON.stringify([{ local: 'file:///x/photos/theirs.jpg' }]));
    if (closed) { const del = a.fs.deleteAsync.getMockImplementation(); a.fs.deleteAsync.mockImplementation(async (f: string, o: any) => { if (/photos/.test(f)) { a.close(); return new Promise(() => {}); } return del(f, o); }); void a.exp.deleteEverything(); await a.death; }
    else { refusing(a, (f) => /mine2/.test(f)); expect(await a.exp.deleteEverything()).toBe(1); expect(photos()).toEqual(['mine2.jpg', 'theirs.jpg']); }
    expect([closed, n('journeys')]).toEqual([closed, 1]); await open().db.getDb(); expect([closed, photos(), n('journeys'), asked()]).toEqual([closed, ['theirs.jpg'], 1, false]);
  }
});

test('the photos can’t even be looked at: said, and once they can be, those that are nobody’s go', async () => {
  const a = await used(); trip('o1', 'other', Date.now() - 2e6); photo('theirs.jpg'); raw().prepare("UPDATE journeys SET photos = ? WHERE id = 'o1'").run(JSON.stringify([{ local: 'file:///x/photos/theirs.jpg' }]));
  jest.spyOn(a.fs, 'readDirectoryAsync').mockImplementation(async () => { throw new Error('EIO'); });
  expect(await a.exp.deleteEverything()).toBeGreaterThan(0); expect([n('journeys'), photos(), asked()]).toEqual([1, ['mine.jpg', 'theirs.jpg'], false]);
  await open().db.getDb(); expect([photos(), asked()]).toEqual([['theirs.jpg'], false]);
});

test('the phone never answers when asked for the file: the app opens all the same, trying again works, and nothing made since goes', async () => {
  await cutOff(); const b = open(), info = b.fs.getInfoAsync; let stuck = true; jest.spyOn(b.fs, 'getInfoAsync').mockImplementation(async (f: any) => (stuck && /deleting\.json$/.test(f) ? new Promise(() => {}) : info(f)));
  const first = await Promise.race([b.db.getDb().then(() => 'open'), wait(8000).then(() => 'stuck')]); stuck = false; b.db.retryOpening(); const again = await Promise.race([b.db.getDb().then(() => 'open'), wait(4000).then(() => 'stuck')]);
  expect([first, again]).toEqual(['open', 'open']); await b.pins.initPins(); await b.pins.createBoard({ name: 'Since' });
  await open().db.getDb(); expect([n('journeys'), n('pin_boards'), photos(), asked()]).toEqual([1, 2, ['mine.jpg'], false]);
});

test('the walkthrough’s own check (tools/live-test/flows/left.js): happy when it is so, and it notices each way it could not be', async () => {
  const code = nodeFs.readFileSync(require('path').resolve(__dirname, '../../../tools/live-test/flows/left.js'), 'utf8'), output: any = {}, look = () => (require('../testDeleting') as typeof import('../testDeleting')).whatIsLeft();
  const judge = (SAID: string, WANT: string, ONLY_IT = '1') => new Function('SAID', 'WHOSE', 'WANT', 'PIN', 'ONLY_IT', 'SERVER', 'output', 'json', 'console', code)(SAID, 'Sam', WANT, 'Made-up Falls', ONLY_IT, 'http://here', output, JSON.parse, { log() {} });
  const a = await used(), said = await look(); judge(said, 'made'); judge(said, 'the same and nobody else'); expect(() => judge(said, 'nothing at all')).toThrow(/1 trips and 1 points.*Made-up Falls.*journeys/);
  trip('o1', 'other', 5); const two = await look(); judge(two, 'the same'); expect(() => judge(two, 'the same and nobody else')).toThrow(/somebody else/);
  const p = JSON.parse(said.slice(5)), bad = (o: object, want = 'the same') => () => judge(`Left ${JSON.stringify({ ...p, ...o })}`, want);
  for (const o of [{ trips: [] }, { trips: ['x'] }, { points: 0 }, { pins: [] }, { pins: ['Elsewhere'] }, { waiting: true }, { open: 1 }, { signedIn: true, server: 'https://elsewhere' }]) expect(bad(o)).toThrow(/Delete everything \(Sam/);
  for (const o of [{ trips: [] }, { points: 0 }, { pins: [] }, { trips: [...p.trips, 'y'] }]) expect(bad(o, 'made')).toThrow(/Delete everything \(Sam/);
  // the walkthrough's own way of having the storage in use for good, with the app then closed
  raw().exec("DELETE FROM journeys WHERE id = 'o1'; DELETE FROM points WHERE journey_id = 'o1'"); await (require('../testDeleting') as typeof import('../testDeleting')).holdStorage(); void a.exp.deleteEverything(); for (let i = 0; !asked() && i < 500; i++) await wait(2); await wait(5);
  expect(JSON.parse((await Promise.resolve(nodeFs.readFileSync(`${root()}deleting.json`, 'utf8')))).who).toBe('local'); a.close(); open(); judge(await look(), 'nothing at all');
});

test('the opening screen says everything is safe only when that is so: not with a deletion still to be finished', async () => {
  await used(); expect(await D().deletionWaiting()).toBe(false); fresh(); await cutOff();
  let b = open({ fail: (q) => /DELETE FROM pins/.test(q) }); expect(await D().deletionWaiting()).toBe(true); await expect(b.db.getDb()).rejects.toThrow(/disk/); expect([await D().deletionWaiting(), n('journeys')]).toEqual([true, 1]);
  b = open(); await b.db.getDb(); expect([await D().deletionWaiting(), there()]).toEqual([false, NOTHING]);
  // done, or not to be done, although its file can't be taken away
  fresh(); await cutOff(); trip('new', 'local', Date.now() + 5000); b = open(); const del = b.fs.deleteAsync.getMockImplementation(); b.fs.deleteAsync.mockImplementation(async (f: string, o: any) => { if (/deleting\.json$/.test(f)) throw new Error('EPERM'); return del(f, o); });
  await b.db.getDb(); expect([asked(), await D().deletionWaiting()]).toEqual([true, false]);
});
