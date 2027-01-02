/**
 * Where a photo was taken never leaves the phone with it. A real JPEG and a real PNG that hold a made-up place
 * (12°34'56" S, 98°7'6.5" E, open sea) in every spot a camera writes one: test/fixtures/photos.
 */
import * as fs from 'fs';
import * as path from 'path';
import { saysNothing, withoutDetails } from '../../core/photoMeta';

const FIX = path.join(__dirname, '../../../test/fixtures/photos'), JPG = fs.readFileSync(`${FIX}/says-where.jpg`), PNG = fs.readFileSync(`${FIX}/says-where.png`);
const HEIC = Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1heic Exif GPSLatitude 12.5822 S', 'latin1'); // a kind the app can't clean by itself
const TELLS = /GPS|12\.58|98\.1|98,7|12,34|xmpmeta|\xa9xyz|Made-up Camera|ftyp/;
const says = (b: Uint8Array) => TELLS.test(Buffer.from(b).toString('latin1'));
jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
const FS = require('expo-file-system/legacy'), at = (u: string) => u.replace('file://', ''), bytes = (u: string) => fs.readFileSync(at(u));
const put = (name: string, b: Buffer, dir = FS.documentDirectory) => { const u = `${dir}${name}`; fs.mkdirSync(path.dirname(at(u)), { recursive: true }); fs.writeFileSync(at(u), b); return u; };
let S: typeof import('../photoSafety'), D: typeof import('../discoveries'), db: any;
beforeAll(async () => {
  require('expo-sqlite').__resetAll();
  S = require('../photoSafety'); D = require('../discoveries'); db = await require('../../data/db').getDb();
  const { store } = require('../../state/store'); store.set({ me: { ...store.get().me, id: 'u1', name: 'Test' } });
});

describe('the file itself', () => {
  test('the test photos really do say where they were taken', () => { expect(says(JPG)).toBe(true); expect(says(PNG) || PNG.includes('eXIf')).toBe(true); expect(saysNothing(JPG)).toBe(false); expect(saysNothing(PNG)).toBe(false); });
  test('taking it out leaves the picture exactly as it was, the right way up', () => {
    const c = Buffer.from(withoutDetails(JPG)!);
    expect(says(c)).toBe(false); expect(saysNothing(c)).toBe(true);
    const scan = JPG.subarray(JPG.indexOf(Buffer.from([0xff, 0xda])), JPG.lastIndexOf(Buffer.from([0xff, 0xd9])));
    expect(c.includes(scan)).toBe(true);
    expect(c.subarray(2, 38)).toEqual(Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]));
    const p = withoutDetails(PNG)!; expect(Buffer.from(p).includes('eXIf')).toBe(false); expect(saysNothing(p)).toBe(true);
  });
  test('anything it can’t be sure of is never called fine', () => {
    for (const b of [HEIC, JPG.subarray(0, 6000), Buffer.from('hello'), Buffer.alloc(0), Buffer.concat([JPG.subarray(0, 40), Buffer.alloc(40)])]) { expect(withoutDetails(b)).toBeNull(); expect(saysNothing(b)).toBe(false); }
  });
});

describe('when the phone can’t redraw a photo (as in these tests)', () => {
  test('a photo is kept without where it was taken', async () => {
    const p = await D.keepPhoto(put('pick.jpg', JPG));
    expect(p.held).toBeUndefined(); expect(says(bytes(p.local!))).toBe(false); expect(await S.isHeld(p.local!)).toBe(false);
  });
  test('one it can’t clean is kept exactly as it was, held, and can’t be sent', async () => {
    const p = await D.keepPhoto(put('pick.heic', HEIC));
    expect(bytes(p.local!)).toEqual(HEIC); expect(p.held).toBe(true); expect(await S.isHeld(p.local!)).toBe(true);
    expect(await S.readyToSend(p.local!)).toBeNull(); expect(await S.fineToSend(p.local!)).toBe(false);
  });
  test('a trip, a pin, a place and a trip story all keep it that way', async () => {
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, updated_at) VALUES ('j', 'u1', 1, 2, 'complete', 'driver', 1)");
    await require('../tripPhotos').addTripPhotos('j', [put('t.jpg', JPG), put('t.heic', HEIC)]);
    const [a, b] = await require('../tripPhotos').tripPhotos('j');
    expect(says(bytes(a.local))).toBe(false); expect(b.held).toBe(true); expect(bytes(b.local)).toEqual(HEIC);
    // every place that keeps a photo goes through keepPhoto, so none can keep one another way
    const src = path.join(__dirname, '../..'), who = (fs.readdirSync(src, { recursive: true }) as string[]).map(String).filter((f) => /\.tsx?$/.test(f) && !/__tests__/.test(f) && /keepPhoto\(/.test(fs.readFileSync(path.join(src, f), 'utf8'))).sort();
    expect(who).toEqual(['app/discovery/[id].tsx', 'services/contributions.ts', 'services/discoveries.ts', 'services/pinCovers.ts', 'services/tripPhotos.ts', 'services/tripStories.ts']);
  });
  test('what others would see is cleaned, or kindly refused with nothing left behind', async () => {
    const { submitPhotos, myContributions } = require('../contributions'), place = { id: 'p', name: 'Jetty', kind: 'beach', lonlat: [98, -12] };
    await submitPhotos(place, [put('c.jpg', JPG)], { caption: '', creditName: 'T' });
    const [c] = await myContributions(); expect(says(bytes(c.local))).toBe(false);
    const files = fs.readdirSync(at(`${FS.documentDirectory}photos/`)).length;
    await expect(submitPhotos(place, [put('c2.jpg', JPG), put('c.heic', HEIC)], { caption: '', creditName: 'T' })).rejects.toThrow('still says where it was taken');
    expect(await myContributions()).toHaveLength(1); expect(fs.readdirSync(at(`${FS.documentDirectory}photos/`))).toHaveLength(files);
    expect(says(bytes((await S.copyToShare(put('s.jpg', JPG))).uri))).toBe(false);
    // one they already have: a cleaned copy goes, and theirs is left exactly as it was
    const gem = { title: 'x', description: '', category: 'beach', lonlat: [98, -12] }, mine = put('photos/mine.jpg', JPG), odd = put('photos/odd.jpg', HEIC);
    const g = await require('../gems').submitGem('d', gem, [mine]);
    expect(g.photos).toHaveLength(1); expect(g.photos[0]).not.toBe(mine); expect(says(bytes(g.photos[0]))).toBe(false); expect(bytes(mine)).toEqual(JPG);
    await expect(require('../gems').submitGem('d', gem, [odd])).rejects.toThrow('still says where');
    const card = { figure: null, tail: null, line: '', way: [], fresh: [], at: [98, -12], photos: [{ uri: mine, ratio: 1.5 }] };
    const post = { place: { id: 'curated:x', name: 'Jetty', kind: 'beach', lonlat: [98, -12], verified: true }, caption: 'A lovely old jetty', photo: mine, card, consentPublic: true, consentRoute: false };
    const p = await require('../communityTest').submit(post);
    for (const u of [p.photo, p.card.photos[0].uri]) { expect(u).not.toBe(mine); expect(says(bytes(u))).toBe(false); }
    await expect(require('../communityTest').submit({ ...post, photo: odd })).rejects.toThrow('still says where');
    expect(bytes(mine)).toEqual(JPG); expect(bytes(odd)).toEqual(HEIC);
  });
});

test('“Export all my data” always takes every photo: cleaned where nothing else is lost, or just as it is, and says so', async () => {
  const still = JPG.subarray(0, JPG.lastIndexOf(Buffer.from([0xff, 0xd9])) + 2); // without the short clip after it
  const clean = put('photos/still.jpg', still), clip = put('photos/mine.jpg', JPG), odd = put('photos/odd.jpg', HEIC);
  await db.runAsync("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, shared, created_at, updated_at) VALUES ('ex', 'u1', 'Creek', 'other', -34.9, 138.6, 1, ?, 0, 1, 1)", JSON.stringify([clean, clip, odd].map((local) => ({ local }))));
  const { planExport, makeFullExport, exportWarning } = require('../dataExport'), p = await planExport(), names = p.files.map((f: any) => f.name);
  expect(names).toEqual(expect.arrayContaining(['still.jpg', 'mine.jpg', 'odd.jpg'])); expect(p.missing).toBe(0);
  expect(exportWarning(p)).toMatch(new RegExp(`${p.says} of the photos show where they were taken\\.`)); expect(exportWarning(p)).not.toMatch(/keep your own copy/);
  const { uri, unread } = await makeFullExport(p), zip = require('fflate').unzipSync(new Uint8Array(bytes(uri)));
  expect(unread).toBe(0);
  expect(Buffer.from(zip['photos/still.jpg'])).toEqual(Buffer.from(withoutDetails(still)!));
  expect(Buffer.from(zip['photos/mine.jpg'])).toEqual(JPG); expect(Buffer.from(zip['photos/odd.jpg'])).toEqual(HEIC); // the clip and the odd one whole
  expect(bytes(clip)).toEqual(JPG); expect(bytes(odd)).toEqual(HEIC); expect(bytes(clean)).toEqual(still);
});

test('no photo file is read for sending except through photoSafety', () => {
  const sync = fs.readFileSync(path.join(__dirname, '../sync.ts'), 'utf8');
  expect(sync).not.toMatch(/readAsStringAsync|base64/);
  const root = path.join(__dirname, '../..'), up = (fs.readdirSync(root, { recursive: true }) as string[]).map(String).filter((f) => /\.tsx?$/.test(f) && !/__tests__/.test(f) && /\.upload\(|uploadAsync|createUploadTask/.test(fs.readFileSync(path.join(root, f), 'utf8')));
  expect(up).toEqual(['services/keepOnline.ts', 'services/sync.ts']);
  // a person's own copy online (off): the one place it sends a photo, and only the bytes photoSafety gave it
  const keep = fs.readFileSync(path.join(root, 'services/keepOnline.ts'), 'utf8'); expect(keep.match(/\.upload\([^)]*\), ([^ ,]+)/g)).toEqual(['.upload(pathOf(uid, f), b.bytes']); expect(keep).toContain('const b = await forOwnCopy(uri, PHOTO_MOST);'); expect(keep).not.toMatch(/readAsStringAsync|base64/);
});
