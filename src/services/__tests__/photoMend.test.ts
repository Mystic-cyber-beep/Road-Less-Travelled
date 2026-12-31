/**
 * Going over photos people already have (services/photoMend.ts), for the day Kara agrees. Off, nothing is touched. On:
 * each new one is proven first, a stop at any moment loses nothing, and all of it can be undone.
 */
import * as fs from 'fs';
import * as path from 'path';
import { samePicture, saysNothing, withoutDetails } from '../../core/photoMeta';

const FIX = path.join(__dirname, '../../../test/fixtures/photos'), CLIP = fs.readFileSync(`${FIX}/says-where.jpg`), TURNED = fs.readFileSync(`${FIX}/says-where.png`), PNG = Buffer.from(TURNED);
PNG[PNG.indexOf(Buffer.from([1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6])) + 9] = 1; // the ordinary way up: taking the details out of the turned one would lay it on its side
const JPG = CLIP.subarray(0, CLIP.lastIndexOf(Buffer.from([0xff, 0xd9])) + 2); // the same photo without the short clip after it
const HEIC = Buffer.from('ftypheic GPSLatitude 12.58'), DONE = Buffer.from(withoutDetails(JPG)!), PNGDONE = Buffer.from(withoutDetails(PNG)!);
require('expo-file-system'); // makes the pretend phone's folder
const g = globalThis as any, dir = (d: string) => path.join(g.__fsRoot, d), rd = (f: string) => (fs.existsSync(dir(f)) ? fs.readFileSync(dir(f)) : null);
const put = (f: string, b: Buffer) => { fs.mkdirSync(path.dirname(dir(f)), { recursive: true }); fs.writeFileSync(dir(f), b); };
const all = () => Object.fromEntries((fs.readdirSync(g.__fsRoot, { recursive: true }) as string[]).filter((f) => /^photos/.test(f) && fs.statSync(dir(f)).isFile()).sort().map((f) => [f, fs.readFileSync(dir(f)).toString('base64')]));
const size = (b: Buffer) => { const i = b.indexOf(Buffer.from([0xff, 0xc0])); return b[0] === 0x89 ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }; };

let sees: (b: Buffer, uri: string) => { width: number; height: number } = size; // what the phone finds when it opens one
function load(mend?: 'on' | 'undo') {
  jest.resetModules();
  if (mend) process.env.EXPO_PUBLIC_PHOTO_MEND = mend; else delete process.env.EXPO_PUBLIC_PHOTO_MEND;
  jest.doMock('expo-image-manipulator', () => ({ SaveFormat: {}, ImageManipulator: { manipulate: (u: string) => ({ renderAsync: async () => { const b = fs.readFileSync(u.replace('file://', '')); if (b[0] !== 0xff && b[0] !== 0x89) throw new Error('not a picture'); return sees(b, u); } }) } }));
  return require('../photoMend') as typeof import('../photoMend');
}
beforeEach(() => { for (const d of ['photos', 'photos-before']) fs.rmSync(dir(d), { recursive: true, force: true }); sees = size; require('expo-sqlite').__resetAll(); });
afterAll(() => { delete process.env.EXPO_PUBLIC_PHOTO_MEND; });

/** Stops the phone at the nth thing it writes, moves or removes: before it, or (writing) with only half of it there. */
function stopAt(n: number) {
  const FS = require('expo-file-system'), L = require('expo-file-system/legacy');
  let k = 0; const undo: (() => void)[] = [];
  const cut = (o: any, f: string, half?: (...a: any[]) => void) => { const real = o[f]; undo.push(() => { o[f] = real; }); o[f] = function (...a: any[]) { if (k >= n) throw new Error('stopped'); if (++k === n) { half?.apply(this, a); throw new Error('stopped'); } return real.apply(this, a); }; };
  for (const o of new Set([FS, L])) for (const f of ['moveAsync', 'deleteAsync', 'writeAsStringAsync']) cut(o, f);
  const cp = L.copyAsync; undo.push(() => { L.copyAsync = cp; }); L.copyAsync = async (x: any) => { if (k >= n) throw new Error('stopped'); if (++k === n) { const b = fs.readFileSync(x.from.replace('file://', '')); fs.writeFileSync(x.to.replace('file://', ''), b.subarray(0, b.length / 2)); throw new Error('stopped'); } return cp(x); };
  return { back: () => undo.forEach((f) => f()), reached: () => k >= n };
}

test('it is off unless a build is made with it on, and off it changes nothing at all', async () => {
  put('photos/a.jpg', JPG); put('photos/b.png', PNG); put('photos/c.jpg', HEIC); put('photos/d.jpg.tidy', JPG);
  const before = all(), M = load(), send = jest.fn(), url = jest.fn();
  expect(require('../../config/release').PHOTO_MEND).toBe('off');
  const db = await require('../../data/db').getDb();
  await db.runAsync("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, shared, created_at, updated_at) VALUES ('d', 'me', 'Creek', 'other', -34.9, 138.6, 1, ?, 0, 1, 1)", JSON.stringify([{ remote: 'me/d/x.jpg' }]));
  await M.mendStored(); await M.mendOnline('me', { url, send });
  expect(all()).toEqual(before); expect(send).not.toHaveBeenCalled(); expect(url).not.toHaveBeenCalled();
  // nothing else in the app may write over a kept photo, and no build of ours turns it on
  const src = path.join(__dirname, '../..'), who = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/__tests__/.test(f) && /\bwritePhoto\(/.test(fs.readFileSync(path.join(src, f), 'utf8'))).sort();
  expect(who).toEqual(['services/photoMend.ts', 'services/photoSafety.ts']);
  const root = path.join(src, '..'), flows = fs.readdirSync(`${root}/.github/workflows`).map((f) => fs.readFileSync(`${root}/.github/workflows/${f}`, 'utf8')).join('\n');
  expect(flows).not.toContain('PHOTO_MEND');
});

test('the same picture means the same dots, the same way up and the same drawing, and nothing else in the file', () => {
  expect(samePicture(JPG, DONE)).toBe(true); expect(samePicture(PNG, PNGDONE)).toBe(true);
  const turned = Buffer.from(DONE); turned[2 + 29] = 3; expect(samePicture(JPG, turned)).toBe(false);
  const dot = Buffer.from(DONE); dot[dot.length - 200] ^= 1; expect(samePicture(JPG, dot)).toBe(false);
  const wide = Buffer.from(DONE), at = wide.indexOf(Buffer.from([0xff, 0xc0])); wide[at + 8] ^= 1; expect(samePicture(JPG, wide)).toBe(false);
  expect(samePicture(TURNED, PNGDONE)).toBe(false);
  expect(samePicture(CLIP, DONE)).toBe(false); // the clip after it would be lost
  for (const b of [HEIC, JPG.subarray(0, 5000), Buffer.alloc(0)]) expect(samePicture(b, DONE)).toBe(false);
});

test('on: only what can be proven is changed, and each original is kept', async () => {
  put('photos/a.jpg', JPG); put('photos/b.png', PNG); put('photos/fine.jpg', DONE); put('photos/odd.jpg', HEIC); put('photos/clip.jpg', CLIP); put('photos/turned.png', TURNED); put('photos/film.mp4', JPG);
  await load('on').mendStored();
  expect(rd('photos/a.jpg')).toEqual(DONE); expect(rd('photos/b.png')).toEqual(PNGDONE); expect(rd('photos/fine.jpg')).toEqual(DONE);
  expect(rd('photos/odd.jpg')).toEqual(HEIC); expect(rd('photos/clip.jpg')).toEqual(CLIP); expect(rd('photos/turned.png')).toEqual(TURNED); expect(rd('photos/film.mp4')).toEqual(JPG);
  expect(rd('photos-before/a.jpg')).toEqual(JPG); expect(rd('photos-before/b.png')).toEqual(PNG);
  expect(Object.keys(all())).toHaveLength(9); // and nothing left lying about
});
test('one the phone can’t open, or finds a different size, is left exactly as it was', async () => {
  for (const s of [() => { throw new Error('won’t open'); }, (b: Buffer, u: string) => (u.endsWith('.tidy') ? { width: size(b).height, height: size(b).width } : size(b))] as (typeof sees)[]) {
    put('photos/a.jpg', JPG); sees = s; await load('on').mendStored();
    expect(all()).toEqual({ 'photos/a.jpg': JPG.toString('base64') });
  }
});
test('stopped at any moment, the original is always still here, and the next start finishes', async () => {
  let n = 1;
  for (; ; n++) {
    fs.rmSync(dir('photos'), { recursive: true, force: true }); fs.rmSync(dir('photos-before'), { recursive: true, force: true }); put('photos/a.jpg', JPG);
    const M = load('on'), s = stopAt(n); await M.mendStored().catch(() => {}); s.back();
    const reached = s.reached();
    expect([rd('photos/a.jpg'), rd('photos-before/a.jpg')].some((b) => b?.equals(JPG))).toBe(true);
    expect(rd('photos/a.jpg')!.equals(JPG) || rd('photos/a.jpg')!.equals(DONE)).toBe(true);
    await load('on').mendStored();
    expect(all()).toEqual({ 'photos-before/a.jpg': JPG.toString('base64'), 'photos/a.jpg': DONE.toString('base64') });
    if (!reached) break;
  }
  expect(n).toBeGreaterThan(4);
});
test('stopped with its place empty (an iPhone moves in two steps), it comes back, even with the switch off again', async () => {
  for (const next of [DONE, DONE.subarray(0, 900), Buffer.alloc(0)]) for (const mode of ['on', 'undo', undefined] as const) {
    fs.rmSync(dir('photos'), { recursive: true, force: true }); put('photos-before/a.jpg', JPG); put('photos/a.jpg.tidy', next);
    await load(mode).mendStored();
    expect(mode === 'undo' ? rd('photos/a.jpg')!.equals(JPG) : saysNothing(rd('photos/a.jpg')!) || rd('photos/a.jpg')!.equals(JPG)).toBe(true);
    expect(rd('photos/a.jpg.tidy')).toBeNull();
  }
});
test('undone: every photo is exactly as it was, stopped halfway or not', async () => {
  for (let n = 1; ; n++) {
    fs.rmSync(dir('photos'), { recursive: true, force: true }); fs.rmSync(dir('photos-before'), { recursive: true, force: true }); put('photos/a.jpg', JPG); put('photos/b.png', PNG);
    const before = all(); await load('on').mendStored();
    const M = load('undo'), s = stopAt(n); await M.mendStored().catch(() => {}); s.back();
    expect([rd('photos/a.jpg'), rd('photos-before/a.jpg')].some((b) => b?.equals(JPG))).toBe(true);
    await load('undo').mendStored(); expect(all()).toEqual(before);
    if (!s.reached()) break;
  }
});
test('a photo somebody deletes isn’t brought back, and its original goes too', async () => {
  put('photos/a.jpg', JPG); await load('on').mendStored(); fs.rmSync(dir('photos/a.jpg'));
  await load('undo').mendStored(); expect(all()).toEqual({});
});

describe('copies in the backup', () => {
  const real = g.fetch; let cloud: Record<string, Buffer>, sent: string[];
  beforeEach(() => { sent = []; cloud = { 'me/d/a.jpg': JPG, 'me/d/odd.jpg': HEIC, 'me/d/fine.jpg': DONE, 'me/d/clip.jpg': CLIP, 'you/d/z.jpg': JPG }; g.fetch = async (u: string) => { const b = cloud[u.slice(9)]; return { status: b ? 200 : 404, arrayBuffer: async () => (b ? new Uint8Array(b).buffer : new ArrayBuffer(0)) }; }; });
  afterAll(() => { g.fetch = real; });
  const to = (send = async (p: string, b: Uint8Array) => { sent.push(p); cloud[p] = Buffer.from(b); }) => ({ url: async (p: string) => `cloud:///${p}`, send });
  const start = async (mode: 'on' | 'undo') => { const M = load(mode), db = await require('../../data/db').getDb(); await db.runAsync("INSERT OR IGNORE INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, shared, created_at, updated_at) VALUES ('d', 'me', 'Creek', 'other', -34.9, 138.6, 1, ?, 0, 1, 1)", JSON.stringify(Object.keys(cloud).map((remote) => ({ remote })))); return { M, photos: async () => JSON.parse((await db.getFirstAsync("SELECT photos FROM discoveries WHERE id = 'd'")).photos) }; };

  test('are replaced in the same place once proven, read back, and none is ever removed', async () => {
    const was = { ...cloud }, { M, photos } = await start('on'), rows = await photos();
    await M.mendOnline('me', to());
    expect(sent).toEqual(['me/d/a.jpg']); expect(cloud).toEqual({ ...was, 'me/d/a.jpg': DONE });
    expect(rd('photos-before/on-a.jpg')).toEqual(JPG); expect(await photos()).toEqual(rows);
    await M.mendOnline('me', to()); expect(sent).toHaveLength(1);
  });
  test('cut off while sending: the original is on this phone, and it is sent again', async () => {
    const { M } = await start('on');
    await expect(M.mendOnline('me', to(async (p, b) => { cloud[p] = Buffer.from(b.subarray(0, 700)); throw new Error('no reception'); }))).rejects.toThrow('no reception');
    expect(rd('photos-before/on-a.jpg')).toEqual(JPG);
    await M.mendOnline('me', to(async (p, b) => { cloud[p] = Buffer.from(b.subarray(0, 700)); })); // the server says yes, but it isn't what was sent
    await M.mendOnline('me', to()); expect(cloud['me/d/a.jpg']).toEqual(DONE);
  });
  test('undone: the original comes back to this phone, and nothing with a place in it goes online', async () => {
    const { M } = await start('on'); await M.mendOnline('me', to());
    const u = await start('undo'); await u.M.mendStored(); await u.M.mendOnline('me', to());
    const p = (await u.photos()).find((x: any) => x.remote === 'me/d/a.jpg');
    expect(p.local).toMatch(/photos\/a\.jpg$/); expect(rd('photos/a.jpg')).toEqual(JPG); expect(rd('photos-before/on-a.jpg')).toBeNull();
    expect(sent).toHaveLength(1); expect(cloud['me/d/a.jpg']).toEqual(DONE);
  });
});
