/**
 * "Export all my data", with photos: one .zip made on one phone and restored on another, all made-up data.
 * Large libraries, a full phone, being interrupted, restoring twice, damaged files, and older exports.
 */
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import { ZipReader, ZipWriter, crc32 } from '../../core/zipStore';

jest.setTimeout(120_000);
const g = globalThis as any;
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: false }), addEventListener: () => () => {} }));
g.fetch = jest.fn(async () => { throw new TypeError('Network request failed'); });
const mockShared: string[] = [];
jest.mock('expo-sharing', () => ({ shareAsync: async (uri: string) => { mockShared.push(uri); } }), { virtual: true });

function load() {
  jest.resetModules();
  return {
    exp: require('../dataExport') as typeof import('../dataExport'), imp: require('../dataImport') as typeof import('../dataImport'),
    pic: require('../profilePicture') as typeof import('../profilePicture'), store: (require('../../state/store') as typeof import('../../state/store')).store,
    db: require('../../data/db') as typeof import('../../data/db'), FS: require('expo-file-system/legacy') as typeof import('expo-file-system/legacy'),
  };
}
type M = ReturnType<typeof load>;
let m: M;
const root = () => g.__fsRoot as string, photos = () => `${root()}/photos`;
const has = (n: string) => fs.existsSync(`${photos()}/${n}`);
/** A JPEG as the app's own copies are, of exactly this many bytes, each unlike the others. */
const jpeg = (n: string, bytes: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2]), Buffer.alloc(bytes - 8, n), Buffer.from([0xff, 0xd9])]);
const picture = (n: string, bytes = 5000) => { fs.mkdirSync(photos(), { recursive: true }); fs.writeFileSync(`${photos()}/${n}`, jpeg(n, bytes)); };
const row = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);
const T = 1766300000000;

/** An old phone with something in every place a photo can be. */
async function oldPhone() {
  require('expo-sqlite').__resetAll();
  fs.rmSync(photos(), { recursive: true, force: true });
  m = load();
  m.store.set({ me: { ...m.store.get().me, name: 'Test Person', color: '#2F6B4F', emoji: '🚙' } });
  const db = await m.db.getDb(), at = (n: string) => `file:///old/phone/photos/${n}`;
  for (const n of ['trip-1.jpg', 'trip-2.jpg', 'falls.jpg', 'cover.jpg', 'story.jpg', 'me-1.jpg', 'unrelated.jpg']) picture(n);
  await db.runAsync(`INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, title, note, purpose, updated_at, photos) VALUES ('j1', 'local', ?, ?, 'complete', 'driver', 9000, 'Beach — día 🌊', 'Lovely', 'adventure', 1, ?)`,
    T, T + 1000, JSON.stringify([{ local: at('trip-1.jpg'), at: 5 }, { local: at('trip-2.jpg') }, { local: at('long-gone.jpg') }, { remote: 'u/online-only.jpg' }]));
  await db.runAsync("INSERT INTO points (journey_id, seg, t, lat, lon) VALUES ('j1', 0, ?, -34.98, 138.51), ('j1', 0, ?, -34.97, 138.52)", T, T + 1000);
  await db.runAsync("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, created_at, updated_at) VALUES ('d1', 'local', 'Falls', 'waterfall', -34.9, 138.7, ?, ?, 1, 1)", T, JSON.stringify([{ local: at('falls.jpg') }]));
  await m.db.kvSet('me:picture', { local: { use: 'photo', emblem: 'wave', photo: 'me-1.jpg' } });
  const P = require('../pins') as typeof import('../pins');
  await P.loadPins(true);
  await db.runAsync(`INSERT INTO pins (id, place_id, place, origin, lon, lat, created_at) VALUES ('p1', 'pl', ?, 'place', 138.5, -34.9, 1)`, JSON.stringify({ id: 'pl', name: 'Jetty', kind: 'beach', lonlat: [138.5, -34.9] }));
  await m.db.kvSet('pins:covers', { p1: { local: at('cover.jpg'), at: 1 } });
  await (require('../tripStories') as typeof import('../tripStories')).exportStories(); // makes its tables
  await db.runAsync("INSERT INTO trip_stories (board_id, tz, stop_min, created_at, updated_at) VALUES ('journey:j1', 'Australia/Adelaide', 10, 1, 1)");
  await db.runAsync("INSERT INTO trip_media (id, board_id, kind, file, owned, imported_at, ord) VALUES ('m1', 'journey:j1', 'photo', 'story.jpg', 1, 1, 1)");
}
/** The file made on the old phone, kept somewhere outside the app. */
async function exported(): Promise<string> {
  // rows point into this phone's own folder, as they really do
  const { uri } = await m.exp.makeFullExport(await m.exp.planExport());
  const to = `${root()}/saved/${uri.split('/').pop()}`;
  fs.mkdirSync(`${root()}/saved`, { recursive: true });
  fs.copyFileSync(uri.replace('file://', ''), to);
  return `file://${to}`;
}
async function newPhone() {
  require('expo-sqlite').__resetAll();
  fs.rmSync(photos(), { recursive: true, force: true });
  g.__fsFree = undefined; g.__fsOnWrite = undefined;
  m = load();
  await m.db.getDb();
}
const everything = async () => ({
  trip: JSON.parse((await row("SELECT photos FROM journeys WHERE id = 'j1'"))?.photos ?? '[]').map((p: any) => p.local?.split('/').pop() ?? p.remote),
  place: JSON.parse((await row("SELECT photos FROM discoveries WHERE id = 'd1'"))?.photos ?? '[]').map((p: any) => p.local?.split('/').pop()),
  cover: (await m.db.kvGet<any>('pins:covers', {})).p1?.local?.split('/').pop(),
  story: (await (await m.db.getDb()).getAllAsync<any>('SELECT file FROM trip_media')).map((r) => r.file),
});
const ALL = { trip: ['trip-1.jpg', 'trip-2.jpg', 'online-only.jpg'].map((x) => (x === 'online-only.jpg' ? 'u/online-only.jpg' : x)), place: ['falls.jpg'], cover: 'cover.jpg', story: ['story.jpg'] };

let file = '';
beforeAll(async () => { await oldPhone(); file = await exported(); });
beforeEach(() => { g.__fsFree = undefined; g.__fsOnWrite = undefined; mockShared.length = 0; });
afterEach(() => { expect(g.__fsOpen ?? 0).toBe(0); }); // no file left open

describe('before anything is made', () => {
  test('the size, and plainly what the file gives away', async () => {
    await oldPhone();
    const p = await m.exp.planExport();
    expect(p).toMatchObject({ missing: 1, online: 1, photos: 6 * 5000 });
    expect(p.files.map((f) => f.name).sort()).toEqual(['cover.jpg', 'falls.jpg', 'me-1.jpg', 'story.jpg', 'trip-1.jpg', 'trip-2.jpg']); // only the person's own, only once
    const w = m.exp.exportWarning(p);
    expect(w).toMatch(/6 photos of your own \(under 1 MB\)/);
    expect(w).toMatch(/probably where you live/);
    expect(w).toMatch(/isn’t locked/);
    expect(w).toMatch(/1 photo is only in your online backup/);
  });
  test('without photos is still the small .json and .gpx', async () => {
    await m.exp.exportAll(await m.exp.planExport(), false);
    expect(mockShared.map((u) => u.split('.').pop())).toEqual(['json', 'gpx']);
    const j = JSON.parse(fs.readFileSync(mockShared[0].replace('file://', ''), 'utf8'));
    expect(j.profile).toMatchObject({ name: 'Test Person', picture: { use: 'emblem', emblem: 'wave' } });
    expect(JSON.stringify(j)).not.toContain('me-1.jpg');
    expect(fs.readFileSync(mockShared[1].replace('file://', ''), 'utf8')).toContain('<trkpt lat="-34.980000" lon="138.510000">');
  });
  test('not enough room: says how much is needed, and leaves nothing behind', async () => {
    g.__fsFree = 50e6;
    await expect(m.exp.exportAll(await m.exp.planExport(), true)).rejects.toThrow(/needs about 100 MB and this phone has 50 MB/);
    expect(mockShared).toEqual([]);
  });
});

test('any computer can open it: real pictures, the trips as .gpx, and the list', () => {
  const py = "import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;d=json.loads(z.read('road-less-travelled.json'));print(json.dumps([sorted(z.namelist()),d['journeys'][0]['title'],len(z.read('photos/falls.jpg'))]))";
  const [names, title, size] = JSON.parse(execFileSync('python3', ['-I', '-c', py, file.replace('file://', '')], { encoding: 'utf8' }));
  expect(names).toEqual(['journeys.gpx', 'photos/cover.jpg', 'photos/falls.jpg', 'photos/me-1.jpg', 'photos/story.jpg', 'photos/trip-1.jpg', 'photos/trip-2.jpg', 'road-less-travelled.json']);
  expect([title, size]).toEqual(['Beach — día 🌊', 5000]);
});

test('on a new phone every photo is back where it was, with the profile’s name, colour and picture', async () => {
  await newPhone();
  const parts: number[] = [];
  const s = await m.imp.importBackupFile(file, (p) => parts.push(p));
  expect(s).toMatchObject({ journeys: 1, discoveries: 1, pins: 1, photosBack: 6, photosMissing: 1, profile: true });
  expect(await everything()).toEqual(ALL);
  expect(fs.readFileSync(`${photos()}/falls.jpg`)).toEqual(jpeg('falls.jpg', 5000));
  // they point at this phone's own folder, not the old one's
  for (const p of JSON.parse((await row("SELECT photos FROM journeys WHERE id = 'j1'")).photos)) if (p.local) expect((await m.FS.getInfoAsync(p.local)).exists).toBe(true);
  expect(m.store.get().me).toMatchObject({ name: 'Test Person', color: '#2F6B4F', emoji: '🚙' });
  expect(await m.pic.myPicture()).toEqual({ use: 'photo', emblem: 'wave', photo: 'me-1.jpg' });
  expect(parts[parts.length - 1]).toBe(1);
  expect(m.imp.summaryText(s)).toMatch(/6 photos, your profile\..*1 of your own photo isn’t in the file/);
  expect(fs.readdirSync(photos()).filter((f) => f.endsWith('.part'))).toEqual([]);
});

test('twice: nothing doubled, nothing changed', async () => {
  const n = async () => [await everything(), (await row('SELECT COUNT(*) AS n FROM journeys')).n, (await row('SELECT COUNT(*) AS n FROM pins')).n];
  const before = await n();
  await (await m.db.getDb()).runAsync("UPDATE journeys SET title = 'My new name for it', synced = 1");
  expect(await m.imp.importBackupFile(file)).toMatchObject({ journeys: 0, photosBack: 0 });
  expect(await n()).toEqual(before);
  expect(await row('SELECT title, synced FROM journeys')).toEqual({ title: 'My new name for it', synced: 1 });
});

test('a phone with its own profile keeps it', async () => {
  await newPhone();
  m.store.set({ me: { ...m.store.get().me, name: 'Someone', color: '#112233', emoji: '🚲' } });
  await m.db.kvSet('me:picture', { local: { use: 'emblem', emblem: 'fern' } });
  expect((await m.imp.importBackupFile(file)).profile).toBeUndefined();
  expect(m.store.get().me).toMatchObject({ name: 'Someone', color: '#112233', emoji: '🚲' });
  expect(await m.pic.myPicture()).toEqual({ use: 'emblem', emblem: 'fern' });
});

test('first the small export, later the one with photos: the photos join the trips already here', async () => {
  await oldPhone();
  const small = m.imp.parseBackup(JSON.stringify((await m.exp.exportData()).data));
  await newPhone();
  expect((await m.imp.importBackup(small)).photosMissing).toBeGreaterThan(0);
  expect((await everything()).trip).toEqual(['u/online-only.jpg']);
  await (await m.db.getDb()).runAsync('UPDATE journeys SET synced = 1');
  await m.imp.importBackupFile(file);
  const now = await everything();
  expect({ ...now, trip: [...now.trip].sort() }).toEqual({ ...ALL, trip: [...ALL.trip].sort() });
  expect((await row('SELECT synced FROM journeys')).synced).toBe(0); // the photos still have to reach the backup
});

test('the app is closed part-way: nothing half-restored is shown, and the same file carries on', async () => {
  await newPhone();
  let n = 0;
  g.__fsOnWrite = () => { if (++n === 5) throw new Error('the app was closed here'); };
  await expect(m.imp.importBackupFile(file)).rejects.toThrow('closed here');
  g.__fsOnWrite = undefined;
  expect((await row('SELECT COUNT(*) AS n FROM journeys')).n).toBe(0);
  const kept = fs.readdirSync(photos()).length;
  expect(kept).toBeGreaterThan(0);
  m = load();
  expect(await m.imp.importBackupFile(file)).toMatchObject({ journeys: 1, photosBack: 6 - kept });
  expect(await everything()).toEqual(ALL);
});

test('the new phone is too full: said before anything is put on it; and if it fills up on the way, it is left as it was', async () => {
  await newPhone();
  g.__fsFree = 60e6;
  await expect(m.imp.importBackupFile(file)).rejects.toThrow(/isn’t enough free space/);
  expect(fs.existsSync(photos())).toBe(false);
  jest.spyOn(m.FS, 'getFreeDiskStorageAsync').mockResolvedValue(50e9); // something else then fills it
  g.__fsFree = 25_000;
  await expect(m.imp.importBackupFile(file)).rejects.toThrow(/ran out of space, so nothing was restored/);
  expect(fs.readdirSync(photos())).toEqual([]);
  expect((await row('SELECT COUNT(*) AS n FROM journeys')).n).toBe(0);
});

test('making the file: a photo that can’t be read, or running out of space, never shares a broken file', async () => {
  await oldPhone();
  const p = await m.exp.planExport();
  fs.truncateSync(`${photos()}/falls.jpg`, 100); // damaged since it was counted
  const { uri, unread } = await m.exp.makeFullExport(p);
  expect(unread).toBe(1);
  await newPhone();
  const s = await m.imp.importBackupFile(uri);
  expect(s).toMatchObject({ photosBack: 5, photosMissing: 2, discoveries: 1 });
  expect(has('falls.jpg')).toBe(false);
  // and full
  await oldPhone();
  const plan = await m.exp.planExport();
  jest.spyOn(m.FS, 'getFreeDiskStorageAsync').mockResolvedValue(50e9);
  g.__fsFree = 20_000;
  await expect(m.exp.exportAll(plan, true)).rejects.toThrow(/ran out of space while making the file/);
  expect(mockShared).toEqual([]);
  expect(has('falls.jpg')).toBe(true);
});

test('a file cut short or damaged gives back all it can; a different .zip gives back nothing', async () => {
  const whole = fs.readFileSync(file.replace('file://', '')), at = (n: string) => whole.indexOf(`photos/${n}`, whole.indexOf('journeys.gpx')); // past the list, which names them too
  const put = (n: string, b: Buffer) => { fs.writeFileSync(`${root()}/saved/${n}`, b); return `file://${root()}/saved/${n}`; };
  await newPhone();
  const cut = await m.imp.importBackupFile(put('cut.zip', whole.subarray(0, at('falls.jpg') + 300)));
  expect(cut.journeys).toBe(1);
  expect(cut.photosMissing).toBeGreaterThan(1);
  expect(has('falls.jpg')).toBe(false);
  // the whole file afterwards fills in the rest
  await m.imp.importBackupFile(file);
  expect((await everything()).place).toEqual(['falls.jpg']);
  await newPhone();
  const bad = Buffer.from(whole); bad[at('falls.jpg') + 200] ^= 1;
  expect(await m.imp.importBackupFile(put('bad.zip', bad))).toMatchObject({ photosBack: 5 });
  await newPhone();
  await expect(m.imp.importBackupFile(put('early.zip', whole.subarray(0, 300)))).rejects.toThrow(/nothing was restored/);
  await expect(m.imp.importBackupFile(put('other.zip', Buffer.from('PK\x05\x06' + '\0'.repeat(18), 'latin1')))).rejects.toThrow(/isn’t a Road Less Travelled backup/);
  expect((await row('SELECT COUNT(*) AS n FROM journeys')).n).toBe(0);
});

test('a file that has been tampered with can’t write outside the photo folder, or add files the backup doesn’t use', async () => {
  const uri = `file://${root()}/saved/evil.zip`;
  fs.writeFileSync(uri.replace('file://', ''), '');
  const h = new (require('expo-file-system').File)(uri).open('w'), z = new ZipWriter(h);
  const text = (t: string) => (put: any) => put(new Uint8Array(Buffer.from(t)));
  await z.add('road-less-travelled.json', text(JSON.stringify({ app: 'Road Less Travelled', journeys: [{ id: 'x', started_at: 1, photos: [{ local: '../../evil.jpg' }, { local: 'file:///a/ok.jpg' }] }], photoFiles: [{ name: '../evil.jpg', size: 1 }] })));
  await z.add('photos/../evil.jpg', text('x')); await z.add('photos/extra.jpg', text('x')); await z.add('photos/ok.jpg', text('x'));
  await z.finish(); h.close();
  await newPhone();
  await m.imp.importBackupFile(uri);
  expect(fs.existsSync(`${root()}/evil.jpg`)).toBe(false);
  expect(fs.readdirSync(photos())).toEqual(['ok.jpg']);
});

test('3,000 photos: made and restored a small piece at a time, never the whole library in memory', async () => {
  await oldPhone();
  const names = Array.from({ length: 3000 }, (_, i) => `big-${i}.jpg`);
  for (const n of names) picture(n, 20_000);
  picture('big-0.jpg', 3_000_000); // one that wouldn't shrink
  await (await m.db.getDb()).runAsync("UPDATE journeys SET photos = ? WHERE id = 'j1'", JSON.stringify(names.map((n) => ({ local: `file:///old/photos/${n}` }))));
  g.__fsBiggest = 0;
  const uri = await exported();
  expect(fs.statSync(uri.replace('file://', '')).size).toBeGreaterThan(60e6);
  await newPhone();
  expect((await m.imp.importBackupFile(uri)).photosBack).toBe(3004);
  expect(g.__fsBiggest).toBeLessThanOrEqual(256 * 1024);
  expect(fs.statSync(`${photos()}/big-0.jpg`).size).toBe(3_000_000);
  fs.rmSync(uri.replace('file://', ''));
});

test('over 4 GB or 65,535 files, the big form of .zip is used and still opens elsewhere', async () => {
  const path = `${root()}/saved/far.zip`;
  fs.writeFileSync(path, '');
  const h = new (require('expo-file-system').File)(`file://${path}`).open('w'), z = new ZipWriter(h, T, { bytes: 40, files: 2 });
  for (const n of ['a.txt', 'b.txt', 'c.txt']) await z.add(n, (put) => put(new Uint8Array(Buffer.from(n))));
  await z.finish(); h.close();
  const py = "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(' '.join(z.read(n).decode() for n in z.namelist()))";
  expect(execFileSync('python3', ['-I', '-c', py, path], { encoding: 'utf8' }).trim()).toBe('a.txt b.txt c.txt');
  const r = new ZipReader(new (require('expo-file-system').File)(`file://${path}`).open('r') as any);
  const seen: string[] = [];
  for (let e = await r.next(); typeof e !== 'string'; e = await r.next()) seen.push(e.name);
  expect(seen).toEqual(['a.txt', 'b.txt', 'c.txt']);
  (r as any).h.close();
  expect(crc32(new Uint8Array(Buffer.from('123456789')))).toBe(0xcbf43926);
});

test('copies made for sharing are cleared later, not while something may still be saving them', async () => {
  await oldPhone();
  await m.exp.exportAll(await m.exp.planExport(), true);
  const at = mockShared[0].replace('file://', '');
  await m.exp.clearOldExports();
  expect(fs.existsSync(at)).toBe(true);
  await m.exp.clearOldExports(0);
  expect(fs.existsSync(at)).toBe(false);
});

describe('videos in a trip', () => {
  const clip = 700_000; // more than one piece at a time
  async function withVideos() {
    await oldPhone();
    picture('clip-1.mp4', clip); picture('clip-1-still.jpg', 900); picture('clip-2.mp4', 10);
    const db = await m.db.getDb();
    await db.runAsync("INSERT INTO trip_media (id, board_id, kind, file, poster, duration_ms, owned, imported_at, ord) VALUES ('v1', 'journey:j1', 'video', 'clip-1.mp4', 'clip-1-still.jpg', 6000, 1, 1, 2), ('v2', 'journey:j1', 'video', 'gone.mp4', NULL, 6000, 1, 1, 3)");
  }
  test('are counted apart from photos, in the size shown first, and can be left out', async () => {
    await withVideos();
    const p = await m.exp.planExport(), few = m.exp.withoutVideos(p);
    expect(p).toMatchObject({ videos: ['clip-1.mp4'], stills: ['clip-1-still.jpg'], missing: 2, photos: 6 * 5000 + clip + 900 });
    expect(m.exp.exportWarning(p)).toMatch(/6 photos and 1 video of your own/);
    expect(few).toMatchObject({ videos: [], photos: 6 * 5000 + 900 });
    expect(few.files.some((f) => f.name.endsWith('.mp4'))).toBe(false);
  });
  test('go a piece at a time, and come back whole on another phone, with their stills', async () => {
    await withVideos();
    const file = await exported(), was = fs.readFileSync(`${photos()}/clip-1.mp4`);
    await newPhone(); g.__fsBiggest = 0;
    const s = await m.imp.importBackupFile(file);
    expect(s).toMatchObject({ photosBack: 6, videosBack: 1, photosMissing: 1, videosMissing: 1 });
    expect(m.imp.summaryText(s)).toMatch(/6 photos, 1 video, your profile.*1 of your own video isn’t on this phone or in the file/);
    expect(fs.readFileSync(`${photos()}/clip-1.mp4`).equals(was)).toBe(true); expect(has('clip-1-still.jpg')).toBe(true);
    expect(g.__fsBiggest).toBeLessThanOrEqual(256 * 1024);
    expect(await row("SELECT kind, poster, duration_ms FROM trip_media WHERE id = 'v1'")).toMatchObject({ kind: 'video', poster: 'clip-1-still.jpg', duration_ms: 6000 });
  });
  test('restored without them first, a fuller file adds them later', async () => {
    await withVideos();
    const full = await exported(), { uri } = await m.exp.makeFullExport(m.exp.withoutVideos(await m.exp.planExport())), few = `${root()}/saved/few.zip`;
    fs.copyFileSync(uri.replace('file://', ''), few);
    await newPhone();
    const a = await m.imp.importBackupFile(`file://${few}`);
    expect(a).toMatchObject({ videosBack: 0, videosMissing: 2 }); expect(m.imp.summaryText(a)).toMatch(/Exporting again with videos/);
    expect((await m.imp.importBackupFile(full)).videosBack).toBe(1);
    expect(await row("SELECT file FROM trip_media WHERE id = 'v1'")).toMatchObject({ file: 'clip-1.mp4' });
  });
  test('one over 4 GB is left out and said, never written wrongly', async () => {
    await withVideos();
    const real = m.FS.getInfoAsync, spy = jest.spyOn(m.FS, 'getInfoAsync').mockImplementation(async (u: string, ...x: any[]) => { const i: any = await (real as any)(u, ...x); return u.endsWith('clip-1.mp4') ? { ...i, size: 5e9 } : i; });
    const p = await m.exp.planExport();
    spy.mockRestore();
    expect(p).toMatchObject({ tooBig: 1, videos: [] }); expect(m.exp.exportWarning(p)).toMatch(/1 video is over 4 GB/);
  });
});
